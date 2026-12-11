import 'server-only';
import type OpenAI from 'openai';
import { admin } from './supabase-server';
import { openai } from './ai';
import { track } from './log';
import { classifyError, costUsd, extractUsage, num, priceFor, safeCode, type Price } from './obs-pure';
import type { CallStatus, UsageKind } from '@/types/admin';
import { isDevFixtures } from './dev-fixtures';
import { fixtureResponses } from '../../scripts/fixtures/ai-responses';

/**
 * Single entry point for OpenAI calls. Every call (ok or failed) writes one repme_usage_log row with tokens,
 * web_search_call count, duration, status and USD cost. scripts/test-observability.ts fails if `openai().responses`
 * is used anywhere but src/lib/ai.ts and this file.
 */
export type AIMeta = { kind: UsageKind; userId: string | null; runId?: string | null; label?: string | null };
export type AIResponse = OpenAI.Responses.Response & { output_parsed?: unknown };
export type CallOpts = { signal?: AbortSignal; parse?: boolean };

export interface UsageRow {
  user_id: string | null; run_id: string | null; kind: UsageKind; pass_label: string | null; model: string;
  input_tokens: number; cached_tokens: number; output_tokens: number; reasoning_tokens: number; web_search_calls: number | null;
  duration_ms: number; status: CallStatus; error_code: string | null; cost_usd: number | null; context: Record<string, unknown> | null;
}

type ResponsesLike = {
  create(body: any, opts?: any): Promise<any>;
  parse(body: any, opts?: any): Promise<any>;
};
export interface UsageDeps {
  responses: (meta: AIMeta) => ResponsesLike;
  /** Development mode without OpenAI (src/lib/dev-fixtures.ts): rows are marked dev_fixture, with zero tokens, zero web calls and cost 0. */
  fixture?: boolean;
  insert: (row: UsageRow) => Promise<void>;
  prices: () => Promise<Price[]>;
  now?: () => number;
}

export function makeCallAI(deps: UsageDeps) {
  const now = deps.now ?? Date.now;
  return async function callAI(meta: AIMeta, params: Record<string, unknown>, opts: CallOpts = {}): Promise<AIResponse> {
    const t0 = now();
    const model = String(params.model ?? 'unknown');
    const record = (resp: unknown, status: CallStatus, error_code: string | null) => {
      // Never let accounting break the call: price lookup and insert run detached and are tracked for flushObs().
      track((async () => {
        // A recorded answer is never counted as spend: zero usage and cost 0, whatever the fixture contains.
        const u = deps.fixture ? { input_tokens: 0, cached_tokens: 0, output_tokens: 0, reasoning_tokens: 0, web_search_calls: 0 } : extractUsage(resp);
        let cost: number | null = 0;
        if (!deps.fixture) { try { cost = costUsd(u, priceFor(model, await deps.prices(), new Date(t0))); } catch { cost = null; } }
        await deps.insert({
          user_id: meta.userId ?? null, run_id: meta.runId ?? null, kind: meta.kind, pass_label: meta.label?.slice(0, 60) ?? null, model,
          ...u, duration_ms: Math.max(0, Math.round(now() - t0)), status, error_code, cost_usd: cost, context: deps.fixture ? { dev_fixture: true } : null,
        });
      })());
    };
    let resp: AIResponse;
    try {
      const r = deps.responses(meta);
      resp = (opts.parse ? await r.parse(params, { signal: opts.signal }) : await r.create(params, { signal: opts.signal })) as AIResponse;
    } catch (e) {
      const c = classifyError(e);
      record(null, c.status, c.error_code);
      throw e;
    }
    const incomplete = resp?.status === 'incomplete';
    record(resp, incomplete ? 'incomplete' : 'ok', incomplete ? safeCode((resp as any).incomplete_details?.reason, 'incomplete') : null);
    return resp;
  };
}

// ---------------------------------------------------------------- default wiring (Supabase + real client)

let priceCache: { at: number; rows: Price[] } | null = null;
export async function loadPrices(force = false): Promise<Price[]> {
  if (!force && priceCache && Date.now() - priceCache.at < 60_000) return priceCache.rows;
  const { data, error } = await admin().from('repme_pricing').select('model,effective_from,in_per_1m,cached_per_1m,out_per_1m,web_search_per_1k,confirmed');
  if (error) return priceCache?.rows ?? [];
  const rows = (data ?? []).map(r => ({ model: String(r.model), effective_from: String(r.effective_from), in_per_1m: num(r.in_per_1m), cached_per_1m: num(r.cached_per_1m),
    out_per_1m: num(r.out_per_1m), web_search_per_1k: num(r.web_search_per_1k), confirmed: !!r.confirmed }));
  priceCache = { at: Date.now(), rows };
  return rows;
}
export const clearPriceCache = () => { priceCache = null; };

// REPME_DEV_FIXTURES=1 (development only; throws here, at module load, if set in production): recorded answers, no OpenAI call.
const DEV_FIXTURES = isDevFixtures();
export const callAI = makeCallAI({
  responses: DEV_FIXTURES ? meta => fixtureResponses(meta) : () => openai().responses,
  fixture: DEV_FIXTURES,
  prices: () => loadPrices(),
  insert: async row => {
    const { error } = await admin().from('repme_usage_log').insert(row);
    if (error) throw Object.assign(new Error('insert'), { name: `usage_insert_failed_${safeCode(error.code, 'db')}` });
  },
});
