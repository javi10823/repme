/**
 * GitHub as a DISCOVERY source (plan §C2): people with a public profile in the city whose bio mentions the topic, plus dated activity.
 * Terms: GitHub's acceptable-use policy forbids using its data to send unsolicited email, so NO email is ever read from the API:
 * GitHub only discovers a person and gives dated evidence; the contact comes from the person's own site through the page reader.
 * Pure orchestration: the fetcher is injected (fake in scripts/test-discovery.ts).
 */
import { nameTokens } from '../page-reader';
import { normName } from '../norm';
import type { DiscoverySource, Lead, LeadEvidence } from './types';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const OTHER_COUNTRIES = ['uruguay', 'colombia', 'mexico', 'spain', 'espana', 'chile', 'peru', 'brasil', 'brazil', 'usa', 'united states', 'venezuela', 'panama', 'paraguay', 'bolivia', 'ecuador', 'italy', 'italia', 'france', 'germany', 'philippines', 'india', 'canada', 'philippine'];
/** Hosts that are social networks or code hosts: never an "own site" for the page reader. */
const NOT_OWN = ['linkedin.com', 'x.com', 'twitter.com', 'instagram.com', 'facebook.com', 'youtube.com', 'tiktok.com', 'github.com', 'gitlab.com', 'medium.com', 'wa.me', 't.me', 'linktr.ee', 'bio.link', 'notion.site', 'discord.gg', 'reddit.com'];
const httpsUrl = (u: unknown): string | null => { try { const x = new URL(/^https?:\/\//i.test(String(u)) ? String(u) : `https://${String(u)}`); return x.protocol === 'https:' ? x.toString() : null; } catch { return null; } };
const ownSite = (u: unknown): string | null => { const h = httpsUrl(u); if (!h) return null; const host = new URL(h).hostname.replace(/^www\./, ''); return NOT_OWN.some(n => host === n || host.endsWith('.' + n)) ? null : h; };
const iso = (d: unknown) => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(d ?? '')); return m ? m[1] : null; };

const STOP = new Set(['the', 'and', 'for', 'with', 'who', 'that', 'meet', 'people', 'person', 'professional', 'professionals', 'suggest', 'coffee', 'swap', 'experiences', 'experience', 'conocer', 'gente', 'personas', 'profesionales', 'que', 'con', 'para', 'una', 'uno', 'los', 'las', 'del', 'por', 'sobre', 'como', 'and', 'from', 'work', 'working', 'trabajo', 'proyectos', 'zona', 'busqueda', 'cafe', 'charlar', 'intercambiar', 'engineering', 'engineer', 'systems', 'software', 'development', 'developer', 'ingenieria', 'sistemas', 'desarrollo', 'tecnologia', 'technology', 'tech', 'digital', 'business', 'negocios', 'empresas', 'freelance', 'freelancer', 'senior', 'junior', 'architecture', 'production', 'produccion']);
/** Topic words for `in:bio` searches: specialties and skills first, then the goal (already stripped of place names). Lowercase, deduped, no stop words. */
export function topicsOf(parts: { specialties?: string[]; skills?: string[]; headline?: string | null; goal?: string | null }, max = 3): string[] {
  const out: string[] = []; const seen = new Set<string>();
  const add = (s: string) => { for (const w of norm(s).split(/[^a-z0-9+#.]+/)) { const t = w.replace(/^[.+#]+|[.]+$/g, ''); if (t.length < 2 || t.length > 20 || STOP.has(t) || /^\d+$/.test(t) || seen.has(t)) continue; seen.add(t); out.push(t); } };
  // The goal states WHO the user wants to meet, so its words come first; specialties and skills fill in; generic words ("engineering", "systems") never make a topic.
  if (parts.goal) add(parts.goal);
  for (const s of parts.specialties ?? []) add(s);
  for (const s of parts.skills ?? []) add(s);
  if (parts.headline) add(parts.headline);
  // a short acronym (ai, ia) is a valid topic but a weak one: keep the longer words first
  return out.sort((a, b) => Number(a.length < 3) - Number(b.length < 3)).slice(0, max);
}

type GhUser = { login?: string; type?: string; name?: string | null; company?: string | null; blog?: string | null; location?: string | null; bio?: string | null; html_url?: string; updated_at?: string; public_repos?: number; followers?: number };
type GhRepo = { name?: string; html_url?: string; pushed_at?: string; language?: string | null; description?: string | null; fork?: boolean };
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const MONTHS24 = 24 * 30 * 86400_000;

/** The location names this city as its place: first part before any comma is exactly the city ("Rosario, Santa Fe", "Rosario - Argentina"); every alternative after "/" must say so too. */
export function cityIs(location: string, city: string, region?: string[]): boolean {
  const c = norm(city).trim(); const ok = new Set(region?.length ? region : ['argentina', 'ar', 'arg', 'santa fe', 'sf', 'republica argentina']);
  const seg = (x: string) => { const parts = norm(x).split(/[,\-–·|]/).map(p => p.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean); return parts[0] === c && parts.slice(1).every(p => ok.has(p) || p === c); };
  const alts = norm(location).split('/').map(x => x.trim()).filter(Boolean);
  return alts.length > 0 && alts.every(seg);
}

/** Deterministic checks that turn a GitHub user into a lead, or reject it. Exported for tests. */
export function toLead(u: GhUser, repos: GhRepo[], q: { city: string; country: string | null; region?: string[]; topics: string[]; now: number }): Lead | null {
  if (!u.login || !LOGIN.test(u.login) || u.type !== 'User') return null;
  const name = (u.name ?? '').trim();
  if (nameTokens(name).length < 2) return null;                           // full name only: no handles, no first names
  const loc = norm(u.location ?? '');
  if (!cityIs(loc, q.city, q.region)) return null; // the profile itself must say the city, as THE place ("Villa del Rosario" and "Rosario / Albuquerque" are not Rosario)
  if (OTHER_COUNTRIES.some(c => loc.includes(c) && !(q.region ?? []).includes(c))) return null;            // "Rosario, Colombia" is not Rosario, Argentina
  const url = httpsUrl(u.html_url); if (!url) return null;
  const updated = iso(u.updated_at); const upMs = updated ? Date.parse(updated) : 0;
  const fresh = repos.filter(r => !r.fork && r.pushed_at && q.now - Date.parse(r.pushed_at) <= MONTHS24);
  if (!fresh.length && !(upMs && q.now - upMs <= MONTHS24)) return null; // dormant account
  const bio = (u.bio ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
  const text = norm([bio, u.company, ...fresh.map(r => `${r.name} ${r.description ?? ''} ${r.language ?? ''}`)].join(' '));
  const hits = q.topics.filter(t => text.includes(norm(t)));
  if (q.topics.length && !hits.length) return null;                        // nothing in the bio or recent repos about the topic: not a lead for this goal
  const home = ownSite(u.blog);
  const ev: LeadEvidence[] = [
    { url, title: `Perfil de GitHub de ${name}`, claim: `Perfil público de GitHub; ubicación declarada: "${(u.location ?? '').slice(0, 80)}"${bio ? `; bio: "${bio}"` : ''}.`, date: updated, kind: 'identity', cityVerified: true },
  ];
  for (const r of fresh.slice(0, 2)) { const ru = httpsUrl(r.html_url); if (ru && r.pushed_at) ev.push({ url: ru, title: `Repositorio ${r.name}`, claim: `Repositorio público "${r.name}"${r.language ? ` (${r.language})` : ''}${r.description ? `: ${String(r.description).slice(0, 100)}` : ''}, última actividad ${iso(r.pushed_at)}.`, date: iso(r.pushed_at), kind: 'professional_hook' }); }
  if (home) ev.push({ url: home, title: `Sitio propio de ${name}`, claim: 'Sitio web que figura en su perfil público.', date: null, kind: 'own_site' });
  const score = hits.length * 3 + (fresh.length ? 2 : 0) + (home ? 2 : 0) + (u.company ? 1 : 0) + (u.followers && u.followers > 5 ? 1 : 0);
  return { source: 'github', key: `github.com/${u.login}`.toLowerCase(), name, org: (u.company ?? '').replace(/^@/, '').trim() || null, bio, place: (u.location ?? '').trim() || null, homepage: home, evidence: ev, score };
}

export const githubSource = (token?: string): DiscoverySource => ({
  id: 'github',
  async discover(q, io) {
    const t0 = Date.now(); let requests = 0; let truncated = false;
    const get = async (url: string) => { if (requests >= io.maxRequests || Date.now() - t0 > io.budgetMs || io.signal?.aborted) { truncated = true; return null; } requests++; return io.json(url, io.signal); };
    // 1. up to 3 searches: city + one topic word in the bio each
    const logins: string[] = [];
    for (const topic of q.topics.slice(0, 3)) {
      const qs = encodeURIComponent(`${topic} location:${q.city} type:user in:bio`);
      const r = await get(`https://api.github.com/search/users?q=${qs}&per_page=10`) as { items?: { login?: string }[] } | null;
      for (const it of r?.items ?? []) if (it?.login && LOGIN.test(it.login) && !logins.includes(it.login)) logins.push(it.login);
    }
    // 2. profiles of the ones we have not seen, at most 8
    const fresh = logins.filter(l => !q.excludeKeys.has(`github.com/${l}`.toLowerCase())).slice(0, 8);
    const leads: Lead[] = [];
    const users: GhUser[] = [];
    for (const l of fresh) { const u = await get(`https://api.github.com/users/${l}`) as GhUser | null; if (u) users.push(u); }
    // 3. dated activity only for the profiles that already look right (city says so, full name, fresh account), at most 4
    const pre = users.filter(u => toLead(u, [], { ...q, now: q.now }) && !q.excludeNames.has(normName(u.name ?? ''))).slice(0, 4);
    for (const u of pre) {
      const repos = await get(`https://api.github.com/users/${u.login}/repos?sort=pushed&per_page=4&type=owner`) as GhRepo[] | null;
      const lead = toLead(u, Array.isArray(repos) ? repos : [], q); if (lead) leads.push(lead);
    }
    return { leads, requests, truncated, error: requests > 0 && !logins.length && !users.length ? 'no_results_or_blocked' : null };
  },
});
