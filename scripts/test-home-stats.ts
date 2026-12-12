// Run: npx tsx scripts/test-home-stats.ts
// homeStats / searchesLeft: metrics of the "you're caught up" home. Offline, fixed clock, fictional ids only.
import assert from 'node:assert/strict';
import { homeStats, searchesLeft, weekRange, type StatRow } from '../src/components/repme/homeStats';

let passed = 0; const failed: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

const NOW = Date.parse('2026-12-11T15:00:00Z');
const iso = (s: string) => new Date(Date.parse(s)).toISOString();
let n = 0;
const row = (p: Partial<StatRow>): StatRow => ({ id: `r${++n}`, status: 'approved', contacted_at: null, next_action_at: null, sent_at: null, replied_at: null, ...p });

test('week = last 7 UTC days including today', () => {
  const { from, to } = weekRange(NOW);
  assert.equal(new Date(from).toISOString(), '2026-12-05T00:00:00.000Z');
  assert.equal(new Date(to).toISOString(), '2026-12-12T00:00:00.000Z');
});

test('empty input: nothing contacted, zero metrics', () => {
  assert.deepEqual(homeStats([], NOW), { hasContacted: false, sentWeek: 0, repliedWeek: 0, meetingsWeek: 0, dueSoon: 0, upcoming: [] });
});

test('only approved (never sent) rows do not count as contacted', () => {
  const s = homeStats([row({ status: 'approved' }), row({ status: 'do_not_contact' })], NOW);
  assert.equal(s.hasContacted, false); assert.equal(s.sentWeek, 0);
});

test('sent this week: sent_at preferred over contacted_at, boundaries inclusive/exclusive', () => {
  const s = homeStats([
    row({ status: 'contacted', sent_at: iso('2026-12-05T00:00:00Z') }),          // first instant of the window
    row({ status: 'replied', sent_at: iso('2026-12-11T23:59:00Z') }),            // later today
    row({ status: 'contacted', sent_at: iso('2026-12-04T23:59:59Z') }),          // just before
    row({ status: 'closed', sent_at: null, contacted_at: iso('2026-12-08T10:00:00Z') }), // fallback
    row({ status: 'contacted', sent_at: iso('2026-12-01T10:00:00Z'), contacted_at: iso('2026-12-09T10:00:00Z') }), // sent_at wins (outside)
  ], NOW);
  assert.equal(s.sentWeek, 3); assert.equal(s.hasContacted, true);
});

test('replied this week: only replied / meeting_confirmed with replied_at in the week', () => {
  const s = homeStats([
    row({ status: 'replied', replied_at: iso('2026-12-10T09:00:00Z') }),
    row({ status: 'meeting_confirmed', replied_at: iso('2026-12-06T09:00:00Z') }),
    row({ status: 'replied', replied_at: iso('2026-11-30T09:00:00Z') }),   // old
    row({ status: 'replied', replied_at: null }),                           // no date
    row({ status: 'closed', replied_at: iso('2026-12-10T09:00:00Z') }),    // other status
    row({ status: 'meeting_proposed', replied_at: iso('2026-12-10T09:00:00Z') }),
  ], NOW);
  assert.equal(s.repliedWeek, 2);
});

test('follow-ups: contacted only, due up to end of today+7, sorted, overdue flagged', () => {
  const late = row({ status: 'contacted', next_action_at: iso('2026-12-09T08:00:00Z') });
  const today = row({ status: 'contacted', next_action_at: iso('2026-12-11T20:00:00Z') });
  const in7 = row({ status: 'contacted', next_action_at: iso('2026-12-18T23:00:00Z') });
  const in8 = row({ status: 'contacted', next_action_at: iso('2026-12-19T00:00:00Z') });
  const replied = row({ status: 'replied', next_action_at: iso('2026-12-10T08:00:00Z') });
  const none = row({ status: 'contacted', next_action_at: null });
  const bad = row({ status: 'contacted', next_action_at: 'not a date' });
  const s = homeStats([in7, replied, today, in8, late, none, bad], NOW);
  assert.equal(s.dueSoon, 3);
  assert.deepEqual(s.upcoming.map(u => u.row.id), [late.id, today.id, in7.id]);
  assert.deepEqual(s.upcoming.map(u => [u.days, u.overdue]), [[-2, true], [0, false], [7, false]]);
});

test('earlier today counts as overdue (matches the server due_count: next_action_at <= now)', () => {
  const s = homeStats([row({ status: 'contacted', next_action_at: iso('2026-12-11T09:00:00Z') })], NOW);
  assert.equal(s.upcoming[0].overdue, true); assert.equal(s.upcoming[0].days, 0);
});

test('limit trims the list, not the count', () => {
  const rows = Array.from({ length: 8 }, (_, i) => row({ status: 'contacted', next_action_at: iso(`2026-12-1${2 + (i % 6)}T10:00:00Z`) }));
  const s = homeStats(rows, NOW, 3);
  assert.equal(s.dueSoon, 8); assert.equal(s.upcoming.length, 3);
  assert.ok(s.upcoming.every((u, i, a) => i === 0 || a[i - 1].dueAt <= u.dueAt));
});

test('searchesLeft: day allowance capped by month, never negative, null without quota', () => {
  assert.equal(searchesLeft(null), null);
  assert.equal(searchesLeft({ day_used: 1, day_limit: 3, month_used: 5, month_limit: 30 }), 2);
  assert.equal(searchesLeft({ day_used: 0, day_limit: 3, month_used: 29, month_limit: 30 }), 1);
  assert.equal(searchesLeft({ day_used: 4, day_limit: 3, month_used: 4, month_limit: 30 }), 0);
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
// meetingsWeek counts meetings marked in the last 7 days only
{
  const NOW2 = Date.parse('2026-12-12T12:00:00Z');
  const r = (id: string, m: string | null) => ({ id, status: 'meeting_confirmed' as const, contacted_at: '2026-12-01T10:00:00Z', next_action_at: null, meeting_confirmed_at: m });
  const s = homeStats([r('a', '2026-12-11T10:00:00Z'), r('b', '2026-11-01T10:00:00Z'), r('c', null)], NOW2);
  assert.equal(s.meetingsWeek, 1);
}
