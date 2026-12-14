import { NextResponse } from 'next/server';
import { admin } from '@/lib/supabase-server';
import { decrypt, encrypt, sha256 } from '@/lib/crypto.server';
import { SEND_SCOPE, googleConfigured, redirectUri } from '@/lib/google';

export const runtime = 'nodejs';

/** Google redirects the browser here. Identity comes from the one-time `state` row (+ matching httpOnly cookie), never from the query. */
export async function GET(req: Request) {
  const origin = new URL(redirectUri(req)).origin;
  const back = /(?:^|;\s*)repme_g_return=followups/.test(req.headers.get('cookie') ?? '') ? 'followups' : 'settings';
  const done = (ok: boolean) => {
    const r = NextResponse.redirect(`${origin}/?screen=${back}&google=${ok ? 'ok' : 'error'}`);
    r.cookies.set('repme_g_state', '', { path: '/api/google', maxAge: 0 });
    r.cookies.set('repme_g_return', '', { path: '/api/google', maxAge: 0 });
    return r;
  };
  try {
    const q = new URL(req.url).searchParams; const code = q.get('code'), state = q.get('state');
    const cookie = /(?:^|;\s*)repme_g_state=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
    if (q.get('error') || !code || !state || !cookie || cookie !== state || !googleConfigured()) return done(false);
    const db = admin();
    // consume the state exactly once
    const { data: used } = await db.from('repme_oauth_states').update({ used: true }).eq('state_hash', sha256(state)).eq('used', false).gt('expires_at', new Date().toISOString()).select('user_id,verifier_enc');
    const row = used?.[0]; if (!row) return done(false);
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri(req), grant_type: 'authorization_code', code_verifier: decrypt(row.verifier_enc as string) }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.refresh_token || !String(j.scope ?? '').split(' ').includes(SEND_SCOPE)) return done(false);
    const email = (() => { try { const p = JSON.parse(Buffer.from(String(j.id_token).split('.')[1], 'base64url').toString('utf8')); return p.email_verified === false ? null : (p.email as string | undefined) ?? null; } catch { return null; } })();
    if (!email) return done(false);
    await db.from('repme_google_accounts').upsert({ user_id: row.user_id, email, scopes: String(j.scope), refresh_token_enc: encrypt(j.refresh_token), needs_reconnect: false, last_error: null, connected_at: new Date().toISOString() });
    return done(true);
  } catch { return done(false); }
}
