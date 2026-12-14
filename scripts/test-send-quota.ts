import assert from 'node:assert/strict';
import { isFirstContactEvent, sendQuotaFrom, normLimit, sendCeiling, effectiveLimit, HARD_MAX } from '../src/lib/send-quota';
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
// ceiling: basic 10 unless the Admin raised it, and then released in steps by account health
const D = 86400_000; const h = (o: Partial<{ firstSentAt: number | null; sent30: number; bounced30: number; lastBounceAt: number | null }> = {}) => ({ firstSentAt: now - 30 * D, sent30: 25, bounced30: 0, lastBounceAt: null, ...o });
assert.deepEqual(sendCeiling(null, h(), now), { ceiling: 10, reason: 'base' });                  // no admin cap → 10, however healthy
assert.deepEqual(sendCeiling(25, h({ firstSentAt: now - 3 * D }), now), { ceiling: 10, reason: 'base' });   // too new: no step yet
assert.deepEqual(sendCeiling(25, h({ firstSentAt: now - 14 * D }), now), { ceiling: 15, reason: 'ramp' });
assert.deepEqual(sendCeiling(25, h({ firstSentAt: now - 29 * D }), now), { ceiling: 20, reason: 'ramp' });
assert.equal(sendCeiling(25, h({ firstSentAt: now - 400 * D }), now).ceiling, 25);               // never above the admin cap / hard max
assert.equal(sendCeiling(99, h({ firstSentAt: now - 400 * D }), now).ceiling, HARD_MAX);         // hard max wins over a bad value
assert.equal(sendCeiling(20, h({ firstSentAt: now - 400 * D }), now).ceiling, 20);
assert.equal(sendCeiling(25, h({ sent30: 19, firstSentAt: now - 60 * D }), now).ceiling, 10);   // not enough sends to judge
assert.equal(sendCeiling(25, h({ firstSentAt: null }), now).ceiling, 10);
assert.deepEqual(sendCeiling(25, h({ firstSentAt: now - 60 * D, bounced30: 1, lastBounceAt: now - 2 * D }), now), { ceiling: 10, reason: 'frozen' });   // 1 bounce of 25 = 4 %: frozen, not cut
assert.equal(sendCeiling(25, h({ firstSentAt: now - 60 * D, bounced30: 1, lastBounceAt: now - 8 * D }), now).ceiling, 25);   // freeze over after 7 days
assert.deepEqual(sendCeiling(25, h({ sent30: 20, bounced30: 1, lastBounceAt: now - 20 * D, firstSentAt: now - 60 * D }), now), { ceiling: 5, reason: 'bounces' });   // 5 % → cut to 5
assert.deepEqual(sendCeiling(null, h({ sent30: 20, bounced30: 2, lastBounceAt: now - 20 * D }), now), { ceiling: 5, reason: 'bounces' });
assert.deepEqual(sendCeiling(5, h(), now), { ceiling: 5, reason: 'admin_low' });
assert.equal(sendCeiling(0, h(), now).ceiling, 10);                                               // junk admin value → basic
// the user's own choice: 10 means "the most allowed"; a lower choice is respected
assert.equal(effectiveLimit(10, 20), 20); assert.equal(effectiveLimit(4, 20), 4); assert.equal(effectiveLimit(10, 5), 5); assert.equal(effectiveLimit(8, 5), 5); assert.equal(effectiveLimit(null, 10), 10);
assert.equal(isFirstContactEvent({ kind: 'sent', payload: { state: 'sent', to: 'a@b.c' } }), true);
assert.equal(isFirstContactEvent({ kind: 'sent', payload: { state: 'sent', reply: true } }), false);   // a reply from Seguimientos does not use the daily allowance
assert.equal(isFirstContactEvent({ kind: 'sent' }), true); assert.equal(isFirstContactEvent({ kind: 'bounced', payload: {} }), true);
console.log('test-send-quota ok');
