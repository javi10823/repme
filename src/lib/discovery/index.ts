/** Runs the discovery sources in parallel under one budget, prefilters deterministically and turns leads into the seeds block for the evaluation. Never throws, never simulates. */
import { normName } from '../norm';
import type { DiscoveryQuery, DiscoverySource, JsonFetcher, Lead, SourceStats } from './types';
export type { DiscoveryQuery, Lead, SourceStats } from './types';

export const DISCOVERY_BUDGET_MS = 10_000;
export const MAX_SEEDS = 4;

/** Drop what the user already saw (name or identity key), duplicates inside the batch, and keep the best by deterministic score. */
export function prefilter(leads: Lead[], q: Pick<DiscoveryQuery, 'excludeNames' | 'excludeKeys'>, max = 8): Lead[] {
  const seenN = new Set<string>(), seenK = new Set<string>(); const out: Lead[] = [];
  for (const l of [...leads].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key))) {
    const n = normName(l.name);
    if (q.excludeNames.has(n) || q.excludeKeys.has(l.key) || seenN.has(n) || seenK.has(l.key)) continue;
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
export function toSeeds(leads: Lead[], max = MAX_SEEDS): { catalog: { id: string; title: string; url: string }[]; text: string; cityUrls: string[] } {
  const catalog: { id: string; title: string; url: string }[] = []; const lines: string[] = [];
  const idOf = (url: string, title: string) => { const ex = catalog.find(c => c.url === url); if (ex) return ex.id; const id = `d${catalog.length + 1}`; catalog.push({ id, title, url }); return id; };
  for (const l of leads.slice(0, max)) {
    const facts = l.evidence.map(e => `${e.claim.replace(/\s+/g, ' ')}${e.date ? ` (fecha: ${e.date})` : ''} [fuente ${idOf(e.url, e.title)}]`);
    lines.push(`- **${l.name}**${l.org ? ` — ${l.org}` : ''}: ${facts.join(' ')} Canales publicados: ninguno verificado todavía (se leerá su sitio propio).`);
  }
  const cityUrls = leads.slice(0, max).flatMap(l => l.evidence.filter(e => e.kind === 'identity').map(e => e.url)); // the profile page that states the (code-verified) city
  return { catalog, cityUrls, text: `Pistas de fuentes públicas con API (GitHub), sin búsqueda web. Cada dato viene de la fuente indicada; no hay más datos que estos.\n${lines.join('\n')}` };
}
