import { normPlace } from './geo';

/** Content checks for the professional gates (docs/audit/AUDITORIA-OPUS-2026-12-12.md M1): the gates used to accept what the evaluator CLAIMED; these look at what the cited page, its host and the claim actually say.
 *  Pure and free: the same functions run in `decide` and in the offline replay (scripts/replay-saved.ts). */
export type EvLite = { kind: string; claim: string; url: string | null; title?: string | null };

const FOREIGN_CC: Record<string, string[]> = { us: ['ar', 'co', 'mx', 'cl', 'uy', 'pe', 'br', 've', 'ec', 'bo', 'py', 'es', 'pt', 'uk', 'fr', 'de', 'it', 'in', 'ca', 'au', 'cn', 'jp', 'ru'], ar: ['co', 'mx', 'cl', 'uy', 'pe', 'br', 'es', 've', 'ec', 'bo', 'py', 'cu', 'cr', 'gt', 'pa', 'do', 'pt', 'uk', 'fr', 'de', 'it'] };
const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname.toLowerCase() : ''; } catch { return ''; } };

/** Host under a country-code domain of ANOTHER country than the search's (e.g. urosario.edu.co for a search in Argentina). */
export function foreignHost(url: string | null, country: string | null): boolean {
  const cc = (country ?? '').toLowerCase(); const bad = FOREIGN_CC[cc]; if (!bad) return false;
  const parts = hostOf(url).split('.'); const last = parts[parts.length - 1] ?? '';
  return bad.includes(last);
}

/** The cited location evidence really ties the person to the city: the claim names it, and the page is not from another country unless the claim names this one. */
export function cityEvidenceOk(ev: EvLite[], city: string, country: string | null, countryNames: string[] = []): boolean {
  const c = normPlace(city); if (!c) return true;
  return ev.some(e => {
    if (e.kind !== 'location') return false;
    const claim = ' ' + normPlace(e.claim) + ' ';
    if (!claim.includes(' ' + c + ' ')) return false;
    return !foreignHost(e.url, country) || countryNames.some(n => claim.includes(' ' + normPlace(n) + ' '));
  });
}

/** Last name token (≥3 letters) of a full name, normalized. */
export function surname(full: string): string {
  const t = normPlace(full).split(' ').filter(Boolean); return t.length > 1 ? t[t.length - 1] : '';
}

/** Identity evidence must name the person (claim, page title or URL slug carry the surname) and the "person" cannot be the organization itself. */
export function identityOk(ev: EvLite[], fullName: string, organization: string | null): boolean {
  if (organization && normPlace(organization) === normPlace(fullName)) return false;
  const s = surname(fullName); if (s.length < 3) return true; // a single token cannot be checked
  return ev.some(e => {
    const words = ' ' + normPlace(`${e.claim} ${e.title ?? ''} ${(e.url ?? '').replace(/[^a-zA-Z0-9]+/g, ' ')}`) + ' ';
    return words.includes(' ' + s + ' ') || normPlace(`${e.title ?? ''}`).includes(s) || (e.url ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(s);
  });
}

/** A model that has no real date writes today's. Evidence dated the day of the run is not evidence of recency. */
export const isRunDate = (date: string | null | undefined, today: string) => !!date && date.slice(0, 10) === today.slice(0, 10);
