import { NextResponse } from 'next/server';
import { handle } from '@/lib/supabase-server';
import { requireAdmin, users } from '@/lib/admin-usage';
import { parseRange } from '@/lib/obs-pure';
import type { UsersView } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner only. ?range=… → UsersView (per-user spend, emails are owner-only data). */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req);
  const r = parseRange(new URL(req.url).searchParams.get('range'));
  const u = await users(r.from, r.to);
  const body: UsersView = { range: r.key, from: r.from.toISOString(), to: r.to.toISOString(), total_usd: u.total, users: u.rows };
  return NextResponse.json(body);
});
