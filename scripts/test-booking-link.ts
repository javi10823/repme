// Run: npx tsx scripts/test-booking-link.ts   (offline; links inventados)
import assert from 'node:assert/strict';
import { hasBookingLink, retargetBookingLines, stripBookingLines } from '../src/lib/booking-link';
import { assembleReply, followUpTemplate, pickMeetingLink, statusAfterReply } from '../src/lib/followups';
import { polishDraft, toVideoCall } from '../src/lib/style';
import { waTemplate } from '../src/lib/wa-reply';
import { altLinkForRow, assertNoBookingLink, isRemoteRow, schedulingForRow } from '../src/lib/draft';

const CAFE = 'https://cal.example/cafe'; const VIDEO = 'https://cal.example/video'; const urls = [CAFE, VIDEO];
const SIG = 'Javier Olivieri\nIngeniero';

// ---- pickMeetingLink (la opción "solo online" hace que la reunión sea siempre remota: ver isRemoteRow en src/lib/draft.ts)
assert.equal(pickMeetingLink({ remote: false, remoteUrl: VIDEO, inPersonUrl: CAFE }), CAFE);
assert.equal(pickMeetingLink({ remote: true, remoteUrl: VIDEO, inPersonUrl: CAFE }), VIDEO);
assert.equal(pickMeetingLink({ remote: true, remoteUrl: null, inPersonUrl: CAFE }), null);

// ---- café -> videollamada con el link online (borradores viejos)
const cafeMail = polishDraft('Café sobre agentes', 'Hola Ana,\n\nVi tu trabajo en automatización y me pareció muy interesante lo que hacen con agentes. Yo vengo trabajando en algo parecido.\n\n¿Te copa un café en Rosario para comparar enfoques?', { channel: 'email', lang: 'es', signature: SIG, scheduling: CAFE }).body;
let mv = retargetBookingLines(cafeMail, CAFE, VIDEO);
assert.equal(mv.changed, true); assert.ok(mv.body.includes(VIDEO) && !mv.body.includes(CAFE)); assert.ok(/\n\nSaludos,/.test(mv.body)); assert.ok(!/\n{3,}/.test(mv.body));
assert.equal(retargetBookingLines(mv.body, CAFE, VIDEO).changed, false);                       // idempotente
mv = retargetBookingLines(cafeMail, CAFE, null); assert.ok(!mv.body.includes('https')); assert.ok(/enfoques\?\n\nSaludos,/.test(mv.body)); // sin link online: se quita la línea
const withAlt = assembleReply({ name: 'Ana', paragraphs: ['Genial.'], classification: 'interested', wantsMeeting: true, link: CAFE, altLink: VIDEO, lang: 'es', signature: SIG })!;
mv = retargetBookingLines(withAlt, CAFE, VIDEO); assert.equal(mv.body.split(VIDEO).length - 1, 1); assert.ok(!mv.body.includes('Y si te viene mejor'));   // la alternativa sobra
assert.equal(retargetBookingLines('Hola\n\nReservá en https://cal.example/cafe cuando puedas.\n\nSaludos', CAFE, VIDEO).changed, false); // frase del dueño: no se toca
assert.equal(retargetBookingLines(cafeMail, null, VIDEO).changed, false);
const cafeToVideo = toVideoCall('¿Un café sobre agentes?', 'Hola Ana,\n\n¿Te copa un café en Rosario para charlar?', 'es', 'Rosario, Santa Fe');
assert.ok(cafeToVideo.body.includes('videollamada') && !/café/i.test(cafeToVideo.body)); assert.ok(/videollamada/i.test(cafeToVideo.subject ?? ''));
// el texto del borrador nuevo con la opción activa ya sale como videollamada con el link online
const nuevo = polishDraft('Café sobre agentes', 'Hola Ana,\n\nVi tu trabajo en automatización y me pareció muy interesante. Yo vengo trabajando en algo parecido.\n\n¿Te copa un café en Rosario para comparar enfoques?', { channel: 'email', lang: 'es', signature: SIG, scheduling: VIDEO, meet: { userCity: 'Rosario', personCity: 'Rosario', searchCity: 'Rosario', km: 2 }, forceVideo: true }).body;
assert.ok(nuevo.includes(VIDEO) && !/café/i.test(nuevo));

// ---- el texto que arma RepMe y su limpieza (los 4 textos fijos)
const email = polishDraft('Café', 'Hola Ana,\n\nVi tu trabajo en automatización y me pareció muy interesante lo que hacen con agentes. Yo vengo trabajando en algo parecido.\n\n¿Te copa un café para comparar enfoques?', { channel: 'email', lang: 'es', signature: SIG, scheduling: CAFE }).body;
assert.ok(email.includes(CAFE));
let r = stripBookingLines(email, urls);
assert.equal(r.removed, 1); assert.ok(!r.body.includes('https')); assert.ok(!/\n{3,}/.test(r.body)); assert.ok(/enfoques\?\n\nSaludos,\nJavier/.test(r.body)); assert.equal(r.leftover, false);
const emailEn = polishDraft('Coffee', 'Hi Ana,\n\nI saw your automation work and it looked very interesting to me. I work on something similar myself.\n\nWould you like a coffee to compare notes?', { channel: 'email', lang: 'en', signature: SIG, scheduling: CAFE }).body;
r = stripBookingLines(emailEn, urls); assert.equal(r.removed, 1); assert.ok(/notes\?\n\nBest,/.test(r.body));
const wa = polishDraft(null, 'Hola Ana, vi tu trabajo en automatización y me pareció muy interesante. ¿Te copa un café para charlar sobre lo que hacés con agentes?', { channel: 'whatsapp', lang: 'es', signature: SIG, scheduling: CAFE }).body;
r = stripBookingLines(wa, urls); assert.equal(r.removed, 1); assert.ok(!r.body.endsWith('\n') && !r.body.includes('https'));
const reply = assembleReply({ name: 'Ana Pérez', paragraphs: ['Genial, gracias.'], classification: 'interested', wantsMeeting: true, link: CAFE, altLink: VIDEO, lang: 'es', signature: SIG })!;
r = stripBookingLines(reply, urls); assert.equal(r.removed, 2); assert.equal(r.body, 'Hola Ana,\n\nGenial, gracias.\n\nSaludos,\nJavier Olivieri\nIngeniero');
// un link que escribió el dueño dentro de una frase no se toca, pero se avisa
const mine = 'Hola Ana,\n\nReservá directo en https://cal.example/cafe cuando puedas.\n\nSaludos,\nJavier'; r = stripBookingLines(mine, urls);
assert.equal(r.removed, 0); assert.equal(r.body, mine); assert.equal(r.leftover, true);
// link ajeno y sin línea: idempotente
const other = 'Hola\n\nSi te queda cómodo, podés elegir un horario acá: https://otra.example/x\n\nSaludos'; assert.equal(stripBookingLines(other, urls).body, other);
assert.equal(stripBookingLines('Hola\n\nSaludos', urls).body, 'Hola\n\nSaludos');
assert.equal(stripBookingLines(stripBookingLines(email, urls).body, urls).removed, 0);
assert.equal(stripBookingLines(email, []).removed, 0);

// ---- control de seguridad: la firma no cuenta
assert.equal(hasBookingLink(email, urls, SIG), true);
assert.equal(hasBookingLink(stripBookingLines(email, urls).body, urls, SIG), false);
assert.equal(hasBookingLink(`Hola\n\nSaludos,\n${SIG} https://cal.example/cafe`, urls, `${SIG} https://cal.example/cafe`), false);

// ---- respuestas, estado, seguimiento y WhatsApp sin link
const noLink = assembleReply({ name: 'Ana', paragraphs: ['Genial.'], classification: 'interested', wantsMeeting: true, link: null, altLink: null, lang: 'es', signature: 'Javi' })!;
assert.ok(!noLink.includes('http')); assert.ok(/Genial\.\n\nSaludos,/.test(noLink));
assert.equal(statusAfterReply({ classification: 'interested', wantsMeeting: true, bodyHasLink: false }), 'replied');
assert.equal(statusAfterReply({ classification: 'interested', wantsMeeting: true, bodyHasLink: true }), 'meeting_proposed');
assert.equal(statusAfterReply({ classification: 'declines', wantsMeeting: false, bodyHasLink: true }), 'closed');
const fu = followUpTemplate({ kind: 'follow_up', name: 'Ana', lang: 'es', link: null, signature: 'Javi' }); assert.ok(fu.includes('coordinamos') && !fu.includes('http'));
const w = waTemplate({ cls: 'interested', name: 'Ana', ownerName: 'Javier', lang: 'es', remote: false, link: null, place: 'Rosario', voseo: true })!; assert.ok(!w.includes('http') && !w.includes('horario acá'));
// ---- regla central con el perfil: misma ciudad (café) vs opción "solo online"
const prof = { city: 'Rosario, Santa Fe', scheduling_url: VIDEO, in_person_scheduling_url: CAFE, geo: { home_km: 0 } };
const local = { place: 'Rosario', city: 'Rosario', place_km: 2 };
assert.equal(isRemoteRow(prof, local), false); assert.equal(schedulingForRow(prof, local), CAFE); assert.equal(altLinkForRow(prof, local), VIDEO);
const on = { ...prof, scheduling_online_only: true };
assert.equal(isRemoteRow(on, local), true); assert.equal(schedulingForRow(on, local), VIDEO); assert.equal(altLinkForRow(on, local), null);
assert.throws(() => assertNoBookingLink(on, local, `Hola\n\nElegí acá: ${CAFE}\n\nSaludos,\n${SIG}`, SIG), /coffee link/);
assert.doesNotThrow(() => assertNoBookingLink(on, local, `Hola\n\nElegí acá: ${VIDEO}\n\nSaludos,\n${SIG}`, SIG));
assert.doesNotThrow(() => assertNoBookingLink(prof, local, `Hola ${CAFE}`, SIG));                // opción apagada: nada cambia
console.log('ok test-booking-link');
