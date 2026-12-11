import 'server-only';
import type { User } from '@supabase/supabase-js';
import { admin } from './supabase-server';
import { ApiError, env } from './env.server';

export type Plan = 'owner' | 'beta' | 'waitlist';
export type Kind = 'run' | 'cv';
/** Beta quotas, shown to the user in the UI. UTC days/months. */
export const LIMITS = { run: { day: 3, month: 15 }, cv: { day: 3, month: 3 }, invite: { day: 10, month: 50 } } as const;
/** Global monthly cap on searches (all users). Stand-in for a USD budget until the real cost per search is measured (see docs/DEUDA-TECNICA.md). */
const globalRunCap = () => Number(process.env.GLOBAL_MONTHLY_RUN_CAP) || 300;
export const TERMS_VERSION = process.env.TERMS_VERSION || '2026-12';

export async function planOf(user: User): Promise<Plan> {
  if (user.id === env.ownerId) return 'owner';
  const { data } = await admin().from('repme_access').select('plan').eq('user_id', user.id).maybeSingle();
  return data?.plan === 'beta' || data?.plan === 'owner' ? (data.plan as Plan) : 'waitlist';
}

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

async function runsEnabled(): Promise<boolean> {
  if (process.env.RUNS_ENABLED === 'false') return false;
  const { data } = await admin().from('repme_settings').select('value').eq('key', 'runs_enabled').maybeSingle();
  return data?.value !== false;
}

/**
 * Gate for every operation that spends OpenAI money. Owner: no limits (still subject to the kill-switch only if disabled by env).
 * Others: need beta access, the kill-switch on, the global cap not reached and quota left. Returns a refund() for failures that cost nothing.
 */
export async function guardCostly(user: User, kind: Kind): Promise<{ refund: () => Promise<void> }> {
  const plan = await planOf(user);
  if (plan === 'owner') return { refund: async () => {} };
  if (!(await runsEnabled())) throw new ApiError(503, 'RUNS_DISABLED', 'Searches are temporarily paused');
  if (plan !== 'beta') throw new ApiError(403, 'NOT_ENTITLED', 'This account is not in the beta yet');
  if (kind === 'run') {
    const { count } = await admin().from('repme_runs').select('id', { count: 'exact', head: true }).gte('started_at', monthStart());
    if ((count ?? 0) >= globalRunCap()) throw new ApiError(503, 'BUDGET_EXCEEDED', 'The beta reached its monthly capacity');
  }
  const { data, error } = await admin().rpc('consume_quota', { p_user: user.id, p_kind: kind, p_day_limit: LIMITS[kind].day, p_month_limit: LIMITS[kind].month });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not check your quota');
  if (data === 'day') throw new ApiError(429, 'QUOTA_EXCEEDED', 'You reached today\'s limit');
  if (data === 'month') throw new ApiError(429, 'QUOTA_EXCEEDED_MONTH', 'You reached this month\'s limit');
  let done = false;
  return { refund: async () => { if (done) return; done = true; await admin().rpc('refund_quota', { p_user: user.id, p_kind: kind }); } };
}

/** Throttle for invite-code guesses (per user). */
export async function throttleInvite(userId: string) {
  const { data } = await admin().rpc('consume_quota', { p_user: userId, p_kind: 'invite', p_day_limit: LIMITS.invite.day, p_month_limit: LIMITS.invite.month });
  if (data !== 'ok') throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Try again tomorrow.');
}
