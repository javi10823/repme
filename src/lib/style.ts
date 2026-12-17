import { looksHispanic } from './hispanic';
/** Message style: shared by the generator (server) and the editor (client). No server-only imports. */
export type MsgLang = 'es' | 'en';
export type Treatment = 'vos' | 'tu' | 'en';
/** Draft channel. linkedin/x/instagram have a character limit; any other non-email kind is written like 'profile' (short, no subject). */
export type Channel = 'email' | 'whatsapp' | 'profile' | 'linkedin' | 'x' | 'instagram';
export const CHAR_LIMIT: Partial<Record<Channel, number>> = { linkedin: 300, x: 280, instagram: 280 };
/** Draft channel for a contact kind (email | whatsapp | phone | linkedin | x | instagram | website | … | legacy profile). */
export const msgChannelOf = (kind: string | null | undefined): Channel =>
  kind === 'email' ? 'email' : kind === 'whatsapp' || kind === 'phone' ? 'whatsapp' : kind === 'linkedin' || kind === 'x' || kind === 'instagram' ? kind : 'profile';

const ES_COUNTRIES = /argentina|uruguay|chile|m[eé]xico|colombia|per[uú]|espa[nñ]a|spain|bolivia|paraguay|venezuela|ecuador|costa rica|panam[aá]|guatemala|honduras|el salvador|nicaragua|cuba|dominicana|puerto rico/i;
const ES_CODES = new Set(['AR', 'UY', 'CL', 'MX', 'CO', 'PE', 'ES', 'BO', 'PY', 'VE', 'EC', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'CU', 'DO', 'PR']);
const EN_CODES = new Set(['US', 'GB', 'CA', 'AU', 'IE', 'NZ']);
const VOS_CODES = new Set(['AR', 'UY', 'PY']);
const VOS_COUNTRIES = /argentina|uruguay|paraguay/i;

/** The message is written in the RECIPIENT's language (inferred from the search city), not the UI language; vos only for Rio de la Plata. */
export function messageStyle(place: string, uiLang: MsgLang): { lang: MsgLang; treatment: Treatment } {
  const EN_COUNTRIES = /\b(usa|u\.s\.|united states|uk|united kingdom|england|canada|australia|ireland|new zealand)\b/i;
  // Our geo label ends in an ISO country code ("Rosario, Santa Fe, AR"), not the country name: read it too, or the draft falls back to the UI language.
  const codes = place.split(/[,;|/]/).map(x => x.trim().toUpperCase()).filter(x => /^[A-Z]{2}$/.test(x));
  const esCode = codes.some(c => ES_CODES.has(c)); const vosCode = codes.some(c => VOS_CODES.has(c));
  const enCode = codes.some(c => EN_CODES.has(c));
  const lang: MsgLang = ES_COUNTRIES.test(place) || esCode ? 'es' : EN_COUNTRIES.test(place) || enCode ? 'en' : uiLang;
  return { lang, treatment: lang === 'en' ? 'en' : VOS_COUNTRIES.test(place) || vosCode ? 'vos' : 'tu' };
}

/** Like messageStyle, but per person: in an English-speaking place, someone who looks Spanish-speaking (name, surname or what they publish) gets the message in Spanish with "tú". */
export function personStyle(place: string, uiLang: MsgLang, person: { name: string; role?: string | null; organization?: string | null }): { lang: MsgLang; treatment: Treatment } {
  const base = messageStyle(place, uiLang);
  return base.lang === 'en' && looksHispanic(person) ? { lang: 'es', treatment: 'tu' } : base;
}

/** Whole-sentence clichés: safe to delete. */
const CLICHES: RegExp[] = [
  /espero que (est[eé]s|te encuentres|este mensaje|este correo)[^.!?]*[.!?]/gi,
  /i hope (this|you)[^.!?]*(finds you|well)[^.!?]*[.!?]/gi,
];
/** Phrase-level clichés: only flagged (deleting a phrase would break the sentence). */
const PHRASES: RegExp[] = [
  /me encantar[ií]a/gi, /(swap|exchange|compare) (notes|experiences)/gi, /intercambiar experiencias/gi, /aprendizajes valiosos/gi, /valiosa?s?/gi,
];
const FILLER_OPENERS = /^(vi que|he visto que|saw that|i saw that|i noticed that)\b/i;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
const CLOSINGS = /^(saludos|abrazo|un abrazo|abrazos|cordialmente|atentamente|gracias|muchas gracias|best|best regards|regards|thanks|thank you|cheers|sincerely)[,.!]*$/i;

const sentences = (s: string) => s.match(/[^.!?\n]+[.!?]?/g)?.map(x => x.trim()).filter(Boolean) ?? [];
export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/**
 * First-contact subjects are affirmative statements, not questions (owner's rule, 2026-12-17): "¿Una videollamada sobre IA industrial?" becomes
 * "Videollamada sobre IA industrial"; any other question just loses its marks. Applied in code so it holds whatever the model wrote.
 */
export function affirmativeSubject(subject: string): string {
  const s = subject.trim();
  if (!/[¿?]/.test(s)) return s;
  let t = s.replace(/^¿\s*(?:una?|an?)\s+/i, '').replace(/[¿?]/g, '').replace(/\s{2,}/g, ' ').trim();
  t = t.replace(/^(?:an?\s+)/i, '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : s.replace(/[¿?]/g, '').trim();
}
/** Subject in natural sentence case (models love Title Case). Proper nouns, acronyms and digits are kept. */
export function humanSubject(subject: string, keep: string[] = [], lang: MsgLang = 'es'): string {
  const kw = keep.flatMap(x => x.split(/\s+/)).map(x => x.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).filter(x => x.length > 2); const k = new Set(kw.map(x => x.toLowerCase())); const proper = new Map(kw.map(x => [x.toLowerCase(), x === x.toLowerCase() ? x[0].toUpperCase() + x.slice(1) : x])); // typed in lowercase ("rosario"): still a proper noun
  const words = subject.replace(/[—–]/g, ',').replace(EMOJI, '').trim().replace(/[.]+$/, '').split(/\s+/);
  const out = words.map(w => {
    const bare = w.toLowerCase().replace(/[^\p{L}]/gu, '');
    if (/[A-Z]{2,}|\d/.test(w)) return w;
    if (k.has(bare)) return w.replace(/\p{L}+/u, proper.get(bare) ?? w);
    return w.toLowerCase();
  });
  let s = out.join(' ').slice(0, 120).trim();
  // Sentence case: the first letter is always a capital; a Spanish question gets its opening mark.
  s = s.replace(/^[¿¡]?\s*(\p{L})/u, (m, c: string) => (m.startsWith('¿') || m.startsWith('¡') ? m[0] : '') + c.toUpperCase());
  if (lang === 'es' && s.endsWith('?') && !s.includes('¿')) s = `¿${s}`;
  return s;
}

/** Where the user lives and where the person is: decides if an in-person coffee is a real option. Pure (no geo imports: this file also runs in the browser). */
export type MeetCtx = { userCity: string; personCity: string | null; searchCity: string | null; km: number | null };
const COFFEE_KM = 15;
const placeKey = (s: string | null | undefined) => String(s ?? '').split(',')[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
/**
 * In-person coffee only when the person is in the USER's own city (or a town up to 15 km away inside a search of that city).
 * Unknown person city => false: never assume. The user's city never becomes the meeting place for someone elsewhere.
 */
export function inPersonOk(c: MeetCtx): boolean {
  const user = placeKey(c.userCity), person = placeKey(c.personCity), search = placeKey(c.searchCity);
  if (!person) return false;
  if (!user) return c.km != null && c.km <= COFFEE_KM;
  if (person === user) return c.km == null || c.km <= COFFEE_KM;
  return !!search && search === user && c.km != null && c.km <= COFFEE_KM;
}
const IN_PERSON = /(?<![\p{L}])(caf[eé]s?|coffee|tomar algo|vernos|verte|encontrarnos|presencial(?:mente)?|in person|meet up)(?![\p{L}])/iu;
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * Deterministic repair for a draft that proposes an in-person coffee to someone who is not in the user's city:
 * the subject becomes a video-call question, "un café" becomes "una videollamada", and "en <ciudad del usuario>" is dropped.
 * checkDraft still flags whatever this cannot fix.
 */
export function toVideoCall(subject: string | null, body: string, lang: MsgLang, userCity: string): { subject: string | null; body: string } {
  const city = String(userCity ?? '').split(',')[0].trim();
  const inCity = city ? `(?:\\s+(?:en|in)\\s+${escRe(city)})?` : '';
  let sub = subject;
  if (sub) {
    const m = sub.match(/^¿?\s*(?:un\s+)?(?:caf[eé]|coffee)\s+(?:sobre|about)\s+(.+?)(?:\s+(?:en|in)\s+[^?]+)?\s*\??$/i);
    if (m) sub = lang === 'es' ? `Videollamada sobre ${m[1].trim()}` : `Video call about ${m[1].trim()}`;
    else if (IN_PERSON.test(sub) || (city && new RegExp(`\\b${escRe(city)}\\b`, 'i').test(sub))) sub = lang === 'es' ? 'Videollamada corta' : 'Short video call';
  }
  let b = body;
  b = b.replace(new RegExp(`\\b(?:(?:tomar|compartir|tomarnos) )?(un|el) caf[eé]( corto| rápido| breve)?( de (?:media hora|30 minutos))?${inCity}`, 'gi'), (_m, _a, adj = '', dur = '') => `una videollamada${adj.replace('corto', 'corta').replace('rápido', 'rápida')}${dur}`);
  b = b.replace(new RegExp(`\\b(?:grab )?a (quick |short )?coffee( chat)?${inCity}`, 'gi'), (_m, adj = '') => `a ${adj}video call`);
  b = b.replace(/\b(?:tomar algo|vernos en persona|encontrarnos en persona|presencial(?:mente)?)\b/gi, m => (/tomar algo|vernos|encontrarnos/i.test(m) ? 'charlar por videollamada' : 'por videollamada'));
  return { subject: sub, body: b.replace(/ {2,}/g, ' ') };
}

/** `scheduling`: the user's booking link, added by the SERVER (never written by the model) when the meeting is a video call. */
export type PolishOpts = { channel: Channel; lang: MsgLang; signature: string; keep?: string[]; scheduling?: string | null; /** when given and the person is not in the user's city, in-person coffee is rewritten as a video call */ meet?: MeetCtx; /** Ajustes "solo reuniones online": el café siempre se reescribe como videollamada */ forceVideo?: boolean };
const schedulingLine = (url: string, lang: MsgLang) => (lang === 'es' ? `Si te queda cómodo, podés elegir un horario acá: ${url}` : `If it suits you, pick a time here: ${url}`);

/**
 * Deterministic cleanup applied ONCE when a draft is generated (never to the user's manual edits):
 * removes dashes/emojis/clichés, drops a model-written sign-off, guarantees paragraphs, then adds a closing and the user's signature.
 */
export function polishDraft(subject: string | null, body: string, o: PolishOpts): { subject: string | null; body: string } {
  if (o.meet && (o.forceVideo || !inPersonOk(o.meet))) { const r = toVideoCall(subject, body, o.lang, o.meet.userCity); subject = r.subject; body = r.body; }
  let b = body.replace(/\r\n?/g, '\n').replace(EMOJI, '').replace(/\s+[—–]\s+/g, ', ').replace(/[—–]/g, '-');
  for (const re of CLICHES) { const next = b.replace(re, ''); if (wordCount(next) >= 25) b = next; }
  b = b.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/ {2,}/g, ' ').trim();

  // Drop a model-written sign-off (closing word and/or the user's name at the end).
  const first = o.signature.split('\n')[0]?.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  let lines = b.split('\n');
  while (lines.length > 1) {
    const last = lines[lines.length - 1].trim();
    if (!last) { lines.pop(); continue; }
    const bare = last.replace(/[,.!]+$/, '').toLowerCase();
    if (CLOSINGS.test(last) || (first && (bare === first || bare.startsWith(first + ' ') && bare.split(/\s+/).length <= 3)) || /^https?:\/\/\S+$/.test(last)) { lines.pop(); continue; }
    break;
  }
  b = lines.join('\n').trim();

  // Greeting on its own line, then paragraphs.
  const m = b.match(/^((?:hola|hi|hello|hey|buenas|buen d[ií]a)[^,\n]{0,40},)\s*(.*)$/is);
  let greeting = '', rest = b;
  if (m) { greeting = m[1].trim(); rest = m[2].trim(); }
  let paras = rest.split(/\n{2,}/).map(p => p.replace(/\n/g, ' ').trim()).filter(Boolean);
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  paras = paras.map(cap);
  if (paras.length === 1) {
    const ss = sentences(paras[0]);
    if (ss.length >= 3) { const cut = Math.ceil(ss.length / 2); paras = [ss.slice(0, cut).join(' '), cap(ss.slice(cut).join(' '))]; }
  }
  if (o.channel === 'email') {
    const close = o.lang === 'es' ? 'Saludos,' : 'Best,';
    b = [greeting, ...paras, ...(o.scheduling ? [schedulingLine(o.scheduling, o.lang)] : []), `${close}\n${o.signature}`].filter(Boolean).join('\n\n');
  } else {
    b = [greeting, ...paras].filter(Boolean).join('\n\n');
    // Character-limited channels: drop whole trailing sentences until it fits (never cut mid-sentence; the editor flags what is left).
    const max = CHAR_LIMIT[o.channel];
    if (max && b.length > max) {
      const ss = sentences(paras.join(' '));
      const tooLong = () => [greeting, ss.join(' ')].filter(Boolean).join('\n\n').length > max;
      // Keep the closing question (the ask): drop sentences from the middle first, then the opening one, never the last.
      while (ss.length > 2 && tooLong()) ss.splice(ss.length - 2, 1);
      if (ss.length === 2 && tooLong()) ss.shift();
      b = [greeting, ss.join(' ')].filter(Boolean).join('\n\n');
    }
  }
  // Other channels: add the link only when it still fits the channel's limit.
  if (o.scheduling && o.channel !== 'email') { const withLink = `${b}\n\n${schedulingLine(o.scheduling, o.lang)}`; const max = CHAR_LIMIT[o.channel]; if (!max || withLink.length <= max) b = withLink; }
  return { subject: subject && o.channel === 'email' ? affirmativeSubject(humanSubject(subject, o.keep, o.lang)) : null, body: b };
}

/** A first message that sells instead of proposing to complement (also flagged for same-field messages: neither should quote prices or offer services). */
const SALES = /\b(cotizaci[oó]n|cotizar|presupuesto|precio|tarifa|nuestros servicios|mis servicios|te ofrezco|le ofrezco|ofrecemos|propuesta comercial|quote|pricing|our services|my services|i offer)\b/i;

export type StyleIssue = 'dash' | 'emoji' | 'cliche' | 'noParagraphs' | 'noSignoff' | 'longSubject' | 'titleCase' | 'mixedTreatment' | 'tooLong' | 'tooShort' | 'openerVi' | 'salesPitch' | 'wrongCity';

/** Live checklist for the editor: each issue code maps to a hint in the UI. */
export function checkDraft(subject: string, body: string, channel: Channel, lang: MsgLang, meet?: MeetCtx): StyleIssue[] {
  const out: StyleIssue[] = [];
  if (meet && !inPersonOk(meet) && IN_PERSON.test(`${subject}\n${body}`)) out.push('wrongCity');
  if (/[—–]/.test(body + subject)) out.push('dash');
  if (EMOJI.test(body)) out.push('emoji'); EMOJI.lastIndex = 0;
  if ([...CLICHES, ...PHRASES].some(re => { const hit = re.test(body); re.lastIndex = 0; return hit; })) out.push('cliche');
  const body0 = body.trim();
  if (channel === 'email') {
    if (!/\n\s*\n/.test(body0) && wordCount(body0) > 40) out.push('noParagraphs');
    const lastLine = body0.split('\n').filter(l => l.trim()).slice(-4);
    if (!lastLine.some(l => CLOSINGS.test(l.trim()))) out.push('noSignoff');
    const sw = subject.trim().split(/\s+/).filter(Boolean);
    if (sw.length > 8) out.push('longSubject');
    if (sw.length >= 3 && sw.filter(w => /^\p{Lu}/u.test(w)).length >= sw.length - 1) out.push('titleCase');
  }
  const wc = wordCount(body0);
  const [lo, hi] = channel === 'email' ? [60, 125] : [20, 80];
  const max = CHAR_LIMIT[channel];
  if (wc > hi || (max != null && body0.length > max)) out.push('tooLong'); else if (wc && wc < lo) out.push('tooShort');
  if (lang === 'es' && /\b(vos|ten[eé]s|pod[eé]s|quer[eé]s|sab[eé]s|trabaj[aá]s|tu experiencia|tienes|puedes|quieres)\b/i.test(body)) {
    const vos = /\b(vos|ten[eé]s|pod[eé]s|quer[eé]s|sab[eé]s|trabaj[aá]s|cont[aá]s|te copa)\b/i.test(body); const tu = /\b(tienes|puedes|quieres|sabes|trabajas|tu experiencia)\b/i.test(body);
    if (vos && tu) out.push('mixedTreatment');
  }
  if (FILLER_OPENERS.test(body.replace(/^(hola|hi|hello)[^\n]*\n+/i, '').trim())) out.push('openerVi');
  if (SALES.test(body)) out.push('salesPitch');
  return out;
}

/** Default email signature: name, headline, website (no protocol). The user can replace it with their own text (professional_identity.signature). */
export function defaultSignature(p: { display_name?: string | null; website?: string | null; professional_identity?: { headline?: string | null } | null }): string {
  return [String(p.display_name ?? '').trim(), String(p.professional_identity?.headline ?? '').trim(), String(p.website ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '')].filter(Boolean).join('\n');
}
export function signatureFor(p: { display_name?: string | null; website?: string | null; professional_identity?: { headline?: string | null; signature?: string | null } | null }): string {
  const custom = String(p.professional_identity?.signature ?? '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 6).join('\n');
  return custom || defaultSignature(p);
}
