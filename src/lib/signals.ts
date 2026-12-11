/**
 * Public signals (docs/PLAN-FUENTES.md): extra, DATED evidence about a person from open APIs that allow automated use.
 * No scraping, no social networks, no keys: GitHub (users API), Wikidata (entity search), GDELT (news index) and OpenStreetMap
 * Nominatim (is the organization really in that city?). Every signal carries the URL it came from; nothing is invented.
 *
 * Wrong-person safety is the whole game: a signal is kept only when the person's FULL name matches and a second fact corroborates
 * it (their organization or their city appears in the same record). Anything ambiguous is dropped.
 * Pure orchestration: the JSON fetcher is injected (httpJson here for production, a fake in scripts/test-signals.ts).
 * Limits: 4 people per search, 4 requests per person, 1 s spacing for Nominatim (its usage policy), a shared wall budget.
 */
import { nameTokens } from './page-reader';
import { BOT_TOKEN, userAgent } from './safe-fetch';

export type Signal = { kind: 'identity' | 'location' | 'business_signal'; claim: string; url: string; date: string | null; source: 'github' | 'wikidata' | 'gdelt' | 'osm' };
export type SignalTarget = { key: string; name: string; org: string | null; city: string | null };
export type JsonFetcher = (url: string, signal?: AbortSignal) => Promise<unknown | null>;
export type SignalStats = { people: number; requests: number; found: number; ms: number; truncated_budget: boolean };

const HOSTS = new Set(['api.github.com', 'www.wikidata.org', 'api.gdeltproject.org', 'nominatim.openstreetmap.org']);
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (s: string) => norm(s).split(/[^a-z0-9]+/).filter(w => w.length >= 3);
/** Every name token (>=3 letters, no particles) appears in the text: "Ana Pérez" matches "ana maria perez" but not "ana lopez". */
export function fullNameIn(text: string, name: string): boolean {
  const toks = nameTokens(name); if (toks.length < 2) return false;
  const w = new Set(words(text));
  return toks.every(t => w.has(t));
}
const mentions = (text: string, what: string | null) => { if (!what) return false; const t = nameTokens(what).filter(x => x.length >= 4); if (!t.length) return false; const w = new Set(words(text)); return t.some(x => w.has(x)); };
const iso = (d: unknown): string | null => { const s = String(d ?? ''); const m = /^(\d{4})(\d{2})(\d{2})/.exec(s.replace(/-/g, '')); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const recent = (d: string | null, days: number, now: number) => !!d && now - Date.parse(d) <= days * 86400_000 && Date.parse(d) <= now + 86400_000;
const httpsUrl = (u: unknown): string | null => { try { const x = new URL(String(u)); return x.protocol === 'https:' ? x.toString() : null; } catch { return null; } };

/** Production fetcher: fixed API hosts only (so it cannot be pointed anywhere else), 4 s timeout, 300 KB cap, JSON only. */
export const httpJson: JsonFetcher = async (url, signal) => {
  let u: URL; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) return null;
  try {
    const r = await fetch(u, { headers: { 'User-Agent': userAgent(), Accept: 'application/json' }, signal: AbortSignal.any([AbortSignal.timeout(4_000), ...(signal ? [signal] : [])]), redirect: 'error' });
    if (!r.ok) return null;
    const txt = await r.text(); if (txt.length > 300_000) return null;
    return JSON.parse(txt);
  } catch { return null; }
};

type Ctx = { f: JsonFetcher; now: number; signal?: AbortSignal; count: () => void };
const get = async (c: Ctx, url: string) => { c.count(); return c.f(url, c.signal); };

/** GitHub: a user whose display name is the person's full name AND whose location/company/blog corroborates. */
async function github(t: SignalTarget, c: Ctx): Promise<Signal[]> {
  const q = encodeURIComponent(`${t.name} in:fullname type:user`);
  const res = await get(c, `https://api.github.com/search/users?q=${q}&per_page=3`) as { items?: { login?: string }[] } | null;
  const out: Signal[] = [];
  for (const it of (res?.items ?? []).slice(0, 2)) {
    if (!it?.login || !/^[A-Za-z0-9-]{1,39}$/.test(it.login)) continue;
    const u = await get(c, `https://api.github.com/users/${it.login}`) as { name?: string; location?: string; company?: string; blog?: string; bio?: string; html_url?: string; updated_at?: string; public_repos?: number } | null;
    if (!u?.name || !fullNameIn(u.name, t.name)) continue;
    const blob = [u.location, u.company, u.bio, u.blog].filter(Boolean).join(' ');
    if (!mentions(blob, t.org) && !mentions(blob, t.city)) continue; // same name is not enough
    const url = httpsUrl(u.html_url); if (!url) continue;
    out.push({ kind: 'identity', claim: `Tiene un perfil público de GitHub (${u.public_repos ?? 0} repositorios públicos) que coincide en nombre y ${mentions(blob, t.org) ? 'organización' : 'ciudad'}.`, url, date: iso(u.updated_at), source: 'github' });
    break;
  }
  return out;
}

/** Wikidata: an entity labelled with the full name whose description mentions their organization or city. */
async function wikidata(t: SignalTarget, c: Ctx): Promise<Signal[]> {
  const q = encodeURIComponent(t.name);
  const res = await get(c, `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${q}&language=es&uselang=es&type=item&limit=3&format=json&origin=*`) as { search?: { id?: string; label?: string; description?: string }[] } | null;
  for (const e of res?.search ?? []) {
    if (!e?.id || !/^Q\d+$/.test(e.id) || !e.label || !fullNameIn(e.label, t.name) || !e.description) continue;
    if (!mentions(e.description, t.org) && !mentions(e.description, t.city)) continue;
    return [{ kind: 'identity', claim: `Figura en Wikidata como: ${e.description.slice(0, 140)}.`, url: `https://www.wikidata.org/wiki/${e.id}`, date: null, source: 'wikidata' }];
  }
  return [];
}

/** GDELT: a news article from the last 6 months whose title carries the full name AND the organization or city. */
async function gdelt(t: SignalTarget, c: Ctx): Promise<Signal[]> {
  const q = encodeURIComponent(`"${t.name}"`);
  const res = await get(c, `https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=artlist&maxrecords=8&format=json&timespan=6months&sort=datedesc`) as { articles?: { url?: string; title?: string; seendate?: string; domain?: string }[] } | null;
  const out: Signal[] = [];
  for (const a of res?.articles ?? []) {
    const url = httpsUrl(a?.url); const date = iso(a?.seendate);
    if (!url || !a?.title || !recent(date, 190, c.now)) continue;
    if (!fullNameIn(a.title, t.name)) continue;
    if (!mentions(a.title, t.org) && !mentions(a.title, t.city)) continue;
    out.push({ kind: 'business_signal', claim: `Salió en la prensa (${String(a.domain ?? '').slice(0, 40)}): "${a.title.slice(0, 140)}".`, url, date, source: 'gdelt' });
    if (out.length >= 2) break;
  }
  return out;
}

/** OpenStreetMap: the organization exists as a mapped place in the person's city (location check, no personal data). */
async function osm(t: SignalTarget, c: Ctx): Promise<Signal[]> {
  if (!t.org || !t.city) return [];
  const q = encodeURIComponent(`${t.org}, ${t.city}`);
  const res = await get(c, `https://nominatim.openstreetmap.org/search?q=${q}&format=jsonv2&limit=2&addressdetails=0`) as { display_name?: string; name?: string; osm_type?: string; osm_id?: number }[] | null;
  for (const p of Array.isArray(res) ? res : []) {
    if (!p?.name || !mentions(p.name, t.org) || !mentions(p.display_name ?? '', t.city) || !p.osm_id || !/^(node|way|relation)$/.test(String(p.osm_type))) continue;
    return [{ kind: 'location', claim: `${t.org} figura en OpenStreetMap en ${t.city}.`, url: `https://www.openstreetmap.org/${p.osm_type}/${p.osm_id}`, date: null, source: 'osm' }];
  }
  return [];
}

export async function collectSignals(targets: SignalTarget[], f: JsonFetcher, o: { budgetMs?: number; signal?: AbortSignal; now?: () => number } = {}): Promise<{ signals: Map<string, Signal[]>; stats: SignalStats }> {
  const clock = o.now ?? Date.now; const t0 = clock(); const budget = o.budgetMs ?? 7_000;
  let requests = 0; let truncated = false; const signals = new Map<string, Signal[]>();
  const c: Ctx = { f, now: clock(), signal: o.signal, count: () => { requests++; } };
  let lastOsm = 0;
  for (const t of targets.slice(0, 4)) {
    if (o.signal?.aborted || clock() - t0 > budget) { truncated = true; break; }
    const jobs: Promise<Signal[]>[] = [github(t, c), wikidata(t, c), gdelt(t, c)];
    const wait = Math.max(0, 1_000 - (clock() - lastOsm)); lastOsm = clock() + wait;
    jobs.push(new Promise<Signal[]>(r => setTimeout(r, wait)).then(() => osm(t, c)));
    const got = (await Promise.allSettled(jobs)).flatMap(r => (r.status === 'fulfilled' ? r.value : []));
    const seen = new Set<string>();
    const uniq = got.filter(s => (seen.has(s.url) ? false : (seen.add(s.url), true))).slice(0, 4);
    if (uniq.length) signals.set(t.key, uniq);
  }
  return { signals, stats: { people: Math.min(targets.length, 4), requests, found: [...signals.values()].reduce((a, v) => a + v.length, 0), ms: clock() - t0, truncated_budget: truncated } };
}
export { BOT_TOKEN };
