/**
 * Page reader (docs/PLAN-SCRAPING-CONTACTO.md §2): reads a few public pages of each person (their own site, their organization's
 * contact/team page) to find the contact channel THEY published. No tokens, no HTML stored, nothing logged but counts.
 * Pure orchestration: the fetcher is injected (src/lib/safe-fetch.ts in production, a fake in scripts/test-page-reader.ts).
 *
 * Limits: at most 3 pages per person and 10 per search, concurrency 4, and a wall budget (8 s by default) shared by the search.
 * Page choice: never social networks, search engines, aggregators, news/event sites or documents. On someone else's page (an
 * organization), only emails/profiles that carry the person's name, or a generic mailbox (medium), are kept: a team page lists
 * other people too.
 */
import { contactLinks, extractContacts, extractPhoto, type PhotoCandidate } from './page-extract';
import { GENERIC_MAILBOX, siteKey, type ObservedPoint } from './contact-points';
import type { FetchResult } from './safe-fetch';

export type Fetcher = (url: string, signal?: AbortSignal) => Promise<FetchResult>;
/** `declared`: sites the person themself links from their own public profile (e.g. the GitHub "blog" field). They count as the person's own site even when the domain does not carry their name. */
export type ReadTarget = { key: string; name: string; profileUrl: string | null; urls: string[]; declared?: string[]; /** The person's organization: its home page counts as readable when the host carries the organization's name (audit M4). */ org?: string | null };
export type ReadStats = { people: number; pages: number; ok: number; blocked: number; failed: number; found: number; ms: number; truncated_budget: boolean };
export type ReadOpts = { budgetMs?: number; maxPages?: number; perPerson?: number; concurrency?: number; signal?: AbortSignal; now?: () => number };

/** Hosts never read: social networks, messaging, search engines, aggregators/people-data brokers, news/event/doc platforms. */
const NEVER = [
  'linkedin.com', 'lnkd.in', 'x.com', 'twitter.com', 'instagram.com', 'facebook.com', 'fb.com', 'tiktok.com', 'youtube.com', 'youtu.be',
  'threads.net', 'pinterest.com', 'reddit.com', 'wa.me', 'whatsapp.com', 't.me', 'telegram.me', 'github.com', 'gitlab.com', 'medium.com',
  'google.com', 'google.com.ar', 'bing.com', 'duckduckgo.com', 'yahoo.com', 'yandex.com', 'baidu.com', 'wikipedia.org', 'wikidata.org',
  'crunchbase.com', 'zoominfo.com', 'rocketreach.co', 'apollo.io', 'signalhire.com', 'contactout.com', 'lusha.com', 'hunter.io', 'clearbit.com',
  'eventbrite.com', 'eventbrite.com.ar', 'luma.com', 'lu.ma', 'meetup.com', 'sessionize.com', 'slideshare.net', 'scribd.com', 'issuu.com', 'academia.edu',
  'researchgate.net', 'glassdoor.com', 'indeed.com', 'computrabajo.com', 'bumeran.com.ar', 'zonajobs.com.ar', 'behance.net', 'dribbble.com',
  'linktr.ee', 'about.me', 'spotify.com', 'apple.com', 'amazon.com', 'mercadolibre.com.ar', 'docs.google.com', 'drive.google.com',
];
const DOC_EXT = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|jpe?g|png|gif|svg|webp|mp3|mp4|mov|json|xml|txt)$/i;
const CONTACTISH = /contact|contacto|kontakt|contato|equipo|team|staff|people|personas|nosotros|about|acerca|sobre-?mi|quienes-somos|integrantes|miembros/i;
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'van', 'von', 'der', 'da', 'das', 'do', 'dos', 'di', 'le', 'y', 'e']);

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Name tokens (lower, no accents, no particles), e.g. "Ana María de la Peña" → ana, maria, pena. */
export function nameTokens(name: string): string[] {
  return [...new Set(norm(name).split(/[^a-z0-9]+/).filter(t => t.length >= 3 && !PARTICLES.has(t)))];
}
const squash = (s: string) => norm(s).replace(/[^a-z0-9]/g, '');
/** The text (an email local part, a URL slug, a hostname label) carries the person's name. */
export function carriesName(text: string, tokens: string[]): boolean {
  const flat = squash(text);
  const parts = norm(text).split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some(t => (t.length >= 4 && flat.includes(t)) || parts.includes(t));
}
function hostOf(u: string): string | null { try { const x = new URL(u); return x.protocol === 'https:' ? x.hostname.toLowerCase() : null; } catch { return null; } }
const never = (host: string) => { const h = host.replace(/^(www|m)\./, ''); return NEVER.some(d => h === d || h.endsWith(`.${d}`)); };

/**
 * The identity source is the person's own website: a readable host whose site name carries the person's name
 * (constantinoferrucci.com.ar, ana-perez.github.io). An organization's team page is not.
 */
export function isOwnSite(name: string, profileUrl: string | null): boolean {
  const h = profileUrl ? hostOf(profileUrl) : null;
  if (!h || never(h)) return false;
  const site = siteKey(h); const label = site.split('.')[0] === 'www' ? site.split('.')[1] : site.split('.')[0];
  return carriesName(label ?? '', nameTokens(name).filter(t => t.length >= 4));
}

/** The host label carries a distinctive token of the organization name (≥4 letters, not a generic word). */
const ORG_GENERIC = new Set(['agencia', 'estudio', 'grupo', 'empresa', 'sociedad', 'consultora', 'consulting', 'solutions', 'soluciones', 'tech', 'technology', 'tecnologia', 'digital', 'software', 'group', 'company', 'studio', 'labs']);
export function orgHostOk(org: string | null, hostname: string): boolean {
  if (!org) return false;
  const h = hostname.toLowerCase().replace(/^(www|m)\./, ''); if (never(h)) return false;
  const toks = nameTokens(org).filter(t => t.length >= 4 && !ORG_GENERIC.has(t));
  return toks.length > 0 && carriesName(h.split('.').slice(0, -1).join(' '), toks);
}

/** Home pages (origin) of the organization found among the URLs the search returned: the host must carry the organization's name. Max 2, deduplicated. */
export function orgHomesOf(org: string | null, urls: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const raw of urls) {
    if (!raw) continue; let u: URL; try { u = new URL(raw); } catch { continue; }
    if (u.protocol === 'https:' && orgHostOk(org, u.hostname)) out.add(`${u.origin}/`);
    if (out.size >= 2) break;
  }
  return [...out];
}

/**
 * Pages worth reading for one person, best first (max `perPerson`): their own site first, then contact/team/about pages, then the
 * identity source itself (an organization page). Articles, news, social networks and documents are never read.
 */
export function pickUrls(t: ReadTarget, perPerson = 3): { url: string; own: boolean }[] {
  const ownSite = isOwnSite(t.name, t.profileUrl);
  const ownKey = ownSite ? siteKey(hostOf(t.profileUrl!)!) : null;
  const profileKey = t.profileUrl ? hostOf(t.profileUrl) : null;
  const declaredKeys = new Set((t.declared ?? []).map(d => { const h = hostOf(d); return h ? siteKey(h) : ''; }).filter(Boolean));
  const seen = new Set<string>(); const scored: { url: string; own: boolean; s: number }[] = [];
  for (const raw of [t.profileUrl, ...(t.declared ?? []), ...t.urls]) {
    if (!raw) continue;
    let u: URL; try { u = new URL(raw); } catch { continue; }
    if (u.protocol !== 'https:' || never(u.hostname) || DOC_EXT.test(u.pathname)) continue;
    u.hash = '';
    const url = u.toString(); if (seen.has(url)) continue; seen.add(url);
    const own = (!!ownKey && siteKey(u.hostname) === ownKey) || declaredKeys.has(siteKey(u.hostname));
    const isProfile = !!t.profileUrl && url === new URL(t.profileUrl).toString().replace(/#.*$/, '');
    // The organization's own home page (host carries the organization's name): read last; its contact/team links are followed and only name-carrying or generic points are kept (confidence capped at medium).
    const orgHome = !own && u.pathname.length <= 4 && orgHostOk(t.org ?? null, u.hostname);
    const s = own ? (u.pathname.length <= 4 ? 0 : CONTACTISH.test(u.pathname) ? 1 : 2) : CONTACTISH.test(u.pathname) ? 3 : isProfile && profileKey ? 4 : orgHome ? 5 : -1;
    if (s < 0) continue; // someone else's article/news page: emails there are not the person's
    scored.push({ url, own, s });
  }
  return scored.sort((a, b) => a.s - b.s).slice(0, perPerson).map(({ url, own }) => ({ url, own }));
}

/** On someone else's page, keep only what carries the person's name, plus generic mailboxes/forms (medium). Phones there are the org's. */
export function filterForPerson(points: ObservedPoint[], name: string): ObservedPoint[] {
  const tokens = nameTokens(name);
  return points.filter(p => {
    if (p.own) return true;
    if (p.kind === 'email') { const local = p.value.split('@')[0]; return carriesName(local, tokens) || GENERIC_MAILBOX.test(local); }
    if (p.kind === 'contact_form') return true;
    if (p.kind === 'whatsapp' || p.kind === 'phone') return false;
    try { return carriesName(new URL(p.url ?? p.value).pathname, tokens); } catch { return false; }
  }).map(p => (p.own ? p : { ...p, confidence: p.kind === 'email' && GENERIC_MAILBOX.test(p.value.split('@')[0]) ? 'medium' : p.confidence }));
}
const hasDirect = (ps: ObservedPoint[]) => ps.some(p => p.kind === 'email' || p.kind === 'whatsapp');

/**
 * Reads pages for each target and returns the observed points per target key. Never throws; stops scheduling when the budget,
 * the page cap or the outer signal runs out (pages in flight are aborted at the budget).
 */
export async function readPages(targets: ReadTarget[], fetcher: Fetcher, o: ReadOpts = {}): Promise<{ observed: Map<string, ObservedPoint[]>; photos: Map<string, string>; stats: ReadStats; okKeys: Set<string> }> {
  const now = o.now ?? Date.now;
  const t0 = now(); const budgetMs = o.budgetMs ?? 8_000; const maxPages = o.maxPages ?? 10; const perPerson = o.perPerson ?? 3;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), Math.max(1, budgetMs));
  const budget = AbortSignal.any([ctl.signal, ...(o.signal ? [o.signal] : [])]);
  const stats: ReadStats = { people: 0, pages: 0, ok: 0, blocked: 0, failed: 0, found: 0, ms: 0, truncated_budget: false };
  const observed = new Map<string, ObservedPoint[]>();
  const photos = new Map<string, string>();
  /** Targets with at least one page fetched successfully (a target never reached because the budget ran out is not here). */
  const okKeys = new Set<string>();
  const left = () => !budget.aborted && now() - t0 < budgetMs;
  const take = () => { if (stats.pages >= maxPages || !left()) { if (!left()) stats.truncated_budget = true; return false; } stats.pages++; return true; };

  const one = async (t: ReadTarget) => {
    const queue = pickUrls(t, perPerson); if (!queue.length) return;
    stats.people++;
    const found: ObservedPoint[] = []; const done = new Set<string>(); let read = 0; let addedFallback = false;
    const tokens = nameTokens(t.name); let photo: PhotoCandidate | null = null;
    while (queue.length && read < perPerson && !hasDirect(found)) {
      const next = queue.shift()!;
      if (done.has(next.url)) continue;
      if (!take()) break;
      done.add(next.url); read++;
      const r = await fetcher(next.url, budget);
      if (!r.ok) { if (r.reason === 'blocked' || r.reason === 'robots') stats.blocked++; else stats.failed++; continue; }
      stats.ok++; okKeys.add(t.key);
      // Photo: only from the person's own site (and only if a redirect did not leave it). JSON-LD Person.image beats og:image.
      if (next.own && photo?.via !== 'jsonld') {
        const fh = hostOf(r.url); const rh = hostOf(next.url);
        if (fh && rh && siteKey(fh) === siteKey(rh)) {
          const p = extractPhoto(r.html, r.url, { ownSite: true, nameOk: n => carriesName(n, tokens) });
          if (p && (!photo || p.via === 'jsonld')) photo = p;
        }
      }
      const pts = filterForPerson(extractContacts(r.html, r.url, { ownSite: next.own }), t.name);
      for (const p of pts) if (!found.some(f => f.kind === p.kind && f.value.toLowerCase() === p.value.toLowerCase())) found.push(p);
      if (hasDirect(found)) break;
      // Second pass on the same site: contact/about links of this page first, then the usual contact paths of the person's own site.
      const links = contactLinks(r.html, r.url).filter(u => !done.has(u)).map(url => ({ url, own: next.own }));
      queue.unshift(...links);
      if (next.own && !addedFallback && !links.length) {
        addedFallback = true;
        const base = new URL(r.url);
        const lang = base.pathname.match(/^\/(es|en|pt)(\/|$)/)?.[1];
        for (const p of [lang ? `/${lang}/contacto` : null, '/contacto', '/contact'].filter((x): x is string => !!x)) {
          const url = new URL(p, base).toString(); if (!done.has(url)) queue.push({ url, own: true });
        }
      }
    }
    if (found.length) { observed.set(t.key, found); stats.found += found.length; }
    if (photo) photos.set(t.key, photo.url);
  };

  const pool = [...targets]; const n = Math.max(1, Math.min(o.concurrency ?? 4, pool.length));
  await Promise.all(Array.from({ length: n }, async () => { while (pool.length && left() && stats.pages < maxPages) { const t = pool.shift()!; try { await one(t); } catch { stats.failed++; } } }));
  clearTimeout(timer);
  stats.ms = now() - t0;
  return { observed, photos, stats, okKeys };
}
