/** Runs the discovery sources in parallel under one budget, prefilters deterministically and turns leads into the seeds block for the evaluation. Never throws, never simulates. */
import { normName } from '../norm';
import type { DiscoveryQuery, DiscoverySource, JsonFetcher, Lead, SourceStats } from './types';
export type { DiscoveryQuery, Lead, SourceStats } from './types';

export const DISCOVERY_BUDGET_MS = 10_000;
export const MAX_SEEDS = 4;

/** Drop what the user already saw (name or identity key), duplicates inside the batch, and keep the best by deterministic score. */
/** A recently rejected person comes back only with evidence they did not have before: a code-verified city AND a dated professional hook at a URL not cited in the earlier evaluation. */
export function reopens(l: Lead, cited: Set<string> | undefined): boolean {
  if (!cited) return false;
  return l.evidence.some(e => e.cityVerified) && l.evidence.some(e => e.kind === 'professional_hook' && !!e.date && !cited.has(e.url));
}
export function prefilter(leads: Lead[], q: Pick<DiscoveryQuery, 'excludeNames' | 'excludeKeys' | 'reopen'>, max = 8): Lead[] {
  const seenN = new Set<string>(), seenK = new Set<string>(); const out: Lead[] = [];
  for (const l of [...leads].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key))) {
    const n = normName(l.name);
    const back = reopens(l, q.reopen?.get(n));
    if ((q.excludeNames.has(n) && !back) || (q.excludeKeys.has(l.key) && !back) || seenN.has(n) || seenK.has(l.key)) continue;
    seenN.add(n); seenK.add(l.key); out.push(l);
    if (out.length >= max) break;
  }
  return out;
}

export async function runDiscovery(sources: DiscoverySource[], q: DiscoveryQuery, json: JsonFetcher, opts: { budgetMs?: number; maxRequests?: number; signal?: AbortSignal; cache?: import('./types').Cache } = {}): Promise<{ leads: Lead[]; stats: SourceStats[] }> {
  const budgetMs = opts.budgetMs ?? DISCOVERY_BUDGET_MS;
  const settled = await Promise.all(sources.map(async s => {
    const t0 = Date.now();
    try {
      const timer = AbortSignal.timeout(budgetMs);
      const r = await Promise.race([
        s.discover(q, { json, signal: opts.signal ? AbortSignal.any([opts.signal, timer]) : timer, budgetMs, maxRequests: opts.maxRequests ?? 25, cache: opts.cache }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), budgetMs + 500)),
      ]);
      return { id: s.id, leads: r.leads, requests: r.requests, ms: Date.now() - t0, error: r.error ?? null, truncated: !!r.truncated, meta: r.meta };
    } catch (e) { return { id: s.id, leads: [] as Lead[], requests: 0, ms: Date.now() - t0, error: (e as Error).message === 'timeout' ? 'timeout' : 'failed', truncated: false }; }
  }));
  const all = settled.flatMap(s => s.leads);
  const kept = prefilter(all, q);
  const stats: SourceStats[] = settled.map(s => ({ id: s.id, requests: s.requests, leads: s.leads.length, after_prefilter: kept.filter(l => l.source === s.id).length, ms: s.ms, error: s.error, truncated: s.truncated, ...(s.meta ? { meta: s.meta } : {}) }));
  return { leads: kept, stats };
}

/** Leads -> a source catalog (ids d1…) and a facts text for the evaluation, in the same shape the research text has. Every fact carries the id of the source that states it. */
/** People listed on the same team page would share one source URL and therefore one identity key (collapsing them into a single person). Their identity evidence gets a per-person fragment, which the identity key reads (src/lib/opportunity-score.ts) and the page fetcher ignores. */
export const RM_TAG = '#rm=';
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const urlOf = (l: Lead, e: { url: string; kind: string }) => (e.kind === 'identity' && (l.source === 'overpass' || l.source === 'brave') && !e.url.includes('#') ? `${e.url}${RM_TAG}${slug(l.name)}` : e.url);
export function toSeeds(leads: Lead[], max = MAX_SEEDS): { catalog: { id: string; title: string; url: string }[]; text: string; cityUrls: string[] } {
  const catalog: { id: string; title: string; url: string }[] = []; const lines: string[] = [];
  const idOf = (url: string, title: string) => { const ex = catalog.find(c => c.url === url); if (ex) return ex.id; const id = `d${catalog.length + 1}`; catalog.push({ id, title, url }); return id; };
  for (const l of leads.slice(0, max)) {
    const facts = l.evidence.map(e => `${e.claim.replace(/\s+/g, ' ')}${e.date ? ` (fecha: ${e.date})` : ''} [fuente ${idOf(urlOf(l, e), e.title)}]`);
    lines.push(`- **${l.name}**${l.org ? ` — ${l.org}` : ''}: ${facts.join(' ')} Canales publicados: ninguno verificado todavía (se leerá su sitio propio).`);
  }
  const cityUrls = leads.slice(0, max).flatMap(l => l.evidence.filter(e => e.cityVerified).map(e => urlOf(l, e))); // the profile page that states the (code-verified) city
  return { catalog, cityUrls, text: `Pistas de fuentes públicas con API (GitHub), sin búsqueda web. Cada dato viene de la fuente indicada; no hay más datos que estos.\n${lines.join('\n')}` };
}
