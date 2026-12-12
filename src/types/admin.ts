/**
 * Contract between the owner-only admin API (src/app/api/admin/**) and the admin UI.
 * Every endpoint requires a signed-in owner: others get 403 { code: 'FORBIDDEN' }.
 * Money is USD (number, up to 6 decimals). Dates are ISO strings in UTC; `day` is 'YYYY-MM-DD' (UTC).
 * Errors keep the app-wide shape { code, message } with the HTTP status.
 */

/** Predefined windows. 'today' and 'month' start at 00:00 UTC of the current day / first day of the month. */
export type RangeKey = 'today' | '7d' | '30d' | 'month';

export type LogLevel = 'info' | 'warn' | 'error';
export type LogSource = 'api' | 'run' | 'auth' | 'gmail' | 'db' | 'security' | 'admin';
export type UsageKind = 'research' | 'evaluation' | 'cv_import' | 'adapt' | 'other';
export type CallStatus = 'ok' | 'error' | 'timeout' | 'incomplete';

/**
 * Warnings the UI should show as banners:
 * - prices_unconfirmed: the price row in force was not confirmed by the owner (costs are estimates).
 * - includes_estimates: the window contains backfilled rows (runs before 009) whose cost was estimated from tokens only.
 * - missing_prices: some calls have no price for their model (cost counted as 0).
 */
export type SummaryWarning = 'prices_unconfirmed' | 'includes_estimates' | 'missing_prices';

/** Highest monthly budget threshold already crossed. */
export type BudgetAlert = 'none' | '50' | '80' | '100';

export interface BudgetView {
  /** 'YYYY-MM' (UTC). */
  month: string;
  /** Spend of the current UTC month, all users INCLUDING the owner. */
  spend_usd: number;
  /** repme_settings.monthly_budget_usd (default 50). */
  budget_usd: number;
  /** spend / budget * 100, rounded to 1 decimal. Can exceed 100. */
  percent: number;
  alert: BudgetAlert;
  /** Safety margin = average cost of one search (0.25 when there is no data yet). */
  margin_usd: number;
  /** True when a new non-owner search would be refused with BUDGET_EXCEEDED. The owner is never blocked. */
  blocked: boolean;
}

/** GET /api/admin/usage/summary?range=today|7d|30d|month (default 'month'). */
export interface SummaryView {
  range: RangeKey;
  from: string;
  to: string;
  tokens: { input: number; cached: number; output: number; reasoning: number };
  /** Total cost in the window (includes estimated rows). */
  usd: number;
  /** Part of `usd` that comes from backfilled estimates. */
  usd_estimated: number;
  /** OpenAI calls (one search = 2 or more calls). */
  ai_calls: number;
  ai_errors: number;
  /** ai_errors / ai_calls, 0..1. */
  ai_error_rate: number;
  web_search_calls: number;
  /** Searches started in the window (repme_runs). */
  searches: number;
  searches_failed: number;
  searches_partial: number;
  /** (failed) / searches, 0..1. */
  search_failure_rate: number;
  cv_imports: number;
  /** Cost of calls tied to a search / distinct searches with usage. Null without data. */
  avg_cost_per_search: number | null;
  budget: BudgetView;
  warnings: SummaryWarning[];
}

/** GET /api/admin/usage/daily?from=YYYY-MM-DD&to=YYYY-MM-DD (default last 30 days, max 366). Days without usage are filled with zeros. */
export interface DailyPoint {
  day: string;
  usd: number;
  usd_estimated: number;
  ai_calls: number;
  errors: number;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  web_search_calls: number;
  /** Distinct searches with usage that day. */
  searches: number;
}
export interface DailyView { from: string; to: string; points: DailyPoint[] }

export interface QuotaLeft { day_used: number; day_limit: number; month_used: number; month_limit: number }

/** One row of GET /api/admin/usage/users?range=… . Sorted by usd desc. */
export interface UserUsageRow {
  /** Null = calls whose user was deleted. */
  user_id: string | null;
  /** Account email. Owner-only data: never log or export it elsewhere. Null if the user no longer exists. */
  email: string | null;
  plan: 'owner' | 'beta' | 'waitlist' | 'deleted';
  searches: number;
  cv_imports: number;
  ai_calls: number;
  errors: number;
  tokens: { input: number; cached: number; output: number };
  web_search_calls: number;
  usd: number;
  /** usd / total usd of the window * 100. */
  share_pct: number;
  /** repme_access.monthly_usd_cap (null = no cap). */
  monthly_usd_cap: number | null;
  /** Current-month quota (searches and CV imports). Null for the owner (no quota) and deleted users. */
  quota: { run: QuotaLeft; cv: QuotaLeft } | null;
}
export interface UsersView { range: RangeKey; from: string; to: string; total_usd: number; users: UserUsageRow[] }

/** One OpenAI call (repme_usage_log). `context` never has personal data. */
export interface UsageCallRow {
  id: number;
  created_at: string;
  user_id: string | null;
  run_id: string | null;
  kind: UsageKind;
  pass_label: string | null;
  model: string;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  web_search_calls: number | null;
  duration_ms: number;
  status: CallStatus;
  error_code: string | null;
  cost_usd: number | null;
  /** True for backfilled rows (cost estimated from tokens only). */
  estimated: boolean;
}

export interface RunCostRow {
  id: string;
  status: 'running' | 'completed' | 'partial' | 'failed';
  error_code: string | null;
  started_at: string;
  finished_at: string | null;
  usd: number;
  ai_calls: number;
  web_search_calls: number;
}

/** GET /api/admin/usage/users/[id]?range=… */
export interface UserDetailView {
  range: RangeKey;
  from: string;
  to: string;
  user: UserUsageRow;
  /** Current-month spend of this user (for the per-user cap). */
  month_spend_usd: number;
  /** Sending ceiling of this user: what the Admin set, what applies now and why (rampa por salud). */
  send: { cap_admin: number | null; limit: number; ceiling: number; reason: 'base' | 'ramp' | 'admin_low' | 'frozen' | 'bounces'; sent30: number; bounced30: number } | null;
  daily: DailyPoint[];
  /** Latest 20 searches in the window. */
  recent_runs: RunCostRow[];
  /** Latest 50 calls in the window. */
  recent_calls: UsageCallRow[];
}

/** One row of repme_logs. `context` is sanitized (allow-listed keys, redacted values). */
export interface LogRow {
  id: number;
  created_at: string;
  level: LogLevel;
  source: LogSource;
  route: string | null;
  user_id: string | null;
  run_id: string | null;
  code: string;
  message: string;
  context: Record<string, unknown> | null;
  request_id: string | null;
}

/**
 * GET /api/admin/logs?level&source&code&user&from&to&q&cursor&limit
 * Newest first. limit 1..100 (default 50). Pass `next_cursor` back as `cursor` for the next page (null = no more).
 */
export interface LogsPage { items: LogRow[]; next_cursor: string | null }

export interface LogSummaryRow { code: string; level: LogLevel; source: LogSource; count: number; last_at: string }
/** GET /api/admin/logs/summary: warn/error grouped by code. */
export interface LogsSummaryView { last_24h: LogSummaryRow[]; last_7d: LogSummaryRow[] }

/**
 * GET /api/admin/export?type=logs|usage&format=csv|json&from&to
 * from/to required, window <= 90 days, max 10 000 rows (newest first). Returns a file download
 * (CSV with formula-injection escaping, or JSON { type, from, to, truncated, rows }). Every export is audited in repme_logs.
 */
export type ExportType = 'logs' | 'usage';
export type ExportFormat = 'csv' | 'json';

export interface PricingRow {
  model: string;
  effective_from: string;
  in_per_1m: number;
  cached_per_1m: number;
  out_per_1m: number;
  web_search_per_1k: number;
  source_url: string | null;
  confirmed: boolean;
}

/** GET /api/admin/settings */
export interface AdminSettings {
  /** repme_settings.runs_enabled (kill-switch for non-owners). */
  runs_enabled: boolean;
  /** True when RUNS_ENABLED=false in the server env: searches stay paused whatever runs_enabled says. */
  runs_disabled_by_env: boolean;
  /** 1..1000 */
  monthly_budget_usd: number;
  /** Price in force per model. */
  pricing: PricingRow[];
  /** Latest 20 price rows (all models), newest first. */
  pricing_history: PricingRow[];
  budget: BudgetView;
}

/** POST /api/admin/settings body. At least one field. Responds with the updated AdminSettings. */
export interface SettingsUpdate { runs_enabled?: boolean; monthly_budget_usd?: number }

/** POST /api/admin/pricing body: inserts a new row effective now, confirmed=true. Responds with the updated AdminSettings. */
export interface PricingInput {
  model: string;
  in_per_1m: number;
  cached_per_1m: number;
  out_per_1m: number;
  web_search_per_1k: number;
  source_url?: string | null;
}

/** GET/POST /api/admin/sources (owner only). */
export interface AdminSourcesView {
  global_mode: 'off' | 'shadow' | 'on';
  sources: {
    id: string; paid: boolean; env: string | null; has_key: boolean; status: 'active' | 'shadow' | 'off' | 'planned' | 'needs_key';
    owner_mode: 'off' | 'shadow' | 'testing' | 'on'; monthly_cap_usd: number | null; unit_usd: number | null;
    month: { runs: number; requests: number; leads: number; kept: number; viable: number; selected: number; cost_usd: number };
    errors_7d: number; runs_7d: number;
  }[];
}
export interface SourceUpdate { source_id: string; mode?: 'off' | 'shadow' | 'testing' | 'on'; monthly_cap_usd?: number | null }
