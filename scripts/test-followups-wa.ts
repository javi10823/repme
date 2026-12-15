// Run: npx tsx scripts/test-followups-wa.ts   (offline; personas y números inventados)
// Seguimientos con WhatsApp: número en cualquier mensaje del hilo, pestaña por defecto, mensaje según lo ya hablado y reglas del email cuando la persona dejó su WhatsApp.
import assert from 'node:assert/strict';
import { assembleReply, conversationOf, hasWaCoordLine, statusAfterReply, waCoordLine, type GmailMessage } from '../src/lib/followups';
import { defaultTab, displayWa, waCandidatesFrom as wc, waContextOf, waTemplate } from '../src/lib/wa-reply';
import { retargetBookingLines } from '../src/lib/booking-link';

const OWNER = 'owner@example.com';
const b64 = (s: string) => Buffer.from(s).toString('base64url');
const msg = (id: string, from: string, at: number, o: { plain?: string; html?: string; sent?: boolean }): GmailMessage => ({
  id, internalDate: String(at), labelIds: o.sent ? ['SENT'] : [], snippet: '',
  payload: { mimeType: 'multipart/alternative', headers: [{ name: 'From', value: from }, { name: 'Subject', value: 'Re: Un café' }], parts: [
    ...(o.plain ? [{ mimeType: 'text/plain', body: { data: b64(o.plain) } }] : []), ...(o.html ? [{ mimeType: 'text/html', body: { data: b64(o.html) } }] : []),
  ] },
});
const scan = (msgs: GmailMessage[], cc: string | null = 'AR', exclude: string[] = ['+54 9 341 555 0100']) => {
  const conv = conversationOf(msgs, OWNER, 20);
  return wc({ texts: conv.filter(m => !m.fromMe).map(m => m.text), ownerTexts: conv.filter(m => m.fromMe).map(m => m.text), cc, exclude });
};

// 1) El número está en un mensaje ANTERIOR de la persona y el último no tiene número: se encuentra igual recorriendo el hilo.
const thread = [
  msg('1', 'Dueño <owner@example.com>', 1000, { plain: 'Hola Lucía, ¿un café en Rosario? Saludos', sent: true }),
  msg('2', 'Lucía F <lf@example.org>', 2000, { plain: 'Por supuesto estimado, 341 555-0142 Slds' }),
  msg('3', 'Lucía F <lf@example.org>', 3000, { plain: 'Coordinamos el lunes por WhatsApp entonces.\n\nEl lun, 14 dic 2026 a las 10:00, Dueño <owner@example.com> escribió:\n> Hola' }),
];
let r = scan(thread);
assert.equal(r.candidates.length, 1); assert.equal(r.candidates[0].number, '5493415550142'); assert.equal(r.confident, true);
// ...y con solo el último mensaje (lo que tiene la fila sin la migración 030) no aparece: por eso la tarjeta lee la conversación.
assert.equal(wc({ texts: ['Coordinamos el lunes por WhatsApp entonces.'], cc: 'AR' }).candidates.length, 0);

// 2) Número como link tel: dentro de HTML (Gmail en el celular).
r = scan([msg('1', 'Lucía F <lf@example.org>', 1000, { html: '<div>Porsupuesto estimado , <a href="tel:3415550142">3415550142</a> Slds</div>' })]);
assert.equal(r.candidates[0].number, '5493415550142');

// 3) Sin país conocido, número local con palabra clave: se pide el número completo (antes no aparecía nada).
r = wc({ texts: ['Mi cel es 3415550142'], cc: null });
assert.equal(r.candidates.length, 0); assert.ok(r.needsArea);
// sin palabra clave y sin país: no se inventa nada
assert.equal(wc({ texts: ['Referencia 3415550142'], cc: null }).needsArea, null);

// 4) Un nombre que termina en "id" antes del número ya no lo descarta.
r = wc({ texts: ['Saludos, David 341 555-0142'], cc: 'AR' }); assert.equal(r.candidates.length, 1);
// ...pero un "ID" de verdad sí
assert.equal(wc({ texts: ['Mi ID 3415550142'], cc: 'AR' }).candidates.length, 0);

// 5) El número del dueño en su propio mensaje nunca se ofrece.
r = scan([msg('1', 'Dueño <owner@example.com>', 1000, { plain: 'Mi WhatsApp es 341 555-0177', sent: true }), msg('2', 'Lucía F <lf@example.org>', 2000, { plain: 'Dale, te escribo al 341 555-0177' })], 'AR', []);
assert.equal(r.candidates.length, 0);

// 6-8) Pestaña por defecto.
const cand = (landline = false) => ({ number: '5493415550142', display: '', excerpt: '', score: 2, landline });
assert.equal(defaultTab({ candidates: [cand()], needs_area: null, text: 'Hola' }), 'wa');
assert.equal(defaultTab({ candidates: [], needs_area: 'mi cel 555-0142', text: 'Hola' }), 'wa');
assert.equal(defaultTab({ candidates: [cand()], needs_area: null, text: null }), 'email');        // rechazo: email
assert.equal(defaultTab({ candidates: [cand(true)], needs_area: null, text: 'Hola' }), 'email');  // solo un fijo
assert.equal(defaultTab(null), 'email');

// 9-10) Lo ya hablado en el hilo.
const conv = conversationOf(thread, OWNER, 20);
let ctx = waContextOf(conv);
assert.deepEqual(ctx.days, ['el lunes']); assert.equal(ctx.theyMentionWa, true); assert.equal(ctx.modality, 'coffee');
// el día lo propuso el dueño y la persona solo aceptó
ctx = waContextOf([{ fromMe: true, text: '¿Coordinamos el jueves por WhatsApp? Pasame tu número' }, { fromMe: false, text: 'Porsupuesto estimado, 3415550142 Slds' }]);
assert.deepEqual(ctx.days, ['el jueves']); assert.equal(ctx.ownerSaidWa, true);
ctx = waContextOf([{ fromMe: false, text: 'Me interesa, mi cel es 3415550142' }]);
assert.deepEqual(ctx.days, []); assert.equal(ctx.ownerSaidWa, false);

// 11) Mensaje de WhatsApp: con día acordado retoma el día y NO lleva link de agenda.
const tb = { cls: 'proposes_times' as const, name: 'Lucía Fernández', ownerName: 'Javier Demo', lang: 'es' as const, remote: false, link: 'https://cal.example/cafe', place: 'Rosario, Santa Fe', voseo: true };
let w = waTemplate({ ...tb, ctx: waContextOf(conv) })!;
assert.ok(w.startsWith('Hola Lucía, soy Javier. Como quedamos por mail, te escribo por acá.'));
assert.ok(w.includes('¿Seguimos con el lunes?')); assert.ok(!w.includes('http'));
// acordaron WhatsApp sin día: pregunta día y horario para el café
w = waTemplate({ ...tb, cls: 'interested', link: null, ctx: { days: [], modality: 'coffee', ownerSaidWa: true, theyMentionWa: false } })!;
assert.ok(w.includes('para el café en Rosario')); assert.ok(!w.includes('http'));
// 12) "Solo online": el link del café ya llega null (schedulingForRow) y el mensaje no inventa ninguno.
w = waTemplate({ ...tb, cls: 'interested', link: null, ctx: null })!;
assert.ok(!w.includes('http'));
assert.equal(waTemplate({ ...tb, cls: 'declines', ctx: waContextOf(conv) }), null);
for (const x of [waTemplate({ ...tb, ctx: waContextOf(conv) })!, waTemplate({ ...tb, lang: 'en', ctx: waContextOf(conv) })!]) assert.ok(!/[—–]|\[|\{|\p{Extended_Pictographic}/u.test(x));

// 13-14) Email cuando la persona dejó su WhatsApp: sin "Por las dudas…", sin link de agenda y con la línea fija.
const SIG = 'Javier Demo';
const viaWa = assembleReply({ name: 'Lucía Fernández', paragraphs: ['¡Genial, gracias!'], classification: 'proposes_times', wantsMeeting: true, link: 'https://cal.example/cafe', altLink: 'https://cal.example/video', whatsapp: '+54 9 341 555 0100', theirWa: true, lang: 'es', signature: SIG })!;
assert.ok(!viaWa.includes('Por las dudas')); assert.ok(!viaWa.includes('cal.example')); assert.ok(viaWa.includes(waCoordLine('es')));
assert.ok(hasWaCoordLine(viaWa));
assert.ok(assembleReply({ name: 'Sam', paragraphs: ['Great.'], classification: 'interested', wantsMeeting: true, link: null, theirWa: true, lang: 'en', signature: SIG })!.includes("I'll message you on WhatsApp to coordinate."));
// rechazo: nunca la línea de WhatsApp
assert.ok(!assembleReply({ name: 'Lucía', paragraphs: ['Gracias igual.'], classification: 'declines', wantsMeeting: false, link: null, theirWa: true, lang: 'es', signature: SIG })!.includes('WhatsApp'));
// 15) Sin WhatsApp de la persona: igual que antes (link + "Por las dudas").
const plain = assembleReply({ name: 'Ana', paragraphs: ['Genial.'], classification: 'interested', wantsMeeting: true, link: 'https://cal.example/cafe', whatsapp: '+54 9 341 555 0100', lang: 'es', signature: SIG })!;
assert.ok(plain.includes('https://cal.example/cafe')); assert.ok(plain.includes('Por las dudas, mi WhatsApp es +54 9 341 555 0100')); assert.ok(!hasWaCoordLine(plain));
// al enviar el email con la línea de WhatsApp, la persona pasa a "Reunión por cerrar" aunque no lleve link
assert.equal(statusAfterReply({ classification: 'proposes_times', wantsMeeting: true, bodyHasLink: false, noLinkByChoice: hasWaCoordLine(viaWa) }), 'meeting_proposed');

// 16) Borrador viejo de respuesta con el link del café: "solo online" lo cambia por el link de la videollamada.
const old = assembleReply({ name: 'Ana', paragraphs: ['Genial, coordinemos.'], classification: 'interested', wantsMeeting: true, link: 'https://cal.example/cafe', altLink: 'https://cal.example/video', lang: 'es', signature: SIG })!;
const moved = retargetBookingLines(old, 'https://cal.example/cafe', 'https://cal.example/video');
assert.equal(moved.changed, true); assert.ok(!moved.body.includes('/cafe')); assert.equal(moved.body.split('https://cal.example/video').length - 1, 1); assert.ok(moved.body.includes('Genial, coordinemos.'));

// Formato legible (los dígitos no cambian)
assert.equal(displayWa('5491155550199'), '+54 9 11 5555-0199');
assert.equal(displayWa('5493415550142'), '+54 9 341 555-0142');
assert.equal(displayWa('59899555019'), '+59899555019');

console.log('ok test-followups-wa');
