import assert from 'node:assert/strict';
import { eventosDelPerfil, fecharEvento, nucleoDelPerfil, resumenDelPerfil } from '../src/lib/persona/nucleo';
import { errorDePuertas, explicarNivel, hayCambios, resumenEdicion, textoCambios } from '../src/lib/persona/clientes';
import { personaToSearchSpec, searchSpecText } from '../src/lib/persona/to-search';
import { ProfileSchema, PuertasSchema } from '../src/lib/persona/schema';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };
const c = (valor: string, tipo: 'dato' | 'dueño' | 'inferencia' = 'dueño') => ({ valor, tipo, fuente_ids: tipo === 'dato' ? ['s1'] : ['dueño'], cita: null, confianza: 'alta' as const });

test('el modelo de negocio es una frase aparte y el primer contacto no dice «puerta»', () => {
  const p = ProfileSchema.parse({ empresa: { rubro: c('Juegos urbanos'), pais: c('Argentina'), modelo: c('Diseña y fabrica en-house') }, decisor: { abre: c('CEO') } });
  const r = resumenDelPerfil(p);
  assert.equal(r.empresa, 'Juegos urbanos, en Argentina. Diseña y fabrica en-house.');
  assert.equal(r.decisor, 'Primer contacto: CEO.');
});
test('una suposición no entra en el resumen', () => {
  const p = ProfileSchema.parse({ empresa: { rubro: c('Juegos urbanos'), modelo: c('Vende a todo el mundo', 'inferencia') }, decisor: {} });
  assert.equal(resumenDelPerfil(p).empresa, 'Juegos urbanos.');
});
test('cambiar el nombre del perfil cuenta como cambio y se explica', () => {
  const base = { perfil: ProfileSchema.parse({ empresa: {}, decisor: {} }), puertas: PuertasSchema.parse({}), ejemplares: [], nombre: 'Crucijuegos' };
  const cur = { ...base, nombre: 'Pyme industrial argentina' };
  assert.equal(hayCambios(base, base), false);
  assert.equal(hayCambios(base, cur), true);
  assert.equal(resumenEdicion(base, cur), 'Cambiaste el nombre del perfil');
});

test('fechar un evento sin fecha lo hace vigente y pasa a ser del dueño', () => {
  const hoy = new Date('2026-12-15T12:00:00Z');
  const p = ProfileSchema.parse({ empresa: { eventos: [c('Certificación ISO 9001', 'inferencia')] }, decisor: {} });
  assert.equal(eventosDelPerfil(p, hoy)[0].fecha, null);
  const q = fecharEvento(p, 'evento', 'Certificación ISO 9001', '2026-03');
  assert.equal(q.empresa.eventos[0].valor, 'Certificación ISO 9001 (marzo de 2026)');
  assert.equal(q.empresa.eventos[0].tipo, 'dueño');
  const e = eventosDelPerfil(q, hoy)[0]; assert.equal(e.precision, 'mes'); assert.equal(e.vigente, true);
});
test('fechar no toca nada si el mes es inválido, la línea no existe o ya tiene fecha', () => {
  const p = ProfileSchema.parse({ empresa: { eventos: [c('Apertura de planta en 2025'), c('Otra cosa')] }, decisor: {} });
  assert.equal(fecharEvento(p, 'evento', 'Otra cosa', '2026-13'), p);
  assert.equal(fecharEvento(p, 'evento', 'No existe', '2026-03'), p);
  assert.equal(fecharEvento(p, 'evento', 'Apertura de planta en 2025', '2026-03'), p);
});

test('las frases armadas por código salen en inglés cuando se pide', () => {
  const p = ProfileSchema.parse({ empresa: { rubro: c('Urban games'), pais: c('Argentina'), tamano: c('300-400'), modelo: c('Designs and builds in-house') }, decisor: { abre: c('CEO') } });
  assert.equal(resumenDelPerfil(p, 'en').empresa, 'Urban games, in Argentina, with 300-400 people. Designs and builds in-house.');
  assert.equal(resumenDelPerfil(p, 'en').decisor, 'First contact: CEO.');
  const g = PuertasSchema.parse({ empleados: { min: 100, max: 1000 } });
  const n = nucleoDelPerfil(p, g, new Date('2026-12-15T12:00:00Z'), 'en');
  assert.equal(n.find(x => x.key === 'empleados')!.detalle, '100 to 1000');
  assert.equal(n.find(x => x.key === 'eventos')!.detalle, 'none current');
  assert.match(explicarNivel('hipótesis', [], 'en'), /^Hypothesis: 3 similar clients/);
  assert.equal(errorDePuertas(PuertasSchema.parse({ empleados: { min: 9, max: 5 } }), 'en'), 'The minimum is above the maximum');
  assert.equal(textoCambios(null, { perfil: p, ejemplares: [] }, 'en'), 'First version');
  assert.equal(resumenEdicion({ perfil: p, puertas: g, ejemplares: [], nombre: 'A' }, { perfil: p, puertas: g, ejemplares: [], nombre: 'B' }, 'en'), 'You changed the profile name');
  const spec = personaToSearchSpec({ codigo: 'P-X', nombre: 'X', puertas: PuertasSchema.parse({ paises: ['AR'], empleados: { min: 1, max: 5 } }), perfil: p });
  const txt = searchSpecText(spec, 'en');
  assert.ok(txt.startsWith('Search sheet · P-X · X') && txt.includes('- Countries: AR') && txt.includes('- Employees: 1–5') && !txt.includes('Países'));
  assert.ok(searchSpecText(spec).startsWith('Ficha de búsqueda'));
});

if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
console.log(`OK ${passed} persona-textos tests`);
