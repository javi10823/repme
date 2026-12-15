/**
 * Deterministic, free research of the client's company (docs/PLAN-LEADS-BUYER-PERSONA.md §13.1): RepMe's own reader opens the
 * company site (robots.txt respected by safe-fetch) and up to 4 of its own pages that describe the company. No web search engine,
 * no social network, no broker: a start URL or a redirect to one is rejected. The fetcher is injected (safe-fetch in production,
 * a fake in tests). Pages are kept in memory only, as text, for the one extraction call.
 */
import { blockedHost, fetchedPageAllowed } from './hosts';
import { htmlToText, techFingerprint } from './html-text';
import type { Fuente } from './validate-claims';
import type { FetchResult } from '../safe-fetch';

export type SiteFetcher = (url: string, signal?: AbortSignal) => Promise<FetchResult>;
export type SiteRead = { fuentes: Fuente[]; tecnologia: string[]; descartadas: { url: string; motivo: string }[]; error: string | null };

const USEFUL = /(nosotros|quienes|qui[eé]nes-somos|about|empresa|historia|trayectoria|clientes|casos|servicios|productos|soluciones|industria|trabaja|empleo|careers|rrhh|equipo|prensa|novedades|noticias|news|sucursales|plantas)/i;
const SKIP_EXT = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|jpe?g|png|gif|svg|webp|mp3|mp4|mov|json|xml|txt|css|js)$/i;
const bare = (h: string) => h.toLowerCase().replace(/^www\./, '');

/** https URL for what the owner typed ("empresa.com.ar", "http://…"), or null. */
export function normalizeSiteUrl(input: string): string | null {
  const s = String(input ?? '').trim(); if (!s || /\s/.test(s)) return null;
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); u.protocol = 'https:'; u.hash = ''; return /\./.test(u.hostname) ? u.toString() : null; } catch { return null; }
}

/** A leading language segment ("/en/", "/en-us/", "/pt-br/"): the same page in another language. */
const LOCALE = /^\/[a-z]{2}(?:[-_][a-z]{2})?(?=\/|$)/i;

/** Same-site links that describe the company, best first. A translated copy of a page (/en-en/empresa next to /empresa) counts once,
 *  and is always read in the home page's language. Pure. */
export function companyLinks(html: string, pageUrl: string, max = 4, requestedUrl?: string): string[] {
  const base = new URL(pageUrl); const host = bare(base.hostname);
  // The language is the one of the address we ASKED for: a site that geolocates may redirect our server (abroad) to /en-en/.
  const homeLocale = LOCALE.exec(new URL(requestedUrl ?? pageUrl).pathname)?.[0].toLowerCase() ?? '';
  const homeKey = base.pathname.replace(LOCALE, '').replace(/\/$/, '') || '/';
  const picked = new Map<string, string>(); // key = path without the language segment; insertion order = page order
  for (const m of String(html).matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) {
    let u: URL; try { u = new URL(m[1], base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || bare(u.hostname) !== host || SKIP_EXT.test(u.pathname) || !USEFUL.test(u.pathname)) continue;
    u.protocol = 'https:'; u.hash = ''; u.search = '';
    const k = u.pathname.replace(LOCALE, '').replace(/\/$/, '') || '/'; if (k === homeKey) continue;
    // A translated copy (/en-en/pages/empresa while the home is /) is rewritten to the home's language: sites that geolocate the
    // visitor (our server is abroad) only link the translation, but the original page sits at the same path without the segment.
    if ((LOCALE.exec(u.pathname)?.[0].toLowerCase() ?? '') !== homeLocale) u.pathname = homeLocale + (k === '/' ? '/' : k);
    if (!picked.has(k)) picked.set(k, u.toString());
  }
  return [...picked.values()].slice(0, max);
}

export async function readCompanySite(input: string, fetcher: SiteFetcher, opts: { maxPages?: number; maxChars?: number; signal?: AbortSignal } = {}): Promise<SiteRead> {
  const maxPages = opts.maxPages ?? 5; const maxChars = opts.maxChars ?? 4000;
  const res: SiteRead = { fuentes: [], tecnologia: [], descartadas: [], error: null };
  const start = normalizeSiteUrl(input);
  if (!start) return { ...res, error: 'url_invalida' };
  const why = blockedHost(start);
  if (why) return { ...res, descartadas: [{ url: start, motivo: why }], error: 'red_o_agregador' };
  const add = (url: string, finalUrl: string, html: string) => {
    const chk = fetchedPageAllowed(url, finalUrl);
    if (!chk.ok) { res.descartadas.push({ url, motivo: `${chk.reason} (${chk.at === 'final' ? 'redirige' : 'pedida'})` }); return false; }
    const texto = htmlToText(html, maxChars);
    if (texto.length < 40) { res.descartadas.push({ url, motivo: 'sin texto' }); return false; }
    res.fuentes.push({ id: `s${res.fuentes.length + 1}`, tipo: 'leida', url, final_url: finalUrl, texto });
    return true;
  };
  const home = await fetcher(start, opts.signal);
  if (!home.ok) return { ...res, error: `sitio_no_disponible:${home.reason}` };
  if (!add(start, home.url, home.html)) return { ...res, error: res.descartadas.length ? 'red_o_agregador' : 'sin_texto' };
  res.tecnologia = techFingerprint(home.html);
  for (const url of companyLinks(home.html, home.url, maxPages - 1, start)) {
    if (opts.signal?.aborted) break;
    const r = await fetcher(url, opts.signal);
    if (!r.ok) { res.descartadas.push({ url, motivo: r.reason }); continue; }
    add(url, r.url, r.html);
  }
  return res;
}

/** Hosts never used as web sources for a company (social networks and brokers are blocked separately by blockedHost). */
const WEB_SKIP = ['wikipedia.org', 'indeed.com', 'glassdoor.com', 'computrabajo.com', 'bumeran.com', 'zonajobs.com', 'mercadolibre.com', 'mercadolibre.com.ar', 'google.com', 'youtube.com', 'medium.com', 'reddit.com', 'pinterest.com', 'github.com', 'clutch.co'];
const ES_TLD = /\.(ar|uy|cl|mx|co|pe|es|bo|py|ve|ec|cr|pa|gt|hn|sv|ni|cu|do)$/i;
/** Registrable domain, heuristic: last two labels, three for country second levels (cruci.com.ar, empresa.co.uk). */
export const rootDomain = (h: string) => { const p = bare(h).split('.'); return p.slice(/^(com|net|org|gob|gov|edu|co|ac)$/.test(p[p.length - 2] ?? '') && p.length > 2 ? -3 : -2).join('.'); };
const normWeb = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export type WebJson = (url: string, signal?: AbortSignal) => Promise<unknown>;
export type WebRead = { fuentes: Fuente[]; descartadas: { url: string; motivo: string }[]; api_calls: number };

/**
 * Public web pages about the company (press, directories, chambers), found with Brave and read with RepMe's OWN reader: Brave's
 * snippets are never used. A page counts only if its text names the company precisely: its domain, or the full name the owner gave
 * (two words or more, or 6+ letters), so a short brand ("marley") does not pull pages about something else. Networks, brokers, job
 * boards and the company's own site are skipped. Queries: the domain, plus the owner's company name when given. Pure (I/O injected).
 */
export async function searchCompanyWeb(site: string, empresa: string | null | undefined, json: WebJson, fetcher: SiteFetcher, opts: { firstId: number; max?: number; maxChars?: number; signal?: AbortSignal }): Promise<WebRead> {
  const res: WebRead = { fuentes: [], descartadas: [], api_calls: 0 };
  const start = normalizeSiteUrl(site); if (!start) return res;
  const domain = bare(new URL(start).hostname);
  const name = String(empresa ?? '').trim();
  const nameOk = name.length >= 6 || name.split(/\s+/).length >= 2;
  const queries = [`"${domain}"`, ...(nameOk ? [`"${name}"`] : [])];
  const lang = ES_TLD.test(domain) ? 'es' : 'en';
  const urls: string[] = [];
  for (const q of queries) {
    if (opts.signal?.aborted) break;
    res.api_calls++;
    const j = await json(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=10&search_lang=${lang}`, opts.signal) as { web?: { results?: { url?: string }[] } } | null;
    for (const r of j?.web?.results ?? []) {
      const u = r.url ?? ''; let h: string; try { h = bare(new URL(u).hostname); } catch { continue; }
      if (!u.startsWith('https://') || rootDomain(h) === rootDomain(domain) || urls.includes(u)) continue;
      if (blockedHost(u) || WEB_SKIP.some(x => h === x || h.endsWith('.' + x)) || SKIP_EXT.test(new URL(u).pathname)) continue;
      urls.push(u);
    }
  }
  const needles = [normWeb(domain), ...(nameOk ? [normWeb(name)] : [])];
  for (const url of urls) {
    if (res.fuentes.length >= (opts.max ?? 3) || opts.signal?.aborted) break;
    const r = await fetcher(url, opts.signal);
    if (!r.ok) { res.descartadas.push({ url, motivo: r.reason }); continue; }
    const chk = fetchedPageAllowed(url, r.url);
    if (!chk.ok) { res.descartadas.push({ url, motivo: `${chk.reason} (redirige)` }); continue; }
    const texto = htmlToText(r.html, opts.maxChars ?? 4000);
    if (!needles.some(n => normWeb(texto).includes(n))) { res.descartadas.push({ url, motivo: 'no nombra a la empresa' }); continue; }
    res.fuentes.push({ id: `s${opts.firstId + res.fuentes.length}`, tipo: 'leida', url, final_url: r.url, texto, etiqueta: 'web' });
  }
  return res;
}
