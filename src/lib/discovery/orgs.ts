/**
 * Organizations -> team pages -> people (plan §C3/C4). OpenStreetMap (Overpass, ODbL) lists local organizations that publish a website; their own team/about pages
 * name people. Respects robots.txt and never reads social networks (the page fetcher does both). The people are LEADS: no contact comes from here, the page reader
 * later reads the same site for the channel the organization published.
 * Pure orchestration: the JSON fetcher, the page fetcher and the cache are injected (fakes in scripts/test-discovery.ts).
 */
import { contactLinks } from '../page-extract';
import { orgsFromOverpass, overpassQuery, extractTeam, type Org } from './team';
import type { DiscoverySource, Lead } from './types';

export type PageFn = (url: string, signal?: AbortSignal) => Promise<{ ok: true; html: string; url: string } | { ok: false }>;
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h >>> 0; };
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const TEAM_HINT = /equipo|team|nosotros|about|quienes|staff|people|personas/i;
const topicOk = (text: string, topics: string[]) => !topics.length || topics.some(t => text.toLowerCase().includes(t.toLowerCase()));

/** Reads an organization's home + one team page and turns the people it names into leads (shared by OpenStreetMap organizations and web-search results). */
export async function readOrgSite(page: PageFn, org: Org, q: { city: string; topics: string[]; now: number }, signal: AbortSignal | undefined, left: () => number, source = 'overpass', why = 'La organización figura en OpenStreetMap en la zona de'): Promise<{ leads: Lead[]; requests: number; truncated: boolean }> {
  const leads: Lead[] = []; let requests = 1; let truncated = false;
  const home = await page(org.website, signal); if (!home.ok) return { leads, requests, truncated };
  const pages: { url: string; html: string }[] = [{ url: home.url, html: home.html }];
  for (const link of contactLinks(home.html, home.url, 3).filter(l => TEAM_HINT.test(l)).slice(0, 1)) {
    if (left() < 1000) { truncated = true; break; }
    requests++; const p = await page(link, signal); if (p.ok) pages.push({ url: p.url, html: p.html });
  }
  for (const pg of pages) for (const person of extractTeam(pg.html)) {
    const key = `${org.host}/${person.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-')}`;
    const ctx = `${org.name} ${person.role ?? ''}`;
    if (leads.some(l => l.key === key)) continue;
    leads.push({ source, key, name: person.name, org: org.name, bio: person.role, place: q.city, homepage: org.website,
      evidence: [{ url: pg.url, title: `Página de ${org.name}`, claim: `Figura en el sitio de ${org.name}${person.role ? ` como "${person.role}"` : ''}. ${why} ${q.city}.`, date: iso(q.now), kind: 'identity' }],
      score: 2 + (topicOk(ctx, q.topics) ? 3 : 0) + (person.role && /founder|fundador|director|ceo|cto|head|lead|l[ií]der/i.test(person.role) ? 1 : 0) });
  }
  return { leads, requests, truncated };
}

export const orgTeamSource = (page: PageFn): DiscoverySource => ({
  id: 'overpass',
  async discover(q, io) {
    if (!q.center) return { leads: [], requests: 0, error: null };
    const t0 = Date.now(); let requests = 0; let truncated = false;
    const left = () => io.budgetMs - (Date.now() - t0);
    const radiusM = Math.min(Math.max(q.radiusKm ?? 15, 5), 50) * 1000;
    const ckey = `overpass:${q.center.lat.toFixed(2)},${q.center.lon.toFixed(2)}:${Math.round(radiusM / 1000)}`;
    let orgs = io.cache ? await io.cache.get<Org[]>(ckey) : null;
    if (!orgs) {
      if (io.maxRequests < 1) return { leads: [], requests: 0, truncated: true };
      requests++;
      const data = encodeURIComponent(overpassQuery(q.center.lat, q.center.lon, radiusM));
      const raw = await io.json(`https://overpass-api.de/api/interpreter?data=${data}`, io.signal);
      if (raw === null) return { leads: [], requests, error: 'overpass_unavailable' };
      orgs = orgsFromOverpass(raw);
      if (io.cache && orgs.length) await io.cache.set(ckey, orgs);
    }
    // a different slice of the organizations each day, so repeated searches do not read the same ones
    const day = Math.floor(q.now / 86400_000);
    const pick = [...orgs].sort((a, b) => hash(a.host + day) - hash(b.host + day)).slice(0, 6);
    const leads: Lead[] = [];
    await Promise.all(pick.map(async org => {
      if (left() < 1500 || io.signal?.aborted) { truncated = true; return; }
      const r = await readOrgSite(page, org, q, io.signal, left);
      requests += r.requests; truncated = truncated || r.truncated; leads.push(...r.leads);
    }));
    return { leads, requests, truncated, error: null };
  },
});
