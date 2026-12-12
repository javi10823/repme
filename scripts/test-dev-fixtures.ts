// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-dev-fixtures.ts
// Development mode without OpenAI (REPME_DEV_FIXTURES=1): production guard, recorded answers through the real decide() pipeline,
// and usage rows marked dev_fixture with cost 0. Offline: no OpenAI, no Supabase, no network.
import assert from 'node:assert/strict';
import { devFixturesEnabled } from '../src/lib/dev-fixtures';
import { makeCallAI, type UsageRow } from '../src/lib/usage';
import { flushObs } from '../src/lib/log';
import { BatchSchema, withBody } from '../src/lib/ai';
import { decide, type Source } from '../src/lib/opportunity-score';
import type { Price } from '../src/lib/obs-pure';
import { evaluationFor, fixtureResponses } from './fixtures/ai-responses';

let passed = 0; const failed: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) { try { await fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }
const P: Price = { model: 'gpt-5.4-mini', effective_from: '2026-01-01T00:00:00Z', in_per_1m: 0.75, cached_per_1m: 0.075, out_per_1m: 4.5, web_search_per_1k: 10, confirmed: false };

/** Same catalog rule as run-agent.ts buildCatalog: https sources of web_search_call, ids s1.. in order. */
function catalogOf(resp: any): Source[] {
  const out: Source[] = [];
  for (const item of resp.output ?? []) if (item.type === 'web_search_call') for (const s of item.action?.sources ?? []) if (!out.some(x => x.url === s.url)) out.push({ id: `s${out.length + 1}`, url: s.url, title: s.title });
  return out;
}
async function pass(label: string, input: string) {
  const research: any = await fixtureResponses({ kind: 'research', label }).create({ model: 'm', input });
  const catalog = catalogOf(research);
  const evalInput = `<user_profile_data>\n{"city":"Rosario"}\n</user_profile_data>\n<source_catalog>\n${JSON.stringify(catalog.map(s => ({ id: s.id, title: s.title, url: s.url })))}\n</source_catalog>\n<research untrusted="true">\n${research.output_text}\n</research>\n`;
  const parsed: any = await fixtureResponses({ kind: 'evaluation', label }).parse({ model: 'm', input: evalInput });
  const batch = BatchSchema.parse(parsed.output_parsed);
  const scored = decide(batch.candidates.map(withBody), new Map(catalog.map(s => [s.id, s])), new Set(), 2, null, { researchText: research.output_text });
  return { research, catalog, batch, scored };
}

async function main() {
  // ---------- guard ----------
  await test('guard: on only with REPME_DEV_FIXTURES=1 outside production', () => {
    assert.equal(devFixturesEnabled({}), false);
    assert.equal(devFixturesEnabled({ REPME_DEV_FIXTURES: '0', NODE_ENV: 'production' }), false);
    assert.equal(devFixturesEnabled({ REPME_DEV_FIXTURES: '1', NODE_ENV: 'development' }), true);
    assert.equal(devFixturesEnabled({ REPME_DEV_FIXTURES: 'true', NODE_ENV: 'development' }), false); // only the explicit "1"
  });
  await test('guard: set in production → throws a clear error (NODE_ENV or VERCEL_ENV)', () => {
    assert.throws(() => devFixturesEnabled({ REPME_DEV_FIXTURES: '1', NODE_ENV: 'production' }), /development-only.*refused in production/);
    assert.throws(() => devFixturesEnabled({ REPME_DEV_FIXTURES: '1', NODE_ENV: 'development', VERCEL_ENV: 'production' }), /refused in production/);
    assert.throws(() => devFixturesEnabled({ REPME_DEV_FIXTURES: 'yes', VERCEL_ENV: 'production' }), /refused in production/);
  });

  // ---------- recorded answers through the real pipeline ----------
  await test('ring1 fixture: schema-valid, fictional, verified by decide() (email literal in research → selected, direct)', async () => {
    const { batch, scored, catalog } = await pass('ring1', 'Ciudad objetivo: Rosario. Objetivo: x');
    assert.equal(batch.candidates.length, 2);
    for (const c of batch.candidates) assert.match(c.full_name, /Fictici[ao] \(dev \d+\)/);
    for (const s of catalog) assert.match(new URL(s.url!).hostname, /\.example$/);
    const ana = scored.find(s => s.c.full_name.startsWith('Ana'))!;
    assert.equal(ana.decision, 'selected'); assert.equal(ana.direct, true); assert.equal(ana.channels[0].kind, 'email');
    assert.match(ana.channels[0].value, /\.example$/);
  });
  await test('fixture emails still go through verification: an email missing from the research is dropped', async () => {
    const { research, catalog, batch } = await pass('ring1', 'Ciudad objetivo: Rosario.');
    const text = String(research.output_text).replace(/ana@[^\s"]+/g, 'x');
    const s = decide(batch.candidates.map(withBody), new Map(catalog.map(c => [c.id, c])), new Set(), 2, null, { researchText: text });
    assert.equal(s.find(x => x.c.full_name.startsWith('Ana'))!.channels.some(ch => ch.kind === 'email'), false);
  });
  await test('owner rule: no email/WhatsApp and no draft yet does NOT block a person with a public profile (ranked last); with no way to reach them at all → rejected', async () => {
    const { research, catalog, batch } = await pass('ring1', 'Ciudad objetivo: Rosario.');
    const text = String(research.output_text).replace(/ana@[^\s"]+/g, 'x');
    const mk = (over: Record<string, unknown>) => batch.candidates.filter(c => c.full_name.startsWith('Ana')).map(c => withBody({ ...c, greeting: null, paragraphs: [], ...over } as never));
    const cat = new Map(catalog.map(c => [c.id, c]));
    const withProfile = decide(mk({ contact_channels: [], recommended_channel: null }), cat, new Set(), 2, null, { researchText: text })[0];
    assert.notEqual(withProfile.decision, 'pending_contact');
    if (withProfile.gates.every(g => g.key === 'direct_channel' || g.passed)) { assert.ok(withProfile.channels.length > 0); assert.ok(['selected', 'reserve'].includes(withProfile.decision)); }
    const nowhere = decide(mk({ contact_channels: [], recommended_channel: null, profile_source_id: null }), cat, new Set(), 2, null, { researchText: text })[0];
    assert.notEqual(nowhere.decision, 'pending_contact'); assert.equal(nowhere.channels.length, 0);
    assert.ok(nowhere.decision === 'rejected');
  });
  await test('excluded names → next suffix (every dev search brings new fictional people)', async () => {
    const { batch } = await pass('ring1', 'Exclusiones: no incluyas a estas personas ya evaluadas: Ana Ficticia (dev 1), Bruno Ficticio (dev 1).');
    assert.ok(batch.candidates.every(c => c.full_name.endsWith('(dev 2)')));
  });
  await test('ring2 / ring3 / enrich fixtures are valid', async () => {
    assert.equal((await pass('ring2', '')).batch.candidates.length, 1);
    assert.equal((await pass('ring3', '')).batch.candidates.length, 1);
    const e = await pass('ring1+enrich', '');
    assert.equal(e.batch.candidates.length, 0); assert.ok(e.catalog.length >= 1); // run-agent needs at least one source
  });
  await test('adapt and cv_import fixtures; unknown kind fails loudly', async () => {
    const d: any = await fixtureResponses({ kind: 'adapt' }).parse({ model: 'm' });
    assert.match(d.output_parsed.paragraphs[0], /ficticio/);
    const cv: any = await fixtureResponses({ kind: 'cv_import' }).parse({ model: 'm' });
    assert.match(cv.output_parsed.display_name, /Ficticia/);
    await assert.rejects(fixtureResponses({ kind: 'other' }).parse({}), /no recorded/);
    assert.equal(evaluationFor('').candidates.length, 0);
  });

  // ---------- usage rows ----------
  await test('callAI in fixture mode: row marked dev_fixture, 0 tokens, 0 web calls, cost 0', async () => {
    const rows: UsageRow[] = [];
    const call = makeCallAI({ responses: m => fixtureResponses(m), fixture: true, prices: async () => [P], insert: async r => { rows.push(r); } });
    const r = await call({ kind: 'research', userId: null, label: 'ring1' }, { model: 'gpt-5.4-mini', input: 'Ciudad objetivo: Rosario.' });
    assert.ok((r.output ?? []).some((o: any) => o.type === 'web_search_call'));
    await flushObs();
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].context, { dev_fixture: true });
    assert.equal(rows[0].cost_usd, 0); assert.equal(rows[0].web_search_calls, 0); assert.equal(rows[0].input_tokens, 0); assert.equal(rows[0].status, 'ok');
  });
  await test('callAI without fixture: real accounting unchanged (context null, cost from prices)', async () => {
    const rows: UsageRow[] = [];
    const call = makeCallAI({ responses: m => fixtureResponses(m), prices: async () => [P], insert: async r => { rows.push(r); } });
    await call({ kind: 'research', userId: null, label: 'ring1' }, { model: 'gpt-5.4-mini', input: '' });
    await flushObs();
    assert.equal(rows[0].context, null); assert.equal(rows[0].web_search_calls, 1); assert.equal(rows[0].cost_usd, 0.01);
  });

  console.log(`${passed} passed, ${failed.length} failed`);
  if (failed.length) { for (const f of failed) console.log(' ✗ ' + f); process.exit(1); }
}
main();
