import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { admin, handle, requireOwner, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { encrypt, sha256 } from '@/lib/crypto.server';
import { SCOPES, challengeOf, googleConfigured, newVerifier, redirectUri } from '@/lib/google';

export const runtime = 'nodejs';

/** Start OAuth (authorization code + PKCE, offline access, scope gmail.send only). Returns the Google consent URL. */
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  requireOwner(user); // while the Google app is in testing mode only the owner can connect
  if (!googleConfigured()) throw new ApiError(503, 'SERVICE_NOT_CONFIGURED', 'Missing server configuration: Google OAuth');
  const back = (await req.json().catch(() => null))?.return === 'followups' ? 'followups' : 'settings';
  const state = randomBytes(24).toString('base64url');
  const verifier = newVerifier();
  const { error } = await admin().from('repme_oauth_states').insert({ state_hash: sha256(state), user_id: user.id, verifier_enc: encrypt(verifier), expires_at: new Date(Date.now() + 10 * 60_000).toISOString() });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not start the connection');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(req), response_type: 'code', scope: SCOPES.join(' '),
    access_type: 'offline', prompt: 'consent', state, code_challenge: challengeOf(verifier), code_challenge_method: 'S256',
  }).toString();
  const res = NextResponse.json({ authUrl: url.toString() });
  res.cookies.set('repme_g_state', state, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/google', maxAge: 600 });
  res.cookies.set('repme_g_return', back, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/google', maxAge: 600 });
  return res;
});
