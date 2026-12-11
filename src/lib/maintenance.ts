import 'server-only';
import { admin } from './supabase-server';
import { log } from './log';

/** The run endpoint has maxDuration 300 s; a run still 'running' after this long lost its function (timeout/crash) and will never finish. */
export const STALE_RUN_MS = 6 * 60_000;
/** Privacy policy: people found by RepMe that the user never approved are deleted after this many days. */
export const RETENTION_DAYS = 90;

/** Closes runs stuck in 'running' as failed (error_code STALE_RUN) and gives the search back to non-owner users (same UTC day only, since refund_quota edits today's counter). Pass userId to sweep one user (cheap, used by the dashboard). */
export async function sweepStaleRuns(userId?: string): Promise<number> {
  const db = admin();
  const cutoff = new Date(Date.now() - STALE_RUN_MS).toISOString();
  let q = db.from('repme_runs').update({ status: 'failed', stage: 'done', error_code: 'STALE_RUN', finished_at: new Date().toISOString() })
    .eq('status', 'running').lt('started_at', cutoff);
  if (userId) q = q.eq('user_id', userId);
  const { data, error } = await q.select('id,user_id,started_at');
  if (error) { log('error', 'run', 'SWEEP_FAILED', 'Stale run sweep failed'); return 0; }
  const today = new Date().toISOString().slice(0, 10);
  const ownerId = process.env.DEMO_OWNER_USER_ID;
  for (const r of data ?? []) {
    if (r.user_id !== ownerId && String(r.started_at).slice(0, 10) === today) await db.rpc('refund_quota', { p_user: r.user_id, p_kind: 'run' });
    log('warn', 'run', 'STALE_RUN', 'Run closed after exceeding its time limit', { user_id: r.user_id, run_id: r.id });
  }
  return data?.length ?? 0;
}

/** Deletes never-approved candidates older than RETENTION_DAYS. Kept: anything approved, in the pipeline, with a private note, or on the do-not-contact list (that block must outlive the retention). Also purges old logs. */
export async function purgeExpired(): Promise<{ opportunities: number; logs: number }> {
  const db = admin();
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86400_000).toISOString();
  const { data, error } = await db.from('repme_opportunities').delete()
    .lt('created_at', cutoff).eq('status', 'candidate').is('approved_version', null).is('note', null).select('id');
  if (error) log('error', 'db', 'PURGE_FAILED', 'Retention purge failed');
  const { data: n } = await db.rpc('purge_old_logs');
  const res = { opportunities: data?.length ?? 0, logs: typeof n === 'number' ? n : 0 };
  log('info', 'admin', 'RETENTION_PURGE', `Retention purge: ${res.opportunities} people, ${res.logs} logs`);
  return res;
}
