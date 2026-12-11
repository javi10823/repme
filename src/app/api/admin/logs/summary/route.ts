import { NextResponse } from 'next/server';
import { handle } from '@/lib/supabase-server';
import { logsSummary, requireAdmin } from '@/lib/admin-usage';
import type { LogsSummaryView } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner only. warn/error grouped by code for the last 24 h and 7 days → LogsSummaryView. */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req);
  const now = Date.now();
  const [d1, d7] = await Promise.all([logsSummary(new Date(now - 86400_000)), logsSummary(new Date(now - 7 * 86400_000))]);
  const body: LogsSummaryView = { last_24h: d1, last_7d: d7 };
  return NextResponse.json(body);
});
