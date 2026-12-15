import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { handle } from '@/lib/supabase-server';
import { ApiError, env } from '@/lib/env.server';
import { admin } from '@/lib/supabase-server';
import { reviewFollowups, runFollowupAlert } from '@/lib/followups.server';
import { promoteEmailVerify, purgeExpired, purgeUnusedClaims, sweepStaleRuns } from '@/lib/maintenance';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function reviewOwnerFollowups(): Promise<{ ok: boolean; replies?: number; bounces?: number; code?: string }> {
  try { const r = await reviewFollowups(admin(), env.ownerId); return { ok: true, replies: r.replies, bounces: r.bounces }; }
  catch (e) { return { ok: false, code: e instanceof ApiError ? e.code : 'ERROR' }; }
}

/** Daily Vercel Cron (vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET`; without the secret configured the endpoint is closed. */
export const GET = handle(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const ok = !!secret && secret.length >= 16 && got.length === secret.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret));
  if (!ok) throw new ApiError(401, 'UNAUTHORIZED', 'Unauthorized');
  const stale = await sweepStaleRuns();
  const purged = await purgeExpired();
  const claims = await purgeUnusedClaims();
  const emailVerifyOn = await promoteEmailVerify().catch(() => false);
  // Daily look at the replies/bounces of the OWNER's sent threads (no OpenAI). Never required: a failure here (no read permission, migration pending) does not affect the rest.
  const followups = await reviewOwnerFollowups();
  // One email to the owner (from the owner's own Gmail, to the owner) if a reply waits more than 28 h. Never required.
  const alert = await runFollowupAlert(admin(), env.ownerId, new URL(req.url).origin).catch(e => ({ sent: 0, due: 0, error: e instanceof ApiError ? e.code : 'ERROR' }));
  return NextResponse.json({ followups, alert, stale_runs: stale, unused_claims: claims, email_verify_on: emailVerifyOn, ...purged });
});
