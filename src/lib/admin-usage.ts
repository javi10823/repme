import 'server-only';
import { sendHealthOf } from './send-quota.server';
import { sendCeiling } from './send-quota';
import type { User } from '@supabase/supabase-js';
import { admin, requireOwner, requireUser } from './supabase-server';
import { ApiError, env } from './env.server';
import { budgetView, quotaOf } from './access';
import { loadPrices } from './usage';
import { daysBetween, num, type Price } from './obs-pure';
import type {
  AdminSettings, DailyPoint, LogSummaryRow, PricingRow, RangeKey, RunCostRow, SummaryView, SummaryWarning, UsageCallRow, UserUsageRow,
} from '@/types/admin';

/** Every admin endpoint: signed-in owner or 403. */
export async function requireAdmin(req: Request): Promise<User> {
  const { user } = await requireUser(req);
  requireOwner(user);
  return user;
}

const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
const iso = (d: Date) => d.toISOString();

type AggRow = { user_id: string | null; calls: number; errors: number; input_tokens: number; cached_tokens: number; output_tokens: number; reasoning_tokens: number;
  web_search_calls: number; cost_usd: number; estimated_usd: number; run_cost_usd: number; runs: number; cv_imports: number; unpriced: number };

async function byUser(from: Date, to: Date, userId?: string): Promise<AggRow[]> {
  const { data, error } = await admin().rpc('repme_usage_by_user', { p_from: iso(from), p_to: iso(to), p_user: userId ?? null });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not read usage');
  return (data ?? []).map((r: Record<string, unknown>) => ({
    user_id: (r.user_id as string | null) ?? null, calls: num(r.calls), errors: num(r.errors), input_tokens: num(r.input_tokens), cached_tokens: num(r.cached_tokens),
    output_tokens: num(r.output_tokens), reasoning_tokens: num(r.reasoning_tokens), web_search_calls: num(r.web_search_calls), cost_usd: num(r.cost_usd),
    estimated_usd: num(r.estimated_usd), run_cost_usd: num(r.run_cost_usd), runs: num(r.runs), cv_imports: num(r.cv_imports), unpriced: num(r.unpriced),
  }));
}

/** Price in force per model (latest effective_from <= now). */
export function currentPrices(rows: Price[], now = new Date()): Price[] {
  const by = new Map<string, Price>();
  for (const r of rows) {
    if (new Date(r.effective_from) > now) continue;
    const cur = by.get(r.model);
    if (!cur || new Date(r.effective_from) > new Date(cur.effective_from)) by.set(r.model, r);
  }
  return [...by.values()];
}

export async function summary(key: RangeKey, from: Date, to: Date): Promise<SummaryView> {
  const db = admin();
  const [rows, runs, budget, prices] = await Promise.all([
    byUser(from, to),
    db.from('repme_runs').select('status').gte('started_at', iso(from)).lt('started_at', iso(to)).limit(10000),
    budgetView(true),
    loadPrices(true),
  ]);
  const sum = (f: (r: AggRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const calls = sum(r => r.calls), errors = sum(r => r.errors), runsWithUsage = sum(r => r.runs);
  const st = (runs.data ?? []).map(r => r.status as string);
  const searches = st.length, failed = st.filter(s => s === 'failed').length, partial = st.filter(s => s === 'partial').length;
  const warnings: SummaryWarning[] = [];
  if (currentPrices(prices).some(p => !p.confirmed) || !prices.length) warnings.push('prices_unconfirmed');
  if (sum(r => r.estimated_usd) > 0) warnings.push('includes_estimates');
  if (sum(r => r.unpriced) > 0) warnings.push('missing_prices');
  return {
    range: key, from: iso(from), to: iso(to),
    tokens: { input: sum(r => r.input_tokens), cached: sum(r => r.cached_tokens), output: sum(r => r.output_tokens), reasoning: sum(r => r.reasoning_tokens) },
    usd: r6(sum(r => r.cost_usd)), usd_estimated: r6(sum(r => r.estimated_usd)),
    ai_calls: calls, ai_errors: errors, ai_error_rate: calls ? errors / calls : 0, web_search_calls: sum(r => r.web_search_calls),
    searches, searches_failed: failed, searches_partial: partial, search_failure_rate: searches ? failed / searches : 0,
    cv_imports: sum(r => r.cv_imports),
    avg_cost_per_search: runsWithUsage ? r6(sum(r => r.run_cost_usd) / runsWithUsage) : null,
    budget, warnings,
  };
}

export async function daily(from: Date, to: Date, userId?: string): Promise<DailyPoint[]> {
  const { data, error } = await admin().rpc('repme_usage_daily', { p_from: iso(from), p_to: iso(to), p_user: userId ?? null });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not read usage');
  const by = new Map<string, Record<string, unknown>>((data ?? []).map((r: Record<string, unknown>) => [String(r.day).slice(0, 10), r]));
  return daysBetween(from, to).map(day => {
    const r = by.get(day) ?? {};
    return { day, usd: r6(num(r.cost_usd)), usd_estimated: r6(num(r.estimated_usd)), ai_calls: num(r.calls), errors: num(r.errors),
      input_tokens: num(r.input_tokens), cached_tokens: num(r.cached_tokens), output_tokens: num(r.output_tokens), web_search_calls: num(r.web_search_calls), searches: num(r.runs) };
  });
}

/** Emails come from auth.admin and are owner-only data. */
async function emailMap(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let page = 1; page <= 5; page++) {
    const { data, error } = await admin().auth.admin.listUsers({ page, perPage: 1000 });
    if (error) break;
    for (const u of data.users) if (u.email) out.set(u.id, u.email);
    if (data.users.length < 1000) break;
  }
  return out;
}

function toUserRow(r: AggRow, total: number, email: string | null, plan: UserUsageRow['plan'], cap: number | null, quota: UserUsageRow['quota']): UserUsageRow {
  return {
    user_id: r.user_id, email, plan, searches: r.runs, cv_imports: r.cv_imports, ai_calls: r.calls, errors: r.errors,
    tokens: { input: r.input_tokens, cached: r.cached_tokens, output: r.output_tokens }, web_search_calls: r.web_search_calls,
    usd: r6(r.cost_usd), share_pct: total > 0 ? Math.round((r.cost_usd / total) * 1000) / 10 : 0, monthly_usd_cap: cap, quota,
  };
}

async function accessRows(ids: string[]): Promise<Map<string, { plan: string; cap: number | null }>> {
  const m = new Map<string, { plan: string; cap: number | null }>();
  if (!ids.length) return m;
  const { data } = await admin().from('repme_access').select('user_id,plan,monthly_usd_cap').in('user_id', ids);
  for (const a of data ?? []) m.set(a.user_id as string, { plan: String(a.plan), cap: a.monthly_usd_cap === null || a.monthly_usd_cap === undefined ? null : num(a.monthly_usd_cap) });
  return m;
}

export async function users(from: Date, to: Date): Promise<{ total: number; rows: UserUsageRow[] }> {
  const rows = (await byUser(from, to)).sort((a, b) => b.cost_usd - a.cost_usd).slice(0, 200);
  const total = rows.reduce((a, r) => a + r.cost_usd, 0);
  const ids = rows.map(r => r.user_id).filter((x): x is string => !!x);
  const [emails, acc] = await Promise.all([emailMap(), accessRows(ids)]);
  const owner = env.ownerId;
  const out = await Promise.all(rows.map(async r => {
    if (!r.user_id) return toUserRow(r, total, null, 'deleted', null, null);
    const a = acc.get(r.user_id);
    const plan: UserUsageRow['plan'] = r.user_id === owner ? 'owner' : a?.plan === 'beta' || a?.plan === 'owner' ? (a.plan as 'beta' | 'owner') : emails.has(r.user_id) ? 'waitlist' : 'deleted';
    const quota = plan === 'owner' || plan === 'deleted' ? null : await quotaOf(r.user_id);
    return toUserRow(r, total, emails.get(r.user_id) ?? null, plan, a?.cap ?? null, quota);
  }));
  return { total: r6(total), rows: out };
}

/** Detail for one user (also users without usage in the window). */
export async function userDetail(userId: string, from: Date, to: Date) {
  const db = admin();
  const { data: au } = await db.auth.admin.getUserById(userId);
  const all = await byUser(from, to);
  const agg = all.find(r => r.user_id === userId);
  if (!au?.user && !agg) throw new ApiError(404, 'NOT_FOUND', 'User not found');
  const total = all.reduce((a, r) => a + r.cost_usd, 0);
  const acc = (await accessRows([userId])).get(userId);
  const plan: UserUsageRow['plan'] = userId === env.ownerId ? 'owner' : acc?.plan === 'beta' || acc?.plan === 'owner' ? (acc.plan as 'beta' | 'owner') : au?.user ? 'waitlist' : 'deleted';
  const empty: AggRow = { user_id: userId, calls: 0, errors: 0, input_tokens: 0, cached_tokens: 0, output_tokens: 0, reasoning_tokens: 0, web_search_calls: 0, cost_usd: 0, estimated_usd: 0, run_cost_usd: 0, runs: 0, cv_imports: 0, unpriced: 0 };
  const quota = plan === 'owner' || plan === 'deleted' ? null : await quotaOf(userId);
  const monthFrom = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const [days, runsR, callsR, monthSpend] = await Promise.all([
    daily(from, to, userId),
    db.from('repme_runs').select('id,status,error_code,started_at,finished_at').eq('user_id', userId).gte('started_at', iso(from)).lt('started_at', iso(to)).order('started_at', { ascending: false }).limit(20),
    db.from('repme_usage_log').select('*').eq('user_id', userId).gte('created_at', iso(from)).lt('created_at', iso(to)).order('created_at', { ascending: false }).limit(50),
    db.rpc('repme_usage_spend', { p_from: monthFrom.toISOString(), p_user: userId }),
  ]);
  const send = plan === 'deleted' ? null : await (async () => {
    const [{ data: p }, h] = await Promise.all([db.from('repme_profiles').select('send_cap_admin').eq('user_id', userId).maybeSingle(), sendHealthOf(db, userId)]);
    const cap = (p?.send_cap_admin as number | null | undefined) ?? null; const c = sendCeiling(cap, h.health);
    return { cap_admin: cap, limit: c.ceiling, ceiling: c.ceiling, reason: c.reason, sent30: h.health.sent30, bounced30: h.health.bounced30 };
  })();
  const runIds = (runsR.data ?? []).map(r => r.id as string);
  const { data: runCalls } = runIds.length ? await db.from('repme_usage_log').select('run_id,cost_usd,web_search_calls').in('run_id', runIds).limit(2000) : { data: [] as Record<string, unknown>[] };
  const recent_runs: RunCostRow[] = (runsR.data ?? []).map(r => {
    const cs = (runCalls ?? []).filter(c => c.run_id === r.id);
    return { id: r.id as string, status: r.status as RunCostRow['status'], error_code: (r.error_code as string | null) ?? null, started_at: String(r.started_at), finished_at: (r.finished_at as string | null) ?? null,
      usd: r6(cs.reduce((a, c) => a + num(c.cost_usd), 0)), ai_calls: cs.length, web_search_calls: cs.reduce((a, c) => a + num(c.web_search_calls), 0) };
  });
  return {
    user: toUserRow(agg ?? empty, total, au?.user?.email ?? null, plan, acc?.cap ?? null, quota),
    month_spend_usd: r6(num(monthSpend.data)), send, daily: days, recent_runs,
    recent_calls: (callsR.data ?? []).map(usageCallRow),
  };
}

export function usageCallRow(r: Record<string, unknown>): UsageCallRow {
  return {
    id: num(r.id), created_at: String(r.created_at), user_id: (r.user_id as string | null) ?? null, run_id: (r.run_id as string | null) ?? null,
    kind: r.kind as UsageCallRow['kind'], pass_label: (r.pass_label as string | null) ?? null, model: String(r.model),
    input_tokens: num(r.input_tokens), cached_tokens: num(r.cached_tokens), output_tokens: num(r.output_tokens), reasoning_tokens: num(r.reasoning_tokens),
    web_search_calls: r.web_search_calls === null || r.web_search_calls === undefined ? null : num(r.web_search_calls),
    duration_ms: num(r.duration_ms), status: r.status as UsageCallRow['status'], error_code: (r.error_code as string | null) ?? null,
    cost_usd: r.cost_usd === null || r.cost_usd === undefined ? null : num(r.cost_usd),
    estimated: (r.context as { estimated?: boolean } | null)?.estimated === true,
  };
}

export async function logsSummary(from: Date): Promise<LogSummaryRow[]> {
  const { data, error } = await admin().rpc('repme_logs_summary', { p_from: iso(from) });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not read logs');
  return (data ?? []).map((r: Record<string, unknown>) => ({ code: String(r.code), level: r.level as LogSummaryRow['level'], source: r.source as LogSummaryRow['source'], count: num(r.n), last_at: String(r.last_at) }));
}

const pricingRow = (p: Record<string, unknown>): PricingRow => ({
  model: String(p.model), effective_from: String(p.effective_from), in_per_1m: num(p.in_per_1m), cached_per_1m: num(p.cached_per_1m),
  out_per_1m: num(p.out_per_1m), web_search_per_1k: num(p.web_search_per_1k), source_url: (p.source_url as string | null) ?? null, confirmed: !!p.confirmed,
});

export async function settingsView(): Promise<AdminSettings> {
  const db = admin();
  const [s, hist, budget] = await Promise.all([
    db.from('repme_settings').select('key,value').in('key', ['runs_enabled', 'monthly_budget_usd']),
    db.from('repme_pricing').select('model,effective_from,in_per_1m,cached_per_1m,out_per_1m,web_search_per_1k,source_url,confirmed').order('effective_from', { ascending: false }).limit(200),
    budgetView(true),
  ]);
  const get = (k: string) => (s.data ?? []).find(r => r.key === k)?.value;
  const history = (hist.data ?? []).map(pricingRow);
  const now = new Date();
  const current = new Map<string, PricingRow>();
  for (const p of history) if (new Date(p.effective_from) <= now && !current.has(p.model)) current.set(p.model, p);
  return {
    runs_enabled: get('runs_enabled') !== false, runs_disabled_by_env: process.env.RUNS_ENABLED === 'false',
    monthly_budget_usd: budget.budget_usd, pricing: [...current.values()], pricing_history: history.slice(0, 20), budget,
  };
}
