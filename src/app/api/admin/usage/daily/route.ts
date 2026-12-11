import { NextResponse } from 'next/server';
import { handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { daily, requireAdmin } from '@/lib/admin-usage';
import { parseWindow } from '@/lib/obs-pure';
import type { DailyView } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner only. ?from=YYYY-MM-DD&to=YYYY-MM-DD (to inclusive; default last 30 days; max 366) → DailyView. */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req);
  const sp = new URL(req.url).searchParams;
  const w = parseWindow(sp.get('from'), sp.get('to'), { maxDays: 367, defaultDays: 30 });
  if (!w.ok) throw new ApiError(422, 'INVALID_INPUT', w.error);
  const body: DailyView = { from: w.from.toISOString(), to: w.to.toISOString(), points: await daily(w.from, w.to) };
  return NextResponse.json(body);
});
