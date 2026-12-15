/**
 * "Nueva versión" + Analizar rebuilds the profile from the sources given now; this keeps what the owner already wrote or confirmed
 * (claims of level «dueño») so a re-analysis adds to the previous version instead of replacing it. Pure and deterministic.
 * Rules: a single field takes the new claim, unless the new one is only an inference and the old one is the owner's; a list takes the new
 * claims plus the owner's old claims that the new analysis did not repeat (same text, ignoring case and accents), up to 12.
 * Old `dato` and `inferencia` claims are not carried over: they come back from the sources if still true.
 */
import { LIST_FIELDS, ProfileSchema, SINGLE_FIELDS, type Claim, type Profile } from './schema';

const key = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
const getAt = (o: unknown, path: string) => path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | null)?.[k], o);
function setAt(o: Record<string, unknown>, path: string, v: unknown) { const ks = path.split('.'); const last = ks.pop()!; const t = ks.reduce<Record<string, unknown>>((a, k) => a[k] as Record<string, unknown>, o); t[last] = v; }

export function mergeProfiles(base: Profile, fresh: Profile): Profile {
  const out = structuredClone(fresh) as Profile;
  for (const f of SINGLE_FIELDS) {
    const b = getAt(base, f) as Claim | null, n = getAt(out, f) as Claim | null;
    if (b && b.tipo === 'dueño' && (!n || n.tipo === 'inferencia')) setAt(out as unknown as Record<string, unknown>, f, b);
  }
  for (const f of LIST_FIELDS) {
    const b = (getAt(base, f) as Claim[]) ?? [], n = (getAt(out, f) as Claim[]) ?? [];
    const seen = new Set(n.map(c => key(c.valor)));
    const extra = b.filter(c => c.tipo === 'dueño' && !seen.has(key(c.valor)));
    setAt(out as unknown as Record<string, unknown>, f, [...n, ...extra].slice(0, 12));
  }
  const nombre = base.empresa.nombre; if (nombre && !out.empresa.nombre) out.empresa.nombre = nombre;
  return ProfileSchema.parse(out);
}
