/**
 * Pure observability helpers (no I/O, no Supabase, no OpenAI): log sanitizing, cost, budget, CSV, ranges and cursors.
 * Tested by scripts/test-observability.ts.
 */
import type { BudgetAlert, CallStatus, RangeKey } from '@/types/admin';

// ---------------------------------------------------------------- sanitize

/** Context keys allowed in repme_logs.context. Anything else is dropped. Never add keys that can carry names, emails, prompts or message bodies. */
export const LOG_CONTEXT_KEYS = new Set([
  'run_id', 'user_id', 'status', 'http_status', 'code', 'error_code', 'pg_code', 'kind', 'label', 'model', 'stage',
  'duration_ms', 'elapsed_ms', 'count', 'ok', 'failed', 'people', 'selected', 'passes', 'threshold', 'percent',
  'spend_usd', 'budget_usd', 'margin_usd', 'cap_usd', 'month', 'key', 'from', 'to', 'type', 'format', 'rows', 'range',
  'plan', 'method', 'field', 'reason', 'attempt', 'truncated',
]);
export const MAX_MESSAGE = 300;
export const MAX_CONTEXT_BYTES = 2048;
const MAX_STRING = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_KEYS = new Set(['run_id', 'user_id']);

/** Redacts secrets and personal data from free text: tokens/keys, emails, URLs (kept as host only), phone numbers. */
export function redact(s: string): string {
  return s
    .replace(/\bBearer\s+[^\s,;"']+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[jwt]')
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}/g, '[key]')
    .replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{6,}/g, '[key]')
    .replace(/\b(?:ya29|1\/\/)[A-Za-z0-9._-]{10,}/g, '[key]')
    // URLs: paths can carry people's names (linkedin.com/in/…) and queries can carry tokens. Keep the host only.
    .replace(/\b(?:https?|wss?):\/\/([^\s/?#"'<>]+)[^\s"'<>]*/gi, (_m, host: string) => `[url:${host.replace(/^[^@]*@/, '').toLowerCase()}]`)
    .replace(/(?:mailto:)?[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/(?<![\w-])\+?\(?\d(?:[\s().-]{0,2}\d){7,16}(?![\w-])/g, m => (/^\d{4}-\d{1,2}-\d{1,2}/.test(m) || /^\d{1,2}:\d{2}/.test(m) ? m : '[phone]'));
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function sanitizeMessage(msg: unknown): string {
  return clip(redact(String(msg ?? '')).replace(/\s+/g, ' ').trim(), MAX_MESSAGE);
}

function cleanValue(key: string, v: unknown): unknown {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    if (ID_KEYS.has(key)) return UUID.test(v) ? v : undefined;
    return clip(redact(v), MAX_STRING);
  }
  if (Array.isArray(v)) return v.slice(0, 20).map(x => cleanValue('', x)).filter(x => x !== undefined && (x === null || typeof x !== 'object'));
  return undefined; // nested objects are not allowed: they are where bodies and names hide
}

/** Allow-list + redaction for repme_logs.context. Unknown keys and nested objects are dropped; the result is <= 2 KB. */
export function sanitizeContext(ctx: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!ctx || typeof ctx !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ctx)) {
    if (!LOG_CONTEXT_KEYS.has(k)) continue;
    const c = cleanValue(k, v);
    if (c !== undefined) out[k] = c;
  }
  let keys = Object.keys(out);
  if (!keys.length) return null;
  while (Buffer.byteLength(JSON.stringify(out)) > MAX_CONTEXT_BYTES && keys.length) {
    delete out[keys[keys.length - 1]]; keys = Object.keys(out); out.truncated = true;
  }
  return out;
}

/** Error code safe to store: short identifier, never a message. */
export function safeCode(c: unknown, fallback = 'UNKNOWN'): string {
  const s = String(c ?? '');
  return /^[A-Za-z0-9_.:-]{1,60}$/.test(s) ? s : fallback;
}

// ---------------------------------------------------------------- pricing / cost

export interface Price {
  model: string;
  effective_from: string;
  in_per_1m: number;
  cached_per_1m: number;
  out_per_1m: number;
  web_search_per_1k: number;
  confirmed: boolean;
}

/**
 * Price in force for `model` at `at`: the latest row with effective_from <= at among rows whose model matches exactly
 * or is a prefix followed by '-' (a dated snapshot like 'gpt-5.4-mini-2026-03-17' uses 'gpt-5.4-mini'). Longest match wins.
 */
export function priceFor(model: string, rows: Price[], at: Date = new Date()): Price | null {
  const t = at.getTime();
  let best: Price | null = null;
  for (const r of rows) {
    if (!(model === r.model || model.startsWith(r.model + '-'))) continue;
    if (new Date(r.effective_from).getTime() > t) continue;
    if (!best || r.model.length > best.model.length || (r.model.length === best.model.length && new Date(r.effective_from) > new Date(best.effective_from))) best = r;
  }
  return best;
}

export interface Usage { input_tokens: number; cached_tokens: number; output_tokens: number; reasoning_tokens: number; web_search_calls: number }

/** USD for one call. Cached input is billed at the cached rate; reasoning tokens are already part of output_tokens. */
export function costUsd(u: Usage, p: Price | null): number | null {
  if (!p) return null;
  const cached = Math.min(Math.max(u.cached_tokens, 0), Math.max(u.input_tokens, 0));
  const fresh = Math.max(u.input_tokens - cached, 0);
  const usd = (fresh * p.in_per_1m + cached * p.cached_per_1m + Math.max(u.output_tokens, 0) * p.out_per_1m) / 1e6
    + Math.max(u.web_search_calls, 0) * p.web_search_per_1k / 1000;
  return Math.round(usd * 1e6) / 1e6;
}

/** Reads tokens and web_search_call count from a Responses API result (create or parse). */
export function extractUsage(resp: unknown): Usage {
  const r = (resp ?? {}) as { usage?: Record<string, any>; output?: { type?: string }[] };
  const u = r.usage ?? {};
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
  return {
    input_tokens: n(u.input_tokens), cached_tokens: n(u.input_tokens_details?.cached_tokens),
    output_tokens: n(u.output_tokens), reasoning_tokens: n(u.output_tokens_details?.reasoning_tokens),
    web_search_calls: Array.isArray(r.output) ? r.output.filter(o => o?.type === 'web_search_call').length : 0,
  };
}

/** Status and error code of a failed call. Abort/timeout → 'timeout'. Never stores the error message. */
export function classifyError(e: unknown): { status: CallStatus; error_code: string } {
  const err = (e ?? {}) as { name?: string; status?: unknown; code?: unknown; constructor?: { name?: string } };
  const names = `${err.name ?? ''} ${err.constructor?.name ?? ''}`;
  if (/Abort|Timeout/i.test(names)) return { status: 'timeout', error_code: 'timeout' };
  if (typeof err.status === 'number') return { status: 'error', error_code: `http_${err.status}` };
  return { status: 'error', error_code: safeCode(err.code, 'unknown') };
}

// ---------------------------------------------------------------- budget

export const DEFAULT_BUDGET_USD = 50;
export const DEFAULT_RUN_COST_USD = 0.25;
export const ALERT_THRESHOLDS = [50, 80, 100] as const;

export const monthKey = (d: Date = new Date()) => d.toISOString().slice(0, 7);
export const monthStartUtc = (d: Date = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

export interface BudgetInput { spend: number; budget: number; avgRunCost: number | null; kind: 'run' | 'cv' }
/**
 * Non-owner gate. A search is refused when spend + margin >= budget, margin = average cost of one search
 * (DEFAULT_RUN_COST_USD without data), so the last allowed search cannot overshoot the budget by much.
 * CV imports are cheap and only stop at 100 %.
 */
export function budgetCheck(i: BudgetInput): { blocked: boolean; margin: number; percent: number } {
  const budget = i.budget > 0 ? i.budget : DEFAULT_BUDGET_USD;
  const margin = i.avgRunCost != null && i.avgRunCost > 0 ? i.avgRunCost : DEFAULT_RUN_COST_USD;
  const percent = Math.round((i.spend / budget) * 1000) / 10;
  const blocked = i.kind === 'run' ? i.spend + margin >= budget : i.spend >= budget;
  return { blocked, margin, percent };
}

export function alertLevel(percent: number): BudgetAlert {
  const hit = ALERT_THRESHOLDS.filter(t => percent >= t);
  return hit.length ? (String(hit[hit.length - 1]) as BudgetAlert) : 'none';
}

export interface AlertState { month?: string; sent?: number[] }
/** Thresholds crossed this month that were not alerted yet. A state from another month counts as empty. */
export function alertsToSend(percent: number, state: AlertState | null | undefined, month: string): number[] {
  const sent = state?.month === month ? new Set(state.sent ?? []) : new Set<number>();
  return ALERT_THRESHOLDS.filter(t => percent >= t && !sent.has(t));
}
/** State after alerting `t` (pure mirror of the SQL repme_claim_budget_alert). */
export function markAlert(state: AlertState | null | undefined, month: string, t: number): AlertState {
  const sent = state?.month === month ? [...(state.sent ?? [])] : [];
  return { month, sent: sent.includes(t) ? sent : [...sent, t] };
}

// ---------------------------------------------------------------- ranges / cursor

export const RANGE_KEYS: RangeKey[] = ['today', '7d', '30d', 'month'];

export function parseRange(v: string | null | undefined, now: Date = new Date(), fallback: RangeKey = 'month'): { key: RangeKey; from: Date; to: Date } {
  const key = (RANGE_KEYS as string[]).includes(String(v)) ? (v as RangeKey) : fallback;
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const from = key === 'today' ? dayStart : key === '7d' ? new Date(now.getTime() - 7 * 86400_000)
    : key === '30d' ? new Date(now.getTime() - 30 * 86400_000) : monthStartUtc(now);
  return { key, from, to: now };
}

/** Accepts 'YYYY-MM-DD' (UTC day start) or a full ISO timestamp. Returns null when invalid. */
export function parseDate(v: string | null | undefined): Date | null {
  if (!v) return null;
  const s = v.trim();
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(s)) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T00:00:00Z' : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Explicit window [from, to). A date-only `to` is inclusive (moved to the next UTC day start).
 * `required` makes `from` mandatory; otherwise it defaults to `defaultDays` before `to`.
 */
export function parseWindow(fromS: string | null, toS: string | null, opts: { maxDays: number; required?: boolean; defaultDays?: number; now?: Date }):
  { ok: true; from: Date; to: Date } | { ok: false; error: string } {
  const now = opts.now ?? new Date();
  let to = toS ? parseDate(toS) : now;
  if (!to) return { ok: false, error: 'invalid to' };
  if (toS && /^\d{4}-\d{2}-\d{2}$/.test(toS.trim())) to = new Date(to.getTime() + 86400_000);
  if (!fromS && opts.required) return { ok: false, error: 'from and to are required' };
  if (toS == null && opts.required) return { ok: false, error: 'from and to are required' };
  const from = fromS ? parseDate(fromS) : new Date(to.getTime() - (opts.defaultDays ?? 30) * 86400_000);
  if (!from) return { ok: false, error: 'invalid from' };
  if (from >= to) return { ok: false, error: 'from must be before to' };
  if (to.getTime() - from.getTime() > opts.maxDays * 86400_000) return { ok: false, error: `window longer than ${opts.maxDays} days` };
  return { ok: true, from, to };
}

/** Keyset cursor over (created_at desc, id desc). created_at is kept verbatim (microseconds) so equality works. */
export function encodeCursor(createdAt: string, id: number): string {
  return Buffer.from(`${createdAt}|${id}`).toString('base64url');
}
const TS = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/;
export function decodeCursor(c: string | null | undefined): { created_at: string; id: number } | null {
  if (!c || c.length > 120 || !/^[A-Za-z0-9_-]+$/.test(c)) return null;
  const [ts, idS, extra] = Buffer.from(c, 'base64url').toString('utf8').split('|');
  if (extra !== undefined || !ts || !TS.test(ts) || !/^\d{1,18}$/.test(idS ?? '')) return null;
  return { created_at: ts, id: Number(idS) };
}

export function parseLimit(v: string | null | undefined, def = 50, max = 100): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : def;
}

/** Free-text search term for ilike: strips wildcard/filter metacharacters, max 100 chars. */
export function cleanQuery(q: string | null | undefined): string | null {
  const s = String(q ?? '').replace(/[%_\\*(),"'`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  return s || null;
}

// ---------------------------------------------------------------- CSV

/** One CSV cell: quoted when needed; values starting with = + - @ (or tab/CR) get a leading ' so spreadsheets do not run them as formulas. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const lines = [columns.map(csvCell).join(',')];
  for (const r of rows) lines.push(columns.map(c => csvCell(r[c])).join(','));
  return lines.join('\r\n') + '\r\n';
}

/** Fills missing days with zeros, inclusive of both ends (UTC). */
export function daysBetween(from: Date, to: Date): string[] {
  const out: string[] = [];
  let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  while (d < to && out.length < 400) { out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 86400_000); }
  return out;
}

export const num = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };

// ---------------------------------------------------------------- API error → log level

/** 4xx codes worth logging; everything >= 500 is logged as error unless listed here with a softer level. */
const API_LOG_RULES: Record<string, { level: 'warn' | 'error'; source: 'api' | 'security' | 'gmail' | 'db' }> = {
  QUOTA_EXCEEDED: { level: 'warn', source: 'api' },
  QUOTA_EXCEEDED_MONTH: { level: 'warn', source: 'api' },
  RUNS_DISABLED: { level: 'warn', source: 'api' },
  BUDGET_EXCEEDED: { level: 'warn', source: 'api' },
  NOT_ENTITLED: { level: 'warn', source: 'security' },
  TOO_MANY_ATTEMPTS: { level: 'warn', source: 'security' },
  INVALID_INVITE: { level: 'warn', source: 'security' },
  FORBIDDEN: { level: 'warn', source: 'security' },
  GOOGLE_REAUTH: { level: 'warn', source: 'gmail' },
  SEND_FAILED: { level: 'error', source: 'gmail' },
  DB_ERROR: { level: 'error', source: 'db' },
};
/** How handle() logs an ApiError; null = not logged (ordinary validation / not found / conflict). */
export function apiErrorLog(status: number, code: string): { level: 'warn' | 'error'; source: 'api' | 'security' | 'gmail' | 'db' } | null {
  if (API_LOG_RULES[code]) return API_LOG_RULES[code];
  return status >= 500 ? { level: 'error', source: 'api' } : null;
}

// ---------------------------------------------------------------- logs query

export const LOG_LEVELS = ['info', 'warn', 'error'] as const;
export const LOG_SOURCES = ['api', 'run', 'auth', 'gmail', 'db', 'security', 'admin'] as const;
export interface LogsQuery {
  levels: string[]; sources: string[]; code: string | null; user: string | null; from: Date | null; to: Date | null;
  q: string | null; cursor: { created_at: string; id: number } | null; limit: number;
}
/** Validates /api/admin/logs params. level and source accept comma lists. Returns an error string for invalid input. */
export function parseLogsQuery(sp: URLSearchParams): { ok: true; value: LogsQuery } | { ok: false; error: string } {
  const list = (k: string, allowed: readonly string[]) => {
    const v = sp.get(k); if (!v) return { ok: true as const, vals: [] as string[] };
    const vals = [...new Set(v.split(',').map(x => x.trim()).filter(Boolean))];
    return vals.every(x => allowed.includes(x)) ? { ok: true as const, vals } : { ok: false as const, vals };
  };
  const lv = list('level', LOG_LEVELS); if (!lv.ok) return { ok: false, error: 'invalid level' };
  const so = list('source', LOG_SOURCES); if (!so.ok) return { ok: false, error: 'invalid source' };
  const code = sp.get('code'); if (code && !/^[A-Za-z0-9_.:-]{1,60}$/.test(code)) return { ok: false, error: 'invalid code' };
  const user = sp.get('user'); if (user && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user)) return { ok: false, error: 'invalid user' };
  const fromS = sp.get('from'), toS = sp.get('to');
  const from = fromS ? parseDate(fromS) : null; if (fromS && !from) return { ok: false, error: 'invalid from' };
  let to = toS ? parseDate(toS) : null; if (toS && !to) return { ok: false, error: 'invalid to' };
  if (to && toS && /^\d{4}-\d{2}-\d{2}$/.test(toS.trim())) to = new Date(to.getTime() + 86400_000);
  const c = sp.get('cursor'); const cursor = c ? decodeCursor(c) : null; if (c && !cursor) return { ok: false, error: 'invalid cursor' };
  return { ok: true, value: { levels: lv.vals, sources: so.vals, code: code || null, user: user || null, from, to, q: cleanQuery(sp.get('q')), cursor, limit: parseLimit(sp.get('limit')) } };
}
