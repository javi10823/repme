// Pure decisions about how much each search pass may spend (docs/PLAN-COSTOS.md P1, P2, P3). No I/O: unit-tested in scripts/test-run-plan.ts.

export type Ring = 1 | 2 | 3;

/**
 * P1: web_search calls allowed per pass (was a fixed 5). Each call costs ~0.01 USD plus the page text it pulls into the context.
 * The extra "one more search for the contact page" is gone from the prompt: the page reader (page-reader.ts) reads that page for free.
 */
// ring2 and ring3 went 3 -> 2 on 2026-12-12 (docs/MOTOR-LOG.md): ring1 carries the closest people and enrich finds the contact channel, so they keep their cap.
export const WEB_CALLS = { ring1: 4, ring2: 2, ring3: 2, enrich: 3 } as const;

export function maxWebCallsFor(ring: Ring, enrich: boolean): number {
  if (enrich) return WEB_CALLS.enrich;
  return ring === 1 ? WEB_CALLS.ring1 : ring === 2 ? WEB_CALLS.ring2 : WEB_CALLS.ring3;
}

/**
 * P2: `search_context_size: 'low'` only for wave 1 (ring 1 and ring 2 discovery passes), which run on every search and are most of the cost.
 * Wave 2 (ring 3, contact enrichment) and the investigation of profiles the user provided keep the default context: they run only when
 * wave 1 found no direct channel, or the user asked for those exact people, so they get the fullest page text.
 * Verification does not change: emails and numbers must still appear literally in the research text (contact-points.ts).
 */
export function searchContextFor(ring: Ring, enrich: boolean, provided: boolean): 'low' | null {
  return !enrich && !provided && (ring === 1 || ring === 2) ? 'low' : null;
}

export function webSearchTool(ring: Ring, enrich: boolean, provided: boolean): { type: 'web_search'; search_context_size?: 'low' } {
  const ctx = searchContextFor(ring, enrich, provided);
  return ctx ? { type: 'web_search', search_context_size: ctx } : { type: 'web_search' };
}

/** What the wave-2 enrichment needs to know about a person already found. */
export type EnrichView = {
  decision: 'selected' | 'reserve' | 'rejected' | 'pending_contact';
  /** Has a published email or WhatsApp already. */
  direct: boolean;
  /** The page reader fetched at least one of this person's pages successfully (it already looked where the enrichment would search). */
  pagesOk: boolean;
  identityPassed: boolean;
  profileUrl: string | null;
};

/**
 * P3: profile URLs for the `ring1+enrich` pass. Close matches without a direct channel and with a verified identity, EXCEPT those whose
 * pages the reader already read successfully: the enrichment would search the web for the same pages. Empty list → the pass is not launched.
 */
export function enrichUrls(items: EnrichView[], max = 3): string[] {
  return items
    .filter(x => (x.decision === 'pending_contact' || (x.decision !== 'rejected' && !x.direct)) && x.identityPassed && !x.pagesOk && !!x.profileUrl)
    .map(x => x.profileUrl as string)
    .filter((u, i, a) => a.indexOf(u) === i)
    .slice(0, max);
}

/**
 * Wave 2 (nobody recommendable has a trusted email/WhatsApp): the connectors circle (ring 3) is only worth its cost when the search is short of
 * recommended people: `rank` never selects a ring-3 connector, so with enough selected people that pass only adds cost (≈0.045 USD).
 * The enrichment pass (pages and contact of people already found) is independent of this.
 */
export function wave2Plan(a: { nSel: number; batch: number }): { ring3: boolean } {
  return { ring3: a.nSel < Math.min(Math.max(1, a.batch), 2) };
}

/**
 * Rows to keep after the per-search cap: the first `keepN` as they are; beyond that, people who were recommended/reserved/pending become
 * rejected with code `trimmed` (no draft), so they enter the "already evaluated" exclusion instead of being paid for again.
 * Rejected people keep their own reason (an identity-gate rejection stays one: it is not excluded).
 */
export function trimForPersist<T extends { decision: string; reason_code?: string | null; reason_params?: Record<string, unknown> | null; reason?: string }>(sorted: T[], keepN: number): T[] {
  return sorted.map((x, i) => (i < keepN || x.decision === 'rejected' ? x : { ...x, decision: 'rejected', reason_code: 'trimmed', reason_params: { from: x.decision }, reason: 'Evaluated but over the per-search limit' }));
}
