import 'server-only';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { admin } from './supabase-server';
import { ApiError, env } from './env.server';
import { log, track } from './log';
import { sendBudgetAlertEmail } from './budget-mail';
import { alertLevel, alertsToSend, budgetCheck, DEFAULT_BUDGET_USD, monthKey, monthStartUtc, num } from './obs-pure';
import type { BudgetView } from '@/types/admin';

export type Plan = 'owner' | 'beta' | 'waitlist';
export type Kind = 'run' | 'cv';
/** Beta quotas, shown to the user in the UI. UTC days/months. */
export const LIMITS = { run: { day: 3, month: 15 }, cv: { day: 3, month: 3 }, invite: { day: 10, month: 50 }, page_read: { day: 20, month: 300 }, regen_draft: { day: 10, month: 150 }, followup_draft: { day: 20, month: 300 } } as const;
export const TERMS_VERSION = process.env.TERMS_VERSION || '2026-12';

export async function accessOf(user: User): Promise<{ plan: Plan; monthlyUsdCap: number | null }> {
  if (user.id === env.ownerId) return { plan: 'owner', monthlyUsdCap: null };
  let { data, error } = await admin().from('repme_access').select('plan,monthly_usd_cap').eq('user_id', user.id).maybeSingle();
  if (error) ({ data } = await admin().from('repme_access').select('plan').eq('user_id', user.id).maybeSingle() as { data: any }); // before migration 009
  const plan: Plan = data?.plan === 'beta' || data?.plan === 'owner' ? (data.plan as Plan) : 'waitlist';
  const cap = data?.monthly_usd_cap; return { plan, monthlyUsdCap: cap === null || cap === undefined ? null : num(cap) };
}
export async function planOf(user: User): Promise<Plan> { return (await accessOf(user)).plan; }

const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10); };

export async function quotaOf(userId: string) {
  const { data } = await admin().from('repme_usage').select('kind,day,count').eq('user_id', userId).gte('day', monthStart());
  const today = new Date().toISOString().slice(0, 10);
  const out = {} as Record<Kind, { day_used: number; day_limit: number; month_used: number; month_limit: number }>;
  for (const k of ['run', 'cv'] as const) {
    const rows = (data ?? []).filter(r => r.kind === k);
    out[k] = { day_used: rows.filter(r => r.day === today).reduce((a, r) => a + r.count, 0), day_limit: LIMITS[k].day,
      month_used: rows.reduce((a, r) => a + r.count, 0), month_limit: LIMITS[k].month };
  }
  return out;
}

// ---------------------------------------------------------------- USD budget
/**
 * Monthly budget in USD (UTC month). Spend = sum(cost_usd) of repme_usage_log for ALL users, owner included:
 * the owner is never blocked and has no per-user quota, but his calls cost real money and count toward the total.
 * Cached 60 s per server instance. If repme_usage_log is empty or unreachable (migration not applied), spend is 0: nothing is blocked.
 */
export async function budgetSetting(): Promise<number> {
  const { data } = await admin().from('repme_settings').select('value').eq('key', 'monthly_budget_usd').maybeSingle();
  const v = num(data?.value ?? process.env.MONTHLY_BUDGET_USD);
  return v > 0 ? v : DEFAULT_BUDGET_USD;
}
type BudgetCache = { at: number; month: string; spend: number; budget: number; avgRunCost: number | null };
let budgetCache: BudgetCache | null = null;
const alerted = new Set<string>();
export const clearBudgetCache = () => { budgetCache = null; };

async function loadBudget(force = false): Promise<BudgetCache> {
  const month = monthKey();
  if (!force && budgetCache && budgetCache.month === month && Date.now() - budgetCache.at < 60_000) return budgetCache;
  const from = monthStartUtc().toISOString();
  const [spendR, avgR, budget] = await Promise.all([
    admin().rpc('repme_usage_spend', { p_from: from }),
    admin().rpc('repme_avg_run_cost', { p_from: new Date(Date.now() - 30 * 86400_000).toISOString() }),
    budgetSetting(),
  ]);
  const spend = spendR.error ? 0 : num(spendR.data);
  const avgRunCost = avgR.error || avgR.data === null || avgR.data === undefined ? null : num(avgR.data);
  budgetCache = { at: Date.now(), month, spend, budget, avgRunCost };
  // Alerts at 50/80/100 %: one warn row per month and threshold (claimed atomically in SQL; `alerted` avoids repeated RPCs).
  const pct = budgetCheck({ spend, budget, avgRunCost, kind: 'run' }).percent;
  for (const t of alertsToSend(pct, { month, sent: [...alerted].filter(k => k.startsWith(month + ':')).map(k => Number(k.split(':')[1])) }, month)) {
    alerted.add(`${month}:${t}`);
    track((async () => {
      const { data } = await admin().rpc('repme_claim_budget_alert', { p_month: month, p_threshold: t });
      if (data === true) {
        log('warn', 'admin', 'BUDGET_ALERT', `Monthly spend reached ${t}% of the budget`, { threshold: t, percent: pct, spend_usd: Math.round(spend * 100) / 100, budget_usd: budget, month });
        await sendBudgetAlertEmail({ threshold: t, percent: pct, spendUsd: spend, budgetUsd: budget });
      }
    })());
  }
  return budgetCache;
}

export async function budgetView(force = false): Promise<BudgetView> {
  const b = await loadBudget(force);
  const c = budgetCheck({ spend: b.spend, budget: b.budget, avgRunCost: b.avgRunCost, kind: 'run' });
  return { month: b.month, spend_usd: Math.round(b.spend * 1e6) / 1e6, budget_usd: b.budget, percent: c.percent, alert: alertLevel(c.percent), margin_usd: Math.round(c.margin * 1e6) / 1e6, blocked: c.blocked };
}

/** Current-month spend of one user (for the optional per-user cap). */
export async function userMonthSpend(userId: string): Promise<number> {
  const { data, error } = await admin().rpc('repme_usage_spend', { p_from: monthStartUtc().toISOString(), p_user: userId });
  return error ? 0 : num(data);
}

async function runsEnabled(): Promise<boolean> {
  if (process.env.RUNS_ENABLED === 'false') return false;
  const { data } = await admin().from('repme_settings').select('value').eq('key', 'runs_enabled').maybeSingle();
  return data?.value !== false;
}

/**
 * Gate for every operation that spends OpenAI money. Owner: no limits, never blocked by the budget (his spend still counts in the total).
 * Others: need beta access, the kill-switch on, the monthly USD budget not reached (with a one-search margin), their optional
 * per-user USD cap not reached and quota left. Returns a refund() for failures that cost nothing.
 */
export async function guardCostly(user: User, kind: Kind): Promise<{ refund: () => Promise<void> }> {
  const [{ plan, monthlyUsdCap }, budget] = await Promise.all([accessOf(user), loadBudget().catch(() => null)]);
  if (plan === 'owner') return { refund: async () => {} };
  if (!(await runsEnabled())) throw new ApiError(503, 'RUNS_DISABLED', 'Searches are temporarily paused');
  if (plan !== 'beta') throw new ApiError(403, 'NOT_ENTITLED', 'This account is not in the beta yet');
  if (budget) {
    const c = budgetCheck({ spend: budget.spend, budget: budget.budget, avgRunCost: budget.avgRunCost, kind });
    if (c.blocked) throw Object.assign(new ApiError(503, 'BUDGET_EXCEEDED', 'The beta reached its monthly capacity'), { logCtx: { kind, percent: c.percent, margin_usd: c.margin } });
  }
  if (monthlyUsdCap !== null) {
    const spent = await userMonthSpend(user.id);
    if (spent >= monthlyUsdCap) throw Object.assign(new ApiError(429, 'QUOTA_EXCEEDED_MONTH', 'You reached this month\'s usage budget'), { logCtx: { kind, cap_usd: monthlyUsdCap } });
  }
  const { data, error } = await admin().rpc('consume_quota', { p_user: user.id, p_kind: kind, p_day_limit: LIMITS[kind].day, p_month_limit: LIMITS[kind].month });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not check your quota');
  if (data === 'day') throw new ApiError(429, 'QUOTA_EXCEEDED', 'You reached today\'s limit');
  if (data === 'month') throw new ApiError(429, 'QUOTA_EXCEEDED_MONTH', 'You reached this month\'s limit');
  let done = false;
  return { refund: async () => { if (done) return; done = true; await admin().rpc('refund_quota', { p_user: user.id, p_kind: kind }); } };
}

/**
 * Lighter gate for small OpenAI calls that are not a "search" (e.g. writing one draft when promoting a person): same pause switch, beta
 * requirement and monthly USD budget as guardCostly, but no search quota is consumed. Owner: never blocked.
 */
export async function guardSpend(user: User): Promise<void> {
  const [{ plan }, budget] = await Promise.all([accessOf(user), loadBudget().catch(() => null)]);
  if (plan === 'owner') return;
  if (!(await runsEnabled())) throw new ApiError(503, 'RUNS_DISABLED', 'Searches are temporarily paused');
  if (plan !== 'beta') throw new ApiError(403, 'NOT_ENTITLED', 'This account is not in the beta yet');
  if (budget) {
    const c = budgetCheck({ spend: budget.spend, budget: budget.budget, avgRunCost: budget.avgRunCost, kind: 'cv' });
    if (c.blocked) throw new ApiError(503, 'BUDGET_EXCEEDED', 'The beta reached its monthly capacity');
  }
}

/** Throttle for invite-code guesses (per user). */
export async function throttleInvite(userId: string) {
  const { data } = await admin().rpc('consume_quota', { p_user: userId, p_kind: 'invite', p_day_limit: LIMITS.invite.day, p_month_limit: LIMITS.invite.month });
  if (data !== 'ok') throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Try again tomorrow.');
}

/**
 * On-demand page reads ("Search for contact again", promote): 20 per user per day (docs/PLAN-SCRAPING-CONTACTO.md §2). Owner: no limit.
 * 'error' when the quota cannot be checked (e.g. migration 010 not applied yet): callers must then NOT read.
 */
export async function pageReadQuota(user: User): Promise<'ok' | 'limit' | 'error'> {
  if ((await planOf(user)) === 'owner') return 'ok';
  const { data, error } = await admin().rpc('consume_quota', { p_user: user.id, p_kind: 'page_read', p_day_limit: LIMITS.page_read.day, p_month_limit: LIMITS.page_read.month });
  if (error) return 'error';
  return data === 'ok' ? 'ok' : 'limit';
}

/**
 * "Rewrite with AI" (regenerate_draft): 10 per user per day, 150 per month; each one is a paid OpenAI call. Owner: no limit.
 * Atomic via consume_quota (migration 025). If that migration is not applied yet the RPC fails: fall back to counting today's
 * 'regenerate_draft' rows of repme_usage_log (approximate, but still a cap). Returns a refund for failed attempts.
 */
export async function regenDraftQuota(user: User): Promise<{ refund: () => Promise<void> }> {
  const none = { refund: async () => {} };
  if ((await planOf(user)) === 'owner') return none;
  const { data, error } = await admin().rpc('consume_quota', { p_user: user.id, p_kind: 'regen_draft', p_day_limit: LIMITS.regen_draft.day, p_month_limit: LIMITS.regen_draft.month });
  if (!error) {
    if (data !== 'ok') throw new ApiError(429, 'REGEN_LIMIT', 'You reached today\'s limit of rewrites');
    let done = false;
    return { refund: async () => { if (done) return; done = true; await admin().rpc('refund_quota', { p_user: user.id, p_kind: 'regen_draft' }); } };
  }
  const since = new Date(); since.setUTCHours(0, 0, 0, 0);
  const { count, error: e2 } = await admin().from('repme_usage_log').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('pass_label', 'regenerate_draft').gte('created_at', since.toISOString());
  if (e2) throw new ApiError(503, 'REGEN_UNAVAILABLE', 'Rewriting is not available right now');
  if ((count ?? 0) >= LIMITS.regen_draft.day) throw new ApiError(429, 'REGEN_LIMIT', 'You reached today\'s limit of rewrites');
  return none;
}

/**
 * Draft of a reply to a received message (Seguimientos): 20 per day, 300 per month; each one is a paid OpenAI call. The cap applies to the OWNER too
 * (the feature is owner-only, so exempting him would leave no cap at all). Same pattern as regenDraftQuota: atomic via consume_quota (migration 026),
 * with a fallback that counts today's 'followup_reply' rows of repme_usage_log. Returns a refund for failed attempts.
 */
export const followupDraftQuota = (user: User) => followupDraftQuotaFor(admin(), user.id);
export async function followupDraftQuotaFor(db: Pick<SupabaseClient, 'rpc' | 'from'>, userId: string): Promise<{ refund: () => Promise<void> }> {
  const { data, error } = await db.rpc('consume_quota', { p_user: userId, p_kind: 'followup_draft', p_day_limit: LIMITS.followup_draft.day, p_month_limit: LIMITS.followup_draft.month });
  if (!error) {
    if (data !== 'ok') throw new ApiError(429, 'FOLLOWUP_LIMIT', 'You reached the daily limit of reply drafts');
    let done = false;
    return { refund: async () => { if (done) return; done = true; await db.rpc('refund_quota', { p_user: userId, p_kind: 'followup_draft' }); } };
  }
  const since = new Date(); since.setUTCHours(0, 0, 0, 0);
  const { count, error: e2 } = await db.from('repme_usage_log').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('pass_label', 'followup_reply').gte('created_at', since.toISOString());
  if (e2) throw new ApiError(503, 'FOLLOWUP_UNAVAILABLE', 'Reply drafts are not available right now');
  if ((count ?? 0) >= LIMITS.followup_draft.day) throw new ApiError(429, 'FOLLOWUP_LIMIT', 'You reached the daily limit of reply drafts');
  return { refund: async () => {} };
}
