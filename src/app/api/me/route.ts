import { NextResponse } from 'next/server';
import { handle, requireUser } from '@/lib/supabase-server';
import { getOrCreateProfile } from '@/lib/profile';
import { sendQuotaOf } from '@/lib/send-quota.server';
import { admin } from '@/lib/supabase-server';
import { TERMS_VERSION, planOf, quotaOf, LIMITS } from '@/lib/access';

export const runtime = 'nodejs';

/** Who am I: beta plan, onboarding state and remaining quota. Drives the sign-up / invite / onboarding gating in the UI. */
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const [plan, profile] = await Promise.all([planOf(user), getOrCreateProfile(user)]);
  return NextResponse.json({
    email: user.email ?? null, plan, is_owner: plan === 'owner',
    onboarded: !!profile.onboarded_at, terms_accepted: profile.terms_version === TERMS_VERSION, terms_version: TERMS_VERSION,
    send: await sendQuotaOf(admin(), user.id),
    quota: plan === 'owner' ? null : await quotaOf(user.id), limits: LIMITS,
  });
});
