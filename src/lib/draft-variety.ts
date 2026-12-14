/**
 * "Rewrite with AI" must produce a really different message. Pure helpers (no I/O, testable offline):
 *  - containment(): how much of the NEW text is already in the old one (word 3-grams), to detect a rewrite that repeated itself;
 *  - angleFor(): a different structure for each rewrite (rotates with the draft version);
 *  - pickOpening(): prefers a cited fact the old draft did NOT use, so the hook changes.
 */
const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
const grams = (s: string, n = 3) => { const w = words(s); const out = new Set<string>(); for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' ')); return out; };

/** Share (0..1) of the new text's word 3-grams that already appear in the old text. 1 = nothing new. */
export function containment(newText: string, oldText: string): number {
  const a = grams(newText), b = grams(oldText);
  if (!a.size) return 1;
  let hit = 0; for (const g of a) if (b.has(g)) hit++;
  return hit / a.size;
}
export const SAME_THRESHOLD = 0.5;

export const ANGLES = [
  'Abrí con una observación concreta sobre algo específico que la persona hizo o publicó (no con tu presentación) y recién después presentate en una frase.',
  'Abrí con una pregunta genuina y puntual sobre su trabajo; tu presentación va en una sola frase al final del primer párrafo.',
  'Abrí con el punto en común entre su trabajo y el tuyo, dicho en una frase corta, y proponé una conversación concreta sobre ese tema.',
  'Escribí más corto y directo: dos párrafos breves, una sola idea central, una propuesta clara y fácil de rechazar.',
] as const;
export const angleFor = (version: number) => ANGLES[Math.abs(Math.trunc(version || 0)) % ANGLES.length];

/** Picks the cited fact least reflected in the previous draft (so the rewrite changes its hook); falls back to the strategy's own pick. */
export function pickOpening<T extends { id: string; claim: string }>(evid: T[], preferredId: string | undefined, previousBody: string | undefined): T | undefined {
  if (!evid.length) return undefined;
  if (!previousBody || evid.length < 2) return evid.find(e => e.id === preferredId) ?? evid[0];
  const prev = grams(previousBody, 2);
  const used = (e: T) => { const g = [...grams(e.claim, 2)]; return g.length ? g.filter(x => prev.has(x)).length / g.length : 1; };
  return [...evid].sort((x, y) => used(x) - used(y))[0];
}
