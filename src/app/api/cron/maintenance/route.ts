import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { promoteEmailVerify, purgeExpired, purgeUnusedClaims, sweepStaleRuns } from '@/lib/maintenance';

export const runtime = 'nodejs';
export const maxDuration = 60;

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
  return NextResponse.json({ stale_runs: stale, unused_claims: claims, email_verify_on: emailVerifyOn, ...purged });
});
