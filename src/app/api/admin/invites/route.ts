import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { admin, handle, requireOwner, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';

export const runtime = 'nodejs';
const Body = z.object({ note: z.string().trim().max(80).optional(), max_uses: z.number().int().min(1).max(100).optional(), expires_days: z.number().int().min(1).max(365).optional() });
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes
const newCode = () => { const b = randomBytes(8); const c = [...b].map(x => ALPHA[x % ALPHA.length]).join(''); return `RM-${c.slice(0, 4)}-${c.slice(4)}`; };

/** Owner only: list invitation codes with their usage. */
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req); requireOwner(user);
  const { data } = await admin().from('repme_invites').select('code,note,uses,max_uses,expires_at,created_at').order('created_at', { ascending: false }).limit(50);
  return NextResponse.json({ invites: data ?? [] });
});

/** Owner only: create an invitation code. */
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req); requireOwner(user);
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', 'invalid invite options');
  const d = parsed.data; const code = newCode();
  const { error } = await admin().from('repme_invites').insert({ code, note: d.note ?? null, max_uses: d.max_uses ?? 1, expires_at: d.expires_days ? new Date(Date.now() + d.expires_days * 86400_000).toISOString() : null });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not create the invitation');
  return NextResponse.json({ code });
});
