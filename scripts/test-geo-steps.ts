// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-geo-steps.ts
// Geographic escalation: saturation, where the next run starts, area widening and goal neutralisation. Offline.
import assert from 'node:assert/strict';
import { saturation, startStep, shouldEscalate, widen, neutralizeGoal, goalHash, ZONE_TOKEN, type GeoRecord } from '../src/lib/geo-steps';

let passed = 0; const failed: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

test('saturation: 6 of 7 repeated', () => assert.equal(saturation([{ returned: 7, dropped_name: 6, dropped_identity: 0 }]), 0.86));
test('saturation: fresh city and empty', () => { assert.equal(saturation([{ returned: 3, dropped_name: 0, dropped_identity: 0 }]), 0); assert.equal(saturation([]), 0); assert.equal(saturation([undefined]), 0); });
test('saturation: adds up several passes', () => assert.equal(saturation([{ returned: 3, dropped_name: 1, dropped_identity: 0 }, { returned: 3, dropped_name: 2, dropped_identity: 0 }]), 0.5));

const g = 'Meet AI people';
const rec = (step: 0 | 1 | 2, nv: number, sat: number, at = new Date().toISOString(), city = 'Rosario', goal = g): GeoRecord => ({ step, city, goal_hash: goalHash(goal), nv, sat, at });
test('startStep: no history starts close', () => assert.equal(startStep([], 'Rosario', g), 0));
test('startStep: one mildly bad run is not enough', () => assert.equal(startStep([rec(0, 2, 0.6)], 'Rosario', g), 0));
test('startStep: one clearly saturated run is enough', () => assert.equal(startStep([rec(0, 0, 1)], 'Rosario', g), 1));
test('startStep: two bad of the last three exhaust E0', () => assert.equal(startStep([rec(0, 1, 0.9), rec(0, 5, 0.1), rec(0, 2, 0.6)], 'Rosario', g), 1));
test('startStep: E0 and E1 exhausted goes to E2', () => assert.equal(startStep([rec(1, 0, 0.9), rec(1, 1, 0.8), rec(0, 1, 0.9), rec(0, 0, 1)], 'Rosario', g), 2));
test('startStep: good runs keep the close zone', () => assert.equal(startStep([rec(0, 5, 0.1), rec(0, 6, 0), rec(0, 4, 0.2)], 'Rosario', g), 0));
test('startStep: another city or another goal does not count', () => {
  assert.equal(startStep([rec(0, 0, 1, undefined, 'Córdoba'), rec(0, 0, 1, undefined, 'Córdoba')], 'Rosario', g), 0);
  assert.equal(startStep([rec(0, 0, 1, undefined, 'Rosario', 'other'), rec(0, 0, 1, undefined, 'Rosario', 'other')], 'Rosario', g), 0);
});
test('startStep: an old exhausted verdict is retried', () => {
  const old = new Date(Date.now() - 30 * 86400_000).toISOString();
  assert.equal(startStep([rec(0, 0, 1, old), rec(0, 0, 1, old)], 'Rosario', g), 0);
});
test('shouldEscalate', () => { assert.equal(shouldEscalate(0.86, 2, 0), true); assert.equal(shouldEscalate(0.2, 2, 0), false); assert.equal(shouldEscalate(0.9, 5, 0), false); assert.equal(shouldEscalate(0.9, 1, 2), false); });
test('widen keeps previous towns, dedupes, sorts by km, never repeats the centre', () => {
  const a = widen({ name: 'Rosario', label: 'Rosario, Santa Fe, AR', radius_km: 50, nearby: [{ name: 'Funes', admin1: 'Santa Fe', km: 15 }] }, { name: 'Rosario', label: 'Rosario, Santa Fe, AR' }, [{ name: 'Rosario', admin1: null, km: 0 }, { name: 'funes', admin1: null, km: 15 }, { name: 'Rafaela', admin1: 'Santa Fe', km: 230 }, { name: 'Casilda', admin1: 'Santa Fe', km: 50 }], 100);
  assert.deepEqual(a.nearby.map(n => n.name), ['Funes', 'Casilda', 'Rafaela']); assert.equal(a.radius_km, 100);
});
test('neutralizeGoal: city in the goal is replaced', () => {
  const r = neutralizeGoal('Meet AI agent professionals in Rosario and suggest a coffee', 'Rosario');
  assert.equal(r.text, `Meet AI agent professionals in ${ZONE_TOKEN} and suggest a coffee`); assert.deepEqual(r.found, ['Rosario']);
});
test('neutralizeGoal: accents, case and other known places', () => {
  const r = neutralizeGoal('conocer gente de IA en CORDOBA o en Rosário', 'Córdoba', ['Rosario']);
  assert.ok(!/cordoba|rosario/i.test(r.text.replace(ZONE_TOKEN, ''))); assert.equal(r.found.length, 2);
});
test('neutralizeGoal: demonyms and goals without a place are untouched', () => {
  assert.equal(neutralizeGoal('Conocer rosarinos que hagan IA', 'Rosario').text, 'Conocer rosarinos que hagan IA');
  const r = neutralizeGoal('Conocer gente que construya agentes de IA', 'Rosario'); assert.equal(r.text, 'Conocer gente que construya agentes de IA'); assert.equal(r.found.length, 0);
});
test('neutralizeGoal: does not cut words that contain a place', () => assert.equal(neutralizeGoal('Hablar con Limaron', 'Rosario').text, 'Hablar con Limaron'));

if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
console.log(`${passed} geo-steps tests passed`);
