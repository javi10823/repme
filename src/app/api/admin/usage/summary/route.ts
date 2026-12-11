import { NextResponse } from 'next/server';
import { handle } from '@/lib/supabase-server';
import { requireAdmin, summary } from '@/lib/admin-usage';
import { parseRange } from '@/lib/obs-pure';
import type { SummaryView } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner only. ?range=today|7d|30d|month → SummaryView. */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req);
  const r = parseRange(new URL(req.url).searchParams.get('range'));
  const body: SummaryView = await summary(r.key, r.from, r.to);
  return NextResponse.json(body);
});
