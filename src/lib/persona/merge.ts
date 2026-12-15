/**
 * "Nueva versión" + Analizar rebuilds the profile from the sources given now; this keeps what the owner already wrote or confirmed
 * (claims of level «dueño») so a re-analysis adds to the previous version instead of replacing it. Pure and deterministic.
 * Rules: a single field takes the new claim, unless the new one is only an inference and the old one is the owner's or a quoted fact; a list takes
 * the new claims plus the old `dueño` and `dato` claims the new analysis did not repeat (same text, ignoring case and accents), up to 12 with
 * the owner's and the quoted ones first. A re-analysis without a site cannot disprove an earlier quoted fact, so it stays.
 * Old `inferencia` claims are not carried over: they come back from the model if still plausible.
 */
import { LIST_FIELDS, ProfileSchema, SINGLE_FIELDS, type Claim, type Profile } from './schema';

const key = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
const getAt = (o: unknown, path: string) => path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | null)?.[k], o);
function setAt(o: Record<string, unknown>, path: string, v: unknown) { const ks = path.split('.'); const last = ks.pop()!; const t = ks.reduce<Record<string, unknown>>((a, k) => a[k] as Record<string, unknown>, o); t[last] = v; }

export function mergeProfiles(base: Profile, fresh: Profile): Profile {
  const out = structuredClone(fresh) as Profile;
  const vouched = (c: Claim | null | undefined): c is Claim => !!c && (c.tipo === 'dueño' || c.tipo === 'dato');
  for (const f of SINGLE_FIELDS) {
    const b = getAt(base, f) as Claim | null, n = getAt(out, f) as Claim | null;
    // The previous owner claim or quoted fact stays unless the new analysis brings its own claim of the same strength or better.
    if (vouched(b) && (!n || n.tipo === 'inferencia')) setAt(out as unknown as Record<string, unknown>, f, b);
  }
  for (const f of LIST_FIELDS) {
    const b = (getAt(base, f) as Claim[]) ?? [], n = (getAt(out, f) as Claim[]) ?? [];
    const idx = new Map(n.map((c, i) => [key(c.valor), i]));
    const merged = [...n]; const extra: Claim[] = [];
    for (const c of b.filter(vouched)) {
      const i = idx.get(key(c.valor));
      if (i === undefined) extra.push(c);
      else if (merged[i].tipo === 'inferencia') merged[i] = c;       // the owner already vouched for this text: a new guess must not overwrite it
    }
    // Over the cap of 12, what the owner wrote or a quoted fact is kept before new guesses.
    const all = [...merged, ...extra];
    const rank = (c: Claim) => (c.tipo === 'inferencia' ? 1 : 0);
    setAt(out as unknown as Record<string, unknown>, f, all.map((c, i) => ({ c, i })).sort((a, z) => rank(a.c) - rank(z.c) || a.i - z.i).slice(0, 12).sort((a, z) => a.i - z.i).map(x => x.c));
  }
  const nombre = base.empresa.nombre; if (nombre && !out.empresa.nombre) out.empresa.nombre = nombre;
  return ProfileSchema.parse(out);
}
