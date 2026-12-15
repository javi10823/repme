import assert from 'node:assert/strict';
import { eventosDelPerfil, nucleoDelPerfil, parseFecha, resumenDelPerfil } from '../src/lib/persona/nucleo';
import { ProfileSchema, PuertasSchema, emptyProfile } from '../src/lib/persona/schema';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };
const HOY = new Date('2026-12-15T00:00:00Z');
const c = (valor: string, tipo: 'dato' | 'dueño' | 'inferencia' = 'dato') => ({ valor, tipo, fuente_ids: ['s2'], cita: null, confianza: 'alta' as const });

test('dates written in Spanish and ISO', () => {
  assert.deepEqual(parseFecha('Abrió planta el 2026-03-14'), { fecha: '2026-03-14', precision: 'dia' });
  assert.deepEqual(parseFecha('el 14/03/2026'), { fecha: '2026-03-14', precision: 'dia' });
  assert.deepEqual(parseFecha('Nueva sucursal en marzo de 2026'), { fecha: '2026-03-15', precision: 'mes' });
  assert.deepEqual(parseFecha('setiembre 2025'), { fecha: '2025-09-15', precision: 'mes' });
  assert.deepEqual(parseFecha('desde 2024'), { fecha: '2024-07-01', precision: 'año' });
  assert.equal(parseFecha('sin fecha'), null); assert.equal(parseFecha('13/45/2026'), null);
});
test('events: windows (90 days jobs, 12 months the rest), undated never recent, newest first', () => {
  const p = ProfileSchema.parse({ empresa: { eventos: [c('Nueva planta en marzo de 2026'), c('Premio sin fecha'), c('Adquisición en 2024')], busquedas: [c('Aviso de analista de sistemas 2026-11-20'), c('Aviso de programador 2026-05-02')] }, decisor: {}, senales: [c('Lanzó portal de clientes en octubre de 2026', 'inferencia')] });
  const ev = eventosDelPerfil(p, HOY);
  const by = (t: string) => ev.find(e => e.texto.startsWith(t))!;
  assert.equal(by('Nueva planta').vigente, true); assert.equal(by('Premio').vigente, false); assert.equal(by('Premio').fecha, null);
  assert.equal(by('Adquisición').vigente, false);
  assert.equal(by('Aviso de analista').vigente, true); assert.equal(by('Aviso de programador').vigente, false);
  assert.equal(by('Lanzó').nivel, 'inferencia'); assert.equal(ev[0].texto.startsWith('Aviso de analista'), true); assert.equal(ev[ev.length - 1].fecha, null);
});
test('core: 7 fields, filled from gates or from the profile; empty persona has none', () => {
  const vacio = nucleoDelPerfil(emptyProfile(), PuertasSchema.parse({}), HOY);
  assert.equal(vacio.length, 7); assert.equal(vacio.filter(x => x.ok).length, 0);
  const p = ProfileSchema.parse({ empresa: { rubro: c('Fabricación'), etapa: c('consolidada', 'dueño'), eventos: [c('Nueva planta en marzo de 2026')] }, decisor: { firma: c('Gerente general', 'dueño') } });
  const n = nucleoDelPerfil(p, PuertasSchema.parse({ paises: ['AR'], empleados: { min: 100, max: 1000 } }), HOY);
  assert.deepEqual(n.filter(x => x.ok).map(x => x.key), ['pais', 'rubro', 'empleados', 'etapa', 'decisor', 'eventos']);
  assert.equal(n.find(x => x.key === 'avisos_empleo')!.ok, false);
});
test('summary: only confirmed claims, inference never written as fact', () => {
  const p = ProfileSchema.parse({ empresa: { rubro: c('Fabricación de juegos infantiles'), pais: c('Argentina'), tamano: c('201-1000'), etapa: c('consolidada', 'dueño'), modelo: c('venta a municipios', 'inferencia') }, decisor: { firma: c('Gerente general', 'dueño') } });
  const r = resumenDelPerfil(p);
  assert.equal(r.empresa, 'Fabricación de juegos infantiles, en Argentina, con 201-1000 personas, etapa consolidada.');
  assert.equal(r.decisor, 'Firma: Gerente general.');
  assert.deepEqual(resumenDelPerfil(emptyProfile()), { empresa: null, decisor: null });
});

test('the core counts only confirmed claims; an inference leaves the field open', () => {
  const c = (valor: string, tipo: 'dato' | 'dueño' | 'inferencia') => ({ valor, tipo, fuente_ids: [], cita: null, confianza: 'media' as const });
  const p = ProfileSchema.parse({ empresa: { rubro: c('Tanques', 'inferencia'), pais: c('AR', 'dueño') }, decisor: { firma: c('CEO', 'inferencia') } });
  const n = Object.fromEntries(nucleoDelPerfil(p, { empleados: null, antiguedad_min: null, paises: [], etapas: [], dueno_al_frente: null, it_max: null, rubros_excluidos: [], rubros_incluidos: [] } as never, new Date('2026-12-15T00:00:00Z')).map(x => [x.key, x]));
  assert.equal(n.pais.ok, true); assert.equal(n.rubro.ok, false); assert.equal(n.rubro.detalle, 'sin confirmar'); assert.equal(n.decisor.ok, false);
});
test('an impossible calendar date is not a date', () => {
  assert.equal(parseFecha('Evento el 31/02/2026'), null); assert.equal(parseFecha('2026-02-30'), null);
  assert.deepEqual(parseFecha('29/02/2028'), { fecha: '2028-02-29', precision: 'dia' });
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
