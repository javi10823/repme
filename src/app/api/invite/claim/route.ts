import { NextResponse } from 'next/server';
import { admin, handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { claimInvite, type ClaimDeps } from '@/lib/invite-claim';
import { releaseInviteUse, takeInviteUse } from '@/lib/invite-db';

export const runtime = 'nodejs';

/**
 * Invite-only sign-up, NO session needed. Public sign-up is closed in Supabase; this is the only way to create an account:
 * a valid code + an email. The code is consumed first, the user is created with the admin API (google: email pre-verified, the
 * person then signs in with Google; password: Supabase sends an invitation email and the person picks a password from the link),
 * and a failure undoes it. Rate-limited per IP (class "signup" in ratelimit.ts). Answers for an email that already has an account
 * do not reveal more than "already registered".
 */
export const POST = handle(async (req: Request) => {
  const body = await req.json().catch(() => null) as { code?: unknown; email?: unknown; method?: unknown } | null;
  const db = admin();
  const origin = new URL(req.url).origin;
  const deps: ClaimDeps = {
    takeInvite: code => takeInviteUse(db, code),
    releaseInvite: code => releaseInviteUse(db, code),
    createUser: async (email, method) => {
      const r = method === 'google'
        ? await db.auth.admin.createUser({ email, email_confirm: true })
        : await db.auth.admin.inviteUserByEmail(email, { redirectTo: origin });
      if (r.error || !r.data.user) {
        const exists = (r.error as { code?: string } | null)?.code === 'email_exists' || /already (been )?registered|already exists/i.test(r.error?.message ?? '');
        return { ok: false, reason: exists ? 'exists' : 'error' };
      }
      return { ok: true, userId: r.data.user.id };
    },
    grantAccess: async (userId, code) => {
      const { error } = await db.from('repme_access').upsert({ user_id: userId, plan: 'beta', invite_code: code, granted_at: new Date().toISOString() });
      return !error;
    },
    deleteUser: async userId => { await db.auth.admin.deleteUser(userId); },
  };
  const r = await claimInvite(deps, { code: body?.code, email: body?.email, method: body?.method });
  if (!r.ok) {
    const map = {
      INVALID_INPUT: [422, 'Code and a valid email are required'],
      INVALID_INVITE: [404, 'That invitation code is not valid'],
      INVITE_EMAIL_TAKEN: [409, 'That email already has an account'],
      DB_ERROR: [503, 'Could not create the account'],
    } as const;
    const [status, message] = map[r.code];
    throw new ApiError(status, r.code, message);
  }
  return NextResponse.json({ ok: true });
});
