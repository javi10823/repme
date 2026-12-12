import 'server-only';
import { admin } from './supabase-server';
import { widen, type Step, type ZoneArea, type Place } from './geo-steps';

/** Search radius support: GeoNames resolves the city and lists nearby towns; WE compute every distance (haversine), the model never does. */
export type Nearby = { name: string; admin1: string | null; km: number };
export type Geo = { id: number; name: string; lat: number; lon: number; label: string; radius_km: number; nearby: Nearby[]; /** km from the user's home city to the search city (only when they differ) */ home_km?: number; from_device?: boolean };

const TTL_MS = 30 * 24 * 3600 * 1000;
export const normPlace = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

async function gn(path: string, params: Record<string, string | number>): Promise<any | null> {
  const user = process.env.GEONAMES_USERNAME;
  if (!user) return null;
  const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), username: user });
  try {
    const res = await fetch(`https://secure.geonames.org/${path}?${qs}`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const j = await res.json();
    return j && !j.status ? j : null; // GeoNames reports errors as {status:{...}}
  } catch { return null; }
}

async function cached<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
  const db = admin();
  const { data } = await db.from('repme_geo_cache').select('payload,fetched_at').eq('key', key).maybeSingle();
  if (data && Date.now() - new Date(data.fetched_at as string).getTime() < TTL_MS) return data.payload as T;
  const fresh = await load();
  if (fresh) await db.from('repme_geo_cache').upsert({ key, payload: fresh as any, fetched_at: new Date().toISOString() });
  return fresh;
}

/** Resolve the profile city and the towns within `radiusKm`. Returns null on any failure => the engine behaves exactly as before (typed city only). */
export async function resolveArea(city: string, radiusKm: number): Promise<Geo | null> {
  if (!radiusKm || radiusKm <= 0 || !city.trim()) return null;
  const c = await cached<{ id: number; name: string; admin1: string | null; country: string; lat: number; lon: number }>(`geocode:${normPlace(city)}`, async () => {
    const j = await gn('searchJSON', { q: city, featureClass: 'P', maxRows: 1, orderby: 'relevance' });
    const g = j?.geonames?.[0]; if (!g) return null;
    return { id: g.geonameId, name: g.name, admin1: g.adminName1 ?? null, country: g.countryCode ?? '', lat: Number(g.lat), lon: Number(g.lng) };
  });
  if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) return null;
  const places = await cached<{ name: string; admin1: string | null; lat: number; lon: number; pop: number }[]>(`nearby:${c.id}:${radiusKm}`, async () => {
    const j = await gn('findNearbyPlaceNameJSON', { lat: c.lat, lng: c.lon, radius: radiusKm, cities: 'cities1000', maxRows: 100, style: 'MEDIUM' });
    if (!j?.geonames) return null;
    return j.geonames.map((g: any) => ({ name: g.name, admin1: g.adminName1 ?? null, lat: Number(g.lat), lon: Number(g.lng), pop: Number(g.population) || 0 }));
  });
  if (!places) return null;
  const centre = normPlace(c.name); const seen = new Set<string>([centre]);
  const nearby: Nearby[] = [];
  for (const p of [...places].sort((a, b) => b.pop - a.pop)) {
    const k = normPlace(p.name); if (!k || seen.has(k)) continue;
    const km = haversineKm(c.lat, c.lon, p.lat, p.lon);
    if (km > radiusKm || !Number.isFinite(km)) continue;
    seen.add(k); nearby.push({ name: p.name, admin1: p.admin1, km: Math.max(5, Math.round(km / 5) * 5) });
    if (nearby.length >= 30) break;
  }
  nearby.sort((a, b) => a.km - b.km);
  return { id: c.id, name: c.name, lat: c.lat, lon: c.lon, label: [c.name, c.admin1, c.country].filter(Boolean).join(', '), radius_km: radiusKm, nearby };
}

/** Escalation zone (docs/PLAN-DESCUBRIMIENTO.md §B): E1 = towns of 5,000+ inhabitants within 100 km, E2 = also cities of 20,000+ in the same province.
 *  Distances are ours (haversine). `base` is the user's own area (E0), kept inside the wider one so accepted people stay valid.
 *  Returns null on any failure => the run simply stays at the previous step. Cached 30 days like resolveArea. */
export async function expandArea(city: string, step: Step, base: ZoneArea | null): Promise<ZoneArea | null> {
  if (step < 1 || !city.trim()) return base;
  const c = await cached<{ id: number; name: string; admin1: string | null; adminCode1: string | null; country: string; lat: number; lon: number }>(`geocode2:${normPlace(city)}`, async () => {
    const j = await gn('searchJSON', { q: city, featureClass: 'P', maxRows: 1, orderby: 'relevance' });
    const g = j?.geonames?.[0]; if (!g) return null;
    return { id: g.geonameId, name: g.name, admin1: g.adminName1 ?? null, adminCode1: g.adminCode1 ?? null, country: g.countryCode ?? '', lat: Number(g.lat), lon: Number(g.lng) };
  });
  if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) return base;
  const toPlace = (g: { name: string; admin1: string | null; lat: number; lon: number }): Place | null => {
    const km = haversineKm(c.lat, c.lon, g.lat, g.lon); if (!Number.isFinite(km) || km < 3) return null;
    return { name: g.name, admin1: g.admin1, km: Math.max(5, Math.round(km / 5) * 5) };
  };
  const close = await cached<{ name: string; admin1: string | null; lat: number; lon: number }[]>(`nearby5k:${c.id}:100`, async () => {
    const j = await gn('findNearbyPlaceNameJSON', { lat: c.lat, lng: c.lon, radius: 100, cities: 'cities5000', maxRows: 40, style: 'MEDIUM' });
    return j?.geonames ? j.geonames.map((g: any) => ({ name: g.name, admin1: g.adminName1 ?? null, lat: Number(g.lat), lon: Number(g.lng), pop: Number(g.population) || 0 })) : null;
  });
  const extra: Place[] = (close ?? []).map(toPlace).filter((p): p is Place => !!p && p.km <= 100);
  let radius = Math.max(100, base?.radius_km ?? 0);
  if (step >= 2 && c.adminCode1 && c.country) {
    const prov = await cached<{ name: string; admin1: string | null; lat: number; lon: number; pop: number }[]>(`province:${c.country}:${c.adminCode1}`, async () => {
      const j = await gn('searchJSON', { country: c.country, adminCode1: c.adminCode1!, featureClass: 'P', orderby: 'population', maxRows: 40 });
      return j?.geonames ? j.geonames.map((g: any) => ({ name: g.name, admin1: g.adminName1 ?? null, lat: Number(g.lat), lon: Number(g.lng), pop: Number(g.population) || 0 })) : null;
    });
    const big = (prov ?? []).filter(g => g.pop >= 20000).slice(0, 15).map(toPlace).filter((p): p is Place => !!p);
    extra.push(...big); radius = Math.max(radius, ...big.map(p => p.km), 0);
  }
  if (!extra.length) return base;
  return widen(base, { name: c.name, label: [c.name, c.admin1, c.country].filter(Boolean).join(', ') }, extra, radius);
}

/** City centre (lat/lon) from GeoNames, cached 30 days with the other geocodes. null on any failure. */
export async function cityCenter(city: string): Promise<{ lat: number; lon: number; country: string } | null> {
  if (!city.trim()) return null;
  const c = await cached<{ id: number; name: string; admin1: string | null; adminCode1: string | null; country: string; lat: number; lon: number }>(`geocode2:${normPlace(city)}`, async () => {
    const j = await gn('searchJSON', { q: city, featureClass: 'P', maxRows: 1, orderby: 'relevance' });
    const g = j?.geonames?.[0]; if (!g) return null;
    return { id: g.geonameId, name: g.name, admin1: g.adminName1 ?? null, adminCode1: g.adminCode1 ?? null, country: g.countryCode ?? '', lat: Number(g.lat), lon: Number(g.lng) };
  });
  return c && Number.isFinite(c.lat) && Number.isFinite(c.lon) ? { lat: c.lat, lon: c.lon, country: c.country } : null;
}

/** 7-day key/value cache in repme_geo_cache for discovery sources (an Overpass query per city and week, as the plan and Overpass fair use ask). */
export const weeklyCache = {
  async get<T>(key: string): Promise<T | null> {
    const { data } = await admin().from('repme_geo_cache').select('payload,fetched_at').eq('key', key).maybeSingle();
    return data && Date.now() - new Date(data.fetched_at as string).getTime() < 7 * 24 * 3600 * 1000 ? (data.payload as T) : null;
  },
  async set(key: string, v: unknown): Promise<void> { await admin().from('repme_geo_cache').upsert({ key, payload: v as never, fetched_at: new Date().toISOString() }); },
};

/** City suggestions for the "search around" field: GeoNames name-prefix search, most populated first, cached 30 days. [] on any failure (the field then just accepts typed text). */
export type CitySuggestion = { name: string; label: string };
export async function suggestCities(q: string): Promise<CitySuggestion[]> {
  const term = q.trim().slice(0, 60); if (term.length < 2) return [];
  const r = await cached<CitySuggestion[]>(`suggest:${normPlace(term)}`, async () => {
    const j = await gn('searchJSON', { name_startsWith: term, featureClass: 'P', maxRows: 8, orderby: 'population', lang: 'es', style: 'MEDIUM' });
    if (!j?.geonames) return null;
    const out: CitySuggestion[] = []; const seen = new Set<string>();
    for (const g of j.geonames as any[]) {
      const label = [g.name, g.adminName1, g.countryCode].filter(Boolean).join(', '); if (seen.has(label)) continue; seen.add(label);
      out.push({ name: g.name, label });
    }
    return out;
  }).catch(() => null);
  return r ?? [];
}
