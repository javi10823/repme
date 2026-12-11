// Development mode WITHOUT OpenAI (docs/PLAN-COSTOS.md P0): callAI answers with recorded, fictional responses
// (scripts/fixtures/ai-responses.ts) instead of calling the API. Never a simulated live success:
// - on only with REPME_DEV_FIXTURES=1 AND outside production; set in production it throws (next.config.mjs also refuses to start);
// - every row it produces is marked: repme_runs (profile_snapshot / strategy_snapshot dev_fixture: true), repme_opportunities
//   (source_mode 'fixture', people with obviously fictional names and *.example sites) and repme_usage_log (context dev_fixture: true,
//   zero tokens, zero web calls, cost 0).

export const DEV_FIXTURES_VAR = 'REPME_DEV_FIXTURES';

type Env = Record<string, string | undefined>;

export const isProductionEnv = (env: Env): boolean => env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';

/**
 * true only when REPME_DEV_FIXTURES=1 and not production. Any non-empty value other than "0" in production throws with a clear message
 * (a misconfigured deployment must fail loudly, never fall back to fake answers nor silently to paid ones).
 */
export function devFixturesEnabled(env: Env = process.env): boolean {
  const v = (env[DEV_FIXTURES_VAR] ?? '').trim();
  if (!v || v === '0') return false;
  if (isProductionEnv(env)) {
    throw new Error(`${DEV_FIXTURES_VAR} is a development-only mode (recorded AI responses, no OpenAI) and is refused in production `
      + `(NODE_ENV=${env.NODE_ENV ?? ''}, VERCEL_ENV=${env.VERCEL_ENV ?? ''}). Remove the variable from this environment.`);
  }
  return v === '1';
}

let cached: boolean | null = null;
/** Process-wide value, read once (throws at first use in production when the variable is set). */
export function isDevFixtures(): boolean {
  if (cached === null) cached = devFixturesEnabled();
  return cached;
}
