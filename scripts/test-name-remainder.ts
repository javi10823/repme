import assert from 'node:assert/strict';
import { initialsOf, nameRemainder, nameRemainderOk } from '../src/lib/name-tokens';
import { filterForPerson } from '../src/lib/page-reader';
import { validatePoints, type ObservedPoint } from '../src/lib/contact-points';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };

test('pasan: iniciales, nombre de pila corto, separadores y partículas', () => {
  for (const l of ['jmartinez', 'martinez.ji', 'juanimartinez', 'juan.martinez', 'juan.ignacio.martinez', 'martinez', 'j.i.martinez', 'jimartinez', 'martinez+ventas'])
    assert.ok(nameRemainderOk(l, 'Juan Ignacio Martinez'), l);
  assert.ok(nameRemainderOk('delapena', 'Ana de la Peña'));
  assert.ok(nameRemainderOk('ana.delapena', 'Ana de la Peña'));
});
test('se descartan: apellido más otro nombre de pila (el caso real anonimizado)', () => {
  assert.ok(!nameRemainderOk('aristoclesmartinez', 'Juan Ignacio Martinez'));
  assert.ok(!nameRemainderOk('mariamartinez', 'Juan Ignacio Martinez'));
  assert.ok(!nameRemainderOk('gomezvaleria', 'Lucas Gómez'));
  assert.ok(!nameRemainderOk('marianomartinez', 'Juan Ignacio Martinez'));
});
test('si el local no trae ningún pedazo del nombre, la regla no aplica', () => {
  const r = nameRemainder('jperez1980', 'Juan Ignacio Martinez');
  assert.equal(r.applies, false); assert.ok(nameRemainderOk('jperez1980', 'Juan Ignacio Martinez'));
  assert.equal(nameRemainder('x', '').applies, false);
});
test('los dígitos y el +etiqueta no cuentan', () => {
  assert.ok(nameRemainderOk('martinez2020', 'Juan Ignacio Martinez'));
  assert.ok(!nameRemainderOk('aristoclesmartinez+x', 'Juan Ignacio Martinez'));
});
test('initialsOf nunca devuelve el nombre completo', () => {
  assert.equal(initialsOf('Juan Pablo de la Peña'), 'J. P. P.');
});
const obs = (value: string, own = false): ObservedPoint => ({ kind: 'email', value, url: null, label: value, source_url: 'https://org.example/equipo', via: 'mailto', own, confidence: 'high' });
test('el lector descarta el email de otro en la página de la organización y avisa', () => {
  let dropped = 0;
  const kept = filterForPerson([obs('aristoclesmartinez@gmail.com'), obs('jmartinez@org.example'), obs('info@org.example')], 'Juan Ignacio Martinez', () => { dropped++; });
  assert.deepEqual(kept.map(p => p.value), ['jmartinez@org.example', 'info@org.example']); assert.equal(dropped, 1);
});
test('en el sitio propio (own) el email se conserva', () => {
  assert.equal(filterForPerson([obs('aristoclesmartinez@gmail.com', true)], 'Juan Ignacio Martinez').length, 1);
});
test('el email que propone el modelo se descarta salvo en el sitio propio, y el motivo no trae la dirección', () => {
  const catalog = new Map([['s1', { id: 's1', url: 'https://iasoftware.example/equipo' }]]);
  const raw = [{ kind: 'email', value: 'aristoclesmartinez@gmail.com', url: null, source_id: 's1', attribution: 'página del equipo', confidence: 'high' }];
  const text = 'contacto aristoclesmartinez@gmail.com';
  const why: string[] = []; let dropped = 0;
  const out = validatePoints(raw, catalog, { researchText: text, personName: 'Juan Ignacio Martinez', onNameDrop: () => { dropped++; } }, why);
  assert.equal(out.length, 0); assert.equal(dropped, 1); assert.ok(why.some(w => w.includes('name remainder')) && !why.join(' ').includes('@'));
  const own = validatePoints(raw, catalog, { researchText: text, personName: 'Juan Ignacio Martinez', ownSiteUrl: 'https://iasoftware.example/' }, []);
  assert.equal(own.length, 1);
  const sin = validatePoints(raw, catalog, { researchText: text }, []); // no name given: behaves as before
  assert.equal(sin.length, 1);
});

if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
console.log(`OK ${passed} name-remainder tests`);
