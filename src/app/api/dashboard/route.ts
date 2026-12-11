import { NextResponse } from 'next/server';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { ringOf } from '@/lib/affinity';

export const runtime = 'nodejs';

const CAPS = { research: true, cvImport: true, publicProfiles: false, replyAnalysis: false, business: false, learning: false, apollo: false, emailTest: false, scheduler: false };

export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const mode = new URL(req.url).searchParams.get('mode') ?? 'networking';
  if (mode !== 'networking') throw new ApiError(409, 'FEATURE_NOT_ENABLED', 'Only networking is enabled in V1');
  const db = admin();
  const { data: run } = await db.from('repme_runs').select('*').eq('user_id', user.id).eq('mode', mode).order('started_at', { ascending: false }).limit(1).maybeSingle();
  let opps: any[] = [];
  if (run) {
    const { data } = await db.from('repme_opportunities').select('*').eq('user_id', user.id).eq('run_id', run.id)
      .order('final_score', { ascending: false });
    opps = data ?? [];
    // Never show an empty result: if this search produced nobody (failed or found no one new), fall back to the best people from earlier searches.
    if (opps.length === 0 && run.status !== 'running') {
      const { data: old } = await db.from('repme_opportunities').select('*').eq('user_id', user.id).order('final_score', { ascending: false }).limit(60);
      const rk: Record<string, number> = { selected: 0, reserve: 1, pending_contact: 2, rejected: 3 };
      const seen = new Set<string>();
      opps = (old ?? []).sort((a: any, b: any) => (ringOf(a.dimensions?.goal?.value) ?? 9) - (ringOf(b.dimensions?.goal?.value) ?? 9) || (rk[a.decision] - rk[b.decision]) || (b.final_score - a.final_score))
        .filter((o: any) => { const k = String(o.full_name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').trim(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
    }
  }
  const order = { selected: 0, reserve: 1, pending_contact: 2, rejected: 3 } as Record<string, number>;
  const ringKey = (o: any) => ringOf(o.dimensions?.goal?.value) ?? 9;
  opps.sort((a, b) => order[a.decision] - order[b.decision] || ringKey(a) - ringKey(b) || b.final_score - a.final_score);
  // One row per person (identity keys are URL-based, so the same person can appear under several URLs).
  const normN = (n: string) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').trim();
  const seenN = new Set<string>();
  opps = opps.filter(o => { const k = normN(o.full_name); if (seenN.has(k)) return false; seenN.add(k); return true; });
  const opportunities = opps.map(({ user_id: _u, strategy, ...o }) => ({ ...o, strategy: strategy && Object.keys(strategy).length ? strategy : null }));
  const runView = run && { id: run.id, mode: run.mode, goal_snapshot: run.goal_snapshot, status: run.status, stage: run.stage,
    sources: run.sources, strategy_snapshot: [], error_code: run.error_code, input_tokens: run.input_tokens, output_tokens: run.output_tokens,
    started_at: run.started_at, finished_at: run.finished_at };
  return NextResponse.json({
    data_mode: 'live', mode, capabilities: CAPS, run: runView ?? null, opportunities, conversations: [], learning: [],
    metrics: { evaluated: opps.length, selected: opps.filter(o => o.decision === 'selected').length,
      approved: opps.filter(o => o.approved_version !== null).length, contacted: null, replied: null, meetings_confirmed: null, reply_rate: null },
  });
});
