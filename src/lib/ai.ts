import 'server-only';
import OpenAI from 'openai';
import { z } from 'zod';
import { env } from './env.server';
import { CONTACT_KINDS } from './contact-points';

export const AI = {
  model: 'gpt-5.4-mini-2026-03-17',
  researchTimeoutMs: 50_000, decisionTimeoutMs: 30_000, runDeadlineMs: 90_000,
  // web_search calls per pass: per ring, see maxWebCallsFor in run-plan.ts (docs/PLAN-COSTOS.md P1).
  maxResearchCandidates: 3, maxSelected: 2,
  researchMaxTokens: 2400, decisionMaxTokens: 3800,
  // Engine B (one wide pass, up to 8 people, drafts written afterwards only for the selected ones).
  wideCandidates: 8, wideResearchMaxTokens: 3800, wideDecisionMaxTokens: 9000, wideWebCalls: 5,
} as const;

let _c: OpenAI | null = null;
export function openai(): OpenAI {
  if (!_c) _c = new OpenAI({ apiKey: env.openaiKey, maxRetries: 0 });
  return _c;
}

const dimension = z.object({ value: z.number().int().min(0).max(100), reason: z.string() });
export const strategyKeys = ['shared_topic', 'complementary_expertise', 'project_collaboration', 'public_event', 'business_signal'] as const;
export const BatchSchema = z.object({
  candidates: z.array(z.object({
    full_name: z.string(), role: z.string().nullable(), organization: z.string().nullable(),
    profile_source_id: z.string().nullable(), city_supported: z.boolean(), place: z.string().nullable(),
    contact_channels: z.array(z.object({
      kind: z.enum(CONTACT_KINDS), value: z.string(), url: z.string().nullable(), source_id: z.string(), attribution: z.string(),
      confidence: z.enum(['high', 'medium', 'low']),
    })),
    /** Only a hint: the server recomputes it from the validated channels (src/lib/contact-points.ts). */
    recommended_channel: z.enum(CONTACT_KINDS).nullable(),
    evidence: z.array(z.object({
      id: z.string(), source_id: z.string(), claim: z.string(), date: z.string().nullable(), relevance: z.string(),
      kind: z.enum(['identity', 'location', 'professional_hook', 'business_signal']),
    })),
    eligible: z.boolean(), rejection_reason: z.string().nullable(),
    dimensions: z.object({ goal: dimension, mutual: dimension, evidence: dimension, timing: dimension, feasibility: dimension }),
    strategy: z.object({
      key: z.enum(strategyKeys), why_this_person: z.string(), value_we_offer: z.string(),
      value_for_user: z.string(), opening_angle: z.string(), uncertainty: z.string(),
      desired_outcome: z.string(), next_action: z.string(), source_ids: z.array(z.string()),
      opening_evidence_id: z.string().nullable(), profile_basis: z.string().nullable(), channel_reason: z.string().nullable(),
    }),
    subject: z.string().nullable(), greeting: z.string().nullable(), paragraphs: z.array(z.string()),
  })),
  summary: z.string(),
});
export type Batch = z.infer<typeof BatchSchema>;
type RawCand = Batch['candidates'][number];
/** A candidate with its draft joined into one `body` (greeting + paragraphs, blank line between). The model never writes the closing or signature. */
export type Cand = RawCand & { body: string | null };
export const withBody = (c: RawCand): Cand => {
  const parts = [c.greeting?.trim(), ...c.paragraphs.slice(0, 3).map(p => p.trim())].filter((x): x is string => !!x);
  return { ...c, body: parts.length ? parts.join('\n\n') : null };
};
