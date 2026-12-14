import { NextResponse } from 'next/server';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { env } from '@/lib/env.server';
import { decrypt } from '@/lib/crypto.server';
import { canReadScope, googleConfigured } from '@/lib/google';

export const runtime = 'nodejs';

/** Connection status. Never returns tokens. `allowed` = Gmail sending is enabled for this account (owner only while the Google app is in testing). */
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const { data: acc } = await admin().from('repme_google_accounts').select('email,needs_reconnect,scopes').eq('user_id', user.id).maybeSingle();
  return NextResponse.json({ configured: googleConfigured(), allowed: user.id === env.ownerId, connected: !!acc, email: acc?.email ?? null, needs_reconnect: !!acc?.needs_reconnect, can_read: !!acc && canReadScope(acc.scopes) });
});

/** Disconnect: revoke at Google (best effort) and delete the stored token. */
export const DELETE = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const db = admin();
  const { data: acc } = await db.from('repme_google_accounts').select('refresh_token_enc').eq('user_id', user.id).maybeSingle();
  if (acc) {
    try { await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: decrypt(acc.refresh_token_enc as string) }), signal: AbortSignal.timeout(5000) }); } catch { /* best effort */ }
    await db.from('repme_google_accounts').delete().eq('user_id', user.id);
  }
  return NextResponse.json({ ok: true });
});
