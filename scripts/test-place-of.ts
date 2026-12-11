// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-place-of.ts
// placeOf: which listed town a candidate belongs to. Distances always come from OUR list. Fictional data.
import assert from 'node:assert/strict';
import { placeOf } from '../src/lib/opportunity-score';

const area = { name: 'Rosario', label: 'Rosario, Santa Fe, AR', radius_km: 100, nearby: [{ name: 'San Lorenzo', admin1: 'Santa Fe', km: 20 }, { name: 'Lorenzo', admin1: null, km: 90 }, { name: 'Funes', admin1: 'Santa Fe', km: 15 }] };
const c = (place: string | null) => ({ place } as never);
let passed = 0;
const t = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.error('FAIL', n, (e as Error).message); process.exit(1); } };
t('null place is the main city', () => assert.deepEqual(placeOf(c(null), area), { kind: 'city' }));
t('exact town', () => assert.deepEqual(placeOf(c('Funes'), area), { kind: 'near', name: 'Funes', km: 15 }));
t('town plus province still matches the town', () => assert.deepEqual(placeOf(c('San Lorenzo, Santa Fe'), area), { kind: 'near', name: 'San Lorenzo', km: 20 }));
t('longest listed town wins', () => assert.equal((placeOf(c('San Lorenzo, Argentina'), area) as { name: string }).name, 'San Lorenzo'));
t('main city plus province is the city', () => assert.deepEqual(placeOf(c('Rosario, Santa Fe'), area), { kind: 'city' }));
t('province zone: "Rosario, Santa Fe, Argentina" is still the main city even though Santa Fe is a listed town', () => {
  const a2 = { ...area, nearby: [...area.nearby, { name: 'Santa Fe', admin1: 'Santa Fe', km: 160 }] };
  assert.deepEqual(placeOf(c('Rosario, Santa Fe, Argentina'), a2), { kind: 'city' });
  assert.deepEqual(placeOf(c('Santa Fe'), a2), { kind: 'near', name: 'Santa Fe', km: 160 });
});
t('main city and a town together is not accepted', () => assert.equal(placeOf(c('Rosario y Funes'), area).kind, 'unmatched'));
t('unknown town stays unmatched', () => assert.equal(placeOf(c('Pergamino'), area).kind, 'unmatched'));
console.log(`OK ${passed} placeOf tests`);
