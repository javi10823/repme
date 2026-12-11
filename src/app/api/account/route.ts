import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError, env } from '@/lib/env.server';
import { decrypt } from '@/lib/crypto.server';

export const runtime = 'nodejs';
const Body = z.object({ confirm_email: z.string().min(3).max(200) });

/** Permanent account deletion: revokes Gmail, removes avatars, deletes the auth user (cascade removes profile, searches, people, events, tokens). */
export const DELETE = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  if (user.id === env.ownerId) throw new ApiError(403, 'FORBIDDEN', 'The owner account cannot be deleted from here');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || parsed.data.confirm_email.trim().toLowerCase() !== (user.email ?? '').toLowerCase()) throw new ApiError(422, 'CONFIRM_MISMATCH', 'Type your email to confirm');
  const db = admin();
  const { data: acc } = await db.from('repme_google_accounts').select('refresh_token_enc').eq('user_id', user.id).maybeSingle();
  if (acc) { try { await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: decrypt(acc.refresh_token_enc as string) }), signal: AbortSignal.timeout(5000) }); } catch { /* best effort */ } }
  const { data: files } = await db.storage.from('avatars').list(user.id, { limit: 100 });
  if (files?.length) await db.storage.from('avatars').remove(files.map(f => `${user.id}/${f.name}`));
  const { error } = await db.auth.admin.deleteUser(user.id);
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not delete the account');
  return NextResponse.json({ ok: true });
});
