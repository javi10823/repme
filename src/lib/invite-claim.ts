/**
 * Invite-only sign-up (pure logic, no I/O: the route injects the Supabase operations so scripts/test-invite-claim.ts can fake them).
 * Public sign-up stays CLOSED in Supabase ("Allow new users to sign up" off). The only way to get an account is to present a valid
 * invitation code: the server consumes the code FIRST, then creates the user with the admin API, and undoes everything on failure.
 */
export type ClaimMethod = 'google' | 'password';
export type ClaimFail = 'INVALID_INPUT' | 'INVALID_INVITE' | 'INVITE_EMAIL_TAKEN' | 'DB_ERROR';
export type ClaimResult = { ok: true; userId: string } | { ok: false; code: ClaimFail };

export const STALE_CLAIM_MS = 72 * 3600_000;
const EMAIL_RE = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,255}\.[^\s@<>"]{2,}$/;

export const normCode = (s: unknown) => (typeof s === 'string' ? s.trim().toUpperCase().replace(/\s+/g, '') : '');
export const normEmail = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase() : '');
export const validEmail = (s: string) => s.length <= 254 && EMAIL_RE.test(s);

export type ClaimDeps = {
  /** Atomically takes one use of the code. false = unknown, used up or expired. */
  takeInvite(code: string): Promise<boolean>;
  releaseInvite(code: string): Promise<void>;
  /** google: user created with the email already verified (they sign in with Google next). password: invitation email, the person picks a password from the link. */
  createUser(email: string, method: ClaimMethod): Promise<{ ok: true; userId: string } | { ok: false; reason: 'exists' | 'error' }>;
  grantAccess(userId: string, code: string): Promise<boolean>;
  deleteUser(userId: string): Promise<void>;
};

export async function claimInvite(deps: ClaimDeps, input: { code: unknown; email: unknown; method: unknown }): Promise<ClaimResult> {
  const code = normCode(input.code), email = normEmail(input.email);
  const method = input.method === 'google' || input.method === 'password' ? input.method : null;
  if (code.length < 4 || code.length > 40 || !validEmail(email) || !method) return { ok: false, code: 'INVALID_INPUT' };
  if (!(await deps.takeInvite(code))) return { ok: false, code: 'INVALID_INVITE' };
  // From here on the code is spent: any failure gives it back.
  let created: Awaited<ReturnType<ClaimDeps['createUser']>>;
  try { created = await deps.createUser(email, method); } catch { created = { ok: false, reason: 'error' }; }
  if (!created.ok) { await deps.releaseInvite(code); return { ok: false, code: created.reason === 'exists' ? 'INVITE_EMAIL_TAKEN' : 'DB_ERROR' }; }
  let granted = false;
  try { granted = await deps.grantAccess(created.userId, code); } catch { granted = false; }
  if (!granted) { await deps.deleteUser(created.userId).catch(() => {}); await deps.releaseInvite(code); return { ok: false, code: 'DB_ERROR' }; }
  return { ok: true, userId: created.userId };
}

/** An account made by a code that nobody signed into within 72 h (typo in the email, never opened the link). */
export function isStaleClaim(u: { lastSignInAt: string | null | undefined; grantedAt: string | null | undefined }, ownerId: string | undefined, userId: string, now = Date.now()): boolean {
  if (!userId || userId === ownerId) return false;
  if (u.lastSignInAt) return false;
  const g = u.grantedAt ? Date.parse(u.grantedAt) : NaN;
  return Number.isFinite(g) && now - g >= STALE_CLAIM_MS;
}

/** What Supabase put in the URL when the redirect back from Google/e-mail failed: 'no_invite' (sign-up closed), 'other', or null. */
export function authUrlError(search: string, hash: string): 'no_invite' | 'provider' | 'other' | null {
  const p = new URLSearchParams(`${search.replace(/^\?/, '')}&${hash.replace(/^#/, '')}`);
  const code = p.get('error_code') ?? '', err = p.get('error') ?? '', desc = (p.get('error_description') ?? '').toLowerCase();
  if (!code && !err) return null;
  if (code === 'signup_disabled' || /signups? not allowed|signup is disabled|sign-?ups? (are )?disabled/.test(desc)) return 'no_invite';
  if (code === 'otp_expired' || code === 'access_denied' || err === 'access_denied') return 'other';
  // Google answered but Supabase could not finish the sign-in (e.g. the provider's client secret is wrong): not an expired link.
  if (err === 'server_error' || code === 'unexpected_failure' || /exchange external code/.test(desc)) return 'provider';
  return 'other';
}
