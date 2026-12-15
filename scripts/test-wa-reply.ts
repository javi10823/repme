// Run: npx tsx scripts/test-wa-reply.ts   (offline; todos los números son inventados)
import assert from 'node:assert/strict';
import { defaultCountryOf, displayWa, normalizeWaNumber as nw, waCandidatesFrom as wc, waHref, waTemplate } from '../src/lib/wa-reply';

const one = (text: string, cc: string | null = 'AR', extra: Partial<Parameters<typeof wc>[0]> = {}) => wc({ texts: [text], cc, ...extra });

// ---- normalización argentina
assert.deepEqual(nw('3415550199', 'AR'), { ok: true, number: '5493415550199' });
assert.deepEqual(nw('341 555-0199', 'AR'), { ok: true, number: '5493415550199' });
assert.deepEqual(nw('0341 15-555-0199', 'AR'), { ok: true, number: '5493415550199' });
assert.deepEqual(nw('0341 155550199', 'AR'), { ok: true, number: '5493415550199' });
assert.deepEqual(nw('+54 341 555 0199', null), { ok: true, number: '5493415550199' });
assert.deepEqual(nw('+54 9 341 555 0199', null), { ok: true, number: '5493415550199' });
assert.deepEqual(nw('+54 0341 15 555 0199', null), { ok: true, number: '5493415550199' });
assert.deepEqual(nw('11 5555-0199', 'AR'), { ok: true, number: '5491155550199' });
assert.deepEqual(nw('15 555-0199', 'AR'), { ok: false, why: 'area' });          // falta el código de área: nunca se adivina
assert.deepEqual(nw('5550199', 'AR'), { ok: false, why: 'area' });
assert.deepEqual(nw('3415550199', null), { ok: false, why: 'invalid' });        // sin país y sin +: no hay botón
assert.deepEqual(nw('+598 99 555 019', null), { ok: true, number: '59899555019' });
assert.deepEqual(nw('099 555 019', 'UY'), { ok: true, number: '59899555019' });
assert.equal(nw('099 555 01', 'UY').ok, false);
assert.deepEqual(nw('+52 1 55 5550 0199', null), { ok: true, number: '525555500199' });
assert.deepEqual(nw('(305) 555-0199', 'US'), { ok: true, number: '13055550199' });
assert.equal(nw('1234', 'AR').ok, false);
assert.equal(nw('12345678901234567', 'AR').ok, false);

// ---- extracción
let r = one('Por supuesto estimado, 3415550199 Slds');
assert.equal(r.candidates.length, 1); assert.equal(r.candidates[0].number, '5493415550199'); assert.equal(r.confident, true);
assert.equal(r.candidates[0].display, '+54 9 341 555-0199');
r = one('Hola! Mi whatsapp es +54 9 341 555 0199, escribime cuando quieras.\n\nSaludos\nMartín'); assert.equal(r.candidates[0].number, '5493415550199'); assert.ok(r.candidates[0].score >= 5);
r = one('Escribime por https://wa.me/5493415550199 y listo'); assert.equal(r.candidates[0].number, '5493415550199');
r = one('Podemos hablar el 15/12/2026 a las 10:30, o el 2026-12-16'); assert.equal(r.candidates.length, 0);                       // fechas y horas no son teléfonos
r = one('Mi CUIT es 20-12345678-9 y el CBU 0170099220000067797370'); assert.equal(r.candidates.length, 0);
r = one('Pedido 34155501990 y DNI 12.345.678'); assert.equal(r.candidates.length, 0);
r = one('Son $ 3415550199 pesos'); assert.equal(r.candidates.length, 0);
r = one('Oficina (fijo) 341 555-0100, cel 341 555-0199');
assert.equal(r.candidates[0].number, '5493415550199'); assert.equal(r.candidates.length, 2); assert.equal(r.confident, true);          // el celular gana al fijo
r = one('Mis números: 341 555-0111 y 341 555-0222'); assert.equal(r.candidates.length, 2); assert.equal(r.confident, false);          // ambiguo: no se preselecciona
r = one('Escribime al 15 555-0199'); assert.equal(r.candidates.length, 0); assert.ok(r.needsArea);                                   // sin código de área: se pide
// el número del dueño (firma, perfil, su propio mensaje) nunca se ofrece
r = wc({ texts: ['Dale, hablamos al 3415550199'], cc: 'AR', exclude: ['+54 9 341 555 0199'] }); assert.equal(r.candidates.length, 0);
r = wc({ texts: ['Dale, 3415550199'], cc: 'AR', ownerTexts: ['Si querés escribime a mi WhatsApp 341 555-0199'] }); assert.equal(r.candidates.length, 0);
// lo ya conocido suma puntos
r = wc({ texts: ['341 555-0111 / 341 555-0222'], cc: 'AR', known: ['5493415550222'] }); assert.equal(r.candidates[0].number, '5493415550222');
// el texto más largo del hilo completo aporta el número que el extracto cortó
r = wc({ texts: ['Hola, gracias por escribirme', 'Tengo el cel 341 555-0199'], cc: 'AR' }); assert.equal(r.candidates[0].number, '5493415550199');
// sin país, solo con +
r = one('mi cel 3415550199', null); assert.equal(r.candidates.length, 0);
r = one('mi cel +54 9 341 555 0199', null); assert.equal(r.candidates.length, 1);
assert.equal(wc({ texts: [''], cc: 'AR' }).candidates.length, 0);

// ---- país por defecto
assert.equal(defaultCountryOf({ places: ['Rosario, Santa Fe, Argentina'] }), 'AR');
assert.equal(defaultCountryOf({ places: ['Montevideo'], geoLabel: 'Montevideo, UY' }), 'UY');
assert.equal(defaultCountryOf({ places: [null], geoLabel: 'Miami, Florida, US' }), 'US');
assert.equal(defaultCountryOf({ ownerWhatsapp: '+54 9 11 5555 0100' }), 'AR');
assert.equal(defaultCountryOf({}), null);

// ---- link y plantillas
assert.equal(waHref('5493415550199', 'Hola a todos'), 'https://wa.me/5493415550199?text=Hola%20a%20todos');
assert.equal(waHref('abc'), null);
assert.equal(displayWa('13055550199'), '+13055550199');
const base = { name: 'Martín López', ownerName: 'Javier Olivieri', lang: 'es' as const, remote: false, link: null, place: 'Rosario, Santa Fe', voseo: true };
assert.equal(waTemplate({ ...base, cls: 'declines' }), null);
assert.equal(waTemplate({ ...base, cls: 'out_of_office' }), null);
const t1 = waTemplate({ ...base, cls: 'interested' })!;
assert.ok(t1.startsWith('Hola Martín, soy Javier, te escribí por mail.')); assert.ok(t1.includes('café en Rosario')); assert.ok(!t1.includes('http'));
const t2 = waTemplate({ ...base, cls: 'interested', remote: true, link: 'https://cal.example/30' })!; assert.ok(t2.includes('videollamada de 30 minutos')); assert.ok(t2.includes('https://cal.example/30')); assert.ok(!t2.includes('café'));
assert.ok(!waTemplate({ ...base, cls: 'interested', link: 'http://insegura.example' })!.includes('http'));        // solo https
assert.ok(waTemplate({ ...base, cls: 'proposes_times' })!.includes('confirmarlos'));
assert.ok(waTemplate({ ...base, cls: 'asks_info' })!.includes('Preferís'));
assert.ok(waTemplate({ ...base, cls: 'asks_info', voseo: false })!.includes('Prefieres'));
assert.ok(waTemplate({ ...base, cls: null })!.includes('coordinar'));
assert.ok(waTemplate({ ...base, cls: 'interested', lang: 'en', place: null })!.startsWith('Hi Martín, this is Javier'));
for (const c of ['interested', 'asks_info', 'proposes_times', 'other', null] as const) {
  const x = waTemplate({ ...base, cls: c })!; assert.ok(!/[—–]|\[|\{|\p{Extended_Pictographic}/u.test(x), `limpio: ${c}`);
}
console.log('ok test-wa-reply');
