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

/** Same-site links that describe the company, best first. Pure. */
export function companyLinks(html: string, pageUrl: string, max = 4): string[] {
  const base = new URL(pageUrl); const host = bare(base.hostname);
  const out: string[] = []; const seen = new Set<string>([base.toString().replace(/\/$/, '')]);
  for (const m of String(html).matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) {
    let u: URL; try { u = new URL(m[1], base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || bare(u.hostname) !== host || SKIP_EXT.test(u.pathname) || !USEFUL.test(u.pathname)) continue;
    u.protocol = 'https:'; u.hash = ''; u.search = '';
    const k = u.toString().replace(/\/$/, ''); if (seen.has(k)) continue; seen.add(k);
    out.push(u.toString()); if (out.length >= max) break;
  }
  return out;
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
  for (const url of companyLinks(home.html, home.url, maxPages - 1)) {
    if (opts.signal?.aborted) break;
    const r = await fetcher(url, opts.signal);
    if (!r.ok) { res.descartadas.push({ url, motivo: r.reason }); continue; }
    add(url, r.url, r.html);
  }
  return res;
}
