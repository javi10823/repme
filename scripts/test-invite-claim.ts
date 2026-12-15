// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-invite-claim.ts
// Pure logic of src/lib/invite-claim.ts with fake Supabase operations. No network, no Supabase, no OpenAI.
import assert from 'node:assert/strict';
import { authUrlError, claimInvite, isStaleClaim, normCode, normEmail, STALE_CLAIM_MS, type ClaimDeps } from '../src/lib/invite-claim';
import { classify, RULES } from '../src/lib/ratelimit';

let passed = 0; const failed: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) { try { await fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

function fake(o: { valid?: boolean; create?: 'ok' | 'exists' | 'error' | 'throw'; grant?: boolean } = {}) {
  const log: string[] = [];
  const deps: ClaimDeps = {
    takeInvite: async c => { log.push(`take:${c}`); return o.valid !== false; },
    releaseInvite: async c => { log.push(`release:${c}`); },
    createUser: async (e, m) => { log.push(`create:${e}:${m}`); if (o.create === 'throw') throw new Error('boom'); return o.create === 'exists' ? { ok: false, reason: 'exists' } : o.create === 'error' ? { ok: false, reason: 'error' } : { ok: true, userId: 'u1' }; },
    grantAccess: async (u, c) => { log.push(`grant:${u}:${c}`); return o.grant !== false; },
    deleteUser: async u => { log.push(`delete:${u}`); },
  };
  return { deps, log };
}
const input = { code: ' rm-ab12 cd34 ', email: ' Ana@Example.COM ', method: 'google' };

(async () => {
  await test('normalizes code and email', () => { assert.equal(normCode(' rm-ab12 cd34 '), 'RM-AB12CD34'); assert.equal(normEmail(' Ana@Example.COM '), 'ana@example.com'); assert.equal(normCode(5), ''); });
  await test('happy path: take, create, grant, in that order', async () => {
    const { deps, log } = fake(); const r = await claimInvite(deps, input);
    assert.deepEqual(r, { ok: true, userId: 'u1' });
    assert.deepEqual(log, ['take:RM-AB12CD34', 'create:ana@example.com:google', 'grant:u1:RM-AB12CD34']);
  });
  await test('password method asks for the invitation e-mail', async () => {
    const { deps, log } = fake(); await claimInvite(deps, { ...input, method: 'password' });
    assert.ok(log.includes('create:ana@example.com:password'));
  });
  await test('invalid / used / expired code: no user is ever created', async () => {
    const { deps, log } = fake({ valid: false }); const r = await claimInvite(deps, input);
    assert.deepEqual(r, { ok: false, code: 'INVALID_INVITE' }); assert.deepEqual(log, ['take:RM-AB12CD34']);
  });
  await test('bad input never touches the code or creates anything', async () => {
    for (const bad of [{ ...input, code: '' }, { ...input, code: 'ab' }, { ...input, email: 'nope' }, { ...input, email: 'a@b' }, { ...input, method: 'sms' }, { ...input, method: undefined }, { code: null, email: null, method: null }]) {
      const { deps, log } = fake(); const r = await claimInvite(deps, bad);
      assert.deepEqual(r, { ok: false, code: 'INVALID_INPUT' }); assert.equal(log.length, 0);
    }
  });
  await test('email already registered: code is given back, neutral answer', async () => {
    const { deps, log } = fake({ create: 'exists' }); const r = await claimInvite(deps, input);
    assert.deepEqual(r, { ok: false, code: 'INVITE_EMAIL_TAKEN' }); assert.deepEqual(log.slice(-1), ['release:RM-AB12CD34']); assert.ok(!log.some(l => l.startsWith('grant')));
  });
  await test('create error or exception: code given back', async () => {
    for (const create of ['error', 'throw'] as const) {
      const { deps, log } = fake({ create }); const r = await claimInvite(deps, input);
      assert.deepEqual(r, { ok: false, code: 'DB_ERROR' }); assert.equal(log.at(-1), 'release:RM-AB12CD34');
    }
  });
  await test('grant failure: the new user is deleted and the code given back', async () => {
    const { deps, log } = fake({ grant: false }); const r = await claimInvite(deps, input);
    assert.deepEqual(r, { ok: false, code: 'DB_ERROR' }); assert.deepEqual(log.slice(-2), ['delete:u1', 'release:RM-AB12CD34']);
  });
  await test('stale claim: only never-signed-in accounts older than 72 h, never the owner', () => {
    const now = Date.parse('2026-12-20T00:00:00Z'); const old = new Date(now - STALE_CLAIM_MS - 1000).toISOString(); const fresh = new Date(now - 3600_000).toISOString();
    assert.equal(isStaleClaim({ lastSignInAt: null, grantedAt: old }, 'owner', 'u1', now), true);
    assert.equal(isStaleClaim({ lastSignInAt: null, grantedAt: fresh }, 'owner', 'u1', now), false);
    assert.equal(isStaleClaim({ lastSignInAt: '2026-12-18T00:00:00Z', grantedAt: old }, 'owner', 'u1', now), false);
    assert.equal(isStaleClaim({ lastSignInAt: null, grantedAt: old }, 'owner', 'owner', now), false);
    assert.equal(isStaleClaim({ lastSignInAt: null, grantedAt: null }, 'owner', 'u1', now), false);
    assert.equal(isStaleClaim({ lastSignInAt: null, grantedAt: 'garbage' }, 'owner', 'u1', now), false);
  });
  await test('URL error from Supabase: closed sign-up vs other vs none', () => {
    assert.equal(authUrlError('?error=server_error&error_code=signup_disabled&error_description=Signups+not+allowed+for+this+instance', ''), 'no_invite');
    assert.equal(authUrlError('', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid'), 'other');
    assert.equal(authUrlError('?error=server_error&error_description=Signups%20not%20allowed', ''), 'no_invite');
    assert.equal(authUrlError('?google=ok', '#type=recovery&access_token=x'), null);
    assert.equal(authUrlError('?error=server_error&error_code=unexpected_failure&error_description=Unable+to+exchange+external+code%3A+4%2F0A', ''), 'provider');
    assert.equal(authUrlError('', ''), null);
  });
  await test('the claim route has its own strict per-IP limit', () => {
    assert.equal(classify('POST', '/api/invite/claim'), 'signup'); assert.equal(classify('POST', '/api/invite/claim/'), 'signup');
    assert.equal(classify('POST', '/api/invite/redeem'), 'write');
    assert.ok(RULES.signup.limit <= 10 && RULES.signup.windowMs >= 3_600_000);
  });
  if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
  console.log(`invite-claim: ${passed} tests ok`);
})();
