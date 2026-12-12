/**
 * Brave Search API as a DISCOVERY source (plan P1, paid: 5 USD per 1,000 requests, hard monthly cap set in Brave's dashboard). Two queries per run find local organization sites;
 * OUR page reader then opens each site and its team page and names the people it lists. Brave's results are NOT stored (its terms forbid storage without a storage-rights plan):
 * only a lead that our own reader confirmed on the real page is kept, and its evidence is our observation of that page.
 */
import { readOrgSite, type PageFn } from './orgs';
import { orgsFromOverpass } from './team';
import type { DiscoverySource, Lead, JsonFetcher } from './types';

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

const strip = (h: string) => h.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
/** True when the page text names the person (every name token) with the city within `win` characters of one of the name's tokens. Pure; the page was read by OUR reader. */
export function nameNearCity(text: string, name: string, city: string, win = 220): boolean {
  const t = norm(strip(text)); const c = norm(city).trim(); if (!c) return false;
  const toks = norm(name).split(/[^a-z0-9]+/).filter(x => x.length >= 2); if (toks.length < 2) return false;
  if (!toks.every(x => t.includes(x))) return false;
  const first = toks[0]; const last = toks[toks.length - 1];
  for (let i = t.indexOf(last); i >= 0; i = t.indexOf(last, i + 1)) {
    const seg = t.slice(Math.max(0, i - win), i + last.length + win);
    if (seg.includes(first) && seg.includes(c)) return true;
  }
  return false;
}

/** One Brave query per person ("Name" City): the pages that name them with the city, verified by OUR reader (Brave's snippets are never used as evidence). */
const ES_CC = new Set(['AR', 'UY', 'CL', 'MX', 'CO', 'PE', 'ES', 'BO', 'PY', 'VE', 'EC', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'CU', 'DO', 'PR']);
/** Search language from the search country: Spanish-speaking countries (and unknown, as before) search in Spanish; the rest in English. */
export const braveLang = (cc?: string) => (!cc || ES_CC.has(cc.toUpperCase()) ? 'es' : 'en');
export async function locateWithBrave(lead: Lead, q: { city: string; center?: { country?: string } }, json: JsonFetcher, page: PageFn, signal?: AbortSignal): Promise<{ evidence: Lead['evidence'][number] | null; requests: number }> {
  const cc = q.center?.country?.toUpperCase();
  const j = await json(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(`"${lead.name}" ${q.city}`)}&count=6&search_lang=${braveLang(cc)}${cc ? `&country=${cc}` : ''}`, signal) as { web?: { results?: { url?: string; title?: string }[] } } | null;
  let requests = 1;
  const urls = (j?.web?.results ?? []).map(r => r.url ?? '').filter(u => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return u.startsWith('https://') && !SKIP.some(s => h === s || h.endsWith('.' + s)); } catch { return false; } }).slice(0, 3);
  for (const u of urls) {
    requests++; const p = await page(u, signal); if (!p.ok) continue;
    if (nameNearCity(p.html, lead.name, q.city)) return { evidence: { url: p.url, title: `Página que nombra a ${lead.name}`.slice(0, 100), claim: `Esta página nombra a ${lead.name} junto a ${q.city}.`, date: null, kind: 'location', cityVerified: true }, requests };
  }
  return { evidence: null, requests };
}

/** Publication date of a page, from its own metadata only (never guessed from text): article:published_time, itemprop datePublished, JSON-LD datePublished, first <time datetime>. */
export function pageDate(html: string): string | null {
  const pats = [/<meta[^>]+(?:property|name)=["'](?:article:published_time|og:article:published_time|datePublished)["'][^>]*content=["']([^"']+)["']/i, /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']article:published_time["']/i,
    /itemprop=["']datePublished["'][^>]*(?:content|datetime)=["']([^"']+)["']/i, /"datePublished"\s*:\s*"([^"]+)"/i, /<time[^>]+datetime=["']([^"']+)["']/i];
  for (const p of pats) { const m = p.exec(html); if (!m) continue; const t = Date.parse(m[1]); if (Number.isFinite(t)) return new Date(t).toISOString().slice(0, 10); }
  return null;
}
const titleOf = (h: string) => strip(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1] ?? '').slice(0, 110);

/** One Brave query per located person ("Name" + the mission's first topic): a DATED page, fetched by our reader, that names them in the last 24 months is the professional hook the team page lacks. */
export async function activityWithBrave(lead: Lead, q: { topics: string[]; now: number; center?: { country?: string } }, json: JsonFetcher, page: PageFn, signal?: AbortSignal): Promise<{ evidence: Lead['evidence'][number] | null; requests: number }> {
  const topic = braveQueries('', q.topics)[0]?.replace(/^empresa\s+/, '').trim(); if (!topic) return { evidence: null, requests: 0 };
  const cc = q.center?.country?.toUpperCase();
  const j = await json(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(`"${lead.name}" ${topic}`)}&count=6&search_lang=${braveLang(cc)}${cc ? `&country=${cc}` : ''}`, signal) as { web?: { results?: { url?: string }[] } } | null;
  let requests = 1;
  const used = new Set(lead.evidence.map(e => e.url));
  const urls = (j?.web?.results ?? []).map(r => r.url ?? '').filter(u => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return u.startsWith('https://') && !used.has(u) && !SKIP.some(s => h === s || h.endsWith('.' + s)); } catch { return false; } }).slice(0, 3);
  for (const u of urls) {
    requests++; const p = await page(u, signal); if (!p.ok) continue;
    const date = pageDate(p.html); if (!date) continue;
    const age = q.now - Date.parse(date); if (!(age >= -86400_000 && age <= 24 * 30 * 86400_000)) continue;
    const toks = norm(lead.name).split(/[^a-z0-9]+/).filter(x => x.length >= 2); const t = norm(strip(p.html));
    if (toks.length < 2 || !toks.every(x => t.includes(x))) continue;
    return { evidence: { url: p.url, title: titleOf(p.html) || `Página que nombra a ${lead.name}`, claim: `Página fechada (${date}) que nombra a ${lead.name}: "${titleOf(p.html)}".`, date, kind: 'professional_hook' }, requests };
  }
  return { evidence: null, requests };
}

export const braveSource = (page: PageFn): DiscoverySource => ({
  id: 'brave',
  async discover(q, io): ReturnType<DiscoverySource['discover']> {
    const queries = braveQueries(q.city, q.topics); if (!queries.length) return { leads: [], requests: 0, error: null };
    const api = { n: 0 }; // real Brave API calls (the source's `requests` also counts page fetches of company sites, which are free)
    const json: typeof io.json = (u, sg) => { if (u.startsWith('https://api.search.brave.com')) api.n++; return io.json(u, sg); };
    const t0 = Date.now(); const left = () => io.budgetMs - (Date.now() - t0);
    let requests = 0; let truncated = false; const hits: BraveHit[] = []; let failed = 0;
    for (const query of queries) {
      if (requests >= io.maxRequests || left() < 3000 || io.signal?.aborted) { truncated = true; break; }
      requests++;
      const cc = q.center?.country?.toUpperCase();
      const j = await json(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=10&search_lang=${braveLang(cc)}${cc ? `&country=${cc}` : ''}`, io.signal) as { web?: { results?: { url?: string; title?: string }[] } } | null;
      if (!j) { failed++; continue; }
      for (const r of j.web?.results ?? []) if (r.url) hits.push({ url: r.url, title: r.title ?? '' });
    }
    if (!hits.length) return { leads: [], requests, error: failed ? 'brave_unavailable' : null, truncated, meta: { results: 0, api_calls: api.n } };
    const orgs = sitesFromResults(hits).filter(o => !q.excludeKeys.has(o.host));
    const leads: Lead[] = [];
    await Promise.all(orgs.map(async org => {
      if (left() < 1500 || io.signal?.aborted) { truncated = true; return; }
      const r = await readOrgSite(page, org, q, io.signal, left, 'brave', 'Encontrado por búsqueda web de organizaciones de');
      requests += r.requests; truncated = truncated || r.truncated; leads.push(...r.leads);
    }));
    // Location by code: the company site does not prove where the PERSON is. One query per person (best 4), and only a page our reader fetched that names them next to the city counts.
    let located = 0; let active = 0;
    const top = [...leads].sort((x, y) => y.score - x.score).slice(0, 4);
    await Promise.all(top.map(async l => {
      if (left() < 3500 || io.signal?.aborted || requests >= io.maxRequests) { truncated = true; return; }
      const r = await locateWithBrave(l, q, json, page, io.signal); requests += r.requests;
      if (r.evidence) {
        l.evidence.push(r.evidence); l.score += 3; located++;
        // Only for people whose city is already verified: a dated page that names them is the "why now" the team page lacks.
        if (left() > 2500 && requests < io.maxRequests) { const act = await activityWithBrave(l, q, json, page, io.signal); requests += act.requests; if (act.evidence) { l.evidence.push(act.evidence); l.score += 2; active++; } }
      }
    }));
    return { leads: leads.slice(0, 8), requests, truncated, error: null, meta: { results: hits.length, sites: orgs.length, located, active, api_calls: api.n } };
  },
});
