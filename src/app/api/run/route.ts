import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { guardCostly } from '@/lib/access';
import { ApiError } from '@/lib/env.server';
import { getOrCreateProfile } from '@/lib/profile';
import { executeRun } from '@/lib/run-agent';
import { langFromReq } from '@/lib/lang';
import { isDevFixtures } from '@/lib/dev-fixtures';

export const runtime = 'nodejs';
export const maxDuration = 300;

const Body = z.object({
  request_id: z.string().uuid(),
  provided_profiles: z.array(z.string().url().startsWith('https://')).max(3).optional(),
  discovery: z.enum(['off', 'shadow', 'on']).optional(), // owner only: GitHub leads off / measured but not used / evaluated as seeds
  lang: z.enum(['es', 'en']).optional(), // the UI language at the moment of the click (wins over cookie / Accept-Language)
  engine: z.enum(['A', 'B']).optional(), // honored for the owner only (A/B comparison of engines)
});

export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', 'request_id (uuid) required; provided_profiles must be up to 3 https URLs');
  const db = admin();
  const key = 'manual:' + parsed.data.request_id;

  const { data: existing } = await db.from('repme_runs').select('id,status').eq('user_id', user.id).eq('request_key', key).maybeSingle();
  if (existing) return NextResponse.json({ runId: existing.id, status: existing.status });

  // expire stale runs only after the engine's own deadline (170s) + margin, so a live run is never killed or duplicated
  await db.from('repme_runs').update({ status: 'failed', error_code: 'TIMEOUT', finished_at: new Date().toISOString() })
    .eq('user_id', user.id).eq('status', 'running').lt('started_at', new Date(Date.now() - 200_000).toISOString());

  const profile = await getOrCreateProfile(user);
  if (!String(profile.city ?? '').trim() || !String(profile.goal ?? '').trim()) throw new ApiError(409, 'PROFILE_INCOMPLETE', 'Complete your city and goal before searching');
  const guard = await guardCostly(user, 'run');
  const { data: run, error } = await db.from('repme_runs').insert({
    user_id: user.id, request_key: key, mode: 'networking', goal_snapshot: profile.goal,
    profile_snapshot: { display_name: profile.display_name, city: profile.city, search_city: (profile as { search_city?: string | null }).search_city ?? null, goal: profile.goal, ...(isDevFixtures() ? { dev_fixture: true } : {}) }, stage: 'research',
  }).select('id').single();
  if (error) {
    await guard.refund();
    if (error.code === '23505') throw new ApiError(409, 'RUN_ACTIVE', 'A run is already in progress');
    throw new ApiError(503, 'DB_ERROR', 'Could not create run');
  }
  await executeRun({ runId: run.id, profile: { ...(profile as object), run_language: parsed.data.lang ?? langFromReq(req) } as never, provided: parsed.data.provided_profiles ?? [], engine: user.id === process.env.DEMO_OWNER_USER_ID ? parsed.data.engine : undefined, discovery: user.id === process.env.DEMO_OWNER_USER_ID ? parsed.data.discovery : undefined });
  const { data: done } = await db.from('repme_runs').select('status,error_code').eq('id', run.id).eq('user_id', user.id).single();
  if (done?.status === 'failed') await guard.refund(); // a search that failed costs the user nothing
  return NextResponse.json({ runId: run.id, status: done?.status, error_code: done?.error_code ?? null });
});
