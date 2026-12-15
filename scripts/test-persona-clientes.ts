import assert from 'node:assert/strict';
import { armarOwner, contador, MAX_ANTES, otrasNotas, PREFIJO_ANTES, puedeAnalizar, pideNombreYCodigo, puedeSeguirSinAnalizar, pasoAlcanzable } from '../src/lib/persona/alta';
import { buildExtractRequest, MAX_NOTES } from '../src/lib/persona/extract';
import { cambiosEntre, clientesElegibles, errorDePuertas, explicarNivel, fraseAnalisis, hayCambios, moverNombreEmpresa, nombreDeCliente, perfilDeVersion, reglasCambiadas, resumenEdicion, snapshotDeReport, textoCambios } from '../src/lib/persona/clientes';
import { EjemplarSchema, PersonaSchema, ProfileSchema, PuertasSchema, type Ejemplar } from '../src/lib/persona/schema';
import { personaToSearchSpec, searchSpecText } from '../src/lib/persona/to-search';
import { personaLevel } from '../src/lib/persona/validate-claims';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };
const c = (valor: string, tipo: 'dato' | 'dueño' | 'inferencia' = 'dueño') => ({ valor, tipo, fuente_ids: tipo === 'dato' ? ['s1'] : ['dueño'], cita: null, confianza: 'alta' as const });
const ej = (o: Partial<Ejemplar> = {}): Ejemplar => EjemplarSchema.parse({ origen: 'frío', estado: 'en negociación', ...o });
const persona = (perfil: object, ejemplares: Ejemplar[], puertas: object = {}) => PersonaSchema.parse({ codigo: 'P-XX', nombre: 'Pyme consolidada', puertas, perfil, ejemplares });

test('schema: nombre optional, trimmed, null by default; old data without it still parses', () => {
  assert.equal(ej().nombre, null);
  assert.equal(ej({ nombre: '  ACME S.A.  ' }).nombre, 'ACME S.A.');
  assert.throws(() => ej({ nombre: 'x'.repeat(121) }));
  assert.equal(EjemplarSchema.parse({ origen: 'aviso', estado: 'perdido', rubro: 'Fabricación' }).nombre, null);
});

test('moverNombreEmpresa: the old name goes to the first client without one and the profile field is cleared', () => {
  const p = persona({ empresa: { nombre: c('Crucijuegos S.A.') }, decisor: {} }, [ej(), ej({ rubro: 'Juguetes' })]);
  const m = moverNombreEmpresa(p);
  assert.equal(m.ejemplares[0].nombre, 'Crucijuegos S.A.'); assert.equal(m.ejemplares[1].nombre, null);
  assert.equal(m.perfil.empresa.nombre, null);
  assert.equal(p.perfil.empresa.nombre?.valor, 'Crucijuegos S.A.', 'the input is not mutated (earlier versions stay as they were)');
  assert.equal(moverNombreEmpresa(m), m, 'idempotent');
});
test('moverNombreEmpresa: never overwrites a name the owner already gave; without clients it stays; without name nothing changes', () => {
  const con = persona({ empresa: { nombre: c('Vieja') }, decisor: {} }, [ej({ nombre: 'Nueva' }), ej()]);
  const m = moverNombreEmpresa(con);
  assert.equal(m.ejemplares[0].nombre, 'Nueva'); assert.equal(m.ejemplares[1].nombre, 'Vieja'); assert.equal(m.perfil.empresa.nombre, null);
  const todos = persona({ empresa: { nombre: c('Vieja') }, decisor: {} }, [ej({ nombre: 'A' })]);
  assert.equal(moverNombreEmpresa(todos), todos);
  const sin = persona({ empresa: { nombre: c('Vieja') }, decisor: {} }, []);
  assert.equal(moverNombreEmpresa(sin).perfil.empresa.nombre?.valor, 'Vieja');
  const nada = persona({ empresa: {}, decisor: {} }, [ej()]);
  assert.equal(moverNombreEmpresa(nada), nada);
});
test('nombreDeCliente: own name, else the old profile name for the first, else «Cliente N»', () => {
  const p = persona({ empresa: { nombre: c('Vieja') }, decisor: {} }, [ej(), ej(), ej({ nombre: 'Propia' })]);
  assert.deepEqual([0, 1, 2].map(i => nombreDeCliente(p, i)), ['Vieja', 'Cliente 2', 'Propia']);
  assert.equal(nombreDeCliente(persona({ empresa: {}, decisor: {} }, [ej()]), 0), 'Cliente 1');
});

test('search spec never carries a client name (nor the old profile name)', () => {
  const perfil = { empresa: { rubro: c('Fabricación de juguetes'), nombre: c('ACME S.A.') }, decisor: { abre: c('Gerente general') }, vocabulario: [c('licitación')] };
  const p = persona(perfil, [ej({ nombre: 'ACME S.A.', rubro: 'Fabricación de juguetes' })], { paises: ['AR'], rubros_incluidos: ['Juguetes'] });
  const spec = personaToSearchSpec(p);
  assert.ok(!/ACME/i.test(JSON.stringify(spec)), 'spec');
  assert.ok(!/ACME/i.test(searchSpecText(spec)), 'text');
});

test('level explanation: hypothesis shows eligible clients (cold/ad, not lost); pattern shows the rule', () => {
  const es = [ej({ origen: 'frío' }), ej({ origen: 'aviso' }), ej({ origen: 'referido' }), ej({ origen: 'red' }), ej({ origen: 'frío', estado: 'perdido' })];
  assert.equal(clientesElegibles(es), 2);
  assert.equal(explicarNivel('hipótesis', es), 'Hipótesis: hacen falta 3 clientes parecidos que hayan llegado sin relación previa (frío o aviso) y no perdidos. Hoy: 2.');
  assert.ok(explicarNivel('hipótesis', []).endsWith('Hoy: 0.'));
  assert.equal(explicarNivel('patrón', es), 'Patrón: 3 o más clientes parecidos.');
  const tres = [0, 1, 2].map(() => ej({ rubro: 'Juguetes', rol: 'Gerente', etapa: 'consolidada', tamano: [10, 50] }));
  assert.equal(personaLevel(tres), 'patrón'); assert.equal(clientesElegibles(tres), 3);
});

const P1 = { perfil: ProfileSchema.parse({ empresa: { rubro: c('Fabricación', 'dato') }, decisor: {}, dolores: [c('Sistema lento', 'inferencia'), c('Planillas', 'inferencia')] }), ejemplares: [ej()] };
test('diff: first version, nothing changed, additions, removals, confirmations and clients (zeros omitted)', () => {
  assert.equal(textoCambios(null, P1), 'Primera versión');
  assert.equal(textoCambios(P1, P1), 'Sin cambios en las afirmaciones del perfil');
  const P2 = { perfil: ProfileSchema.parse({ empresa: { rubro: c('Fabricación', 'dato') }, decisor: {}, dolores: [c('Sistema lento', 'dueño'), c('Planillas', 'inferencia'), c('Falta de datos', 'inferencia')], por_que_compro: [c('Precio', 'dueño')] }), ejemplares: [ej(), ej()] };
  assert.deepEqual(cambiosEntre(P1, P2), { mas: 2, menos: 0, confirmadas: 1, clientes: 1 });
  assert.equal(textoCambios(P1, P2), '+2 afirmaciones, 1 suposición confirmada, +1 cliente modelo');
  const P3 = { perfil: ProfileSchema.parse({ empresa: { rubro: c('Fabricación', 'dato') }, decisor: {}, dolores: [c('Sistema lento', 'dueño')] }), ejemplares: [ej(), ej()] };
  assert.equal(textoCambios(P2, P3), '−3 afirmaciones');
  assert.equal(textoCambios(P1, P3), '−1 afirmación, 1 suposición confirmada, +1 cliente modelo');
});
test('diff: an edited line is one removed and one added; changing only a state is not a profile change', () => {
  const ed = { perfil: ProfileSchema.parse({ empresa: { rubro: c('Fabricación', 'dato') }, decisor: {}, dolores: [c('Sistema muy lento', 'dueño'), c('Planillas', 'inferencia')] }), ejemplares: [ej({ estado: 'convertido' })] };
  assert.equal(textoCambios(P1, ed), '+1 afirmación, −1');
  assert.equal(textoCambios(P1, { perfil: P1.perfil, ejemplares: [ej({ estado: 'convertido' })] }), 'Sin cambios en las afirmaciones del perfil');
});
test('perfilDeVersion: valid profile parses, junk is null', () => {
  assert.ok(perfilDeVersion(P1.perfil)); assert.equal(perfilDeVersion('basura'), null); assert.equal(perfilDeVersion(null), null);
});

test('automatic reason for «Editar»: what the owner did, empty without changes', () => {
  const base = { perfil: P1.perfil, puertas: PuertasSchema.parse({}), ejemplares: [ej(), ej()] };
  assert.equal(resumenEdicion(base, base), ''); assert.equal(hayCambios(base, base), false);
  const cur = { perfil: ProfileSchema.parse({ empresa: { rubro: c('Fabricación', 'dato') }, decisor: {}, dolores: [c('Sistema lento', 'dueño'), c('Planillas', 'dueño')] }), puertas: PuertasSchema.parse({ paises: ['AR'] }), ejemplares: [ej({ estado: 'convertido' }), ej()] };
  assert.equal(resumenEdicion(base, cur), 'Confirmaste 2 suposiciones · cambiaste las reglas · 1 cliente pasó a convertido');
  assert.equal(hayCambios(base, cur), true);
  assert.equal(resumenEdicion(base, { ...base, ejemplares: [ej({ nombre: 'Z' }), ej({ origen: 'referido' })] }), 'Cambiaste cómo llegó a 1 cliente · cambiaste el nombre de 1 cliente');
});

test('historial de reglas: con snapshot en las dos versiones suma qué reglas y el nombre; sin snapshot no inventa nada', () => {
  const snap = (nombre: string, puertas: object) => ({ nombre, puertas: PuertasSchema.parse(puertas) });
  const a = { ...P1, snapshot: snap('Pyme', { paises: ['AR'], rubros_incluidos: ['Industria'] }) };
  assert.equal(textoCambios(a, { ...P1, snapshot: snap('Pyme', { paises: ['AR'], rubros_incluidos: ['Industria'] }) }), 'Sin cambios en las afirmaciones del perfil');
  assert.equal(textoCambios(a, { ...P1, snapshot: snap('Pyme', { paises: ['AR', 'UY'], rubros_incluidos: ['Industria', 'Agro'] }) }), 'Cambiaste las reglas: países, rubros incluidos');
  assert.equal(textoCambios(a, { ...P1, snapshot: snap('Otra pyme', { paises: ['AR'], rubros_incluidos: ['Industria'] }) }), 'Cambiaste el nombre');
  const P2 = { perfil: ProfileSchema.parse({ empresa: { rubro: c('Fabricación', 'dato') }, decisor: {}, dolores: [c('Sistema lento', 'dueño'), c('Planillas', 'inferencia')] }), ejemplares: [ej()] };
  assert.equal(textoCambios(a, { ...P2, snapshot: snap('Pyme', { it_max: 3 }) }), '1 suposición confirmada · cambiaste las reglas: países, área de IT, rubros incluidos');
  assert.equal(textoCambios(a, P2), '1 suposición confirmada', 'si falta el snapshot de una versión, las reglas no se comparan');
  assert.equal(textoCambios({ ...P1, snapshot: null }, { ...P1, snapshot: snap('X', { paises: ['AR'] }) }), 'Sin cambios en las afirmaciones del perfil');
  assert.deepEqual(reglasCambiadas(PuertasSchema.parse({}), PuertasSchema.parse({ empleados: { min: 1, max: 5 }, dueno_al_frente: true })), ['empleados', 'dueño al frente']);
});
test('snapshotDeReport: lee el snapshot guardado y devuelve null si falta o está roto', () => {
  assert.deepEqual(snapshotDeReport({ dato: 1, snapshot: { nombre: 'P', puertas: { paises: ['AR'] } } })?.puertas.paises, ['AR']);
  assert.equal(snapshotDeReport({ dato: 1 }), null); assert.equal(snapshotDeReport(null), null);
  assert.equal(snapshotDeReport({ snapshot: { nombre: 'P', puertas: { paises: ['ARG'] } } }), null);
});
test('errorDePuertas: mínimo mayor que máximo o máximo 0 no se pueden guardar', () => {
  assert.equal(errorDePuertas(PuertasSchema.parse({})), null);
  assert.equal(errorDePuertas(PuertasSchema.parse({ empleados: { min: 10, max: 50 } })), null);
  assert.equal(errorDePuertas(PuertasSchema.parse({ empleados: { min: 100, max: 50 } })), 'El mínimo es mayor que el máximo');
  assert.match(errorDePuertas({ ...PuertasSchema.parse({}), empleados: { min: 0, max: 0 } }) ?? '', /al menos 1/);
});
test('fraseAnalisis: cuenta páginas del sitio y públicas sin ids; sin lectura dice el motivo', () => {
  const h = { dato: 6, dueno: 1, inferencia: 3 };
  const r = fraseAnalisis({ fuentes: [{ id: 's1', etiqueta: null }, { id: 's2', etiqueta: null }, { id: 's3', etiqueta: 'web' }, { id: 'p1', etiqueta: null }], webApagada: false, sitioError: null }, h);
  assert.equal(r.frase, 'Leí 2 páginas del sitio y 1 página pública sobre la empresa. 6 cosas tienen cita, 1 la sabés vos y 3 son suposiciones para confirmar.'); assert.equal(r.nota, null);
  assert.ok(!/\b[spd]\d\b/.test(r.frase));
  const sin = fraseAnalisis({ fuentes: [{ id: 'p1', etiqueta: null }], webApagada: true, sitioError: 'no se pudo leer' }, { dato: 0, dueno: 1, inferencia: 1 });
  assert.equal(sin.frase, 'No leí páginas del sitio: no se pudo leer. 0 cosas tienen cita, 1 la sabés vos y 1 es una suposición para confirmar.'); assert.equal(sin.nota, null);
  assert.match(fraseAnalisis({ fuentes: [{ id: 's1', etiqueta: null }], webApagada: true, sitioError: null }, h).nota ?? '', /apagada en Admin/);
});

const T = { sitio: '', texto: '', antes: '', porQue: '', obj: '' };
test('alta: la primera pregunta va a otras_notas con el prefijo; vacía no manda nada', () => {
  assert.equal(otrasNotas('  Se mudaron a un galpón nuevo  '), 'Qué pasó antes de comprar: Se mudaron a un galpón nuevo');
  assert.equal(otrasNotas('   '), ''); assert.equal(otrasNotas(''), '');
  const o = armarOwner({ ...T, nombre: 'X', antes: 'Auditoría', porQue: 'Precio', obj: 'Tiempo', nombres: ['Ana'], empresa: ' Acme ' });
  assert.equal(o.otras_notas, 'Qué pasó antes de comprar: Auditoría'); assert.equal(o.por_que_compro, 'Precio'); assert.equal(o.objeciones, 'Tiempo'); assert.equal(o.empresa, 'Acme');
  assert.equal(armarOwner({ ...T, nombre: 'X', nombres: [], empresa: ' ' }).empresa, null);
});
test('alta: prefijo + texto nunca pasa del límite de la API y buildExtractRequest lo ubica como nota del dueño', () => {
  assert.equal(PREFIJO_ANTES.length + MAX_ANTES, MAX_NOTES);
  assert.equal(otrasNotas('a'.repeat(5000)).length, MAX_NOTES);
  const o = armarOwner({ ...T, nombre: 'X', antes: 'Se fue el gerente de IT', nombres: [], empresa: '' });
  const r = buildExtractRequest({ ...o, nombres_a_redactar: [] }, [], 'n0nce');
  assert.match(r.redacted.notas, /Notas: Qué pasó antes de comprar: Se fue el gerente de IT/);
});
test('alta: Analizar exige consentimiento, nada corriendo y alguna fuente (incluida la primera pregunta)', () => {
  const ok = { ...T, consent: true, ocupado: false };
  assert.equal(puedeAnalizar(ok), false); assert.equal(puedeAnalizar({ ...ok, antes: 'algo' }), true);
  assert.equal(puedeAnalizar({ ...ok, antes: 'algo', consent: false }), false); assert.equal(puedeAnalizar({ ...ok, antes: 'algo', ocupado: true }), false);
  assert.equal(puedeAnalizar({ ...ok, antes: '   ', obj: '  ' }), false); assert.equal(puedeAnalizar({ ...ok, sitio: 'a.com' }), true);
});
test('alta: contador solo pasado 1.200 y con separador de miles', () => {
  assert.equal(contador(1200, 1500), null); assert.equal(contador(1201, 1500), '1.201 / 1.500');
});
test('alta: pasos: nombre y código solo en alta nueva; seguir sin analizar solo con base; paso 2 y 3 piden perfil', () => {
  assert.equal(pideNombreYCodigo(null), true); assert.equal(pideNombreYCodigo({}), false);
  assert.equal(puedeSeguirSinAnalizar(null), false); assert.equal(puedeSeguirSinAnalizar({}), true);
  assert.equal(pasoAlcanzable(1, false), true); assert.equal(pasoAlcanzable(2, false), false); assert.equal(pasoAlcanzable(3, true), true);
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
