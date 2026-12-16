/**
 * Name helpers shared by the page reader and the contact-point validator (pure, no imports, so neither depends on the other).
 * `nameRemainder` is the "rest of the name" rule: an email on SOMEONE ELSE'S page only counts as the person's when what is left
 * of its local part, once the person's name pieces are taken out, is explained by the name itself (initials, a prefix of a given
 * name, particles). "jmartinez" and "juanimartinez" pass for Juan Ignacio Martinez; "aristoclesmartinez" does not.
 */
export const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'van', 'von', 'der', 'da', 'das', 'do', 'dos', 'di', 'le', 'y', 'e']);

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Name tokens (lower, no accents, no particles), e.g. "Ana María de la Peña" → ana, maria, pena. */
export function nameTokens(name: string): string[] {
  return [...new Set(norm(name).split(/[^a-z0-9]+/).filter(t => t.length >= 3 && !PARTICLES.has(t)))];
}
export const squash = (s: string) => norm(s).replace(/[^a-z0-9]/g, '');
/** The text (an email local part, a URL slug, a hostname label) carries the person's name. */
export function carriesName(text: string, tokens: string[]): boolean {
  const flat = squash(text);
  const parts = norm(text).split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some(t => (t.length >= 4 && flat.includes(t)) || parts.includes(t));
}
/** "Juan Pablo Pérez" → "J. P. P." (for logs: never the full name). */
export function initialsOf(name: string): string {
  return norm(name).split(/[^a-z0-9]+/).filter(t => t && !PARTICLES.has(t)).map(t => `${t[0].toUpperCase()}.`).join(' ');
}

/** Unexplained letters of one residual segment: initials, prefixes of a given name and particles are free; every other letter costs 1. */
function unexplainedIn(seg: string, initials: Set<string>, firstNames: string[]): number {
  const dp = new Array<number>(seg.length + 1).fill(0);
  for (let i = 1; i <= seg.length; i++) {
    dp[i] = dp[i - 1] + 1;
    for (let j = 0; j < i; j++) {
      const sub = seg.slice(j, i);
      const free = sub.length === 1 ? initials.has(sub) : (firstNames.some(f => f.startsWith(sub)) || PARTICLES.has(sub));
      if (free) dp[i] = Math.min(dp[i], dp[j]);
    }
  }
  return dp[seg.length];
}

/**
 * Does the rule apply to this local part, and how many letters stay unexplained? Applies only when the local part carries a piece
 * of the name (otherwise it is not "a name-like address" and other rules decide).
 */
export function nameRemainder(local: string, fullName: string): { applies: boolean; unexplained: number } {
  const tokens = nameTokens(fullName);
  if (!tokens.length) return { applies: false, unexplained: 0 };
  const base = norm(local.split('+')[0]);
  if (!carriesName(base, tokens)) return { applies: false, unexplained: 0 };
  // Surname pieces are not free prefixes ("maria" must not pass for "martinez"): only the given names (every token but the last) are.
  const firstNames = tokens.slice(0, -1);
  const initials = new Set(tokens.map(t => t[0]));
  let rest = base.replace(/[^a-z]/g, ' ');
  for (const t of [...tokens].sort((a, b) => b.length - a.length)) rest = rest.split(t).join(' ');
  const unexplained = rest.split(/\s+/).filter(Boolean).reduce((n, seg) => n + unexplainedIn(seg, initials, firstNames), 0);
  return { applies: true, unexplained };
}
/** The email local part is acceptable as the person's: the rule does not apply, or at most 2 letters are left unexplained. */
export const nameRemainderOk = (local: string, fullName: string): boolean => { const r = nameRemainder(local, fullName); return !r.applies || r.unexplained < 3; };
