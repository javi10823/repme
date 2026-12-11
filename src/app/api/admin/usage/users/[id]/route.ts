import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { requireAdmin, userDetail } from '@/lib/admin-usage';
import { parseRange } from '@/lib/obs-pure';
import type { UserDetailView } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner only. /api/admin/usage/users/<uuid>?range=… → UserDetailView. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req);
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(422, 'INVALID_INPUT', 'id must be a uuid');
  const r = parseRange(new URL(req.url).searchParams.get('range'));
  const d = await userDetail(id, r.from, r.to);
  const body: UserDetailView = { range: r.key, from: r.from.toISOString(), to: r.to.toISOString(), ...d };
  return NextResponse.json(body);
});
