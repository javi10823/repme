import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { getOrCreateProfile } from '@/lib/profile';
import { TERMS_VERSION, planOf } from '@/lib/access';

export const runtime = 'nodejs';
const Body = z.object({ accept_terms: z.literal(true), locale: z.enum(['es', 'en']).optional() });

/** Closes onboarding once the essentials exist (name, city, goal, bio) and the terms were accepted. */
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  if ((await planOf(user)) === 'waitlist') throw new ApiError(403, 'NOT_ENTITLED', 'This account is not in the beta yet');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'TERMS_REQUIRED', 'You must accept the terms and privacy policy');
  const p = await getOrCreateProfile(user);
  const missing = (['display_name', 'city', 'goal', 'bio'] as const).filter(k => !String(p[k] ?? '').trim());
  if (missing.length) throw new ApiError(409, 'PROFILE_INCOMPLETE', `Missing: ${missing.join(', ')}`);
  const { error } = await admin().from('repme_profiles').update({ onboarded_at: new Date().toISOString(), terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString(), locale: parsed.data.locale ?? null }).eq('user_id', user.id);
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not finish onboarding');
  return NextResponse.json({ ok: true });
});
