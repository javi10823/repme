import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { requireAdmin } from '@/lib/admin-usage';
import { sendQuotaOf } from '@/lib/send-quota.server';
import { HARD_MAX } from '@/lib/send-quota';
import { log } from '@/lib/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z.object({ cap: z.number().int().min(1).max(HARD_MAX).nullable() }).strict();

/** Owner only. Body { cap: 1..25 | null } sets the daily sending ceiling of one user (null = the basic 10). The real limit is still released in steps by the account's health (src/lib/send-quota.ts). */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req);
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(422, 'INVALID_INPUT', 'id must be a uuid');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', `cap must be an integer 1-${HARD_MAX} or null`);
  const db = admin();
  const { data: before } = await db.from('repme_profiles').select('send_cap_admin').eq('user_id', id).maybeSingle();
  if (!before) throw new ApiError(404, 'NOT_FOUND', 'User has no profile');
  const { error } = await db.from('repme_profiles').update({ send_cap_admin: parsed.data.cap }).eq('user_id', id);
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not save the sending cap');
  log('info', 'admin', 'SETTINGS_CHANGED', 'Sending cap changed', { user_id: me.id, key: `send_cap:${id.slice(0, 8)}`, from: (before.send_cap_admin as number | null) ?? 0, to: parsed.data.cap ?? 0 });
  const q = await sendQuotaOf(db, id);
  return NextResponse.json({ cap_admin: parsed.data.cap, limit: q.limit, ceiling: q.ceiling ?? q.limit, reason: q.ceiling_reason ?? 'base' });
});
