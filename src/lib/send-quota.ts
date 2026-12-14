/** Daily Gmail sending allowance: a rolling 24 h window over 'sent' events (same rule the send route enforces). The pure part is testable without a database.
 *  The limit is the user's own choice (1-10, where 10 means "as many as I am allowed") capped by a ceiling: 10 by default; the Admin can raise it (max 25) and the raise is released in steps
 *  according to the health of the account (docs/MOTOR-LOG.md, 2026-12-12). Sending always stays one by one from the user's own mailbox. */
export type SendQuota = { used: number; limit: number; left: number; next_free_at: string | null; ceiling?: number; ceiling_reason?: CeilingReason };
export type CeilingReason = 'base' | 'ramp' | 'admin_low' | 'frozen' | 'bounces';
/** Replies sent from Seguimientos (payload.reply) are 'sent' events too, but they are NOT first contacts: they neither use nor count in the daily allowance or the bounce rate. */
export const isFirstContactEvent = (e: { kind: string; payload?: unknown }): boolean => !(e.kind === 'sent' && (e.payload as { reply?: unknown } | null | undefined)?.reply === true);
export const BASE_LIMIT = 10;
export const HARD_MAX = 25;
export const RAMP_STEP = 5;
export const RAMP_DAYS = 14;
export const RAMP_MIN_SENT = 20;
export const BOUNCE_FREEZE_DAYS = 7;
export const BOUNCE_RATE_CUT = 0.05;
export const BOUNCE_CUT_LIMIT = 5;
export const normLimit = (raw: unknown) => Math.min(BASE_LIMIT, Math.max(1, Math.floor(Number(raw)) || BASE_LIMIT));

export type SendHealth = { firstSentAt: number | null; sent30: number; bounced30: number; lastBounceAt: number | null };

/** The most the user may send per day right now, and why. Pure. */
export function sendCeiling(adminCap: number | null | undefined, h: SendHealth, now: number = Date.now()): { ceiling: number; reason: CeilingReason } {
  const cap = adminCap == null ? null : Math.min(HARD_MAX, Math.max(1, Math.floor(Number(adminCap)) || BASE_LIMIT));
  let ceiling = BASE_LIMIT; let reason: CeilingReason = 'base';
  if (cap != null && cap < BASE_LIMIT) { ceiling = cap; reason = 'admin_low'; }
  else if (cap != null && cap > BASE_LIMIT) {
    // +5 every 14 days of sending history, but only with enough sends to judge the account (≥ 20 in the last 30 days)
    const steps = h.firstSentAt != null && h.sent30 >= RAMP_MIN_SENT ? Math.floor((now - h.firstSentAt) / (RAMP_DAYS * 86400_000)) : 0;
    ceiling = Math.min(cap, BASE_LIMIT + RAMP_STEP * Math.max(0, steps)); reason = ceiling > BASE_LIMIT ? 'ramp' : 'base';
  }
  if (h.lastBounceAt != null && now - h.lastBounceAt < BOUNCE_FREEZE_DAYS * 86400_000 && ceiling > BASE_LIMIT) { ceiling = BASE_LIMIT; reason = 'frozen'; }
  if (h.sent30 >= RAMP_MIN_SENT && h.bounced30 / h.sent30 >= BOUNCE_RATE_CUT) { ceiling = Math.min(ceiling, BOUNCE_CUT_LIMIT); reason = 'bounces'; }
  return { ceiling, reason };
}

/** What the user actually gets: their own choice, capped by the ceiling (10 = "the most I am allowed"). */
export const effectiveLimit = (pref: unknown, ceiling: number) => { const p = normLimit(pref); return p >= BASE_LIMIT ? ceiling : Math.min(p, ceiling); };

export function sendQuotaFrom(createdAts: string[], limit: number, now: number = Date.now()): SendQuota {
  const inWin = createdAts.map(s => Date.parse(s)).filter(t => Number.isFinite(t) && t >= now - 24 * 3600_000).sort((a, b) => a - b);
  const used = inWin.length; const left = Math.max(0, limit - used);
  // The oldest send still inside the window is the first to expire; with room left nothing is waiting.
  return { used, limit, left, next_free_at: left === 0 && inWin.length ? new Date(inWin[inWin.length - limit] + 24 * 3600_000).toISOString() : null };
}
