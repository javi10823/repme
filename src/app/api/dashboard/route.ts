import { NextResponse } from 'next/server';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { ringOf } from '@/lib/affinity';
import { sweepStaleRuns } from '@/lib/maintenance';
import { normName } from '@/lib/norm';
import { safePhotoUrl } from '@/lib/page-extract';

export const runtime = 'nodejs';

const CAPS = { research: true, cvImport: true, publicProfiles: false, replyAnalysis: false, business: false, learning: false, apollo: false, emailTest: false, scheduler: false };

export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const mode = new URL(req.url).searchParams.get('mode') ?? 'networking';
  if (mode !== 'networking') throw new ApiError(409, 'FEATURE_NOT_ENABLED', 'Only networking is enabled in V1');
  const db = admin();
  await sweepStaleRuns(user.id); // a search whose function died would otherwise stay 'running' forever
  const { data: run } = await db.from('repme_runs').select('*').eq('user_id', user.id).eq('mode', mode).order('started_at', { ascending: false }).limit(1).maybeSingle();
  let opps: any[] = [];
  if (run) {
    const { data } = await db.from('repme_opportunities').select('*').eq('user_id', user.id).eq('run_id', run.id)
      .order('final_score', { ascending: false });
    opps = data ?? [];
  }
  const order = { selected: 0, reserve: 1, pending_contact: 2, rejected: 3 } as Record<string, number>;
  const ringKey = (o: any) => ringOf(o.dimensions?.goal?.value) ?? 9;
  opps.sort((a, b) => order[a.decision] - order[b.decision] || ringKey(a) - ringKey(b) || b.final_score - a.final_score);
  // One row per person (identity keys are URL-based, so the same person can appear under several URLs).
  const seenN = new Set<string>();
  opps = opps.filter(o => { const k = normName(o.full_name); if (seenN.has(k)) return false; seenN.add(k); return true; });
  const opportunities = opps.map(({ user_id: _u, strategy, ...o }) => ({ ...o, strategy: strategy && Object.keys(strategy).length ? strategy : null, photo_url: safePhotoUrl(o.photo_url) }));
  const runView = run && { id: run.id, mode: run.mode, goal_snapshot: run.goal_snapshot, status: run.status, stage: run.stage,
    sources: run.sources, strategy_snapshot: [], error_code: run.error_code, input_tokens: run.input_tokens, output_tokens: run.output_tokens,
    started_at: run.started_at, finished_at: run.finished_at,
    geo: (run.strategy_snapshot as { geo?: { reached?: number; zone?: number; sat?: number } } | null)?.geo ?? null };
  return NextResponse.json({
    data_mode: 'live', mode, capabilities: CAPS, run: runView ?? null, opportunities, conversations: [], learning: [],
    metrics: { evaluated: opps.length, selected: opps.filter(o => o.decision === 'selected').length,
      approved: opps.filter(o => o.approved_version !== null).length, contacted: null, replied: null, meetings_confirmed: null, reply_rate: null },
  });
});
