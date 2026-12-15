import assert from 'node:assert/strict';
import { antiguedad, companyCuitsIn, fechaContrato, isValidCuit, matchEmpresa, nombreNorm, provinciaDe, type EmpresaAR } from '../src/lib/empresas/ar';
import { normActivity, rubrosOfActivity, rubrosOfWord, rubrosOfWords } from '../src/lib/empresas/rubros';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };

test('CUIT check digit', () => {
  assert.ok(isValidCuit('30-50000012-7')); assert.ok(!isValidCuit('30-50000012-8')); assert.ok(!isValidCuit('12345678901'));
});
test('company CUITs in a footer, any format; personal CUITs (20/27) ignored', () => {
  const t = 'Razón social X S.A. · CUIT 30-50000012-7 · otro 30.500.000.12-8 · personal 20-12345678-6';
  assert.deepEqual(companyCuitsIn(t), ['30500000127']);
  assert.deepEqual(companyCuitsIn('CUIT: 30500000127'), ['30500000127']);
});
test('legal name normalization', () => {
  assert.equal(nombreNorm('TUBOS TRANS ELECTRIC S.A.'), 'tubos trans electric');
  assert.equal(nombreNorm('Tubos Trans Electric'), 'tubos trans electric');
  assert.equal(nombreNorm('PALMERO S. R. L.'), 'palmero');
  assert.equal(nombreNorm('BASANIL S A I Y C'), nombreNorm('Basanil SAIC'));
  assert.equal(nombreNorm('TUBHIER SOCIEDAD ANONIMA S. A.'), 'tubhier');
});
test('filler contract dates are no data', () => {
  assert.equal(fechaContrato('1901-01-01-00:00'), null); assert.equal(fechaContrato('1968-10-01-00:00'), '1968-10-01');
  assert.equal(antiguedad('1968-10-01', new Date('2026-12-15T00:00:00Z')), 58); assert.equal(antiguedad(null), null);
});
test('province from free text', () => {
  assert.equal(provinciaDe('Rosario, Santa Fe'), 'SANTA FE'); assert.equal(provinciaDe('CABA'), 'CIUDAD AUTONOMA BUENOS AIRES'); assert.equal(provinciaDe('Córdoba'), 'CORDOBA');
});
test('match: CUIT first; name only if unique (province breaks ties); otherwise ambiguous or no data', () => {
  const a: EmpresaAR = { cuit: '30500000127', razon: 'RAFA S A', nombre: 'rafa', tipo: 'SA', fundada: '1990-01-02', provincia: 'SANTA FE', localidad: null, actividades: ['271010'] };
  const b: EmpresaAR = { ...a, cuit: '30500001042', provincia: 'TUCUMAN' };
  const ix = { byCuit: new Map([[a.cuit, a], [b.cuit, b]]), byNombre: new Map([['rafa', [a, b]]]) };
  assert.equal(matchEmpresa(ix, { cuits: ['30500001042'], nombre: 'Rafa' }).via, 'cuit');
  assert.equal(matchEmpresa(ix, { nombre: 'RAFA SA' }).via, 'ambiguo');
  const m = matchEmpresa(ix, { nombre: 'RAFA SA', provincia: 'Rosario' }); assert.equal(m.via, 'nombre'); assert.equal(m.via === 'nombre' && m.empresa.cuit, a.cuit);
  assert.equal(matchEmpresa(ix, { nombre: 'Otra' }).via, 'sin_dato');
});
test('official activity → industries; owner words → industries', () => {
  assert.equal(normActivity('11112'), '011112'); assert.deepEqual(rubrosOfActivity('271010'), ['industria']);
  assert.deepEqual(rubrosOfActivity('107121'), ['industria', 'alimentos']); assert.deepEqual(rubrosOfActivity('492280'), ['logistica']);
  assert.deepEqual(rubrosOfWord('Fabricación'), ['industria']); assert.deepEqual(rubrosOfWord('organismos públicos'), ['publico']);
  assert.deepEqual(rubrosOfWord('servicios'), ['servicios_profesionales', 'servicios_empresas']);
  assert.deepEqual(rubrosOfWords(['industria', 'logística', 'xyz']), ['industria', 'logistica']);
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
