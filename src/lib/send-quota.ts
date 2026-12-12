/** Daily Gmail sending allowance: a rolling 24 h window over 'sent' events (same rule the send route enforces). The pure part is testable without a database. */
export type SendQuota = { used: number; limit: number; left: number; next_free_at: string | null };
export const normLimit = (raw: unknown) => Math.min(10, Math.max(1, Math.floor(Number(raw)) || 10));

export function sendQuotaFrom(createdAts: string[], rawLimit: unknown, now: number = Date.now()): SendQuota {
  const limit = normLimit(rawLimit);
  const inWin = createdAts.map(s => Date.parse(s)).filter(t => Number.isFinite(t) && t >= now - 24 * 3600_000).sort((a, b) => a - b);
  const used = inWin.length; const left = Math.max(0, limit - used);
  // The oldest send still inside the window is the first to expire; with room left nothing is waiting.
  return { used, limit, left, next_free_at: left === 0 && inWin.length ? new Date(inWin[inWin.length - limit] + 24 * 3600_000).toISOString() : null };
}
