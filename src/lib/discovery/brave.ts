/**
 * Brave Search API as a DISCOVERY source (plan P1, paid: 5 USD per 1,000 requests, hard monthly cap set in Brave's dashboard). Two queries per run find local organization sites;
 * OUR page reader then opens each site and its team page and names the people it lists. Brave's results are NOT stored (its terms forbid storage without a storage-rights plan):
 * only a lead that our own reader confirmed on the real page is kept, and its evidence is our observation of that page.
 */
import { readOrgSite, type PageFn } from './orgs';
import { orgsFromOverpass } from './team';
import type { DiscoverySource, Lead } from './types';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const SKIP = ['linkedin.com', 'facebook.com', 'instagram.com', 'x.com', 'twitter.com', 'youtube.com', 'tiktok.com', 'wikipedia.org', 'indeed.com', 'glassdoor.com', 'workana.com', 'clutch.co', 'mercadolibre.com', 'medium.com', 'github.com', 'reddit.com', 'pinterest.com', 'google.com', 'eventbrite.com', 'meetup.com', 'luma.com', 'computrabajo.com', 'bumeran.com', 'zonajobs.com'];

/** Spanish-first queries from the mission's topics; "ai" is written the way people write it. */
export function braveQueries(city: string, topics: string[]): string[] {
  const t = topics.slice(0, 3).map(x => { const n = norm(x); return n === 'ai' || n === 'ia' ? 'inteligencia artificial' : n === 'agent' ? 'agentes' : n === 'automation' ? 'automatización' : x; });
  if (!t.length) return [];
  return [`empresa ${t.slice(0, 2).join(' ')} ${city}`, `equipo ${t[0]} ${city} consultora startup`];
}

export type BraveHit = { url: string; title: string };
/** Organization sites out of web results: https, one per host, no social/jobs/directory hosts, a name taken from the page title. */
export function sitesFromResults(results: BraveHit[], max = 6) {
  const fake = results.map(r => ({ tags: { name: (r.title || '').split(/\s[-–—|·]\s/)[0].trim().slice(0, 60), website: r.url } }));
  return orgsFromOverpass({ elements: fake }).filter(o => !SKIP.some(h => o.host === h || o.host.endsWith('.' + h))).slice(0, max);
}

export const braveSource = (page: PageFn): DiscoverySource => ({
  id: 'brave',
  async discover(q, io): ReturnType<DiscoverySource['discover']> {
    const queries = braveQueries(q.city, q.topics); if (!queries.length) return { leads: [], requests: 0, error: null };
    const t0 = Date.now(); const left = () => io.budgetMs - (Date.now() - t0);
    let requests = 0; let truncated = false; const hits: BraveHit[] = []; let failed = 0;
    for (const query of queries) {
      if (requests >= io.maxRequests || left() < 3000 || io.signal?.aborted) { truncated = true; break; }
      requests++;
      const cc = q.center?.country?.toUpperCase();
      const j = await io.json(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=10&search_lang=es${cc ? `&country=${cc}` : ''}`, io.signal) as { web?: { results?: { url?: string; title?: string }[] } } | null;
      if (!j) { failed++; continue; }
      for (const r of j.web?.results ?? []) if (r.url) hits.push({ url: r.url, title: r.title ?? '' });
    }
    if (!hits.length) return { leads: [], requests, error: failed ? 'brave_unavailable' : null, truncated, meta: { results: 0 } };
    const orgs = sitesFromResults(hits).filter(o => !q.excludeKeys.has(o.host));
    const leads: Lead[] = [];
    await Promise.all(orgs.map(async org => {
      if (left() < 1500 || io.signal?.aborted) { truncated = true; return; }
      const r = await readOrgSite(page, org, q, io.signal, left, 'brave', 'Encontrado por búsqueda web de organizaciones de');
      requests += r.requests; truncated = truncated || r.truncated; leads.push(...r.leads);
    }));
    return { leads: leads.slice(0, 8), requests, truncated, error: null, meta: { results: hits.length, sites: orgs.length } };
  },
});
