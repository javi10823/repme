import assert from 'node:assert/strict';
import { baseScore, isFlatDims, rank, timingFromDates, type Scored } from '../src/lib/opportunity-score';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };
const today = new Date('2026-12-16T12:00:00Z');
const cat = new Map([['s1', { id: 's1' }]]);
const ev = (date: string | null, kind = 'professional_hook', source_id = 's1') => ({ source_id, date, kind });

test('fecha reciente → 100; vieja → 50; sin fecha válida → 60', () => {
  assert.equal(timingFromDates([ev('2026-09')], cat, today).value, 100);
  assert.equal(timingFromDates([ev('2025-12-20')], cat, today).value, 100); // just inside 12 months
  assert.equal(timingFromDates([ev('2024-05-01')], cat, today).value, 50);
  assert.equal(timingFromDates([ev('2025')], cat, today).value, 50); // a bare year counts from January 1st
  assert.equal(timingFromDates([], cat, today).value, 60);
});
test('no cuentan: fecha de la corrida, texto libre, fuente fuera del catálogo, evidencia de identidad o de ubicación', () => {
  assert.equal(timingFromDates([ev('2026-12-16')], cat, today).value, 60);
  assert.equal(timingFromDates([ev('marzo de 2026')], cat, today).value, 60);
  assert.equal(timingFromDates([ev('2026-09', 'professional_hook', 'zz')], cat, today).value, 60);
  assert.equal(timingFromDates([ev('2026-09', 'identity')], cat, today).value, 60);
  assert.equal(timingFromDates([ev('2026-09', 'location')], cat, today).value, 60);
});
test('gana la fecha más reciente y un evento futuro dentro del año cuenta como reciente', () => {
  assert.equal(timingFromDates([ev('2020'), ev('2026-10')], cat, today).value, 100);
  assert.equal(timingFromDates([ev('2027-03')], cat, today).value, 100);
  assert.equal(timingFromDates([ev('2029-01-01')], cat, today).value, 50);
});
test('«sin fecha» (60) y «fecha vieja» (50) son distintos y el puntaje base los refleja', () => {
  const d = (t: number) => ({ goal: { value: 80 }, mutual: { value: 80 }, evidence: { value: 80 }, timing: { value: t }, feasibility: { value: 80 } });
  assert.ok(baseScore(d(100)) > baseScore(d(60)) && baseScore(d(60)) > baseScore(d(50)));
});
test('isFlatDims reconoce solo la combinación por defecto exacta', () => {
  const d = (g: number, m: number, e: number, t: number, f: number) => ({ goal: { value: g }, mutual: { value: m }, evidence: { value: e }, timing: { value: t }, feasibility: { value: f } });
  assert.equal(isFlatDims(d(75, 75, 75, 50, 75)), true);
  assert.equal(isFlatDims(d(75, 75, 75, 60, 75)), false);
  assert.equal(isFlatDims(d(80, 75, 75, 50, 75)), false);
});
test('rank: dentro de la misma banda de 5 puntos y el mismo círculo, los puntajes por defecto pierden, pero nunca se rechazan', () => {
  const mk = (key: string, base: number, flat: boolean): Scored => ({ c: { dimensions: { goal: { value: 80 }, evidence: { value: 70 } }, strategy: {} } as never, key, gates: [], channels: [{ kind: 'email', value: `${key}@x.com`, confidence: 'high' } as never], base, flat, decision: 'reserve' } as unknown as Scored);
  const list = [mk('a-flat', 73, true), mk('b-real', 71, false)];
  rank(list, 1);
  assert.equal(list.find(s => s.key === 'b-real')!.decision, 'selected');
  assert.equal(list.find(s => s.key === 'a-flat')!.decision, 'reserve'); // kept, not rejected
  const apart = [mk('a-flat', 80, true), mk('b-real', 70, false)]; // different bands: the score still decides
  rank(apart, 1);
  assert.equal(apart.find(s => s.key === 'a-flat')!.decision, 'selected');
});

if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
console.log(`OK ${passed} recency tests`);
