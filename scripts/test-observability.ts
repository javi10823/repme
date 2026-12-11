// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-observability.ts
// Synthetic data only. No network, no Supabase, no OpenAI (the client and the inserter are injected fakes).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  alertLevel, alertsToSend, apiErrorLog, budgetCheck, classifyError, cleanQuery, costUsd, csvCell, decodeCursor, encodeCursor, extractUsage,
  markAlert, parseLimit, parseLogsQuery, parseRange, parseWindow, priceFor, redact, sanitizeContext, sanitizeMessage, toCsv, daysBetween,
  DEFAULT_RUN_COST_USD, type Price,
} from '../src/lib/obs-pure';
import { makeCallAI, type UsageRow } from '../src/lib/usage';
import { flushObs } from '../src/lib/log';

let passed = 0; const failed: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) { try { await fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

const P: Price = { model: 'gpt-5.4-mini', effective_from: '2026-01-01T00:00:00Z', in_per_1m: 0.75, cached_per_1m: 0.075, out_per_1m: 4.5, web_search_per_1k: 10, confirmed: false };

async function main() {
  // ---------------------------------------------------------------- sanitize
  await test('redacts emails', () => { assert.equal(redact('write to ana.perez@estudio.example now'), 'write to [email] now'); });
  await test('redacts JWT', () => { assert.ok(!redact('tok eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abcDEF_123').includes('eyJ')); });
  await test('redacts sk- keys and Bearer', () => {
    const s = redact('key sk-proj-AbCdEf1234567890 and Authorization: Bearer abc.def.ghi');
    assert.ok(!s.includes('sk-proj') && !s.includes('abc.def.ghi'), s);
  });
  await test('redacts supabase secret keys', () => { assert.ok(!redact('sb_secret_AbCdEf123456').includes('AbCdEf')); });
  await test('redacts phones (intl and local)', () => {
    assert.equal(redact('call +54 9 11 1234-5678'), 'call [phone]');
    assert.equal(redact('tel (011) 4555-1234'), 'tel [phone]');
  });
  await test('keeps dates, small numbers and uuids', () => {
    const id = '12345678-1234-4abc-8def-123456789abc';
    assert.equal(redact('on 2026-12-11 took 4500 ms'), 'on 2026-12-11 took 4500 ms');
    assert.equal(redact(id), id);
  });
  await test('URLs keep the host only (no path names, no query tokens)', () => {
    const s = redact('see https://ar.linkedin.com/in/ana-perez-example?token=abc123 and http://x.example/a?b=1');
    assert.equal(s, 'see [url:ar.linkedin.com] and [url:x.example]');
  });
  await test('message is single line and <= 300 chars', () => {
    const m = sanitizeMessage('a\n'.repeat(400));
    assert.ok(m.length <= 300 && !m.includes('\n'));
  });
  await test('context: unknown keys dropped, nested objects dropped, values redacted', () => {
    const c = sanitizeContext({ full_name: 'Ana Pérez', body: 'Hola Ana…', email: 'a@b.example', prompt: 'x', status: 'failed', http_status: 502, nested: { a: 1 } as never, reason: 'mail a@b.example' });
    assert.deepEqual(c, { status: 'failed', http_status: 502, reason: 'mail [email]' });
  });
  await test('context: ids must be uuids', () => {
    assert.deepEqual(sanitizeContext({ run_id: 'not-a-uuid', user_id: '12345678-1234-4abc-8def-123456789abc' }), { user_id: '12345678-1234-4abc-8def-123456789abc' });
  });
  await test('context: truncated to <= 2 KB', () => {
    const big: Record<string, unknown> = {}; for (const k of ['reason', 'key', 'from', 'to', 'type', 'field', 'label', 'model', 'stage', 'method', 'code']) big[k] = 'x'.repeat(199);
    const c = sanitizeContext(big)!;
    assert.ok(Buffer.byteLength(JSON.stringify(c)) <= 2048); assert.equal(c.truncated, true);
  });
  await test('context: empty → null', () => { assert.equal(sanitizeContext({ secret: 'x' }), null); });

  // ---------------------------------------------------------------- cost
  await test('cost: input, cached, output and web search', () => {
    // 10 000 in (2 000 cached), 1 000 out, 3 searches: 8000*0.75e-6 + 2000*0.075e-6 + 1000*4.5e-6 + 3*0.01
    const usd = costUsd({ input_tokens: 10_000, cached_tokens: 2_000, output_tokens: 1_000, reasoning_tokens: 400, web_search_calls: 3 }, P);
    assert.equal(usd, 0.04065);
  });
  await test('cost: no price → null', () => { assert.equal(costUsd({ input_tokens: 1, cached_tokens: 0, output_tokens: 1, reasoning_tokens: 0, web_search_calls: 0 }, null), null); });
  await test('cost: cached > input is clamped', () => {
    assert.equal(costUsd({ input_tokens: 100, cached_tokens: 500, output_tokens: 0, reasoning_tokens: 0, web_search_calls: 0 }, P), 0.000008); // 100 cached * 0.075 / 1e6, rounded to numeric(12,6)
  });
  await test('price: dated snapshot uses base model; latest effective row; future rows ignored', () => {
    const newer = { ...P, effective_from: '2026-06-01T00:00:00Z', in_per_1m: 1 };
    const future = { ...P, effective_from: '2027-01-01T00:00:00Z', in_per_1m: 9 };
    assert.equal(priceFor('gpt-5.4-mini-2026-03-17', [P, newer, future], new Date('2026-12-11T00:00:00Z'))?.in_per_1m, 1);
    assert.equal(priceFor('gpt-5.4-mini-2026-03-17', [P, newer], new Date('2026-03-01T00:00:00Z'))?.in_per_1m, 0.75);
    assert.equal(priceFor('gpt-5.4', [P]), null);
    assert.equal(priceFor('gpt-5.4-minix', [P]), null);
  });
  await test('extractUsage reads details and counts web_search_call', () => {
    const u = extractUsage({ usage: { input_tokens: 50, output_tokens: 20, input_tokens_details: { cached_tokens: 10 }, output_tokens_details: { reasoning_tokens: 5 } },
      output: [{ type: 'web_search_call' }, { type: 'reasoning' }, { type: 'web_search_call' }, { type: 'message' }] });
    assert.deepEqual(u, { input_tokens: 50, cached_tokens: 10, output_tokens: 20, reasoning_tokens: 5, web_search_calls: 2 });
    assert.deepEqual(extractUsage(null), { input_tokens: 0, cached_tokens: 0, output_tokens: 0, reasoning_tokens: 0, web_search_calls: 0 });
  });
  await test('classifyError', () => {
    assert.deepEqual(classifyError(Object.assign(new Error('x'), { name: 'TimeoutError' })), { status: 'timeout', error_code: 'timeout' });
    assert.deepEqual(classifyError(Object.assign(new Error('rate'), { status: 429 })), { status: 'error', error_code: 'http_429' });
    assert.deepEqual(classifyError(Object.assign(new Error('x'), { code: 'bad code with spaces' })), { status: 'error', error_code: 'unknown' });
  });

  // ---------------------------------------------------------------- CSV
  await test('csv: formula injection escaped', () => {
    assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
    assert.equal(csvCell('+1'), "'+1"); assert.equal(csvCell('-2'), "'-2"); assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  });
  await test('csv: quoting, nulls, objects, numbers', () => {
    assert.equal(csvCell('a,b'), '"a,b"'); assert.equal(csvCell('line\nbreak'), '"line\nbreak"'); assert.equal(csvCell(null), '');
    assert.equal(csvCell({ estimated: true }), '"{""estimated"":true}"'); assert.equal(csvCell(-3), "'-3"); assert.equal(csvCell(0.5), '0.5');
  });
  await test('csv: header + rows with CRLF', () => {
    assert.equal(toCsv(['a', 'b'], [{ a: 1, b: 'x' }, { a: 2 }]), 'a,b\r\n1,x\r\n2,\r\n');
  });

  // ---------------------------------------------------------------- ranges / cursor / query
  const now = new Date('2026-12-11T15:30:00Z');
  await test('range keys', () => {
    assert.equal(parseRange('today', now).from.toISOString(), '2026-12-11T00:00:00.000Z');
    assert.equal(parseRange('month', now).from.toISOString(), '2026-12-01T00:00:00.000Z');
    assert.equal(parseRange('7d', now).from.toISOString(), '2026-12-04T15:30:00.000Z');
    assert.equal(parseRange('bogus', now).key, 'month');
  });
  await test('window: required, inclusive date to, max days, order', () => {
    const w = parseWindow('2026-12-01', '2026-12-10', { maxDays: 90, required: true, now });
    assert.ok(w.ok && w.to.toISOString() === '2026-12-11T00:00:00.000Z');
    assert.equal(parseWindow(null, '2026-12-10', { maxDays: 90, required: true, now }).ok, false);
    assert.equal(parseWindow('2026-12-01', null, { maxDays: 90, required: true, now }).ok, false);
    assert.equal(parseWindow('2026-01-01', '2026-12-10', { maxDays: 90, required: true, now }).ok, false);
    assert.equal(parseWindow('2026-12-10', '2026-12-01', { maxDays: 90, now }).ok, false);
    assert.equal(parseWindow('12/01/2026', null, { maxDays: 90, now }).ok, false);
    const d = parseWindow(null, null, { maxDays: 367, defaultDays: 30, now });
    assert.ok(d.ok && d.from.toISOString() === '2026-11-11T15:30:00.000Z');
  });
  await test('cursor roundtrip keeps microseconds; rejects tampering', () => {
    const ts = '2026-12-11T10:00:00.123456+00:00';
    assert.deepEqual(decodeCursor(encodeCursor(ts, 42)), { created_at: ts, id: 42 });
    assert.equal(decodeCursor(Buffer.from('2026-12-11T10:00:00Z,id.gt.0|1').toString('base64url')), null);
    assert.equal(decodeCursor(Buffer.from(`${ts}|1|2`).toString('base64url')), null);
    assert.equal(decodeCursor('not base64!'), null);
  });
  await test('limit and q', () => {
    assert.equal(parseLimit('500'), 100); assert.equal(parseLimit('0'), 50); assert.equal(parseLimit('x'), 50); assert.equal(parseLimit('20'), 20);
    assert.equal(cleanQuery('  50%_off,(x) '), '50 off x'); assert.equal(cleanQuery(''), null);
  });
  await test('logs query validation', () => {
    const ok = parseLogsQuery(new URLSearchParams('level=warn,error&source=run&code=RUN_FAILED&limit=10'));
    assert.ok(ok.ok && ok.value.levels.length === 2 && ok.value.limit === 10);
    assert.equal(parseLogsQuery(new URLSearchParams('level=debug')).ok, false);
    assert.equal(parseLogsQuery(new URLSearchParams('source=evil')).ok, false);
    assert.equal(parseLogsQuery(new URLSearchParams('user=abc')).ok, false);
    assert.equal(parseLogsQuery(new URLSearchParams('code=a,b)')).ok, false);
    assert.equal(parseLogsQuery(new URLSearchParams('cursor=zzz')).ok, false);
  });
  await test('days fill', () => {
    assert.deepEqual(daysBetween(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-04T00:00:00Z')), ['2026-12-01', '2026-12-02', '2026-12-03']);
  });

  // ---------------------------------------------------------------- budget
  await test('budget: margin = avg search cost; blocks before overshooting', () => {
    assert.equal(budgetCheck({ spend: 49.7, budget: 50, avgRunCost: 0.2, kind: 'run' }).blocked, false);
    assert.equal(budgetCheck({ spend: 49.8, budget: 50, avgRunCost: 0.2, kind: 'run' }).blocked, true);
    assert.equal(budgetCheck({ spend: 49.8, budget: 50, avgRunCost: 0.2, kind: 'cv' }).blocked, false);
    assert.equal(budgetCheck({ spend: 50, budget: 50, avgRunCost: 0.2, kind: 'cv' }).blocked, true);
  });
  await test('budget: no data → margin 0.25, empty log never blocks', () => {
    const c = budgetCheck({ spend: 0, budget: 50, avgRunCost: null, kind: 'run' });
    assert.equal(c.margin, DEFAULT_RUN_COST_USD); assert.equal(c.blocked, false); assert.equal(c.percent, 0);
    assert.equal(budgetCheck({ spend: 49.76, budget: 50, avgRunCost: null, kind: 'run' }).blocked, true);
  });
  await test('budget: alert levels', () => {
    assert.equal(alertLevel(49.9), 'none'); assert.equal(alertLevel(50), '50'); assert.equal(alertLevel(85), '80'); assert.equal(alertLevel(130), '100');
  });
  await test('budget: alerts once per month and threshold', () => {
    const m = '2026-12';
    assert.deepEqual(alertsToSend(82, null, m), [50, 80]);
    let st = markAlert(null, m, 50); st = markAlert(st, m, 80);
    assert.deepEqual(alertsToSend(82, st, m), []);
    assert.deepEqual(alertsToSend(100, st, m), [100]);
    st = markAlert(st, m, 80); assert.deepEqual(st.sent, [50, 80]); // idempotent
    assert.deepEqual(alertsToSend(60, st, '2027-01'), [50]); // new month resets
  });
  await test('api errors → log level/source', () => {
    assert.deepEqual(apiErrorLog(503, 'BUDGET_EXCEEDED'), { level: 'warn', source: 'api' });
    assert.deepEqual(apiErrorLog(403, 'FORBIDDEN'), { level: 'warn', source: 'security' });
    assert.deepEqual(apiErrorLog(502, 'RESEARCH_FAILED'), { level: 'error', source: 'api' });
    assert.deepEqual(apiErrorLog(409, 'GOOGLE_REAUTH'), { level: 'warn', source: 'gmail' });
    assert.equal(apiErrorLog(422, 'INVALID_INPUT'), null);
  });

  // ---------------------------------------------------------------- callAI with injected client
  const synth = (webCalls: number) => ({
    status: 'completed', output_text: 'ok',
    usage: { input_tokens: 10_000, output_tokens: 1_000, input_tokens_details: { cached_tokens: 2_000 }, output_tokens_details: { reasoning_tokens: 400 } },
    output: [...Array.from({ length: webCalls }, () => ({ type: 'web_search_call' })), { type: 'message' }],
  });
  const harness = (impl: { create?: () => Promise<any>; parse?: () => Promise<any> }, insertFails = false) => {
    const rows: UsageRow[] = []; let t = Date.parse('2026-12-11T12:00:00Z');
    const call = makeCallAI({
      responses: () => ({ create: impl.create ?? (async () => { throw new Error('no create'); }), parse: impl.parse ?? (async () => { throw new Error('no parse'); }) }),
      prices: async () => [P],
      insert: async row => { if (insertFails) throw new Error('db down'); rows.push(row); },
      now: () => (t += 250),
    });
    return { call, rows };
  };
  const meta = { kind: 'research' as const, userId: '12345678-1234-4abc-8def-123456789abc', runId: '87654321-1234-4abc-8def-123456789abc', label: 'ring1' };
  await test('callAI ok: tokens, cached, reasoning, web calls, cost, duration', async () => {
    const h = harness({ create: async () => synth(3) });
    const r = await h.call(meta, { model: 'gpt-5.4-mini-2026-03-17' });
    assert.equal(r.output_text, 'ok'); await flushObs();
    assert.equal(h.rows.length, 1);
    const row = h.rows[0];
    assert.equal(row.status, 'ok'); assert.equal(row.web_search_calls, 3); assert.equal(row.cached_tokens, 2000); assert.equal(row.reasoning_tokens, 400);
    assert.equal(row.cost_usd, 0.04065); assert.equal(row.duration_ms, 250); assert.equal(row.run_id, meta.runId); assert.equal(row.pass_label, 'ring1');
    assert.equal(row.context, null);
  });
  await test('callAI parse path', async () => {
    const h = harness({ parse: async () => ({ ...synth(0), output_parsed: { a: 1 } }) });
    const r = await h.call({ kind: 'cv_import', userId: null }, { model: 'gpt-5.4-mini' }, { parse: true });
    assert.deepEqual(r.output_parsed, { a: 1 }); await flushObs();
    assert.equal(h.rows[0].kind, 'cv_import'); assert.equal(h.rows[0].web_search_calls, 0);
  });
  await test('callAI failure: rethrows and still records (error, 0 tokens)', async () => {
    const h = harness({ create: async () => { throw Object.assign(new Error('boom'), { status: 500 }); } });
    await assert.rejects(h.call(meta, { model: 'gpt-5.4-mini' }), /boom/); await flushObs();
    assert.equal(h.rows.length, 1); assert.equal(h.rows[0].status, 'error'); assert.equal(h.rows[0].error_code, 'http_500');
    assert.equal(h.rows[0].input_tokens, 0); assert.equal(h.rows[0].cost_usd, 0);
  });
  await test('callAI timeout recorded as timeout', async () => {
    const h = harness({ create: async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); } });
    await assert.rejects(h.call(meta, { model: 'gpt-5.4-mini' })); await flushObs();
    assert.equal(h.rows[0].status, 'timeout');
  });
  await test('callAI incomplete', async () => {
    const h = harness({ parse: async () => ({ ...synth(0), status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }) });
    await h.call(meta, { model: 'gpt-5.4-mini' }, { parse: true }); await flushObs();
    assert.equal(h.rows[0].status, 'incomplete'); assert.equal(h.rows[0].error_code, 'max_output_tokens');
  });
  await test('callAI: failing insert never breaks the call', async () => {
    const origErr = console.error; console.error = () => {};
    try {
      const h = harness({ create: async () => synth(1) }, true);
      const r = await h.call(meta, { model: 'gpt-5.4-mini' });
      assert.equal(r.output_text, 'ok'); await flushObs();
    } finally { console.error = origErr; }
  });

  // ---------------------------------------------------------------- every OpenAI call goes through callAI
  await test('no direct openai().responses outside ai.ts / usage.ts', () => {
    const root = join(__dirname, '..', 'src'); const hits: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) {
      const rel = relative(root, p);
      if (rel === join('lib', 'ai.ts') || rel === join('lib', 'usage.ts')) continue;
      const src = readFileSync(p, 'utf8');
      if (/openai\(\)\s*\.\s*responses|\.responses\s*\.\s*(create|parse)\s*\(/.test(src)) hits.push(rel);
    } } };
    walk(root);
    assert.deepEqual(hits, []);
  });

  console.log(`${passed} passed, ${failed.length} failed`);
  if (failed.length) { for (const f of failed) console.log(' ✗ ' + f); process.exit(1); }
}
main();
