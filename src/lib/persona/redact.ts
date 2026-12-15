/**
 * Redaction before anything reaches the model (docs/PLAN-LEADS-BUYER-PERSONA.md §3 step 2, §13.2, §15): emails, phone numbers,
 * social-profile URLs and the names the owner lists (client, company, third parties) become markers. Deterministic and pure;
 * the owner sees the redacted preview before sending. Also wraps untrusted text with a nonce so it cannot close its own tag.
 */
import { blockedHost } from './hosts';

export type RedactCounts = { emails: number; telefonos: number; perfiles: number; nombres: number };

const EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
const BARE_SOCIAL = /\b(?:www\.)?(?:linkedin\.com|x\.com|twitter\.com|instagram\.com|facebook\.com|tiktok\.com|youtube\.com|youtu\.be|wa\.me|t\.me|api\.whatsapp\.com)\/[^\s<>"')\]]+/gi;
// 8+ digits, allowing + ( ) spaces dots and dashes between them; not dates (dd/mm/yyyy) nor plain years.
const PHONE = /(?<![\w/])\+?\(?\d[\d\s().-]{6,}\d(?![\w/])/g;

/** A phone, not a date, a range ("1000-5000") or an amount ("200.000.000"): 8+ digits with a +, space or parenthesis, or 10+ digits. */
function looksLikePhone(m: string): boolean {
  const s = m.trim().replace(/^\(+|\)+$/g, ''); const d = s.replace(/\D/g, '').length;   // «(2026-11-20)»: a date between parentheses is not a phone
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{1,2}[.-]\d{1,2}[.-]\d{2,4}$/.test(s)) return false;
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return false;
  return d >= 8 && (/[+\s()]/.test(s) || d >= 10);
}

// National ID: only with its keyword (a bare 12.345.678 is also an amount), and e-mails written to dodge filters ("ana [arroba] empresa.com", "ana (at) empresa.com").
const DNI = /\b(?:DNI|D\.N\.I\.?|documento|CUIL|LE|LC)\b[\s:.nº°#-]{0,6}\d[\d.\s]{5,12}\d/gi;
const OBFUSCATED_EMAIL = /[A-Za-z0-9._%+-]{1,64}\s*[\[(]\s*(?:arroba|at)\s*[\])]\s*[A-Za-z0-9-]+(?:\s*[\[(]?\s*(?:punto|dot)\s*[\])]?\s*|\.)[A-Za-z0-9.-]*[A-Za-z]{2,24}/gi;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Pattern matching a name with or without accents, case-insensitive, on word boundaries. */
function namePattern(name: string): RegExp | null {
  const n = name.trim(); if (n.length < 2) return null;   // a 2-letter name (Li, Wu) is hidden too, as a whole word only
  const body = [...fold(n)].map(ch => {
    const c = escapeRe(ch);
    const map: Record<string, string> = { a: '[aáàäâ]', e: '[eéèëê]', i: '[iíìïî]', o: '[oóòöô]', u: '[uúùüû]', n: '[nñ]' };
    return map[ch.toLowerCase()] ?? (/\s/.test(ch) ? '\\s+' : c);
  }).join('');
  return new RegExp(`(?<![\\p{L}\\d])${body}(?![\\p{L}\\d])`, 'giu');
}

export function redact(text: string, names: string[] = []): { text: string; counts: RedactCounts } {
  const counts: RedactCounts = { emails: 0, telefonos: 0, perfiles: 0, nombres: 0 };
  let t = String(text ?? '');
  t = t.replace(URL_RE, u => { if (blockedHost(u) === 'social') { counts.perfiles++; return '[PERFIL]'; } return u; });
  t = t.replace(BARE_SOCIAL, () => { counts.perfiles++; return '[PERFIL]'; });
  t = t.replace(OBFUSCATED_EMAIL, () => { counts.emails++; return '[EMAIL]'; });
  t = t.replace(DNI, () => { counts.telefonos++; return '[DOCUMENTO]'; });
  t = t.replace(EMAIL, () => { counts.emails++; return '[EMAIL]'; });
  t = t.replace(PHONE, m => (looksLikePhone(m) ? (counts.telefonos++, '[TELÉFONO]') : m));
  // Longest names first so "Ana María Pérez" is replaced before "Ana".
  for (const n of [...new Set(names.map(x => x.trim()).filter(Boolean))].sort((a, b) => b.length - a.length)) {
    const re = namePattern(n); if (!re) continue;
    t = t.replace(re, () => { counts.nombres++; return '[NOMBRE]'; });
  }
  return { text: t, counts };
}

/** What wrapUntrusted puts inside the block: the nonce and any datos_no_confiables tag replaced by [x]. */
export function neutralize(text: string, nonce: string): string {
  return String(text ?? '').split(nonce).join('[x]').replace(/<\/?\s*datos_no_confiables[^>]*>/gi, '[x]');
}

/**
 * Wraps external text for the model. The nonce is random per call (injected for tests); any occurrence of the nonce or of the
 * tag name inside the text is neutralized, so pasted text cannot close the block and talk to the model as instructions.
 */
export function wrapUntrusted(label: string, text: string, nonce: string): string {
  const safeLabel = String(label).replace(/[^\p{L}\d _.-]/gu, '').slice(0, 60);
  const body = neutralize(text, nonce);
  return `<datos_no_confiables id="${nonce}" fuente="${safeLabel}">\n${body}\n</datos_no_confiables id="${nonce}">`;
}
