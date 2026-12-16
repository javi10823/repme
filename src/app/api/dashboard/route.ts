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
    opps = (data ?? []).filter(o => o.reason_code !== 'trimmed'); // evaluated-but-over-the-limit rows exist only for the exclusion: never shown or counted
  }
  const order = { selected: 0, reserve: 1, pending_contact: 2, rejected: 3 } as Record<string, number>;
  const ringKey = (o: any) => ringOf(o.dimensions?.goal?.value) ?? 9;
  opps.sort((a, b) => order[a.decision] - order[b.decision] || ringKey(a) - ringKey(b) || b.final_score - a.final_score);
  // One row per person (identity keys are URL-based, so the same person can appear under several URLs).
  const seenN = new Set<string>();
  opps = opps.filter(o => { const k = normName(o.full_name); if (seenN.has(k)) return false; seenN.add(k); return true; });
  // Inventory (docs/audit/FABLE-2026-12-12.md): people recommended in earlier searches of the SAME city that nobody has acted on are still open. They used to disappear from the screen
  // (only the latest run was shown) while staying excluded from every new search. Up to 10 are shown after the latest run's people, direct channels first.
  const current = opps.length; const shown = new Set(opps.map(o => normName(o.full_name)));
  let earlier: any[] = [];
  if (run) {
    const { data: prevRuns } = await db.from('repme_runs').select('id,profile_snapshot').eq('user_id', user.id).eq('mode', mode).neq('id', run.id).order('started_at', { ascending: false }).limit(60);
    // Open people from EVERY city stay on screen (a search in Miami must not hide the people you still had to contact in Rosario); the city chip tells them apart.
    const ids = (prevRuns ?? []).map(r => r.id);
    if (ids.length) {
      const { data } = await db.from('repme_opportunities').select('*').eq('user_id', user.id).in('run_id', ids).eq('decision', 'selected').eq('status', 'candidate').eq('skipped', false).order('final_score', { ascending: false }).limit(80);
      // Nearby first: in-person coffee is only realistic close by (≤30 km = band 0; farther or unknown after, nearest first within the band).
      const band = (o: any) => o.place_km == null || o.place_km <= 30 ? 0 : 1 + Math.min(9, Math.floor(o.place_km / 30));
      const direct = (o: any) => (o.contact_channels ?? []).some((c: any) => c.kind === 'email' || c.kind === 'whatsapp') ? 0 : 1;
      earlier = (data ?? []).filter(o => { const k = normName(o.full_name); if (shown.has(k)) return false; shown.add(k); return true; })
        .sort((a, c) => band(a) - band(c) || direct(a) - direct(c) || c.final_score - a.final_score)
        // up to 10 per city (the latest run's own people are already listed), so one city cannot crowd out another
        .filter(((n: Map<string, number>) => (o: any) => { const k = normName(o.city ?? ''); const v = (n.get(k) ?? 0) + 1; n.set(k, v); return v <= 10; })(new Map())).slice(0, 40).map(o => ({ ...o, from_earlier_run: true }));
    }
  }
  opps = [...opps, ...earlier];
  const opportunities = opps.map(({ user_id: _u, strategy, ...o }) => ({ ...o, strategy: strategy && Object.keys(strategy).length ? strategy : null, photo_url: safePhotoUrl(o.photo_url) }));
  const runView = run && { id: run.id, mode: run.mode, goal_snapshot: run.goal_snapshot, status: run.status, stage: run.stage,
    sources: run.sources, strategy_snapshot: [], error_code: run.error_code, input_tokens: run.input_tokens, output_tokens: run.output_tokens,
    started_at: run.started_at, finished_at: run.finished_at,
    geo: (run.strategy_snapshot as { geo?: { reached?: number; zone?: number; sat?: number } } | null)?.geo ?? null };
  return NextResponse.json({
    data_mode: 'live', mode, capabilities: CAPS, run: runView ?? null, opportunities, conversations: [], learning: [],
    metrics: { evaluated: current, selected: opps.slice(0, current).filter(o => o.decision === 'selected').length,
      approved: opps.slice(0, current).filter(o => o.approved_version !== null).length, contacted: null, replied: null, meetings_confirmed: null, reply_rate: null },
  });
});
