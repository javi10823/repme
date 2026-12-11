import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { admin } from './supabase-server';
import { safeCode, sanitizeContext, sanitizeMessage } from './obs-pure';
import type { LogLevel, LogSource } from '@/types/admin';

/** Per-request context set by handle() (route, request id) and requireUser() (user id). Read by log() as defaults. */
export type ReqCtx = { route?: string; requestId?: string; userId?: string };
export const reqCtx = new AsyncLocalStorage<ReqCtx>();
export const newRequestId = (req?: Request) => {
  const h = req?.headers.get('x-vercel-id') ?? req?.headers.get('x-request-id') ?? '';
  return /^[A-Za-z0-9:._-]{6,120}$/.test(h) ? h : randomUUID();
};

// Writes are fire-and-forget on the hot path; handle() awaits flushObs() before returning so serverless does not drop them.
const pending = new Set<Promise<unknown>>();
export function track(p: Promise<unknown>): void {
  const q = p.catch(e => { console.error('obs_write_failed', e instanceof Error ? e.name : 'error'); }).finally(() => pending.delete(q));
  pending.add(q);
}
/** Waits for pending log/usage writes, at most `ms`. Never throws. */
export async function flushObs(ms = 1500): Promise<void> {
  if (!pending.size) return;
  await Promise.race([Promise.allSettled([...pending]), new Promise(r => setTimeout(r, ms))]);
}

export type LogExtra = Record<string, unknown> & { user_id?: string | null; run_id?: string | null; route?: string | null };

/**
 * Non-blocking structured log into repme_logs. NEVER pass message bodies, prompts, third-party names or emails:
 * message and context are sanitized anyway (allow-listed keys, redacted emails/phones/tokens/URLs, message <= 300, context <= 2 KB).
 */
export function log(level: LogLevel, source: LogSource, code: string, message: string, ctx?: LogExtra): void {
  try {
    const rc = reqCtx.getStore();
    const context = sanitizeContext(ctx);
    const uuidOr = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
    const row = {
      level, source, code: safeCode(code), message: sanitizeMessage(message),
      route: (ctx?.route ?? rc?.route ?? null)?.slice(0, 120) ?? null,
      user_id: uuidOr(ctx?.user_id ?? rc?.userId), run_id: uuidOr(ctx?.run_id),
      context, request_id: rc?.requestId ?? null,
    };
    if (level === 'error') console.error(`[${source}] ${row.code}`);
    track(Promise.resolve().then(async () => {
      const { error } = await admin().from('repme_logs').insert(row);
      if (error) throw Object.assign(new Error('insert'), { name: `log_failed_${safeCode(error.code, 'db')}` });
    }));
  } catch (e) {
    console.error('log_failed', e instanceof Error ? e.name : 'error');
  }
}
