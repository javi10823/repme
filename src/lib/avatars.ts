/** Illustrated avatars for people found by RepMe when they have no photo of their own: random within their gender (inferred from the first name), 'n' when unknown or a team/organisation.
 *  Files live in public/avatars as f-NN / m-NN / n-NN .webp (192x192). To add more: drop the file and raise the count below. */
export type Gender = 'f' | 'm' | 'n';
export const AVATAR_COUNT: Record<Gender, number> = { f: 15, m: 13, n: 2 };
export const avatarFile = (g: Gender, i: number) => `/avatars/${g}-${String(i).padStart(2, '0')}.webp`;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const ORG = /^(equipo|team|grupo|area|dpto|departamento|gobierno|municipalidad|universidad|instituto|fundacion|asociacion|camara|centro|estudio|agencia)\b/;
// Female / male names that the ending rule would get wrong (or are very common here).
const F = new Set(['carmen', 'belen', 'mercedes', 'beatriz', 'dolores', 'soledad', 'pilar', 'raquel', 'ruth', 'rocio', 'abril', 'ines', 'luz', 'maite', 'noemi', 'esther', 'miriam', 'isabel', 'nuria', 'karen', 'jennifer', 'lourdes', 'consuelo', 'sol', 'cruz', 'ariel_f']);
const M = new Set(['luca', 'nicola', 'joshua', 'jose', 'elias', 'matias', 'tobias', 'josue', 'isaias', 'zacarias', 'jeremias', 'ezequias', 'borja', 'bautista', 'baptista', 'garcia', 'santi', 'agustin', 'ariel', 'angel', 'marcos', 'andres', 'juan', 'jean', 'noah', 'ismael', 'rafael', 'gabriel', 'daniel', 'manuel', 'miguel', 'emanuel', 'samuel', 'abel', 'axel', 'ivan', 'joaquin', 'ramon', 'simon', 'jordi', 'mario', 'dario', 'julio', 'claudio', 'ignacio', 'federico']);

export function genderOf(fullName: string): Gender {
  const n = norm(fullName).replace(/[^a-z\s'-]/g, ' ').trim(); if (!n || ORG.test(n)) return 'n';
  const first = n.split(/\s+/).find(w => w.length > 1 && !/^(dr|dra|lic|ing|sr|sra|mg|mgt|prof)$/.test(w));
  if (!first) return 'n';
  if (F.has(first)) return 'f'; if (M.has(first)) return 'm';
  if (/(a|ia|ela|ina|ana|ita|ette|elle|issa|ys|is)$/.test(first) && !/(ota|usa)$/.test(first)) return 'f';
  if (/(o|os|or|an|el|on|er|in|im|us|ad|id|ud|ed|ar|ir|ur|ez|es|as|s|l|n|r|d|k|t|b|c|g|h|j|m|p|v|w|x|z)$/.test(first)) return 'm';
  return 'n';
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
/** Deterministic, no repeats inside one list while the pool lasts. `reserved` = avatar files already in use (e.g. the user's own). */
export function assignAvatars(people: { id: string; name: string }[], reserved: string[] = []): Record<string, string> {
  const count = new Map<string, number>(reserved.map(r => [r, 1])); const out: Record<string, string> = {}; const last: Partial<Record<Gender, string>> = {};
  for (const p of people) {
    const g = genderOf(p.name); const total = AVATAR_COUNT[g]; const start = hash(p.id) % total;
    // Least-used face of the gender (unused first); ties go from the id's hash, never the same face as the previous person of that gender.
    let best = -1, bestN = Infinity;
    for (let k = 0; k < total; k++) {
      const i = (start + k) % total; const f = avatarFile(g, i + 1); const n = (count.get(f) ?? 0) + (f === last[g] ? 0.5 : 0);
      if (n < bestN) { bestN = n; best = i; }
    }
    const f = avatarFile(g, best + 1); count.set(f, (count.get(f) ?? 0) + 1); last[g] = f; out[p.id] = f;
  }
  return out;
}

/** Single-person fallback (no list context): deterministic by id inside the person's gender pool. */
export function fallbackAvatar(id: string, name: string): string { const g = genderOf(name); return avatarFile(g, hash(id) % AVATAR_COUNT[g] + 1); }
