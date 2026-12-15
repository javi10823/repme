/** Seguimientos de emails enviados (docs/PLAN-SEGUIMIENTOS.md). Parte PURA: sin red, sin base de datos, sin OpenAI. */

export const FOLLOW_UP_FROM_DAY = 7;   // desde acá se sugiere un seguimiento (día 7 a 9)
export const CLOSE_FROM_DAY = 14;      // desde acá se sugiere cerrar
const DAY = 86400_000;
export const SNIPPET_MAX = 280;

export type FollowState = 'needs_reply' | 'meeting' | 'bounced' | 'follow_up' | 'close' | 'waiting' | 'answered' | 'none';
/** Orden de las secciones de la pantalla: lo que pide acción primero, lo que solo espera al final. */
export const STATE_ORDER: FollowState[] = ['needs_reply', 'meeting', 'bounced', 'follow_up', 'close', 'waiting'];

export type FollowInput = {
  status: string;                       // estado de la oportunidad
  sentAt: string | null;
  /** Fecha de próxima acción de la oportunidad (el mismo reloj que usan Inicio y Contactos): si es futura, todavía no toca (primer plazo o "posponer"). */
  nextActionAt?: string | null;
  followup: { kind: 'reply' | 'bounce'; answeredAt: string | null; dismissedAt: string | null; autoReply?: boolean } | null;
};

/** Estado de seguimiento de UNA persona a la que ya se le envió un email. Solo cuenta lo enviado por RepMe (sent_at). */
export function followStateOf(i: FollowInput, now = Date.now()): FollowState {
  // Un rebote ya procesado deja a la persona otra vez "por contactar" (sent_at vacío): se sigue mostrando hasta descartarlo.
  if (i.followup?.kind === 'bounce' && !i.followup.dismissedAt) return 'bounced';
  if (!i.sentAt) return 'none';
  if (['closed', 'do_not_contact', 'meeting_confirmed', 'candidate', 'approved'].includes(i.status)) return 'none';
  const f = i.followup;
  // Ya se contestó y se propuso una reunión (o la contestó por fuera): queda "Reunión por cerrar" hasta confirmarla o cerrarla. Nunca desaparece sola.
  if (i.status === 'meeting_proposed' && !(f && !f.dismissedAt && !f.answeredAt && !f.autoReply)) return 'meeting';
  if (f && !f.dismissedAt) {
    if (f.autoReply) return 'waiting';                // fuera de oficina: no cuenta como respuesta humana
    return f.answeredAt ? 'answered' : 'needs_reply';
  }
  const days = (now - Date.parse(i.sentAt)) / DAY;
  if (!Number.isFinite(days)) return 'none';
  if (i.nextActionAt && Date.parse(i.nextActionAt) > now) return 'waiting';
  if (days >= CLOSE_FROM_DAY) return 'close';
  if (days >= FOLLOW_UP_FROM_DAY) return 'follow_up';
  return 'waiting';
}
/** Antigüedad legible: minutos (<1 h), horas (<48 h) o días. */
export function ageOf(iso: string | null | undefined, now = Date.now()): { unit: 'min' | 'h' | 'd'; n: number } | null {
  const t = iso ? Date.parse(iso) : NaN; if (!Number.isFinite(t)) return null;
  const ms = Math.max(0, now - t);
  if (ms < 3600_000) return { unit: 'min', n: Math.max(1, Math.floor(ms / 60_000)) };
  if (ms < 48 * 3600_000) return { unit: 'h', n: Math.floor(ms / 3600_000) };
  return { unit: 'd', n: Math.floor(ms / DAY) };
}
/** Secciones de la pantalla, en orden de urgencia: lo que lleva más tiempo sin respuesta va primero dentro de cada sección. */
export function groupFollowups<T extends { state: FollowState; received_at?: string | null; sent_at?: string | null }>(rows: T[]): { state: FollowState; rows: T[] }[] {
  const at = (r: T) => Date.parse((r.state === 'needs_reply' ? r.received_at : r.sent_at) ?? r.sent_at ?? r.received_at ?? '') || 0;
  return STATE_ORDER.map(state => ({ state, rows: rows.filter(r => r.state === state).sort((a, b) => at(a) - at(b)) })).filter(g => g.rows.length);
}
/** Revisar Gmail al abrir la pantalla solo si la última revisión tiene más de `minutes` minutos (o nunca se hizo). */
export const REVIEW_EVERY_MIN = 10;
export function shouldAutoReview(lastCheckedAt: string | null | undefined, now = Date.now(), minutes = REVIEW_EVERY_MIN): boolean {
  const t = lastCheckedAt ? Date.parse(lastCheckedAt) : NaN;
  return !Number.isFinite(t) || now - t > minutes * 60_000;
}
/** Link para abrir el hilo en Gmail (con la cuenta correcta si se conoce). null si el id no parece un id de hilo de Gmail. */
export function gmailThreadUrl(threadId: unknown, accountEmail?: string | null): string | null {
  const id = String(threadId ?? '').trim();
  if (!/^[0-9a-f]{8,32}$/i.test(id)) return null;
  const acc = /^[^\s@<>"]+@[^\s@<>"]+$/.test(String(accountEmail ?? '')) ? `?authuser=${encodeURIComponent(String(accountEmail))}` : '';
  return `https://mail.google.com/mail/${acc}#all/${id}`;
}
export const daysSince = (iso: string | null, now = Date.now()) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / DAY)) : null);

// ---------------------------------------------------------------- enlace de agenda
/** Link `https` válido o null. */
export const httpsUrl = (v: unknown): string | null => { const u = String(v ?? '').trim(); return /^https:\/\/\S+$/.test(u) ? u : null; };
/** Reunión presencial (café, misma ciudad) → link presencial; videollamada → link remoto. Sin el link correspondiente: null (nunca se usa el otro). */
export function pickMeetingLink(o: { remote: boolean; remoteUrl?: unknown; inPersonUrl?: unknown; /** Ajustes: el link de agenda va solo en reuniones por videollamada; el café presencial nunca lleva link */ onlineOnly?: boolean }): string | null {
  if (!o.remote && o.onlineOnly) return null;
  return o.remote ? httpsUrl(o.remoteUrl) : httpsUrl(o.inPersonUrl);
}

// ---------------------------------------------------------------- cabeceras de respuesta
export const replySubject = (subject: string | null | undefined): string => {
  const s = String(subject ?? '').replace(/[\r\n]+/g, ' ').trim();
  return /^(re|rv)\s*:/i.test(s) ? s : `Re: ${s || '(sin asunto)'}`;
};
/** In-Reply-To = Message-ID del mensaje al que se responde; References = cadena previa + ese Message-ID (sin duplicar, sin CR/LF). */
export function replyHeaders(inbound: { messageIdHeader: string | null; references: string | null }): { inReplyTo: string; references: string } | null {
  const id = (inbound.messageIdHeader ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (!/^<[^<>\s]+>$/.test(id)) return null;
  const chain = (inbound.references ?? '').replace(/[\r\n]+/g, ' ').split(/\s+/).filter(x => /^<[^<>\s]+>$/.test(x));
  if (!chain.includes(id)) chain.push(id);
  return { inReplyTo: id, references: chain.join(' ') };
}

// ---------------------------------------------------------------- mensajes de Gmail (extracción mínima)
export type GmailPart = { mimeType?: string; filename?: string; headers?: { name: string; value: string }[]; body?: { data?: string; size?: number }; parts?: GmailPart[] };
export type GmailMessage = { id: string; threadId?: string; internalDate?: string; labelIds?: string[]; snippet?: string; payload?: GmailPart };
export type Extracted = {
  id: string; at: number; fromEmail: string; fromName: string; subject: string; messageIdHeader: string | null; references: string | null; replyTo: string | null;
  fromMe: boolean; bounce: boolean; auto: boolean; snippet: string;
};
const hdr = (m: GmailMessage, name: string) => m.payload?.headers?.find(h => h.name.toLowerCase() === name)?.value ?? null;
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
/** "Nombre <a@b.c>" → { name, email }. */
export function parseAddress(v: string | null): { name: string; email: string } {
  const s = String(v ?? '');
  const m = /<([^<>\s]+@[^<>\s]+)>/.exec(s) ?? /([^\s<>",;]+@[^\s<>",;]+)/.exec(s);
  const email = (m?.[1] ?? '').toLowerCase();
  const name = oneLine(s.replace(/<[^>]*>/g, '').replace(/["']/g, '')).replace(email, '').trim();
  return { name: name.slice(0, 80), email };
}
const unescapeHtml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const BOUNCE_FROM = /^(mailer-daemon|postmaster)@/i;
const BOUNCE_SUBJECT = /(delivery status notification|undeliver|mail delivery (failed|subsystem)|delivery has failed|returned mail|failure notice|no se pudo entregar|error de entrega|no se ha entregado)/i;
/** Extracción mínima de UN mensaje: sin cuerpo (el cuerpo se lee aparte y no se guarda). */
export function extractMessage(m: GmailMessage, ownerEmail: string): Extracted {
  const from = parseAddress(hdr(m, 'from'));
  const subject = oneLine(hdr(m, 'subject') ?? '');
  const ct = (hdr(m, 'content-type') ?? m.payload?.mimeType ?? '').toLowerCase();
  const reportish = /report|delivery-status/.test(ct + (m.payload?.parts ?? []).map(p => p.mimeType).join(' '));
  const bounce = BOUNCE_FROM.test(from.email) || (BOUNCE_SUBJECT.test(subject) && reportish);
  const autoSub = (hdr(m, 'auto-submitted') ?? '').toLowerCase();
  const auto = (!!autoSub && autoSub !== 'no') || /^(auto-reply|automatic reply|respuesta autom|fuera de la oficina|out of office)/i.test(subject) || /^(auto_reply|bulk|junk)$/i.test(hdr(m, 'precedence') ?? '');
  return {
    id: m.id, at: Number(m.internalDate) || Date.parse(hdr(m, 'date') ?? '') || 0, fromEmail: from.email, fromName: from.name, subject,
    messageIdHeader: hdr(m, 'message-id')?.trim() ?? null, references: hdr(m, 'references'), replyTo: parseAddress(hdr(m, 'reply-to')).email || null,
    fromMe: !!from.email && from.email === ownerEmail.toLowerCase() || (m.labelIds ?? []).includes('SENT'), bounce, auto,
    snippet: (oneLine(replyText(m, SNIPPET_MAX)) || oneLine(cutQuote(unescapeHtml(m.snippet ?? '')))).slice(0, SNIPPET_MAX),
  };
}

export type ThreadVerdict =
  | { kind: 'none' }
  | { kind: 'bounce'; msg: Extracted }
  | { kind: 'reply'; msg: Extracted; answered: boolean };
/** Mira SOLO los mensajes de un hilo que RepMe envió: rebote, respuesta de la persona (y si ya se contestó después) o nada. */
export function judgeThread(messages: GmailMessage[], ownerEmail: string): ThreadVerdict {
  const ex = messages.map(m => extractMessage(m, ownerEmail)).sort((a, b) => a.at - b.at);
  const bounce = [...ex].reverse().find(e => e.bounce);
  if (bounce) return { kind: 'bounce', msg: bounce };
  const inbound = [...ex].reverse().find(e => !e.fromMe);
  if (!inbound) return { kind: 'none' };
  const answered = ex.some(e => e.fromMe && e.at > inbound.at);
  return { kind: 'reply', msg: inbound, answered };
}

// ---------------------------------------------------------------- cuerpo (solo en memoria)
const b64 = (d: string) => Buffer.from(d, 'base64url').toString('utf8');
const stripHtml = (h: string) => unescapeHtml(h.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ');
/** Cuts the quoted previous message ("El … escribió:", "On … wrote:", "Original message") from a text. */
export const cutQuote = (t: string) => { const cut = t.search(/(\bel\s(?:(?:lun|mar|mi[eé]|jue|vie|s[aá]b|dom)[a-zé.]*,?\s+)?\d{1,2}\s(?:de\s)?[a-záé]{3,}[\s\S]{0,140}?escribi[oó]:|\bon\s(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(?:\d{1,2}\s)?[a-z]{3,}\s+\d{1,2}[\s\S]{0,140}?wrote:|^\s*-{2,}\s*(original message|mensaje original)|^\s*de:\s.+\n\s*enviado:)/im); return cut > 0 ? t.slice(0, cut) : t; };
/** Texto del mensaje (text/plain preferido) sin la cita del hilo anterior ("El … escribió:", "On … wrote:", líneas ">"), máx. `max` caracteres. */
export function replyText(m: GmailMessage, max = 1500): string {
  const plain: string[] = []; const html: string[] = [];
  const walk = (p?: GmailPart) => {
    if (!p) return;
    if (p.body?.data && !p.filename) { if (/text\/plain/i.test(p.mimeType ?? '')) plain.push(b64(p.body.data)); else if (/text\/html/i.test(p.mimeType ?? '')) html.push(b64(p.body.data)); }
    (p.parts ?? []).forEach(walk);
  };
  walk(m.payload);
  let t = (plain.length ? plain.join('\n') : stripHtml(html.join('\n'))).replace(/\r\n?/g, '\n');
  t = cutQuote(t);
  t = t.split('\n').filter(l => !/^\s*>/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return t.slice(0, max);
}

// ---------------------------------------------------------------- redacción de la respuesta
export const CLASSES = ['interested', 'asks_info', 'proposes_times', 'declines', 'out_of_office', 'other'] as const;
export type ReplyClass = (typeof CLASSES)[number];
export type Lang = 'es' | 'en';
const ES_W = /\b(hola|gracias|saludos|que|qué|para|con|una|un|los|las|por|estoy|tengo|podemos|podés|puedes|semana|buena|idea|jueves|mañana|lunes|martes|miércoles|viernes|disponible|reunión)\b/gi;
const EN_W = /\b(hi|hello|thanks|thank|regards|the|and|you|your|would|could|week|available|tomorrow|monday|tuesday|wednesday|thursday|friday|meeting|sounds|great|idea|best)\b/gi;
/** Idioma de la conversación a partir de los textos (mensaje original del usuario + respuesta recibida). Empate o poco texto: español. */
export function detectLang(...texts: string[]): Lang {
  const t = texts.join('\n');
  return (t.match(EN_W)?.length ?? 0) > (t.match(ES_W)?.length ?? 0) ? 'en' : 'es';
}
const firstName = (full: string) => String(full ?? '').trim().split(/\s+/)[0] ?? '';
const meetingLine = (url: string, lang: Lang) => (lang === 'es' ? `Si te queda cómodo, podés elegir un horario acá: ${url}` : `If it suits you, pick a time here: ${url}`);
/** A phone number as typed (+54 9 341 ...): digits, spaces, dashes, parentheses and a leading +; anything else is refused. */
export const cleanWhatsapp = (v: unknown): string | null => { const s = String(v ?? '').trim(); return /^\+?[\d][\d\s().-]{6,24}$/.test(s) ? s : null; };
const altLine = (url: string, lang: Lang) => (lang === 'es' ? `Y si te viene mejor por videollamada, acá podés elegir un horario online: ${url}` : `Or if a video call suits you better, you can pick an online time here: ${url}`);
/** Quita lo que el modelo no debe escribir: links (los agrega el servidor), guiones largos, emojis. */
export const cleanParagraph = (p: string) => p.replace(/https?:\/\/\S+/gi, '').replace(/\s+[—–]\s+/g, ', ').replace(/[—–]/g, '-').replace(/\p{Extended_Pictographic}/gu, '').replace(/[ \t]{2,}/g, ' ').trim();
const PLACEHOLDER = /\[[^\]]{1,40}\]|\{\{.*?\}\}|<[A-Za-z ]{2,30}>|\bXXX\b|lorem ipsum/i;
/** Arma el email de respuesta: saludo + párrafos del modelo + (si corresponde) línea con el link de agenda + cierre y firma. El link lo pone SOLO el servidor.
 *  Sin párrafos válidos devuelve null (nunca se inventa un texto). Rechazo o fuera de oficina: nunca lleva link. */
/** Línea fija que agrega el servidor cuando la persona ya dejó su WhatsApp: se coordina por ahí (sin link de agenda en el email). */
export const waCoordLine = (lang: Lang) => (lang === 'es' ? 'Te escribo por WhatsApp para coordinar.' : "I'll message you on WhatsApp to coordinate.");
export const hasWaCoordLine = (body: string) => body.includes(waCoordLine('es')) || body.includes(waCoordLine('en'));
export function assembleReply(o: { name: string; paragraphs: string[]; classification: ReplyClass; wantsMeeting: boolean; link: string | null; /** the OTHER kind of link (video call when the main one is the in-person coffee), offered as an alternative */ altLink?: string | null; /** the owner's own WhatsApp (profile.whatsapp_number), added as a last resort contact */ whatsapp?: string | null; /** the person already left their WhatsApp in the thread: coordinate there (no booking link, no "just in case" number) */ theirWa?: boolean; lang: Lang; signature: string }): string | null {
  const paras = o.paragraphs.map(cleanParagraph).filter(Boolean).slice(0, 3);
  if (!paras.length || o.classification === 'out_of_office') return null;
  if (paras.some(p => PLACEHOLDER.test(p))) return null;
  const fn = firstName(o.name);
  const greeting = o.lang === 'es' ? (fn ? `Hola ${fn},` : 'Hola,') : (fn ? `Hi ${fn},` : 'Hi,');
  const viaWa = !!o.theirWa && o.classification !== 'declines';
  const withLink = !viaWa && o.wantsMeeting && !!o.link && o.classification !== 'declines';
  const close = o.lang === 'es' ? 'Saludos,' : 'Best,';
  const alt = withLink && o.altLink && o.altLink !== o.link ? [altLine(o.altLink, o.lang)] : [];
  const wa = cleanWhatsapp(o.whatsapp);
  const waLine = viaWa ? [waCoordLine(o.lang)] : wa && o.classification !== 'declines' ? [o.lang === 'es' ? `Por las dudas, mi WhatsApp es ${wa}` : `Just in case, my WhatsApp is ${wa}`] : [];
  return [greeting, ...paras, ...(withLink ? [meetingLine(o.link!, o.lang)] : []), ...alt, ...waLine, `${close}\n${o.signature}`.trim()].join('\n\n');
}
/** Qué pasa con la oportunidad al enviar la respuesta: propuso reunión → meeting_proposed; rechazo → closed; otro caso: sigue 'replied'. */
export function statusAfterReply(o: { classification: ReplyClass | null; wantsMeeting: boolean; bodyHasLink: boolean; /** café presencial con la opción "link solo online": no lleva link a propósito */ noLinkByChoice?: boolean }): 'meeting_proposed' | 'closed' | 'replied' {
  if (o.classification === 'declines') return 'closed';
  if (o.wantsMeeting && (o.bodyHasLink || o.noLinkByChoice)) return 'meeting_proposed';
  return 'replied';
}

// ---------------------------------------------------------------- tipo de respuesta sugerido (reglas fijas, sin IA, sin costo)
const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Primera impresión de una respuesta recibida con reglas simples (es/en). null = no se puede decir. Es solo una sugerencia: el tipo definitivo lo da la IA al redactar. */
export function quickClass(text: string | null | undefined): ReplyClass | null {
  const t = plain(String(text ?? ''));
  if (!t.trim()) return null;
  if (/fuera de (la )?oficina|out of (the )?office|respuesta automatica|automatic reply|auto-?reply/.test(t)) return 'out_of_office';
  if (/no (me )?interesa|no estoy interesad|no gracias|por ahora no|no es (el )?momento|no me sirve|no tengo (tiempo|interes)|not interested|no thanks|no thank you|not a (good )?fit|pass on this/.test(t)) return 'declines';
  if (/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo|manana|esta semana|la semana que viene|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|this week|next week)\b|\b\d{1,2}(:\d{2})?\s?(hs|h|am|pm)\b|disponible|available|calendly|mi agenda|my calendar/.test(t)) return 'proposes_times';
  if (/me (parece|suena) (bien|buena|genial|perfecto)|me interesa|\b(claro|dale|perfecto|con gusto|encantad[oa]|sounds (good|great)|happy to|love to|great idea)\b|let'?s (do|chat|talk|meet)|buena idea|^\s*si\b/.test(t)) return 'interested';
  if (/\?|mas info|more info|detalles|details|de que se trata|cuentame|contame|how does it work/.test(t)) return 'asks_info';
  return null;
}

// ---------------------------------------------------------------- conversación (solo en memoria, nunca se guarda)
export type ConversationItem = { id: string; fromMe: boolean; at: number; name: string; text: string };
/** Los últimos `max` mensajes del hilo, del más viejo al más nuevo, con el texto sin la cita anterior. */
export function conversationOf(messages: GmailMessage[], ownerEmail: string, max = 6): ConversationItem[] {
  return messages.map(m => { const e = extractMessage(m, ownerEmail); return { id: e.id, fromMe: e.fromMe, at: e.at, name: e.fromName || e.fromEmail, text: replyText(m, 1500) || e.snippet }; })
    .filter(x => x.text).sort((a, b) => a.at - b.at).slice(-max);
}

// ---------------------------------------------------------------- seguimiento del día 7 y cierre del día 14 (plantilla fija, sin IA)
export type FollowUpKind = 'follow_up' | 'close';
export const POSTPONE_DAYS = 3;
/** Texto corto del seguimiento (día 7) o del cierre amable (día 14), en el idioma de la conversación. El link de agenda va solo si existe; nunca se inventan datos. */
export function followUpTemplate(o: { kind: FollowUpKind; name: string; lang: Lang; link: string | null; signature: string }): string {
  const fn = firstName(o.name); const es = o.lang === 'es';
  const greeting = es ? (fn ? `Hola ${fn},` : 'Hola,') : (fn ? `Hi ${fn},` : 'Hi,');
  const link = httpsUrl(o.link);
  const body = o.kind === 'follow_up'
    ? (es ? [`Retomo mi mensaje anterior por si se te pasó entre tantos. Si te interesa charlar, ${link ? `podés elegir un horario acá: ${link}` : 'decime y coordinamos'}.`, 'Y si no es el momento, no hay problema.']
          : [`Following up on my previous message in case it got lost. If you'd like to chat, ${link ? `you can pick a time here: ${link}` : 'let me know and we can set it up'}.`, 'And if now is not the time, no worries.'])
    : (es ? ['Imagino que andás con mucho trabajo, así que no te escribo más por este tema. Si más adelante te hace sentido, acá estoy.', 'Mucho éxito con lo que están haciendo.']
          : ["I imagine you are busy, so I will not write again about this. If it makes sense down the road, I am here.", 'Best of luck with everything you are working on.']);
  return [greeting, ...body, `${es ? 'Saludos,' : 'Best,'}\n${o.signature}`.trim()].join('\n\n');
}
