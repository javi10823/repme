import assert from 'node:assert/strict';
import { mergeProfiles } from '../src/lib/persona/merge';
import { ProfileSchema } from '../src/lib/persona/schema';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };
const c = (valor: string, tipo: 'dato' | 'dueño' | 'inferencia') => ({ valor, tipo, fuente_ids: [], cita: null, confianza: 'media' as const });

test('owner claims and quoted facts survive a re-analysis; new ones are added; old inferences are not carried over', () => {
  const base = ProfileSchema.parse({ empresa: { etapa: c('consolidada', 'dueño'), rubro: c('Fabricación', 'dato') }, decisor: {}, por_que_compro: [c('Se fue el programador', 'dueño'), c('Algo inferido', 'inferencia')], dolores: [c('Sistema propio', 'dueño')] });
  const fresh = ProfileSchema.parse({ empresa: { etapa: c('crecimiento', 'inferencia') }, decisor: { firma: c('CEO', 'dueño') }, dolores: [c('sistema  propio', 'dueño'), c('Escala', 'dueño')] });
  const m = mergeProfiles(base, fresh);
  assert.equal(m.empresa.etapa?.valor, 'consolidada');            // owner's beats a new inference
  assert.equal(m.empresa.rubro?.tipo, 'dato');                    // a re-analysis without a site cannot disprove a quoted fact
  assert.equal(m.decisor.firma?.valor, 'CEO');
  assert.deepEqual(m.por_que_compro.map(x => x.valor), ['Se fue el programador']);
  assert.deepEqual(m.dolores.map(x => x.valor), ['sistema  propio', 'Escala']);   // no duplicate by text
});
test('a new owner or data claim wins over the old one', () => {
  const base = ProfileSchema.parse({ empresa: { etapa: c('consolidada', 'dueño') }, decisor: {} });
  const fresh = ProfileSchema.parse({ empresa: { etapa: c('crecimiento', 'dueño') }, decisor: {} });
  assert.equal(mergeProfiles(base, fresh).empresa.etapa?.valor, 'crecimiento');
});
test('the company name is kept', () => {
  const base = ProfileSchema.parse({ empresa: { nombre: c('Acme · Rosario', 'dueño') }, decisor: {} });
  assert.equal(mergeProfiles(base, ProfileSchema.parse({ empresa: {}, decisor: {} })).empresa.nombre?.valor, 'Acme · Rosario');
});

test('the cap of 12 keeps the owner\'s claims before new guesses', () => {
  const base = ProfileSchema.parse({ empresa: {}, decisor: {}, dolores: [c('Dolor del dueño 1', 'dueño'), c('Dolor del dueño 2', 'dueño'), c('Dolor del dueño 3', 'dueño')] });
  const fresh = ProfileSchema.parse({ empresa: {}, decisor: {}, dolores: Array.from({ length: 12 }, (_, i) => c(`Suposición ${i}`, 'inferencia')) });
  const m = mergeProfiles(base, fresh);
  assert.equal(m.dolores.length, 12);
  assert.equal(m.dolores.filter(x => x.tipo === 'dueño').length, 3);
});
test('a new inference with the same text does not overwrite what the owner wrote', () => {
  const base = ProfileSchema.parse({ empresa: {}, decisor: {}, objeciones: [c('Le preocupaba el costo', 'dueño')] });
  const fresh = ProfileSchema.parse({ empresa: {}, decisor: {}, objeciones: [c('le preocupaba el costo', 'inferencia')] });
  assert.deepEqual(mergeProfiles(base, fresh).objeciones.map(x => x.tipo), ['dueño']);
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
