import assert from 'node:assert/strict';
import { resumenDelPerfil } from '../src/lib/persona/nucleo';
import { hayCambios, resumenEdicion } from '../src/lib/persona/clientes';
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

if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
console.log(`OK ${passed} persona-textos tests`);
