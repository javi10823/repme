// Run: npx tsx scripts/test-followups.ts   (offline: no Gmail, no OpenAI, no Supabase)
import assert from 'node:assert/strict';
import { followUpTemplate, ageOf, conversationOf, gmailThreadUrl, quickClass, groupFollowups, shouldAutoReview, assembleReply, cleanParagraph, daysSince, detectLang, extractMessage, followStateOf, judgeThread, parseAddress, pickMeetingLink, replyHeaders, replySubject, replyText, statusAfterReply, type GmailMessage } from '../src/lib/followups';
import { buildRaw } from '../src/lib/google';
import { schedulingForRow } from '../src/lib/draft';
import { followupDraftQuotaFor, LIMITS } from '../src/lib/access';

const now = Date.parse('2026-12-14T12:00:00Z'); const ago = (d: number) => new Date(now - d * 86400_000).toISOString();

// ---- states: falta responder / esperando / rebotó / seguimiento / cerrar
const st = (i: Parameters<typeof followStateOf>[0]) => followStateOf(i, now);
assert.equal(st({ status: 'contacted', sentAt: ago(2), followup: null }), 'waiting');
assert.equal(st({ status: 'contacted', sentAt: ago(6), followup: null }), 'waiting');
assert.equal(st({ status: 'contacted', sentAt: ago(7), followup: null }), 'follow_up');
assert.equal(st({ status: 'contacted', sentAt: ago(13), followup: null }), 'follow_up');
assert.equal(st({ status: 'contacted', sentAt: ago(14), followup: null }), 'close');
assert.equal(st({ status: 'replied', sentAt: ago(3), followup: { kind: 'reply', answeredAt: null, dismissedAt: null } }), 'needs_reply');
assert.equal(st({ status: 'replied', sentAt: ago(30), followup: { kind: 'reply', answeredAt: null, dismissedAt: null } }), 'needs_reply'); // reply beats the day count
assert.equal(st({ status: 'replied', sentAt: ago(3), followup: { kind: 'reply', answeredAt: ago(1), dismissedAt: null } }), 'answered');
assert.equal(st({ status: 'replied', sentAt: ago(3), followup: { kind: 'reply', answeredAt: null, dismissedAt: ago(1) } }), 'waiting'); // dismissed: back to the clock
assert.equal(st({ status: 'contacted', sentAt: ago(3), followup: { kind: 'reply', answeredAt: null, dismissedAt: null, autoReply: true } }), 'waiting'); // out of office is not a reply
assert.equal(st({ status: 'candidate', sentAt: null, followup: { kind: 'bounce', answeredAt: null, dismissedAt: null } }), 'bounced'); // bounce already processed: person back to "to contact"
assert.equal(st({ status: 'candidate', sentAt: null, followup: { kind: 'bounce', answeredAt: null, dismissedAt: ago(0) } }), 'none');
assert.equal(st({ status: 'candidate', sentAt: null, followup: null }), 'none');
assert.equal(st({ status: 'closed', sentAt: ago(20), followup: null }), 'none');
assert.equal(st({ status: 'do_not_contact', sentAt: ago(20), followup: null }), 'none');
assert.equal(st({ status: 'meeting_confirmed', sentAt: ago(20), followup: null }), 'none');

// ---- pantalla de bandeja: reunión por cerrar, secciones, antigüedad, revisión, link a Gmail
assert.equal(st({ status: 'meeting_proposed', sentAt: ago(5), followup: { kind: 'reply', answeredAt: ago(2), dismissedAt: null } }), 'meeting'); // contestada con agenda: queda por cerrar
assert.equal(st({ status: 'meeting_proposed', sentAt: ago(30), followup: null }), 'meeting'); // nunca desaparece sola, ni pasados los 14 días
assert.equal(st({ status: 'meeting_proposed', sentAt: ago(5), followup: { kind: 'reply', answeredAt: null, dismissedAt: null } }), 'needs_reply'); // la persona volvió a escribir
assert.equal(st({ status: 'meeting_proposed', sentAt: null, followup: null }), 'none');
assert.equal(st({ status: 'replied', sentAt: ago(3), followup: { kind: 'reply', answeredAt: ago(0), dismissedAt: null } }), 'answered'); // "ya respondí por fuera"
{
  const g = groupFollowups([
    { state: 'waiting' as const, sent_at: ago(2) }, { state: 'needs_reply' as const, received_at: ago(1), sent_at: ago(5) }, { state: 'needs_reply' as const, received_at: ago(3), sent_at: ago(6) },
    { state: 'meeting' as const, sent_at: ago(4) }, { state: 'follow_up' as const, sent_at: ago(8) },
  ]);
  assert.deepEqual(g.map(x => x.state), ['needs_reply', 'meeting', 'follow_up', 'waiting']); // por urgencia, sin secciones vacías
  assert.equal(g[0].rows[0].received_at, ago(3)); // el que lleva más tiempo sin contestar, primero
}
assert.deepEqual(ageOf(ago(0.01), now), { unit: 'min', n: 14 }); assert.deepEqual(ageOf(new Date(now - 5 * 3600_000).toISOString(), now), { unit: 'h', n: 5 });
assert.deepEqual(ageOf(ago(3), now), { unit: 'd', n: 3 }); assert.equal(ageOf(null, now), null); assert.equal(ageOf('basura', now), null);
assert.equal(shouldAutoReview(null, now), true); assert.equal(shouldAutoReview('basura', now), true);
assert.equal(shouldAutoReview(new Date(now - 9 * 60_000).toISOString(), now), false); assert.equal(shouldAutoReview(new Date(now - 10 * 60_000).toISOString(), now), false); assert.equal(shouldAutoReview(new Date(now - 10 * 60_000 - 1).toISOString(), now), true);
assert.equal(gmailThreadUrl('18c2f3a4b5d6e7f8'), 'https://mail.google.com/mail/#all/18c2f3a4b5d6e7f8');
assert.equal(gmailThreadUrl('18c2f3a4b5d6e7f8', 'yo@devlabs.dev'), 'https://mail.google.com/mail/?authuser=yo%40devlabs.dev#all/18c2f3a4b5d6e7f8');
assert.equal(gmailThreadUrl(''), null); assert.equal(gmailThreadUrl(null), null); assert.equal(gmailThreadUrl('../../evil"><x'), null); assert.equal(gmailThreadUrl('18c2f3a4b5d6e7f8', 'no es un mail'), 'https://mail.google.com/mail/#all/18c2f3a4b5d6e7f8');

// ---- tipo sugerido (reglas fijas) y conversación
assert.equal(quickClass('Sí, me parece buena idea, estoy disponible hasta el jueves'), 'proposes_times');
assert.equal(quickClass('No me interesa, gracias'), 'declines'); assert.equal(quickClass('Thanks but not interested.'), 'declines');
assert.equal(quickClass('Estoy fuera de la oficina hasta el lunes'), 'out_of_office'); assert.equal(quickClass('I am out of office until Monday'), 'out_of_office'); // fuera de oficina gana a "lunes"
assert.equal(quickClass('Me parece genial, contá conmigo'), 'interested'); assert.equal(quickClass('Sounds great, happy to chat'), 'interested');
assert.equal(quickClass('¿De qué se trata exactamente?'), 'asks_info'); assert.equal(quickClass('Can you send more info'), 'asks_info');
assert.equal(quickClass('Hola'), null); assert.equal(quickClass(''), null); assert.equal(quickClass(null), null);
{
  const enc = (x: string) => Buffer.from(x, 'utf8').toString('base64url');
  const msgs: GmailMessage[] = [
    { id: 'm2', internalDate: String(now - 3600_000), labelIds: [], payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'Ana <ana@x.com>' }], body: { data: enc('Dale, hablamos.\n\nEl lun, 7 dic 2026 escribió:\n> Hola Ana') } } },
    { id: 'm1', internalDate: String(now - 5 * 86400_000), labelIds: ['SENT'], payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'Yo <yo@x.com>' }], body: { data: enc('Hola Ana, ¿un café?') } } },
  ];
  const c = conversationOf(msgs, 'yo@x.com');
  assert.deepEqual(c.map(x => [x.id, x.fromMe]), [['m1', true], ['m2', false]]); // del más viejo al más nuevo
  assert.equal(c[1].text, 'Dale, hablamos.'); // sin la cita del mensaje anterior
  assert.equal(conversationOf(msgs, 'yo@x.com', 1).length, 1); assert.deepEqual(conversationOf([], 'yo@x.com'), []);
}

// ---- un solo reloj (próxima acción) y plantillas de seguimiento / cierre
const fut = (d: number) => new Date(now + d * 86400_000).toISOString();
assert.equal(st({ status: 'contacted', sentAt: ago(8), nextActionAt: fut(3), followup: null }), 'waiting'); // pospuesto 3 días
assert.equal(st({ status: 'contacted', sentAt: ago(8), nextActionAt: ago(1), followup: null }), 'follow_up'); // ya venció
assert.equal(st({ status: 'contacted', sentAt: ago(15), nextActionAt: fut(5), followup: null }), 'waiting'); // posponer también corre el cierre
assert.equal(st({ status: 'contacted', sentAt: ago(15), nextActionAt: ago(1), followup: null }), 'close');
assert.equal(st({ status: 'contacted', sentAt: ago(8), nextActionAt: null, followup: null }), 'follow_up'); // sin fecha: cuenta los días como antes
assert.equal(st({ status: 'replied', sentAt: ago(3), nextActionAt: fut(5), followup: { kind: 'reply', answeredAt: null, dismissedAt: null } }), 'needs_reply'); // una respuesta pesa más que el reloj
{
  const sig = 'Javi';
  const fu = followUpTemplate({ kind: 'follow_up', name: 'Ana Pérez', lang: 'es', link: 'https://calendly.com/x/y', signature: sig });
  assert.match(fu, /^Hola Ana,\n\n/); assert.ok(fu.includes('https://calendly.com/x/y')); assert.ok(fu.trimEnd().endsWith('Saludos,\nJavi')); assert.ok(!/\[|\{\{|—/.test(fu));
  const noLink = followUpTemplate({ kind: 'follow_up', name: 'Ana', lang: 'es', link: null, signature: sig });
  assert.ok(!/https?:/.test(noLink)); assert.ok(/decime y coordinamos/.test(noLink)); // sin link: nunca se inventa uno
  assert.ok(!/https?:/.test(followUpTemplate({ kind: 'follow_up', name: 'Ana', lang: 'es', link: 'http://inseguro.com', signature: sig }))); // solo https
  const cl = followUpTemplate({ kind: 'close', name: 'Ana', lang: 'es', link: 'https://calendly.com/x/y', signature: sig });
  assert.ok(!/https?:/.test(cl)); assert.ok(/no te escribo más/.test(cl)); // el cierre no lleva link ni insiste
  const en = followUpTemplate({ kind: 'follow_up', name: 'John Smith', lang: 'en', link: 'https://calendly.com/x/y', signature: sig });
  assert.match(en, /^Hi John,/); assert.ok(en.trimEnd().endsWith('Best,\nJavi')); assert.ok(!/podés/.test(en));
  assert.match(followUpTemplate({ kind: 'close', name: '', lang: 'en', link: null, signature: sig }), /^Hi,\n\n/);
}
assert.equal(daysSince(ago(9), now), 9); assert.equal(daysSince(null, now), null);

// ---- meeting link: in person -> in-person link; video call -> remote link; never the other one
assert.equal(pickMeetingLink({ remote: false, remoteUrl: 'https://cal.example/video', inPersonUrl: 'https://cal.example/coffee' }), 'https://cal.example/coffee');
assert.equal(pickMeetingLink({ remote: true, remoteUrl: 'https://cal.example/video', inPersonUrl: 'https://cal.example/coffee' }), 'https://cal.example/video');
assert.equal(pickMeetingLink({ remote: false, remoteUrl: 'https://cal.example/video' }), null);          // no in-person link (e.g. migration 026 not applied): degraded, no link
assert.equal(pickMeetingLink({ remote: true, inPersonUrl: 'https://cal.example/coffee' }), null);
assert.equal(pickMeetingLink({ remote: false, inPersonUrl: 'http://insecure.example/x' }), null);        // https only
assert.equal(pickMeetingLink({ remote: false, inPersonUrl: 'javascript:alert(1)' }), null);
// through the real profile/row rules (src/lib/draft.ts)
const prof = { city: 'Rosario, Santa Fe, Argentina', scheduling_url: 'https://cal.example/video', in_person_scheduling_url: 'https://cal.example/coffee' };
assert.equal(schedulingForRow(prof, { place: 'Rosario', city: 'Rosario', place_km: 2 }), 'https://cal.example/coffee');   // same city: coffee
assert.equal(schedulingForRow(prof, { place: 'Mendoza', city: 'Mendoza', place_km: 600 }), 'https://cal.example/video'); // other city: video call
assert.equal(schedulingForRow({ ...prof, in_person_scheduling_url: undefined }, { place: 'Rosario', city: 'Rosario', place_km: 2 }), null);

// ---- reply headers
assert.equal(replySubject('¿Un café sobre agentes de IA en Rosario?'), 'Re: ¿Un café sobre agentes de IA en Rosario?');
assert.equal(replySubject('Re: hola'), 'Re: hola'); assert.equal(replySubject('RE: hola'), 'RE: hola'); assert.equal(replySubject(''), 'Re: (sin asunto)');
assert.deepEqual(replyHeaders({ messageIdHeader: '<abc@mail.gmail.com>', references: null }), { inReplyTo: '<abc@mail.gmail.com>', references: '<abc@mail.gmail.com>' });
assert.deepEqual(replyHeaders({ messageIdHeader: '<c@x>', references: '<a@x> <b@x>' }), { inReplyTo: '<c@x>', references: '<a@x> <b@x> <c@x>' });
assert.equal(replyHeaders({ messageIdHeader: '<c@x>', references: '<a@x> <c@x>' })!.references, '<a@x> <c@x>');   // no duplicates
assert.equal(replyHeaders({ messageIdHeader: null, references: '<a@x>' }), null);
assert.equal(replyHeaders({ messageIdHeader: 'no-brackets', references: null }), null);
assert.equal(replyHeaders({ messageIdHeader: '<c@x>\r\nBcc: evil@x', references: null }), null);                  // header injection refused
const raw = Buffer.from(buildRaw('Me <me@x.com>', 'a@y.com', 'Re: hola', 'Texto', { inReplyTo: '<c@x>', references: '<a@x> <c@x>' }), 'base64url').toString('utf8');
assert.match(raw, /\r\nIn-Reply-To: <c@x>\r\n/); assert.match(raw, /\r\nReferences: <a@x> <c@x>\r\n/); assert.match(raw, /^From: Me <me@x\.com>\r\nTo: a@y\.com\r\n/);
assert.ok(!/In-Reply-To/.test(Buffer.from(buildRaw('me@x.com', 'a@y.com', 's', 'b'), 'base64url').toString('utf8')));  // first contact unchanged
assert.throws(() => buildRaw('me@x.com', 'a@y.com', 's', 'b', { inReplyTo: '<c@x>\nBcc: z@z', references: '<c@x>' }));

// ---- Gmail extraction (fixtures; no network)
const enc = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
const H = (o: Record<string, string>) => Object.entries(o).map(([name, value]) => ({ name, value }));
const sentMsg: GmailMessage = { id: 'm1', threadId: 't1', internalDate: String(now - 3 * 3600_000), labelIds: ['SENT'], snippet: 'Hola Alejandro...', payload: { mimeType: 'text/plain', headers: H({ From: 'Javier Olivieri <me@devlabs.dev>', To: 'ale@x.com', Subject: '¿Un café sobre agentes de IA en Rosario?', 'Message-ID': '<m1@mail.gmail.com>' }), body: { data: enc('Hola Alejandro, ...') } } };
const replyMsg: GmailMessage = { id: 'm2', threadId: 't1', internalDate: String(now - 1 * 3600_000), labelIds: ['INBOX'], snippet: 'Hola Javier ¿cómo estás?, si, me parece buena idea,  hacer un poco de networking para ver si podríamos llegar a hacer algo en conjunto.\n\nSi te parece cualquier día de esta semana desde mañana hasta el jueves, estoy disponible.', payload: { mimeType: 'multipart/alternative', headers: H({ From: 'Ale DC <ale@x.com>', To: 'me@devlabs.dev', Subject: 'Re: ¿Un café sobre agentes de IA en Rosario?', 'Message-ID': '<m2@mail.gmail.com>', References: '<m1@mail.gmail.com>', 'In-Reply-To': '<m1@mail.gmail.com>' }), parts: [
  { mimeType: 'text/plain', body: { data: enc('Hola Javier ¿cómo estás?, si, me parece buena idea,  hacer un poco de networking para ver si podríamos llegar a hacer algo en conjunto.\n\nSi te parece cualquier día de esta semana desde mañana hasta el jueves, estoy disponible.\n\nSaludos\n\nEl dom, 13 dic 2026 a las 9:32, Javier Olivieri <me@devlabs.dev> escribió:\n> Hola Alejandro, Leí en tu actividad pública...') } },
  { mimeType: 'text/html', body: { data: enc('<div>Hola Javier</div>') } }] } };
const bounceMsg: GmailMessage = { id: 'm3', threadId: 't2', internalDate: String(now), labelIds: ['INBOX'], snippet: 'Address not found', payload: { mimeType: 'multipart/report', headers: H({ From: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>', Subject: 'Delivery Status Notification (Failure)' }), parts: [{ mimeType: 'message/delivery-status' }] } };
const oooMsg: GmailMessage = { id: 'm4', threadId: 't3', internalDate: String(now), labelIds: ['INBOX'], snippet: 'Estoy fuera de la oficina', payload: { headers: H({ From: 'Bea <bea@x.com>', Subject: 'Respuesta automática: hola', 'Auto-Submitted': 'auto-replied' }) } };
const me = 'me@devlabs.dev';

const a = extractMessage(replyMsg, me);
assert.deepEqual({ id: a.id, from: a.fromEmail, name: a.fromName, fromMe: a.fromMe, bounce: a.bounce, auto: a.auto, mid: a.messageIdHeader, refs: a.references }, { id: 'm2', from: 'ale@x.com', name: 'Ale DC', fromMe: false, bounce: false, auto: false, mid: '<m2@mail.gmail.com>', refs: '<m1@mail.gmail.com>' });
assert.ok(a.snippet.length <= 280 && !/\n/.test(a.snippet));              // short, one line: the only content kept
assert.equal(extractMessage(sentMsg, me).fromMe, true);
assert.equal(extractMessage(bounceMsg, me).bounce, true);
assert.equal(extractMessage(oooMsg, me).auto, true);
assert.deepEqual(parseAddress('"Ale, DC" <ALE@X.com>'), { name: 'Ale, DC', email: 'ale@x.com' });
assert.equal(parseAddress('nobody').email, '');

// threads: reply not answered / answered later / bounce / nothing
let v = judgeThread([sentMsg, replyMsg], me); assert.equal(v.kind, 'reply'); assert.equal((v as { answered: boolean }).answered, false); assert.equal((v as { msg: { id: string } }).msg.id, 'm2');
v = judgeThread([replyMsg, sentMsg], me); assert.equal(v.kind, 'reply');                                         // order independent
const mine2: GmailMessage = { ...sentMsg, id: 'm5', internalDate: String(now) };
v = judgeThread([sentMsg, replyMsg, mine2], me); assert.equal((v as { answered: boolean }).answered, true);        // the owner already answered in Gmail
assert.equal(judgeThread([sentMsg], me).kind, 'none');
assert.equal(judgeThread([sentMsg, bounceMsg], me).kind, 'bounce');
assert.equal((judgeThread([sentMsg, oooMsg], me) as { msg: { auto: boolean } }).msg.auto, true);
assert.equal(judgeThread([], me).kind, 'none');

// body: text only in memory, quoted history removed, capped
const txt = replyText(replyMsg);
assert.match(txt, /estoy disponible/); assert.ok(!/escribió|Leí en tu actividad/.test(txt)); assert.ok(replyText(replyMsg, 40).length <= 40);
assert.match(replyText({ id: 'h', payload: { mimeType: 'text/html', body: { data: enc('<p>Hola <b>Ana</b></p><style>x{}</style>') } } }), /Hola Ana/);

// ---- reply assembly: link only when it must be there
assert.equal(detectLang('Hola Alejandro, te escribo por networking', 'Si, me parece buena idea, estoy disponible el jueves'), 'es');
assert.equal(detectLang('Hi Sam, would love to chat', 'Sounds great, I am available tomorrow'), 'en');
const sig = 'Javier Olivieri\nAI engineer';
const ok = assembleReply({ name: 'Alejandro DC', paragraphs: ['¡Qué bueno, gracias por la respuesta!', 'Armemos un café esta semana.'], classification: 'proposes_times', wantsMeeting: true, link: 'https://calendly.com/x/coffee', lang: 'es', signature: sig })!;
assert.match(ok, /^Hola Alejandro,\n\n¡Qué bueno/); assert.match(ok, /Si te queda cómodo, podés elegir un horario acá: https:\/\/calendly\.com\/x\/coffee\n\nSaludos,\nJavier Olivieri\nAI engineer$/);
const both = assembleReply({ name: 'Juan', paragraphs: ['Genial.'], classification: 'proposes_times', wantsMeeting: true, link: 'https://c.example/coffee', altLink: 'https://c.example/video', lang: 'es', signature: sig })!;
assert.ok(both.includes('https://c.example/coffee') && both.includes('videollamada, acá podés elegir un horario online: https://c.example/video'));
assert.ok(!assembleReply({ name: 'Juan', paragraphs: ['Gracias.'], classification: 'declines', wantsMeeting: true, link: 'https://c.example/coffee', altLink: 'https://c.example/video', lang: 'es', signature: sig })!.includes('c.example'));
// the real-life snippet: HTML-escaped quote glued to the text must not leak into the stored excerpt
const htmlOnly: GmailMessage = { id: 'h2', internalDate: String(now), snippet: 'En la semana por la tarde está bien &amp; ok Slds ! El sáb, 12 de dic de 2026, 14:18, Javier Olivieri &lt;me@devlabs.dev&gt; escribió: Hola Juan', payload: { mimeType: 'text/html', headers: H({ From: 'Juan <j@x.com>', Subject: 'Re: x' }), body: { data: enc('<div>En la semana por la tarde está bien &amp; ok Slds !</div><div class="gmail_quote">El sáb, 12 de dic de 2026, 14:18, Javier Olivieri &lt;me@devlabs.dev&gt; escribió:<br>Hola Juan</div>') } } };
assert.equal(extractMessage(htmlOnly, me).snippet, 'En la semana por la tarde está bien & ok Slds !');
assert.equal(extractMessage({ ...htmlOnly, payload: { ...htmlOnly.payload!, body: undefined } }, me).snippet, 'En la semana por la tarde está bien & ok Slds !');   // fallback to Gmail's snippet is unescaped too
// quote header wrapped by the mail client across two lines, with a real address in it
const wrapped: GmailMessage = { id: 'w1', internalDate: String(now), snippet: 'x', payload: { mimeType: 'text/plain', headers: H({ From: 'Juan <j@x.com>', Subject: 'Re: x' }), body: { data: enc('En la semana por la tarde está bien pero coordinamos el lunes por wp Slds !\n\nEl sáb, 12 de dic de 2026, 14:18, Javier Olivieri\n<me@devlabs.dev> escribió:\n> Hola Juan') } } };
assert.equal(extractMessage(wrapped, me).snippet, 'En la semana por la tarde está bien pero coordinamos el lunes por wp Slds !');
assert.equal(extractMessage({ ...wrapped, payload: { ...wrapped.payload!, body: { data: enc('Ok. On Mon, Dec 14, 2026 at 9:32 AM Javier <me@devlabs.dev> wrote:\n> hi') } } }, me).snippet, 'Ok.');
assert.match(replyText({ id: 'k', payload: { mimeType: 'text/plain', body: { data: enc('El mensaje que me escribió ayer lo vi, gracias') } } }), /escribió ayer/);   // legit text is not cut
const withWa = assembleReply({ name: 'Juan', paragraphs: ['Genial.'], classification: 'proposes_times', wantsMeeting: true, link: 'https://c.example/coffee', altLink: 'https://c.example/video', whatsapp: '+54 9 341 000-0000', lang: 'es', signature: sig })!;
assert.match(withWa, /videollamada[^\n]*\n\nPor las dudas, mi WhatsApp es \+54 9 341 000-0000\n\nSaludos,/);   // after the links, before the sign-off
assert.match(assembleReply({ name: 'Sam', paragraphs: ['Great.'], classification: 'interested', wantsMeeting: false, link: null, whatsapp: '+1 555 123 4567', lang: 'en', signature: sig })!, /Just in case, my WhatsApp is \+1 555 123 4567/);
assert.ok(!assembleReply({ name: 'Juan', paragraphs: ['Gracias.'], classification: 'declines', wantsMeeting: false, link: null, whatsapp: '+5491100000000', lang: 'es', signature: sig })!.includes('WhatsApp'));
assert.ok(!assembleReply({ name: 'Juan', paragraphs: ['Genial.'], classification: 'interested', wantsMeeting: false, link: null, whatsapp: null, lang: 'es', signature: sig })!.includes('WhatsApp'));
assert.ok(!assembleReply({ name: 'Juan', paragraphs: ['Genial.'], classification: 'interested', wantsMeeting: false, link: null, whatsapp: 'x"><script>', lang: 'es', signature: sig })!.includes('WhatsApp'));
assert.ok(!assembleReply({ name: 'Ale', paragraphs: ['Gracias.'], classification: 'declines', wantsMeeting: true, link: 'https://calendly.com/x', lang: 'es', signature: sig })!.includes('calendly'));   // rejection: no link, no insistence
assert.ok(!assembleReply({ name: 'Ale', paragraphs: ['Gracias.'], classification: 'asks_info', wantsMeeting: false, link: 'https://calendly.com/x', lang: 'es', signature: sig })!.includes('calendly'));
assert.ok(!assembleReply({ name: 'Ale', paragraphs: ['Great.'], classification: 'interested', wantsMeeting: true, link: null, lang: 'en', signature: sig })!.includes('http'));
assert.match(assembleReply({ name: 'Sam Lee', paragraphs: ['Great.'], classification: 'interested', wantsMeeting: true, link: 'https://c.example/x', lang: 'en', signature: sig })!, /^Hi Sam,[\s\S]*pick a time here: https:\/\/c\.example\/x[\s\S]*Best,\nJavier/);
assert.equal(assembleReply({ name: 'Ale', paragraphs: [], classification: 'other', wantsMeeting: false, link: null, lang: 'es', signature: sig }), null);     // nothing invented
assert.equal(assembleReply({ name: 'Ale', paragraphs: ['Hola [nombre], gracias'], classification: 'other', wantsMeeting: false, link: null, lang: 'es', signature: sig }), null);
assert.equal(assembleReply({ name: 'Ale', paragraphs: ['x'], classification: 'out_of_office', wantsMeeting: false, link: null, lang: 'es', signature: sig }), null);
assert.equal(cleanParagraph('Mirá https://evil.example/x ahora — ya'), 'Mirá ahora, ya');                           // model-written URLs and dashes are removed
assert.equal(statusAfterReply({ classification: 'declines', wantsMeeting: false, bodyHasLink: false }), 'closed');
assert.equal(statusAfterReply({ classification: 'proposes_times', wantsMeeting: true, bodyHasLink: true }), 'meeting_proposed');
assert.equal(statusAfterReply({ classification: 'proposes_times', wantsMeeting: true, bodyHasLink: false }), 'replied');   // proposed nothing concrete
assert.equal(statusAfterReply({ classification: 'asks_info', wantsMeeting: false, bodyHasLink: false }), 'replied');

// ---- daily cap + refund (fake db, no network)
const fake = (rpcData: unknown, rpcErr: unknown = null, count = 0) => { const calls: string[] = []; const db = {
  rpc: async (fn: string) => { calls.push(fn); return fn === 'consume_quota' ? { data: rpcData, error: rpcErr } : { data: null, error: null }; },
  from: () => { const q: any = { select: () => q, eq: () => q, gte: async () => ({ count, error: null }) }; return q; } } as any; return { db, calls }; };
(async () => {
  let f = fake('ok'); let q = await followupDraftQuotaFor(f.db, 'u'); await q.refund(); await q.refund();
  assert.deepEqual(f.calls, ['consume_quota', 'refund_quota']);                                                    // refund happens once
  f = fake('day'); await assert.rejects(followupDraftQuotaFor(f.db, 'u'), (e: any) => e.code === 'FOLLOWUP_LIMIT');
  f = fake(null, { message: 'bad kind' }, LIMITS.followup_draft.day); await assert.rejects(followupDraftQuotaFor(f.db, 'u'), (e: any) => e.code === 'FOLLOWUP_LIMIT'); // fallback: still capped
  f = fake(null, { message: 'bad kind' }, 1); await followupDraftQuotaFor(f.db, 'u');
  console.log('test-followups ok');
})();
