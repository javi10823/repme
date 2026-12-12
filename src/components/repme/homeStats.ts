// Pure helpers for the "you're caught up" home (EmptyHome). No React, no I/O: tested by scripts/test-home-stats.ts.
import type { OpportunityView, QuotaKind } from '@/types/ui';

const DAY = 86_400_000;
/** Statuses that mean a message actually went out. */
export const SENT_STATUSES: readonly OpportunityView['status'][] = ['contacted', 'replied', 'meeting_proposed', 'meeting_confirmed', 'closed'];
const REPLIED: readonly OpportunityView['status'][] = ['replied', 'meeting_confirmed'];

export type StatRow = Pick<OpportunityView, 'id' | 'status' | 'contacted_at' | 'next_action_at'> & { sent_at?: string | null; replied_at?: string | null; meeting_confirmed_at?: string | null };
export type FollowUp<R extends StatRow> = { row: R; dueAt: number; /** UTC calendar days from today (0 = today, negative = past). */ days: number; overdue: boolean };
export type HomeStats<R extends StatRow> = {
  /** The user has ever sent a message (otherwise the home shows only ideas + a welcome text). */
  hasContacted: boolean;
  sentWeek: number;
  repliedWeek: number;
  /** Meetings the user marked as held/confirmed in the last 7 days. */
  meetingsWeek: number;
  /** Follow-ups (status contacted) due up to the end of today + 7 days, overdue included. */
  dueSoon: number;
  /** The first `limit` of those, soonest (most overdue) first. */
  upcoming: FollowUp<R>[];
};

const ts = (s: string | null | undefined): number | null => {
  if (!s) return null;
  const n = Date.parse(s);
  return Number.isFinite(n) ? n : null;
};
const utcDay = (ms: number) => Math.floor(ms / DAY);

/** "This week" = the last 7 UTC calendar days, today included: [start of today - 6 d, end of today). */
export function weekRange(now: number): { from: number; to: number } {
  const today = utcDay(now);
  return { from: (today - 6) * DAY, to: (today + 1) * DAY };
}

export function homeStats<R extends StatRow>(rows: readonly R[], now: number = Date.now(), limit = 5): HomeStats<R> {
  const { from, to } = weekRange(now);
  const inWeek = (ms: number | null) => ms !== null && ms >= from && ms < to;
  const dueLimit = (utcDay(now) + 8) * DAY; // end of (today + 7 days)
  let hasContacted = false, sentWeek = 0, repliedWeek = 0, meetingsWeek = 0;
  const due: FollowUp<R>[] = [];
  for (const r of rows) {
    const sent = ts(r.sent_at) ?? ts(r.contacted_at);
    const wasSent = SENT_STATUSES.includes(r.status);
    if (wasSent || sent !== null) hasContacted = true;
    if (wasSent && inWeek(sent)) sentWeek++;
    if (REPLIED.includes(r.status) && inWeek(ts(r.replied_at))) repliedWeek++;
    if (inWeek(ts(r.meeting_confirmed_at))) meetingsWeek++;
    const next = ts(r.next_action_at);
    if (r.status === 'contacted' && next !== null && next < dueLimit) {
      due.push({ row: r, dueAt: next, days: utcDay(next) - utcDay(now), overdue: next <= now });
    }
  }
  due.sort((a, b) => a.dueAt - b.dueAt || a.row.id.localeCompare(b.row.id));
  return { hasContacted, sentWeek, repliedWeek, meetingsWeek, dueSoon: due.length, upcoming: due.slice(0, Math.max(0, limit)) };
}

/** Searches left today: the daily allowance, capped by what is left of the month. null = no quota (owner / unknown). */
export function searchesLeft(q: QuotaKind | null | undefined): number | null {
  if (!q) return null;
  return Math.max(0, Math.min(q.day_limit - q.day_used, q.month_limit - q.month_used));
}
