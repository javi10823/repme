import 'server-only';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { env, ApiError } from './env.server';
import { flushObs, log, newRequestId, reqCtx, type ReqCtx } from './log';
import { apiErrorLog } from './obs-pure';
import { bucketKey, classify, clientIp, IP_FACTOR, RULES, SlidingWindowLimiter } from './ratelimit';

let _admin: SupabaseClient | null = null;
/** Admin client: bypasses RLS. EVERY query must filter by user_id = authenticated user. */
export function admin(): SupabaseClient {
  if (!_admin) _admin = createClient(env.supabaseUrl, env.secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return _admin;
}

/** Client acting AS the user (RLS + Storage policies apply). */
export function userClient(token: string): SupabaseClient {
  return createClient(env.supabaseUrl, env.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export function bearer(req: Request): string {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '');
  if (!m) throw new ApiError(401, 'UNAUTHORIZED', 'Missing bearer token');
  return m[1];
}

export async function requireUser(req: Request): Promise<{ user: User; token: string }> {
  const token = bearer(req);
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired session');
  const rc = reqCtx.getStore(); if (rc) rc.userId = data.user.id; // lets log() attribute entries to the caller
  enforceRate(req, { userId: data.user.id }); // per user and route, after the token is verified (an unverified JWT `sub` could be forged to exhaust someone else's bucket)
  return { user: data.user, token };
}

// ---------------------------------------------------------------- rate limit (best effort, per instance: see ratelimit.ts)
const limiter = new SlidingWindowLimiter();
/**
 * Throws 429 RATE_LIMITED (with Retry-After) when `who` exceeded the limit of the current route's class.
 * Exempt routes (/api/run, CV import, cron) and non-API calls return without counting. Logs one sanitized warn per bucket and
 * burst (first denial only), never the IP or the user's data.
 */
function enforceRate(req: Request, who: { userId?: string; ip?: string }) {
  let url: URL; try { url = new URL(req.url); } catch { return; }
  const cls = classify(req.method, url.pathname);
  if (!cls) return;
  const base = RULES[cls];
  const rule = who.userId ? base : { limit: base.limit * IP_FACTOR, windowMs: base.windowMs };
  const r = limiter.hit(bucketKey(who.userId ? `u:${who.userId}` : `ip:${who.ip ?? 'unknown'}`, req.method, url.pathname), rule);
  if (r.ok) return;
  if (r.firstDenial) log('warn', 'security', 'RATE_LIMITED', 'Rate limit exceeded', { kind: cls, reason: who.userId ? 'user' : 'ip', method: req.method, http_status: 429, ...(who.userId ? { user_id: who.userId } : {}) });
  const e = new ApiError(429, 'RATE_LIMITED', 'Too many requests. Wait a moment and try again.');
  e.headers = { 'Retry-After': String(r.retryAfterSec) };
  throw e;
}

export function requireOwner(user: User) {
  if (user.id !== env.ownerId) throw new ApiError(403, 'FORBIDDEN', 'This operation is restricted to the owner');
}

/**
 * Route wrapper: maps ApiError to JSON, logs server errors and the relevant 4xx (quota, budget, security, Gmail) to repme_logs
 * without request bodies, and flushes pending log/usage writes before answering.
 */
export function handle<A extends unknown[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    const req = a[0] instanceof Request ? a[0] : undefined;
    let route: string | undefined;
    try { route = req ? `${req.method} ${new URL(req.url).pathname}` : undefined; } catch { route = undefined; }
    const ctx: ReqCtx = { route, requestId: newRequestId(req) };
    return reqCtx.run(ctx, async () => {
      let res: Response;
      try {
        if (req) enforceRate(req, { ip: clientIp(req.headers) }); // pre-auth, per IP (looser): also covers routes without requireUser
        res = await fn(...a);
      } catch (e) {
        if (e instanceof ApiError) {
          const rule = apiErrorLog(e.status, e.code);
          if (rule) log(rule.level, rule.source, e.code, e.message, { ...(e.logCtx ?? {}), http_status: e.status, run_id: e.run_id ?? null });
          res = NextResponse.json({ code: e.code, message: e.message, run_id: e.run_id }, { status: e.status, headers: e.headers });
        } else {
          // Only the error class name: messages of unexpected errors can contain data.
          log('error', 'api', 'INTERNAL', `Unhandled ${e instanceof Error ? e.name : typeof e}`, { http_status: 500 });
          res = NextResponse.json({ code: 'INTERNAL', message: 'Unexpected server error' }, { status: 500 });
        }
      }
      await flushObs();
      return res;
    });
  };
}
