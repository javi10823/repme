import 'server-only';
import { admin } from './supabase-server';

/** Search radius support: GeoNames resolves the city and lists nearby towns; WE compute every distance (haversine), the model never does. */
export type Nearby = { name: string; admin1: string | null; km: number };
export type Geo = { id: number; name: string; lat: number; lon: number; label: string; radius_km: number; nearby: Nearby[] };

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
