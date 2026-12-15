/** Geographic escalation when a city is exhausted (docs/PLAN-DESCUBRIMIENTO.md §A–B). Pure: no I/O, importable from tests.
 *  E0 = city + the user's radius, E1 = 100 km, E2 = province. The model never gives distances and never decides the zone. */
export type Step = 0 | 1 | 2;
export type Place = { name: string; admin1: string | null; km: number };
export type ZoneArea = { name: string; label: string; radius_km: number; nearby: Place[] };
/** What a finished run records in strategy_snapshot.geo; the next run reads the last few to decide where to start. */
export type GeoRecord = { step: Step; city: string; goal_hash: string; sat: number; nv: number; at?: string };

export const MIN_CANDIDATES = 5;
export const SAT_THRESHOLD = 0.5;
export const EXHAUSTED_NV = 3;
export const RETRY_EXHAUSTED_DAYS = 21;
export const STEP_RADIUS: Record<Step, number> = { 0: 0, 1: 100, 2: 0 };

/** Share of what a pass returned that we already knew (by name or identity). 0 = fresh city, 1 = everything repeated. */
export function saturation(funnels: ({ returned: number; dropped_name: number; dropped_identity: number } | undefined)[]): number {
  let r = 0, d = 0;
  for (const f of funnels) if (f) { r += f.returned; d += f.dropped_name + f.dropped_identity; }
  return r > 0 ? Math.round((d / r) * 100) / 100 : 0;
}

/** Small stable hash (djb2) of the normalised goal: a run with another goal does not count as the same search. */
export function goalHash(goal: string): string {
  const s = String(goal ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Where the next run starts. A step is exhausted when 2 of the last 3 runs of the same (city, goal, step) found fewer than 3 new viable people
 *  (or were saturated). An exhausted step is retried after RETRY_EXHAUSTED_DAYS because new content appears. `recent` is newest first. */
export function startStep(recent: GeoRecord[], city: string, goal: string, now = Date.now()): Step {
  const same = recent.filter(r => r.city === city && r.goal_hash === goalHash(goal));
  let start: Step = 0;
  for (const s of [0, 1] as Step[]) {
    const last3 = same.filter(r => r.step === s).slice(0, 3);
    const bad = last3.filter(r => r.nv < EXHAUSTED_NV || r.sat >= SAT_THRESHOLD).length;
    const hardSat = last3[0] && last3[0].sat >= 0.8 && last3[0].nv < EXHAUSTED_NV; // a clearly saturated run is enough: don't pay for the same repeats again
    if ((last3.length >= 2 && bad >= 2) || hardSat) {
      const newest = last3[0]?.at ? new Date(last3[0].at).getTime() : now;
      if (now - newest > RETRY_EXHAUSTED_DAYS * 86400_000) break; // stale verdict: try the close zone again
      start = (s + 1) as Step;
    } else break;
  }
  return start;
}

/** Escalate inside a run only when the close zone returned mostly repeats and there are still too few viable people. */
export const shouldEscalate = (sat: number, viable: number, step: Step) => step < 2 && sat >= SAT_THRESHOLD && viable < MIN_CANDIDATES;

/** Widen an area: the new zone always contains the previous localities (union), so people already accepted stay valid. */
export function widen(base: ZoneArea | null, centre: { name: string; label: string }, extra: Place[], radiusKm: number): ZoneArea {
  const seen = new Set<string>([key(centre.name)]);
  const nearby: Place[] = [];
  for (const p of [...(base?.nearby ?? []), ...extra]) { const k = key(p.name); if (!k || seen.has(k)) continue; seen.add(k); nearby.push(p); }
  nearby.sort((a, b) => a.km - b.km);
  return { name: centre.name, label: centre.label, radius_km: Math.max(base?.radius_km ?? 0, radiusKm), nearby: nearby.slice(0, 45) };
}
const key = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

/** Major Argentine and Latin American cities: a goal that names one of them is a place, not a topic. */
const MAJOR = ['Buenos Aires', 'Córdoba', 'Rosario', 'Mendoza', 'La Plata', 'Tucumán', 'Mar del Plata', 'Salta', 'Santa Fe', 'San Juan', 'Neuquén', 'Resistencia', 'Corrientes', 'Posadas', 'Paraná', 'Bahía Blanca', 'San Luis', 'Santiago del Estero', 'Jujuy', 'Montevideo', 'Santiago', 'Bogotá', 'Medellín', 'Lima', 'Ciudad de México', 'Guadalajara', 'Monterrey', 'São Paulo', 'Rio de Janeiro', 'Madrid', 'Barcelona'];
const accent: Record<string, string> = { a: 'aáàäâã', e: 'eéèëê', i: 'iíìïî', o: 'oóòöôõ', u: 'uúùüû', n: 'nñ', c: 'cç' };
const rx = (name: string) => new RegExp(`(?<![\\p{L}])${name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+').replace(/[aeioucn]/gi, m => `[${accent[m.toLowerCase()]}${accent[m.toLowerCase()].toUpperCase()}]`)}(?![\\p{L}])`, 'giu');
export const ZONE_TOKEN = '[zona de búsqueda]';

/** The goal must describe WHO to meet, the zone decides WHERE. Replaces place names in the text the research model sees
 *  (the saved profile is untouched). Only the user's city and known places are replaced; demonyms ("rosarinos") are left alone. */
export function neutralizeGoal(goal: string, cityName: string, places: string[] = []): { text: string; found: string[] } {
  const found: string[] = []; let text = String(goal ?? '');
  const names = [...new Set([cityName, ...places, ...MAJOR].filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const n of names) { const r = rx(n); if (r.test(text)) { found.push(n); text = text.replace(rx(n), ZONE_TOKEN); } }
  return { text: text.replace(/(\[zona de búsqueda\]\s*(,|y|e|o|u)?\s*){2,}/giu, `${ZONE_TOKEN} `).replace(/\s+/g, ' ').trim(), found };
}

/** The city the search is centred on: the user's chosen search city, or the city they live in. */
export const searchCityOf = (p: { city?: unknown; search_city?: unknown }) => String((typeof p.search_city === 'string' && p.search_city.trim()) || p.city || '').trim();

/** Text the message style reads to pick language and treatment: the SEARCH place only (the message is for someone there), never the user's home country. */
export const searchPlaceOf = (p: { city?: unknown; search_city?: unknown; geo?: unknown }) => `${searchCityOf(p)} ${(p.geo as { label?: string } | null)?.label ?? ''}`;

/** km from the user's home city to the search city (0 when they are the same place or unknown). */
export const homeKmOf = (p: object) => Number(((p as { geo?: { home_km?: number } | null }).geo)?.home_km) || 0;
/** Beyond this distance from where the user lives an in-person coffee is not realistic: the message proposes a short video call instead. */
export const COFFEE_MAX_KM = 15;
/** Distance that matters for ONE person: the search city is away from home, or the person's town is far from the search centre (the larger of the two; an upper bound is enough). */
export const personKm = (p: object, placeKm?: number | null) => Math.max(homeKmOf(p), Number(placeKm) || 0);
/** Searching this far from where the user lives (abroad): the local-link gate is relaxed (docs/PLAN-CIUDAD-BUSQUEDA.md). */
export const REMOTE_KM = 1000;
export const isAbroad = (p: object) => homeKmOf(p) > REMOTE_KM;
/** The booking link to add to a message when the meeting will be a video call (the person is >15 km away) and the user has one; null otherwise. */
export const schedulingFor = (p: object, placeKm?: number | null): string | null => { const u = String((p as { scheduling_url?: unknown }).scheduling_url ?? '').trim(); return /^https:\/\/\S+$/.test(u) && personKm(p, placeKm) > COFFEE_MAX_KM ? u : null; };
export const isRemoteFor = (p: object, placeKm?: number | null) => personKm(p, placeKm) > COFFEE_MAX_KM;

export const CC_NAMES: Record<string, string[]> = {
  AR: ['argentina', 'republica argentina', 'arg'], US: ['usa', 'united states', 'estados unidos', 'eeuu', 'us'], UY: ['uruguay'], CL: ['chile'], MX: ['mexico'], CO: ['colombia'], PE: ['peru'], BR: ['brasil', 'brazil'],
  ES: ['spain', 'espana'], GB: ['united kingdom', 'uk', 'england'], CA: ['canada'], DE: ['germany', 'alemania'], FR: ['france', 'francia'], IT: ['italy', 'italia'], PT: ['portugal'], PA: ['panama'], PY: ['paraguay'], BO: ['bolivia'], EC: ['ecuador'], VE: ['venezuela'],
};
const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Country code (lowercase ISO-2) and the words a location may use for the region, from our geo label ("Miami, Florida, US"). Pure. */
export function regionOf(label: string | null | undefined): { cc: string | null; tokens: string[] } {
  const parts = String(label ?? '').split(',').map(x => x.trim()).filter(Boolean);
  const last = parts[parts.length - 1] ?? ''; const cc = /^[A-Za-z]{2}$/.test(last) ? last.toUpperCase() : null;
  const tokens = [...parts.slice(1).map(strip), ...(cc ? [cc.toLowerCase(), ...(CC_NAMES[cc] ?? [])] : [])].filter(Boolean);
  return { cc: cc ? cc.toLowerCase() : null, tokens: [...new Set(tokens)] };
}

/** The user's booking link when valid (https). Used when the meeting is a video call for ANY reason (distance or a different city), not only km. */
/** The user's booking link for IN-PERSON meetings (coffee, same city). null until the profile has it (migration 026). */
export const inPersonUrlOf = (p: object): string | null => { const u = String((p as { in_person_scheduling_url?: unknown }).in_person_scheduling_url ?? '').trim(); return /^https:\/\/\S+$/.test(u) ? u : null; };
export const schedulingUrlOf = (p: object): string | null => { const u = String((p as { scheduling_url?: unknown }).scheduling_url ?? '').trim(); return /^https:\/\/\S+$/.test(u) ? u : null; };
