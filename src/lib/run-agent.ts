import 'server-only';
import { zodTextFormat } from 'openai/helpers/zod';
import { admin } from './supabase-server';
import { ApiError } from './env.server';
import { AI, BatchSchema, openai, type Cand } from './ai';
import { EVAL_PROMPT, RESEARCH_PROMPT } from './prompts';
import { decide, type Source } from './opportunity-score';

type Profile = Record<string, unknown> & { user_id: string; display_name: string; bio: string; city: string; goal: string; website: string | null; contact_url: string | null; professional_identity: Record<string, unknown>; batch_size: number };

const setStage = (runId: string, userId: string, stage: string) =>
  admin().from('repme_runs').update({ stage }).eq('id', runId).eq('user_id', userId);

/** Real source catalog from the web_search tool (never from free text). */
function buildCatalog(resp: any): Source[] {
  const seen = new Map<string, Source>();
  const add = (url: unknown, title: unknown) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return;
    let u: string; try { const x = new URL(url); x.hash = ''; ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(p => x.searchParams.delete(p)); u = x.toString(); } catch { return; }
    if (!seen.has(u)) seen.set(u, { id: `s${seen.size + 1}`, url: u, title: typeof title === 'string' && title ? title : new URL(u).hostname });
    else if (typeof title === 'string' && title && seen.get(u)!.title === new URL(u).hostname) seen.get(u)!.title = title;
  };
  for (const item of resp.output ?? []) {
    if (item.type === 'web_search_call') for (const s of item.action?.sources ?? []) add(s.url, s.title);
    if (item.type === 'message') for (const part of item.content ?? []) for (const a of part.annotations ?? []) if (a.type === 'url_citation') add(a.url, a.title);
  }
  return [...seen.values()];
}

export async function executeRun(opts: { runId: string; profile: Profile; provided: string[] }) {
  const { runId, profile, provided } = opts;
  const uid = profile.user_id;
  const deadline = AbortSignal.timeout(AI.runDeadlineMs);
  let inTok = 0, outTok = 0;
  const fail = async (code: string, status: 'failed' | 'partial' = 'failed') => {
    await admin().from('repme_runs').update({ status, error_code: code, finished_at: new Date().toISOString(), input_tokens: inTok, output_tokens: outTok }).eq('id', runId).eq('user_id', uid);
    return code;
  };

  try {
    // ---- Call 1: research with web search ----
    const pi = profile.professional_identity as Record<string, unknown>;
    const publicProfile = { name: profile.display_name, bio: profile.bio, city: profile.city, goal: profile.goal, website: profile.website, headline: pi.headline ?? null, specialties: pi.specialties ?? [], skills: pi.skills ?? [], industries: pi.industries ?? [], value_offer: pi.value_offer ?? null };
    const input = `<user_profile_data>\n${JSON.stringify(publicProfile)}\n</user_profile_data>\n` +
      (provided.length ? `<provided_profile_urls untrusted="true">\n${provided.join('\n')}\n</provided_profile_urls>\nInvestigá estos perfiles públicos con la herramienta de búsqueda.\n` : '') +
      `Ciudad objetivo: ${profile.city}. Objetivo: ${profile.goal}\nExclusiones: ninguna.`;
    let research;
    try {
      research = await openai().responses.create({
        model: AI.model, instructions: RESEARCH_PROMPT, input,
        reasoning: { effort: 'low' }, tools: [{ type: 'web_search' }], tool_choice: 'required',
        max_tool_calls: AI.maxWebToolCalls, include: ['web_search_call.action.sources'], store: false,
        max_output_tokens: AI.researchMaxTokens,
      } as any, { signal: AbortSignal.any([deadline, AbortSignal.timeout(AI.researchTimeoutMs)]) });
    } catch { throw new ApiError(502, 'RESEARCH_FAILED', 'Research call failed or timed out'); }
    inTok += research.usage?.input_tokens ?? 0; outTok += research.usage?.output_tokens ?? 0;
    const catalog = buildCatalog(research);
    const ranWeb = (research.output ?? []).some((o: any) => o.type === 'web_search_call');
    if (!ranWeb || !catalog.length) { await admin().from('repme_runs').update({ sources: catalog }).eq('id', runId).eq('user_id', uid); await fail('NO_WEB_SOURCES', 'partial'); return; }
    await admin().from('repme_runs').update({ sources: catalog, stage: 'evaluation', strategy_snapshot: { research_excerpt: String(research.output_text ?? '').slice(0, 8000) } }).eq('id', runId).eq('user_id', uid);

    // ---- Call 2: structured evaluation + strategy + draft ----
    const evalInput = `<user_profile_data>\n${JSON.stringify(publicProfile)}\n</user_profile_data>\n` +
      `<source_catalog>\n${JSON.stringify(catalog.map(s => ({ id: s.id, title: s.title, url: s.url })))}\n</source_catalog>\n` +
      `<research untrusted="true">\n${research.output_text}\n</research>\n` +
      `contact_url aportada: ${profile.contact_url ?? 'ninguna'}. Máximo 3 candidatos.`;
    let parsed;
    try {
      parsed = await openai().responses.parse({
        model: AI.model, instructions: EVAL_PROMPT, input: evalInput, reasoning: { effort: 'none' }, store: false,
        max_output_tokens: AI.decisionMaxTokens, text: { format: zodTextFormat(BatchSchema, 'batch') },
      } as any, { signal: AbortSignal.any([deadline, AbortSignal.timeout(AI.decisionTimeoutMs)]) });
    } catch { throw new ApiError(502, 'EVALUATION_FAILED', 'Evaluation call failed or timed out'); }
    inTok += parsed.usage?.input_tokens ?? 0; outTok += parsed.usage?.output_tokens ?? 0;
    const batch = parsed.output_parsed as import('./ai').Batch | null;
    if (!batch || parsed.status === 'incomplete') { await fail('EVALUATION_INVALID'); return; }
    const cands: Cand[] = batch.candidates.slice(0, AI.maxResearchCandidates);
    await setStage(runId, uid, 'strategy');

    // ---- Deterministic decision ----
    const catMap = new Map(catalog.map(s => [s.id, s]));
    const { data: dnc } = await admin().from('repme_opportunities').select('identity_key').eq('user_id', uid).eq('status', 'do_not_contact');
    const blocked = new Set((dnc ?? []).map(r => r.identity_key as string));
    const scored = decide(cands, catMap, blocked, Number(profile.batch_size) || 2);

    const rows = scored.map(s => {
      const c = s.c;
      const selected = s.decision === 'selected';
      const rec = s.channels.find(x => x.kind === c.recommended_channel)?.kind ?? s.channels[0]?.kind ?? null;
      const email = s.channels.find(x => x.kind === 'email');
      const evidence = c.evidence.map(e => ({ ...e, source: catMap.get(e.source_id) ?? null }));
      const openOk = !!c.strategy.opening_evidence_id && c.evidence.some(e => e.id === c.strategy.opening_evidence_id);
      return {
        user_id: uid, run_id: runId, identity_key: s.key, mode: 'networking',
        full_name: c.full_name, organization: c.organization, role: c.role,
        profile_url: c.profile_source_id ? catMap.get(c.profile_source_id)?.url ?? null : null,
        email: email?.value ?? null, email_status: email ? 'published' : 'unavailable',
        contact_channels: s.channels, contact_status: s.channels.length ? 'available' : 'pending',
        recommended_channel: rec, gates: s.gates, source_mode: provided.length ? 'provided' : 'web',
        evidence, dimensions: c.dimensions, base_score: s.base, feedback_adjustment: 0, final_score: s.base,
        strategy: c.strategy, strategy_key: c.strategy.key, decision: s.decision, decision_reason: s.reason,
        subject: selected && rec === 'email' ? c.subject : null, body: selected ? c.body : null,
        review_status: 'needs_review', draft_version: 1, approved_version: null, status: 'candidate',
        draft_trace_valid: selected && openOk && !!c.body,
        next_action: selected ? (c.body ? 'Review and approve the outreach' : 'Draft missing: review pending') : null,
      };
    });
    if (rows.length) {
      const { error } = await admin().from('repme_opportunities').insert(rows);
      if (error) { await fail('PERSIST_FAILED'); return; }
    }
    await admin().from('repme_runs').update({ status: 'completed', stage: 'done', finished_at: new Date().toISOString(), input_tokens: inTok, output_tokens: outTok }).eq('id', runId).eq('user_id', uid).eq('status', 'running');
  } catch (e) {
    await fail(e instanceof ApiError ? e.code : 'RUN_FAILED');
    if (e instanceof ApiError) throw new ApiError(e.status, e.code, e.message, runId);
    throw e;
  }
}
