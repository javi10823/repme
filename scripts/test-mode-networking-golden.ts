// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-mode-networking-golden.ts
// Reference ("golden") test of the Networking mode (docs/PLAN-LEADS.md, stage E1): the prompts it builds and what decide()/rank() do with recorded, fictional AI answers must stay IDENTICAL while the mode
// registry is introduced. The snapshot keeps the readable text AND a sha256 per prompt, so a failure says what changed. An intentional change is accepted only by regenerating it on purpose:
//   UPDATE_GOLDEN=1 NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-mode-networking-golden.ts   (then review the diff of scripts/fixtures/golden/networking.json and say why in docs/MOTOR-LOG.md)
// Offline: no OpenAI, no Supabase, no network. Fictional data only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { BatchSchema, withBody } from '../src/lib/ai';
import { decide, rank, type Source } from '../src/lib/opportunity-score';
import { messageStylePrompt, researchPrompt, researchPromptWide, evalPromptFor, type Area } from '../src/lib/prompts';
import { evaluationFor, fixtureResponses } from './fixtures/ai-responses';
import { parsePrefs } from '../src/lib/complement';

void evaluationFor;
const FILE = 'scripts/fixtures/golden/networking.json';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const AREA: Area = { name: 'Ciudad Ejemplo', label: 'Ciudad Ejemplo, Provincia, AR', radius_km: 50, nearby: [{ name: 'Villa Uno', admin1: 'Provincia', km: 12 }, { name: 'Villa Dos', admin1: 'Provincia', km: 30 }] };
const BOTH = parsePrefs({ mode: 'both', topics: ['process_automation'] });

/** Every prompt Networking builds, by a stable name: readable text + hash. */
function prompts(): Record<string, { sha256: string; text: string }> {
  const out: Record<string, string> = {};
  for (const lang of ['es', 'en'] as const) {
    for (const ring of [1, 2, 3] as const) { out[`research.ring${ring}.${lang}`] = researchPrompt(ring, null, lang); out[`research.ring${ring}.area.${lang}`] = researchPrompt(ring, AREA, lang); out[`research.ring${ring}.complementary.${lang}`] = researchPrompt(ring, null, lang, BOTH); }
    out[`research.wide.${lang}`] = researchPromptWide(null, lang); out[`research.wide.area.${lang}`] = researchPromptWide(AREA, lang);
    out[`eval.${lang}`] = evalPromptFor(null, lang); out[`eval.area.${lang}`] = evalPromptFor(AREA, lang); out[`eval.complementary.${lang}`] = evalPromptFor(null, lang, undefined, BOTH);
  }
  out['eval.style.en-en'] = evalPromptFor(null, 'es', { lang: 'en', treatment: 'en' });
  for (const [lang, t] of [['es', 'vos'], ['es', 'tu'], ['en', 'en']] as const) out[`style.${lang}-${t}`] = messageStylePrompt(lang, t);
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { sha256: sha(v), text: v }]));
}

function catalogOf(resp: any): Source[] {
  const out: Source[] = [];
  for (const item of resp.output ?? []) if (item.type === 'web_search_call') for (const s of item.action?.sources ?? []) if (!out.some(x => x.url === s.url)) out.push({ id: `s${out.length + 1}`, url: s.url, title: s.title });
  return out;
}

/** Recorded (fictional) research + evaluation per ring through the real decide()/rank(): the decisions that matter, in a stable order. */
async function decisions() {
  const out: Record<string, unknown> = {};
  for (const label of ['ring1', 'ring2', 'ring3']) {
    const research: any = await fixtureResponses({ kind: 'research', label }).create({ model: 'm', input: 'Ciudad objetivo: Ciudad Ejemplo.' });
    const catalog = catalogOf(research);
    const evalInput = `<user_profile_data>\n{"city":"Ciudad Ejemplo"}\n</user_profile_data>\n<source_catalog>\n${JSON.stringify(catalog.map(s => ({ id: s.id, title: s.title, url: s.url })))}\n</source_catalog>\n<research untrusted="true">\n${research.output_text}\n</research>`;
    const parsed: any = await fixtureResponses({ kind: 'evaluation', label }).parse({ model: 'm', input: evalInput });
    const batch = BatchSchema.parse(parsed.output_parsed);
    for (const batchSize of [1, 2, 5]) {
      const scored = decide(batch.candidates.map(withBody), new Map(catalog.map(s => [s.id, s])), new Set(), batchSize, null, { researchText: research.output_text });
      rank(scored, batchSize);
      out[`${label}.batch${batchSize}`] = scored.map(s => ({
        name: s.c.full_name, decision: s.decision, reason_code: s.reason_code ?? null, direct: !!s.direct, manual: !!s.manual, near_miss: !!s.near_miss, base: s.base,
        gates: s.gates.map(g => `${g.key}:${g.passed ? 1 : 0}`), channels: s.channels.map((c: any) => `${c.kind}:${c.confidence ?? ''}`),
      }));
    }
  }
  return out;
}

async function main() {
  const snap = { note: 'Networking reference snapshot (docs/PLAN-LEADS.md, E1). Regenerate only on purpose: UPDATE_GOLDEN=1.', prompts: prompts(), decisions: await decisions() };
  const text = JSON.stringify(snap, null, 2) + '\n';
  if (process.env.UPDATE_GOLDEN === '1' || !existsSync(FILE)) { mkdirSync(dirname(FILE), { recursive: true }); writeFileSync(FILE, text); console.log(`golden written: ${FILE} (${Object.keys(snap.prompts).length} prompts, ${Object.keys(snap.decisions).length} decision sets)`); return; }
  const ref = JSON.parse(readFileSync(FILE, 'utf8'));
  const changed: string[] = [];
  for (const k of new Set([...Object.keys(ref.prompts), ...Object.keys(snap.prompts)])) if (ref.prompts[k]?.sha256 !== (snap.prompts as any)[k]?.sha256) changed.push(`prompt ${k}`);
  for (const k of new Set([...Object.keys(ref.decisions), ...Object.keys(snap.decisions)])) if (JSON.stringify(ref.decisions[k]) !== JSON.stringify((snap.decisions as any)[k])) changed.push(`decisions ${k}`);
  assert.deepEqual(changed, [], `Networking changed against the reference: ${changed.join(', ')}. If intentional: UPDATE_GOLDEN=1 and explain in docs/MOTOR-LOG.md`);
  assert.ok(Object.keys(ref.prompts).length >= 30 && Object.keys(ref.decisions).length === 9, 'the snapshot is not empty');
  console.log('test-mode-networking-golden ok');
}
main().catch(e => { console.error(e.message); process.exit(1); });
