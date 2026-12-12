import assert from 'node:assert/strict';
import { sendQuotaFrom, normLimit } from '../src/lib/send-quota';
const now = Date.parse('2026-12-12T15:00:00Z'); const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
assert.deepEqual(sendQuotaFrom([], 10, now), { used: 0, limit: 10, left: 10, next_free_at: null });
assert.deepEqual(sendQuotaFrom([ago(1), ago(2)], 10, now), { used: 2, limit: 10, left: 8, next_free_at: null });
assert.equal(sendQuotaFrom([ago(30)], 10, now).used, 0);                 // outside the window
assert.equal(sendQuotaFrom([ago(24)], 10, now).used, 1);                 // exactly on the edge still counts (route uses gte)
assert.equal([0, NaN, 15, -3, 'x', null].map(normLimit).join(), '10,10,10,1,10,10');
// full: frees when the oldest send in the window expires (unordered input)
const full = sendQuotaFrom([ago(1), ago(20), ago(5)], 3, now);
assert.equal(full.left, 0); assert.equal(full.next_free_at, new Date(now - 20 * 3600_000 + 24 * 3600_000).toISOString());
// over the limit (limit lowered later): the slot that matters is the one whose expiry brings usage under the limit
const over = sendQuotaFrom([ago(1), ago(2), ago(3), ago(20)], 2, now);
assert.equal(over.left, 0); assert.equal(over.next_free_at, new Date(now - 2 * 3600_000 + 24 * 3600_000).toISOString());
console.log('test-send-quota ok');
