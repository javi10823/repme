import 'server-only';
import { admin } from './supabase-server';
import { log } from './log';
import { normName } from './norm';

/** Owner controls per discovery source (migration 013): a source set to 'off' is skipped, and a paid one stops at its monthly cap.
 *  The global REPME_DISCOVERY mode and the 50 USD global budget still rule above this. Reads degrade to "everything allowed" if the table is missing. */
export type SourceSetting = { source_id: string; mode: 'off' | 'shadow' | 'testing' | 'on'; monthly_cap_usd: number | null };
/** Provisional unit prices (USD per request) for sources that bill per call; checked against the provider panel in the cost review. */
export const SOURCE_UNIT_USD: Record<string, number> = { brave: 0.005, email_verify: 0.009 };

let cache: { at: number; rows: Map<string, SourceSetting>; spend: Map<string, number> } | null = null;
export const clearSourceCache = () => { cache = null; };
const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10); };

export async function sourceControl(): Promise<{ rows: Map<string, SourceSetting>; spend: Map<string, number> }> {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const rows = new Map<string, SourceSetting>(); const spend = new Map<string, number>();
  try {
    const db = admin();
    const s = await db.from('repme_source_settings').select('source_id,mode,monthly_cap_usd');
    for (const r of (s.data ?? []) as { source_id: string; mode: SourceSetting['mode']; monthly_cap_usd: string | number | null }[]) rows.set(r.source_id, { source_id: r.source_id, mode: r.mode, monthly_cap_usd: r.monthly_cap_usd == null ? null : Number(r.monthly_cap_usd) });
    const st = await db.from('repme_source_stats_daily').select('source_id,cost_usd').gte('day', monthStart());
    for (const r of (st.data ?? []) as { source_id: string; cost_usd: string | number }[]) spend.set(r.source_id, (spend.get(r.source_id) ?? 0) + Number(r.cost_usd));
  } catch { /* table missing or DB down: do not block searches */ }
  cache = { at: Date.now(), rows, spend };
  return cache;
}

/** Can this source run now? reason explains a "no" (never throws). */
export async function sourceAllowed(id: string): Promise<{ ok: boolean; reason?: 'off' | 'cap' }> {
  const { rows, spend } = await sourceControl();
  const s = rows.get(id);
  if (!s) return { ok: true };
  if (s.mode === 'off') return { ok: false, reason: 'off' };
  if (s.monthly_cap_usd != null && (spend.get(id) ?? 0) >= s.monthly_cap_usd) {
    log('warn', 'run', 'SOURCE_CAP_REACHED', `Source ${id} reached its monthly cap`, { source: id, cap_usd: s.monthly_cap_usd });
    return { ok: false, reason: 'cap' };
  }
  return { ok: true };
}

/** Viable (selected or reserve) and selected people credited to the discovery source(s) that proposed them. A person also found by the web search counts for the source too, so this is an upper bound. */
export async function recordOutcomes(userId: string, items: { name: string; decision: string }[], by: Map<string, string[]>, norm: (s: string) => string = normName): Promise<void> {
  const tally = tallyOutcomes(items, by, norm);
  const day = new Date().toISOString().slice(0, 10);
  for (const [src, t] of tally) {
    try { await admin().rpc('bump_source_outcomes', { p_day: day, p_source: src, p_user: userId, p_viable: t.viable, p_selected: t.selected }); } catch { /* ignore */ }
  }
  clearSourceCache();
}
export function tallyOutcomes(items: { name: string; decision: string }[], by: Map<string, string[]>, norm: (s: string) => string): Map<string, { viable: number; selected: number }> {
  const out = new Map<string, { viable: number; selected: number }>();
  for (const it of items) {
    const viable = it.decision === 'selected' || it.decision === 'reserve'; if (!viable) continue;
    for (const src of by.get(norm(it.name)) ?? []) { const t = out.get(src) ?? { viable: 0, selected: 0 }; t.viable++; if (it.decision === 'selected') t.selected++; out.set(src, t); }
  }
  return out;
}

/** One call per source at the end of discovery. Never breaks the search. */
export async function bumpSourceStats(userId: string, stats: { id: string; leads: number; after_prefilter: number; requests: number; error?: string | null; meta?: { api_calls?: number } }[]): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  for (const st of stats) {
    try {
      const cost = Math.round((st.meta?.api_calls ?? st.requests) * (SOURCE_UNIT_USD[st.id] ?? 0) * 1e5) / 1e5;
      const { error } = await admin().rpc('bump_source_stats', { p_day: day, p_source: st.id, p_user: userId, p_requests: st.requests, p_errors: st.error ? 1 : 0, p_leads: st.leads, p_kept: st.after_prefilter, p_viable: 0, p_selected: 0, p_cost: cost });
      if (error) log('warn', 'run', 'SOURCE_STATS_FAILED', 'Could not save source stats', { source: st.id });
    } catch { /* ignore */ }
  }
  clearSourceCache();
}
