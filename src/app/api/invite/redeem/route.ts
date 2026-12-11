import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { planOf, throttleInvite } from '@/lib/access';

export const runtime = 'nodejs';
const Body = z.object({ code: z.string().trim().min(4).max(40) });

/** Beta is invite-only: a valid, unused code upgrades the account from waitlist to beta. Idempotent for accounts already in. */
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', 'code required');
  if ((await planOf(user)) !== 'waitlist') return NextResponse.json({ plan: await planOf(user) });
  await throttleInvite(user.id);
  const db = admin();
  const code = parsed.data.code.toUpperCase();
  const { data: inv } = await db.from('repme_invites').select('code,uses,max_uses,expires_at').eq('code', code).maybeSingle();
  if (!inv || inv.uses >= inv.max_uses || (inv.expires_at && new Date(inv.expires_at) < new Date())) throw new ApiError(404, 'INVALID_INVITE', 'That invitation code is not valid');
  // take one use atomically (compare-and-swap on the current counter)
  const { data: took } = await db.from('repme_invites').update({ uses: inv.uses + 1 }).eq('code', code).eq('uses', inv.uses).select('code');
  if (!took?.length) throw new ApiError(409, 'INVALID_INVITE', 'That invitation code is not valid');
  await db.from('repme_access').upsert({ user_id: user.id, plan: 'beta', invite_code: code, granted_at: new Date().toISOString() });
  return NextResponse.json({ plan: 'beta' });
});
