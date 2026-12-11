// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-ratelimit.ts
// Pure logic of src/lib/ratelimit.ts with an injected clock. No network, no Supabase.
import assert from 'node:assert/strict';
import { bucketKey, classify, clientIp, routeKey, RULES, SlidingWindowLimiter } from '../src/lib/ratelimit';

let passed = 0; const failed: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }
const clock = (t0 = 1_000_000) => { const c = { t: t0, now: () => c.t }; return c; };

test('allows up to the limit, then 429 with Retry-After', () => {
  const c = clock(); const l = new SlidingWindowLimiter(c.now);
  const rule = { limit: 3, windowMs: 60_000 };
  for (let i = 0; i < 3; i++) { const r = l.hit('k', rule); assert.ok(r.ok); assert.equal(r.ok && r.remaining, 2 - i); c.t += 1000; }
  const r = l.hit('k', rule); assert.equal(r.ok, false);
  // oldest hit at t0, now t0+3000 -> 57 s until it leaves the window
  assert.equal(!r.ok && r.retryAfterSec, 57);
});
test('sliding: one slot frees when the oldest hit expires, not the whole window', () => {
  const c = clock(); const l = new SlidingWindowLimiter(c.now); const rule = { limit: 2, windowMs: 10_000 };
  assert.ok(l.hit('k', rule).ok); c.t += 5000; assert.ok(l.hit('k', rule).ok);
  assert.equal(l.hit('k', rule).ok, false);
  c.t += 5000; // first hit is now exactly at the window edge -> expired
  assert.ok(l.hit('k', rule).ok);
  assert.equal(l.hit('k', rule).ok, false); // second hit (t0+5s) still inside
  c.t += 5000; assert.ok(l.hit('k', rule).ok);
});
test('denied hits are not recorded (no permanent lockout) and only the first denial is flagged', () => {
  const c = clock(); const l = new SlidingWindowLimiter(c.now); const rule = { limit: 1, windowMs: 1000 };
  assert.ok(l.hit('k', rule).ok);
  const d1 = l.hit('k', rule), d2 = l.hit('k', rule);
  assert.ok(!d1.ok && d1.firstDenial); assert.ok(!d2.ok && !d2.firstDenial);
  c.t += 1000; assert.ok(l.hit('k', rule).ok);
  c.t += 1; const d3 = l.hit('k', rule); assert.ok(!d3.ok && d3.firstDenial); // new burst -> logged again
});
test('keys are independent (user, route)', () => {
  const c = clock(); const l = new SlidingWindowLimiter(c.now); const rule = { limit: 1, windowMs: 60_000 };
  assert.ok(l.hit(bucketKey('u:a', 'GET', '/api/me'), rule).ok);
  assert.ok(l.hit(bucketKey('u:b', 'GET', '/api/me'), rule).ok);
  assert.ok(l.hit(bucketKey('u:a', 'GET', '/api/contacts'), rule).ok);
  assert.ok(l.hit(bucketKey('u:a', 'POST', '/api/me'), rule).ok);
  assert.equal(l.hit(bucketKey('u:a', 'GET', '/api/me/'), rule).ok, false); // trailing slash = same route
});
test('memory bounded: expired buckets swept, then LRU eviction', () => {
  const c = clock(); const l = new SlidingWindowLimiter(c.now, 100); const rule = { limit: 5, windowMs: 1000 };
  for (let i = 0; i < 100; i++) l.hit(`old${i}`, rule);
  c.t += 2000;
  l.hit('fresh', rule); assert.equal(l.size, 1); // 100 expired swept
  for (let i = 0; i < 250; i++) l.hit(`k${i}`, rule);
  assert.ok(l.size <= 100);
});
test('sweep respects each bucket window (1 h account bucket survives a 1 min sweep)', () => {
  const c = clock(); const l = new SlidingWindowLimiter(c.now, 3);
  l.hit('acct', RULES.account); l.hit('x', RULES.read); c.t += 120_000;
  l.hit('a', RULES.read); l.hit('b', RULES.read); // 4 > cap 3 -> sweep drops only the expired 'x'
  assert.equal(l.size, 3);
  for (let i = 0; i < 4; i++) l.hit('acct', RULES.account);
  assert.equal(l.hit('acct', RULES.account).ok, false, 'account limit must count the hit from 2 min ago');
});
test('classify', () => {
  assert.equal(classify('POST', '/api/run'), null);
  assert.equal(classify('GET', '/api/run'), null);
  assert.equal(classify('POST', '/api/profile/import-cv'), null);
  assert.equal(classify('GET', '/api/cron/maintenance'), null);
  assert.equal(classify('GET', '/'), null);
  assert.equal(classify('GET', '/api/dashboard'), 'read');
  assert.equal(classify('PATCH', '/api/profile'), 'write');
  assert.equal(classify('DELETE', '/api/account'), 'account');
  assert.equal(classify('GET', '/api/account'), 'read');
  assert.equal(classify('GET', '/api/account/export'), 'account');
  assert.equal(classify('GET', '/api/admin/logs'), 'admin');
  assert.equal(classify('POST', '/api/admin/invites'), 'admin');
  assert.equal(classify('OPTIONS', '/api/me'), null);
});
test('routeKey collapses ids', () => {
  assert.equal(routeKey('get', '/api/admin/usage/users/123e4567-e89b-12d3-a456-426614174000'), 'GET /api/admin/usage/users/:id');
  assert.equal(routeKey('GET', '/api/x/42/'), 'GET /api/x/:id');
});
test('clientIp', () => {
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })), '203.0.113.7');
  assert.equal(clientIp(new Headers({ 'x-real-ip': '2001:db8::1', 'x-forwarded-for': '1.1.1.1' })), '2001:db8::1');
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '<script>' })), 'unknown');
  assert.equal(clientIp(new Headers()), 'unknown');
});
test('rules are the documented ones', () => {
  assert.deepEqual([RULES.read.limit, RULES.write.limit, RULES.account.limit, RULES.admin.limit], [120, 60, 5, 120]);
  assert.equal(RULES.account.windowMs, 3_600_000);
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
