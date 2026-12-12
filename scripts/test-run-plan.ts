// Run: npx tsx scripts/test-run-plan.ts
// Cost levers of docs/PLAN-COSTOS.md: web calls per ring (P1), search context only for wave 1 (P2), skip the wave-2 enrichment
// for people the page reader already read (P3), and the research prompt without the extra contact-page search. Offline.
import assert from 'node:assert/strict';
import { WEB_CALLS, enrichUrls, maxWebCallsFor, searchContextFor, webSearchTool, type EnrichView } from '../src/lib/run-plan';
import { RESEARCH_PROMPT, researchPrompt } from '../src/lib/prompts';

let passed = 0; const failed: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

test('P1: web calls per pass are 4 / 3 / 3, enrichment 3; never above the old fixed 5', () => {
  assert.equal(maxWebCallsFor(1, false), 4);
  assert.equal(maxWebCallsFor(2, false), 2);
  assert.equal(maxWebCallsFor(3, false), 2);
  assert.equal(maxWebCallsFor(1, true), 3);
  for (const v of Object.values(WEB_CALLS)) { assert.ok(v >= 2 && v < 5); }
});

test('P2: low search context only for wave-1 discovery (ring 1/2), not for wave 2 nor provided profiles', () => {
  assert.equal(searchContextFor(1, false, false), 'low');
  assert.equal(searchContextFor(2, false, false), 'low');
  assert.equal(searchContextFor(3, false, false), null);
  assert.equal(searchContextFor(1, true, true), null);
  assert.equal(searchContextFor(1, false, true), null);
  assert.deepEqual(webSearchTool(1, false, false), { type: 'web_search', search_context_size: 'low' });
  assert.deepEqual(webSearchTool(3, false, false), { type: 'web_search' });
});

const v = (o: Partial<EnrichView> = {}): EnrichView => ({ decision: 'pending_contact', direct: false, pagesOk: false, identityPassed: true, profileUrl: 'https://a.example/', ...o });
test('P3: enrichment keeps close matches without channel whose pages were not read', () => {
  assert.deepEqual(enrichUrls([v()]), ['https://a.example/']);
  assert.deepEqual(enrichUrls([v({ decision: 'reserve' })]), ['https://a.example/']);
  assert.deepEqual(enrichUrls([v({ decision: 'selected' })]), ['https://a.example/']);
});
test('P3: page reader already read the person → no enrichment (pass not launched when nobody is left)', () => {
  assert.deepEqual(enrichUrls([v({ pagesOk: true })]), []);
  assert.deepEqual(enrichUrls([v({ pagesOk: true, profileUrl: 'https://a.example/' }), v({ profileUrl: 'https://b.example/' })]), ['https://b.example/']);
});
test('P3: same exclusions as before (rejected, direct channel, identity not verified, no profile URL), dedupe and cap', () => {
  assert.deepEqual(enrichUrls([v({ decision: 'rejected' }), v({ decision: 'reserve', direct: true }), v({ identityPassed: false }), v({ profileUrl: null })]), []);
  const many = ['a', 'b', 'c', 'd'].map(h => v({ profileUrl: `https://${h}.example/` }));
  assert.equal(enrichUrls([...many, v()], 3).length, 3);
  assert.deepEqual(enrichUrls([v(), v()]), ['https://a.example/']);
});

test('prompt: no extra search for the contact page; asks for the own/organization site URL instead', () => {
  assert.doesNotMatch(RESEARCH_PROMPT, /búsqueda más/);
  assert.match(RESEARCH_PROMPT, /no gastes otra búsqueda/);
  assert.match(RESEARCH_PROMPT, /sitio personal o de su organización/);
  // verification rules untouched
  assert.match(RESEARCH_PROMPT, /Nunca deduzcas un email por patrón/);
  assert.match(researchPrompt(2), /CÍRCULO 2/);
});

console.log(`${passed} passed, ${failed.length} failed`);
if (failed.length) { for (const f of failed) console.log(' ✗ ' + f); process.exit(1); }
