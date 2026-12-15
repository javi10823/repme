/** WhatsApp que la persona dejó escrito en su respuesta por email (docs/PLAN-SEGUIMIENTOS.md). PURO: sin red, sin base, sin OpenAI, sin Buffer (se importa también desde el cliente).
 *  Solo se leen mensajes de la PERSONA; nunca se inventa un número ni se completa un código de área que falta. */
import { httpsUrl, type Lang, type ReplyClass } from './followups';
import { CC_NAMES } from './geo-steps';

export type WaCandidate = { number: string; display: string; excerpt: string; score: number; landline: boolean };
export type WaFound = { candidates: WaCandidate[]; confident: boolean; needsArea: string | null };

const DIAL: Record<string, string> = { AR: '54', UY: '598', CL: '56', ES: '34', US: '1', CA: '1', MX: '52', BR: '55', CO: '57', PE: '51', PY: '595' };
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** País (ISO-2 en mayúsculas) a partir de textos de lugar ("Rosario, Santa Fe, Argentina"), de la etiqueta geo ("Miami, Florida, US") o del prefijo del WhatsApp del dueño. null si nada alcanza. */
export function defaultCountryOf(o: { places?: (string | null | undefined)[]; geoLabel?: string | null; ownerWhatsapp?: string | null }): string | null {
  const hay = ` ${plain((o.places ?? []).filter(Boolean).join(' , '))} `.replace(/[^a-z0-9, ]/g, ' ');
  for (const [cc, names] of Object.entries(CC_NAMES)) for (const n of names) if (n.length > 3 && hay.includes(` ${n} `) && DIAL[cc]) return cc;
  const last = String(o.geoLabel ?? '').split(',').map(x => x.trim()).filter(Boolean).pop() ?? '';
  if (/^[A-Za-z]{2}$/.test(last) && DIAL[last.toUpperCase()]) return last.toUpperCase();
  const w = String(o.ownerWhatsapp ?? '').replace(/\D/g, '');
  if (w.startsWith('598')) return 'UY'; if (w.startsWith('54')) return 'AR'; if (w.startsWith('56')) return 'CL';
  return null;
}

/** Número en formato de wa.me (solo dígitos con país) o un motivo: 'area' = falta el código de área, 'invalid' = no sirve. Sin país conocido solo se aceptan números con + o 00. */
export function normalizeWaNumber(raw: string, cc: string | null): { ok: true; number: string } | { ok: false; why: 'area' | 'invalid' } {
  let s = String(raw ?? '').trim().replace(/^tel:/i, '');
  const intl = /^(\+|00)/.test(s);
  let d = s.replace(/\D/g, ''); if (/^00/.test(s)) d = d.replace(/^00/, '');
  const argLocal = !intl && cc === 'AR';
  if (d.length > 15 || d.length < (argLocal ? 6 : 8)) return { ok: false, why: 'invalid' };
  const bad = { ok: false, why: 'invalid' } as const;
  const ar = (nat0: string) => { // nacional argentino: sin 0 inicial, sin 15
    let n = nat0.replace(/^0/, '');
    if (n.length === 12) { for (const k of [2, 3, 4]) if (n.slice(k, k + 2) === '15') { n = n.slice(0, k) + n.slice(k + 2); break; } }
    if (n.length === 10) return { ok: true, number: `549${n}` } as const;
    if (n.length >= 6 && n.length <= 9) return { ok: false, why: 'area' } as const;
    return bad;
  };
  if (intl) {
    if (d.startsWith('54')) { let r = d.slice(2); if (r.startsWith('9') && r.length === 11) return { ok: true, number: `54${r}` }; return ar(r.replace(/^9/, '')); }
    if (d.startsWith('52') && d.length === 13 && d[2] === '1') return { ok: true, number: `52${d.slice(3)}` };
    return { ok: true, number: d };
  }
  if (!cc || !DIAL[cc]) return bad;
  if (cc === 'AR') return d.startsWith('549') && d.length === 13 ? { ok: true, number: d } : ar(d.startsWith('54') ? d.slice(2) : d);
  const dial = DIAL[cc];
  if (d.startsWith(dial) && d.length >= dial.length + 8) return { ok: true, number: d };
  const n = d.replace(/^0+/, '');
  const len: Record<string, number> = { UY: 8, CL: 9, ES: 9, US: 10, CA: 10, MX: 10, BR: 11, CO: 10, PE: 9, PY: 9 };
  return n.length === len[cc] ? { ok: true, number: dial + n } : bad;
}

const KEYWORD = /(whats\s?app|wsp|wpp|whats|watsap|cel(?:ular)?|m[oó]vil|mobile|cell|mi n[uú]mero|mi tel|escribime|escr[ií]beme|llamame|text me|my number)/i;
const NOT_PHONE = /(dni|cuit|cuil|cbu|cvu|pedido|orden|ticket|factura|nro|n[°º]|numero de|referencia|legajo|cod(?:igo)?\b|\bid\b|\$|usd|us\$|pesos|d[oó]lares)/i;
const LANDLINE = /(fijo|oficina|office|trabajo|interno|int\.?\s?\d|landline|tel[eé]fono fijo)/i;
const CLOSING = /^(saludos|abrazo|un abrazo|abrazos|cordialmente|atentamente|gracias|muchas gracias|best|best regards|regards|thanks|cheers)[,.!]*$/im;
const PHONE_RE = /(?:wa\.me\/|tel:)?(?:\+|00)?\d[\d\s().-]{6,18}\d/gi;

type Hit = { raw: string; at: number; end: number };
function phoneHits(text: string): Hit[] {
  const out: Hit[] = []; PHONE_RE.lastIndex = 0;
  for (let m = PHONE_RE.exec(text); m; m = PHONE_RE.exec(text)) out.push({ raw: m[0], at: m.index, end: m.index + m[0].length });
  return out;
}
const isNoise = (raw: string, before: string, after: string): boolean => {
  const r = raw.replace(/^(wa\.me\/|tel:)/i, '');
  if (/\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(r) || /^\d{4}-\d{2}-\d{2}/.test(r) || /\d{1,2}:\d{2}/.test(r)) return true;      // fecha u hora
  if (/^\d{2}-\d{8}-\d$/.test(r.trim())) return true;                                                                     // CUIT/CUIL
  if (r.replace(/\D/g, '').length > 15) return true;                                                                      // CBU, tarjetas…
  if (/^\d{1,3}(\.\d{3}){2,}$/.test(r.trim())) return true;                                                               // DNI con puntos / montos
  return NOT_PHONE.test(before.slice(-16)) || /^\s*(pesos|usd|d[oó]lares|%)/i.test(after);
};

/** Hasta 3 números candidatos que escribió la persona. Nunca los del dueño (`ownerTexts`, `exclude`). `known` = canales que ya tenías de esa persona (suman puntos). */
export function waCandidatesFrom(o: { texts: string[]; ownerTexts?: string[]; cc: string | null; exclude?: (string | null | undefined)[]; known?: (string | null | undefined)[] }): WaFound {
  const cc = o.cc && DIAL[o.cc] ? o.cc : null;
  const digs = (v: string | null | undefined) => String(v ?? '').replace(/\D/g, '');
  const skip = new Set<string>();
  for (const e of o.exclude ?? []) { const n = normalizeWaNumber(String(e ?? ''), cc ?? 'AR'); skip.add(n.ok ? n.number : digs(e)); }
  for (const t of o.ownerTexts ?? []) for (const h of phoneHits(t)) { const n = normalizeWaNumber(h.raw, cc); if (n.ok) skip.add(n.number); skip.add(digs(h.raw)); }
  const known = new Set((o.known ?? []).map(k => { const n = normalizeWaNumber(String(k ?? ''), cc ?? 'AR'); return n.ok ? n.number : digs(k); }).filter(Boolean));
  const found = new Map<string, WaCandidate>(); let needsArea: string | null = null;
  for (const text of o.texts) {
    const flat = text.replace(/\r\n?/g, '\n');
    const sign = flat.search(CLOSING); const signAt = sign >= 0 ? sign : flat.length;
    for (const h of phoneHits(flat)) {
      const before = flat.slice(Math.max(0, h.at - 40), h.at); const after = flat.slice(h.end, h.end + 25);
      if (isNoise(h.raw, before, after)) continue;
      const n = normalizeWaNumber(h.raw, cc);
      const excerpt = flat.slice(Math.max(0, h.at - 40), Math.min(flat.length, h.end + 30)).replace(/\s+/g, ' ').trim();
      // Sin código de área, o un número local sin país conocido: se le pide al dueño el número completo (nunca se adivina).
      const localNoCountry = !cc && n.ok === false && n.why === 'invalid' && !/^(\+|00)/.test(h.raw.replace(/^(wa\.me\/|tel:)/i, '')) && /^\d{8,11}$/.test(digs(h.raw));
      if (!n.ok) { if ((n.why === 'area' || localNoCountry) && !needsArea && KEYWORD.test(before.slice(-25) + after.slice(0, 10))) needsArea = excerpt; continue; }
      if (skip.has(n.number) || skip.has(digs(h.raw))) continue;
      let score = 0;
      if (/wa\.me\//i.test(h.raw)) score += 5; else if (/^tel:/i.test(h.raw)) score += 1;
      if (KEYWORD.test(before.slice(-25) + after.slice(0, 8))) score += 3;
      if (h.at < signAt) score += 2;
      const landline = LANDLINE.test(before.slice(-22) + after.slice(0, 12));
      if (landline) score -= 3;
      if (known.has(n.number)) score += 2;
      const cur = found.get(n.number);
      if (!cur || score > cur.score) found.set(n.number, { number: n.number, display: displayWa(n.number), excerpt, score, landline });
    }
  }
  const candidates = [...found.values()].sort((a, b) => b.score - a.score).slice(0, 3);
  const confident = candidates.length === 1 ? !candidates[0].landline : candidates.length > 1 && candidates[0].score - candidates[1].score >= 2 && !candidates[0].landline;
  return { candidates, confident, needsArea: candidates.length ? null : needsArea };
}

/** Número legible. Argentina: +54 9 11 5555-0199 (Buenos Aires) o +54 9 341 555-0199 (agrupado de a 3; los dígitos son siempre los mismos). */
export function displayWa(number: string): string {
  if (number.startsWith('549') && number.length === 13) {
    const n = number.slice(3);
    return n.startsWith('11') ? `+54 9 11 ${n.slice(2, 6)}-${n.slice(6)}` : `+54 9 ${n.slice(0, 3)} ${n.slice(3, 6)}-${n.slice(6)}`;
  }
  return `+${number}`;
}

/** Link para abrir WhatsApp con el mensaje escrito; el dueño toca enviar. null si el número no sirve. */
export const waHref = (number: string, text?: string | null): string | null => /^\d{8,15}$/.test(number) ? `https://wa.me/${number}${text?.trim() ? `?text=${encodeURIComponent(text.trim())}` : ''}` : null;

const firstName = (s: string) => String(s ?? '').trim().split(/\s+/)[0] ?? '';

/** Lo ya hablado en el hilo que sirve para el mensaje de WhatsApp. Reglas fijas, sin IA. `days` = días tal como los escribieron (máx. 2). */
export type WaContext = { days: string[]; modality: 'coffee' | 'call' | null; ownerSaidWa: boolean; theyMentionWa: boolean };
const DAY_RE = /\b(?:(?:el|este|el próximo|el proximo|this|next|on)\s+)?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|esta semana|la semana que viene|la pr[oó]xima semana|this week|next week)\b(?:\s+(?:a las|tipo|at|a eso de)\s+\d{1,2}(?:[:.]\d{2})?\s?(?:hs|h|am|pm)?)?/gi;
const WA_WORD = /(whats\s?app|wsp|wpp|whats\b|watsap)/i;
const OWNER_WA = /(te escribo por (whats\s?app|wsp|wpp|ac[aá])|pas[aá]me tu (n[uú]mero|cel|whats)|me pas[aá]s tu (n[uú]mero|cel|whats)|coordinamos por (whats\s?app|wsp|wpp)|i'?ll (text|message) you|send me your number)/i;
export function waContextOf(conv: { fromMe: boolean; text: string }[]): WaContext {
  const theirs = conv.filter(m => !m.fromMe); const mine = conv.filter(m => m.fromMe);
  const daysIn = (ts: string[]) => { const out: string[] = []; for (const t of ts) for (const m of t.matchAll(DAY_RE)) { const d = m[0].trim().replace(/\s+/g, ' '); if (!out.some(x => x.toLowerCase() === d.toLowerCase())) out.push(d); } return out.slice(0, 2); };
  let days = daysIn(theirs.map(m => m.text));
  // La persona respondió a un día que propuso el dueño ("¿coordinamos el lunes?" → "Por supuesto"): vale el día del último mensaje del dueño anterior a su respuesta.
  if (!days.length && theirs.length) { const lastTheirs = conv.lastIndexOf(theirs[theirs.length - 1]); const prevMine = conv.slice(0, lastTheirs).filter(m => m.fromMe).pop(); if (prevMine) days = daysIn([prevMine.text]); }
  const all = conv.map(m => m.text).join('\n');
  const modality = /(videollamada|video ?call|zoom|google meet|\bmeet\b|llamada|una call|\bcall\b)/i.test(all) ? 'call' : /(caf[eé]|cafecito|tomar algo|coffee)/i.test(all) ? 'coffee' : null;
  return { days, modality, ownerSaidWa: mine.some(m => OWNER_WA.test(m.text) || (WA_WORD.test(m.text) && /(escrib|pas[aá]|coordin)/i.test(m.text))), theyMentionWa: theirs.some(m => WA_WORD.test(m.text)) };
}
/** Con el día escrito como "lunes" se agrega el artículo: "el lunes". */
const withArticle = (d: string, es: boolean) => (es && /^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)/i.test(d) ? `el ${d}` : d);

/** Pestaña que abre la tarjeta de una respuesta: WhatsApp si la persona dejó un número usable (o falta solo el código de área) y no es un rechazo; si no, Email. */
export function defaultTab(wa: { candidates: { landline: boolean }[]; needs_area: string | null; text: string | null } | null): 'email' | 'wa' {
  if (!wa || wa.text === null) return 'email';
  return wa.candidates.some(c => !c.landline) || !!wa.needs_area ? 'wa' : 'email';
}

/** Mensaje de WhatsApp según el contexto de la respuesta (plantilla fija, sin IA, sin emojis). null si no corresponde escribir (rechazo o respuesta automática).
 *  `ctx` (opcional): lo ya hablado en el hilo; si hay un día acordado se retoma ese día y no va link de agenda. */
export function waTemplate(o: { cls: ReplyClass | null; name: string; ownerName: string; lang: Lang; remote: boolean; link: string | null; place: string | null; voseo: boolean; ctx?: WaContext | null }): string | null {
  if (o.cls === 'declines' || o.cls === 'out_of_office') return null;
  const es = o.lang === 'es'; const fn = firstName(o.name); const me = firstName(o.ownerName);
  const link = httpsUrl(o.link); const place = String(o.place ?? '').split(',')[0].trim();
  const agreed = !!o.ctx && (o.ctx.ownerSaidWa || o.ctx.theyMentionWa);
  const hi = agreed
    ? (es ? `Hola${fn ? ` ${fn}` : ''}, soy ${me || 'quien te escribió por mail'}. Como quedamos por mail, te escribo por acá.` : `Hi${fn ? ` ${fn}` : ''}, this is ${me || 'the person who emailed you'}. As we said by email, I am writing to you here.`)
    : (es ? `Hola${fn ? ` ${fn}` : ''}, soy ${me || 'quien te escribió'}, te escribí por mail.` : `Hi${fn ? ` ${fn}` : ''}, this is ${me || 'the person who emailed you'}, I wrote to you by email.`);
  const v = (a: string, b: string) => (o.voseo ? a : b);
  if (o.ctx?.days.length) {
    const d = o.ctx.days.map(x => withArticle(x, es)).join(es ? ' o ' : ' or ');
    return es ? `${hi} ¿Seguimos con ${d}? ¿A qué hora te queda bien?` : `${hi} Shall we go with ${d}? What time works for you?`;
  }
  if (agreed && o.cls !== 'asks_info') {
    const what = o.remote || o.ctx?.modality === 'call' ? (es ? 'la videollamada' : 'the video call') : (es ? `el café${place ? ` en ${place}` : ''}` : `the coffee${place ? ` in ${place}` : ''}`);
    return es ? `${hi} ¿Qué día y horario te queda cómodo para ${what}?${link ? ` ${v('Si preferís, elegí', 'Si prefieres, elige')} un horario acá: ${link}` : ''}` : `${hi} What day and time suits you for ${what}?${link ? ` If you prefer, pick a time here: ${link}` : ''}`;
  }
  const when = o.remote
    ? (es ? `¿Te queda bien una videollamada de 30 minutos?${link ? ` ${v('Si querés, elegí', 'Si quieres, elige')} un horario acá: ${link}` : ` ¿${v('Qué día te queda', 'Qué día te viene')} cómodo?`}` : `Would a 30-minute video call work for you?${link ? ` Pick a time here: ${link}` : ' What day suits you?'}`)
    : (es ? `¿${v('Qué día te queda', 'Qué día te viene')} cómodo para tomar un café${place ? ` en ${place}` : ''}?${link ? ` ${v('O elegí', 'O elige')} un horario acá: ${link}` : ''}` : `What day suits you for a coffee${place ? ` in ${place}` : ''}?${link ? ` Or pick a time here: ${link}` : ''}`);
  if (o.cls === 'proposes_times') return es ? `${hi} Vi los horarios que ${v('me proponés', 'me propones')} y te escribo por acá para confirmarlos más rápido. ¿Cuál te queda mejor?` : `${hi} I saw the times you suggested and I am writing here to confirm faster. Which one works best?`;
  if (o.cls === 'asks_info') return es ? `${hi} Gracias por la respuesta. ¿${v('Preferís', 'Prefieres')} que te cuente más por acá o en una llamada corta?` : `${hi} Thanks for your reply. Would you rather I tell you more here, or in a short call?`;
  if (o.cls === 'interested') return `${hi} ${es ? 'Gracias por la respuesta y por pasarme tu número.' : 'Thanks for your reply and for sharing your number.'} ${when}`;
  return es ? `${hi} Vi tu respuesta y te escribo por acá para coordinar más fácil. ¿Cómo te queda mejor seguir?` : `${hi} I saw your reply and I am writing here to coordinate more easily. How would you like to continue?`;
}
