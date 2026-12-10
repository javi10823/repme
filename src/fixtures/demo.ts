// FICTIONAL DATA. Names, orgs and ".example" addresses are invented for the public preview.
import type { DashboardView, OpportunityView, ProfileView } from '@/types/ui';

export const DEMO_PROFILE: ProfileView = {
  user_id: 'demo', display_name: 'Alex Rivera', bio: 'Software engineer focused on AI agents and automation.',
  city: 'Rosario, Argentina', goal: 'Meet AI agent and automation professionals in Rosario and suggest a coffee to swap experiences.',
  website: null, contact_url: null, mode: 'networking', avatar_id: null, whatsapp_number: null, whatsapp_confirmed: false,
  whatsapp_share_enabled: false, batch_size: 2, daily_contact_limit: 2, frequency: 'manual', created_at: '2026-01-01T00:00:00Z',
  avatar_path: null, avatar_url: null,
  professional_identity: { headline: 'AI agents engineer', years_experience: 8, specialties: ['AI agents', 'Automation'], skills: ['TypeScript', 'Python', 'LLM evals'], industries: ['Software'], experience: [], value_offer: 'AI agents and deterministic validators to evaluate them.', linkedin_url: null, github_url: null, portfolio_url: null, other_links: [] },
};

const dims = (g: number, m: number, e: number, t: number, f: number) => {
  const r = (k: string, v: number) => `${k} (fictional rationale for the preview).`;
  return { goal: { value: g, reason: r('Fit', g) }, mutual: { value: m, reason: r('Mutual value', m) }, evidence: { value: e, reason: r('Evidence', e) }, timing: { value: t, reason: 'No specific timing context; neutral.' }, feasibility: { value: f, reason: r('Feasibility', f) } };
};
const score = (d: ReturnType<typeof dims>) => Math.round(d.goal.value * .3 + d.mutual.value * .25 + d.evidence.value * .2 + d.timing.value * .15 + d.feasibility.value * .1);
const G = (pass: Record<string, boolean>) => Object.entries(pass).map(([key, passed]) => ({ key, passed, reason: passed ? 'Met (fictional example)' : 'Not met (fictional example)' }));
const allPass = { identity: true, local: true, professional_hook: true, source_ids: true, mutual: true, eligible: true, no_contact_list: true, not_duplicate: true, threshold_base: true, threshold_evidence: true, threshold_mutual: true, direct_channel: true };

function mk(o: Partial<OpportunityView> & { id: string; full_name: string }): OpportunityView {
  const d = (o.dimensions ?? dims(80, 78, 75, 50, 70)) as ReturnType<typeof dims>;
  const s = score(d);
  return {
    run_id: 'demo-run', identity_key: o.id, mode: 'networking', organization: null, role: null, profile_url: null, email: null,
    email_status: 'unavailable', contact_channels: [], contact_status: 'available', recommended_channel: 'email', skipped: false,
    public_profile_links: [], draft_trace_valid: true, own_whatsapp_snapshot: null, gates: G(allPass), source_mode: 'fixture', evidence: [],
    dimensions: d, base_score: s, feedback_adjustment: 0, final_score: s, strategy: null, strategy_key: 'shared_topic', decision: 'selected',
    decision_reason: '', subject: null, body: null, review_status: 'needs_review', draft_version: 1, approved_version: null, status: 'candidate',
    next_action: null, next_action_at: null, contacted_at: null, meeting_confirmed_at: null, created_at: '2026-01-01T00:00:00Z', ...o,
  };
}
const src = (id: string, title: string) => ({ id, title, url: null });
const strat = (p: Partial<NonNullable<OpportunityView['strategy']>>) => ({
  key: 'shared_topic' as const, why_this_person: '', value_we_offer: '', value_for_user: '', opening_angle: '', uncertainty: '', desired_outcome: '', next_action: '',
  source_ids: [], opening_evidence_id: 'e2', profile_basis: 'AI agents and evaluation experience', channel_reason: 'A published work email is the most direct professional channel.', ...p,
});

const lucia = mk({
  id: 'demo-lucia', full_name: 'Lucía Ferraro', role: 'CTO', organization: 'Nodo Litoral Labs', recommended_channel: 'email', email: 'lucia@nodolitoral.example',
  decision: 'selected', decision_reason: 'Selected #1 of 2 valid: strong local evidence and a published work email.',
  dimensions: dims(82, 80, 78, 50, 72),
  contact_channels: [{ kind: 'email', value: 'lucia@nodolitoral.example', source_url: 'https://nodolitoral.example/team', source_id: 's1', attribution: 'Work email published on the company team page', provenance: 'fixture' }],
  evidence: [
    { id: 'e1', source_id: 's1', kind: 'location', claim: 'Based in Rosario; leads the engineering team at Nodo Litoral Labs.', date: null, relevance: 'Documented link to the target city.', source: src('s1', 'Nodo Litoral Labs · Team') },
    { id: 'e2', source_id: 's2', kind: 'professional_hook', claim: 'Presented how her team evaluates retrieval-augmented agents before putting them into production, using an agri-logistics case.', date: '2025-11', relevance: 'Directly overlaps with agent evaluation work.', source: src('s2', 'Tech talks schedule') },
  ],
  strategy: strat({ why_this_person: 'To compare technical approaches for agents already in production.', value_we_offer: 'AI agents and deterministic validators to evaluate them.', value_for_user: 'Production AI agents and the real challenges of running them.', opening_angle: 'How to build reliable agents in production', uncertainty: 'I don\'t know if she is open to external conversations right now.', desired_outcome: 'A 30-minute coffee in Rosario to swap evaluation approaches.', next_action: 'Review and approve the outreach' }),
  subject: 'Coffee to compare agent evaluation approaches?',
  body: 'Hi Lucía, I saw your talk on how your team evaluates retrieval-augmented agents before production, especially the agri-logistics case. I build AI agents with deterministic validators, so the overlap felt real. I would enjoy comparing how we each catch failures before users do. Would you be open to a 30-minute coffee in Rosario in the next few weeks? Happy to adapt to your schedule.',
  next_action: 'Review and approve the outreach',
});
const martin = mk({
  id: 'demo-martin', full_name: 'Martín Quiroga', role: 'ML engineer and organizer', organization: 'Comunidad IA Rosario', recommended_channel: 'whatsapp',
  decision: 'selected', decision_reason: 'Selected #2 of 2 valid: community organizer with a published professional WhatsApp.',
  dimensions: dims(76, 80, 74, 50, 78),
  contact_channels: [{ kind: 'whatsapp', value: '+54 9 341 000-0000', source_url: 'https://comunidadia.example/contact', source_id: 's3', attribution: 'Organizer contact published on the community page', provenance: 'fixture' }],
  evidence: [
    { id: 'e1', source_id: 's3', kind: 'location', claim: 'Organizes monthly AI meetups in Rosario.', date: null, relevance: 'Documented local community role.', source: src('s3', 'Comunidad IA Rosario · About') },
    { id: 'e2', source_id: 's4', kind: 'professional_hook', claim: 'Opened a call for speakers on applied AI projects.', date: '2025-12', relevance: 'A concrete way to share agent work with the local community.', source: src('s4', 'Call for speakers') },
  ],
  strategy: strat({ key: 'public_event', why_this_person: 'To meet the people building AI in Rosario through the community he runs.', value_we_offer: 'A talk on evaluating AI agents.', value_for_user: 'Access to the local AI community.', opening_angle: 'A talk idea for the Rosario AI community', uncertainty: 'The speaker calendar may already be full.', desired_outcome: 'A short chat about a talk and meeting the community.', next_action: 'Review and approve the outreach', channel_reason: 'He published a WhatsApp number for organizer contact.' }),
  body: 'Hi Martín, I saw the call for speakers at Comunidad IA Rosario. I work on AI agents and how to evaluate them, and I would like to offer a short talk. I would also love to meet the people building in the city. Would you have 15 minutes this week to chat about it?',
  next_action: 'Review and approve the outreach',
});
const tomas = mk({
  id: 'demo-tomas', full_name: 'Tomás Rinaldi', role: 'Founder', organization: 'Agentes del Sur', decision: 'rejected', recommended_channel: null, contact_status: 'pending',
  decision_reason: 'I couldn\'t find any source confirming his connection to Rosario, which is a required criterion. That\'s why I\'m not recommending him, despite the strong fit.',
  dimensions: dims(90, 85, 78, 70, 70),
  gates: G({ ...allPass, local: false, direct_channel: false }), draft_trace_valid: false,
  evidence: [{ id: 'e1', source_id: 's5', kind: 'professional_hook', claim: 'Founded a company building agents for operations teams.', date: null, relevance: 'Strong topical fit.', source: src('s5', 'Agentes del Sur · About') }],
  strategy: strat({ why_this_person: 'Strong topical fit, but no documented local link.', value_we_offer: 'Agent evaluation experience.', value_for_user: 'Founder perspective on agents.', opening_angle: 'Agents for operations teams', uncertainty: 'City unknown.', desired_outcome: 'n/a', next_action: 'n/a' }),
});

export const DEMO_DASHBOARD: DashboardView = {
  data_mode: 'demo', mode: 'networking',
  capabilities: { research: false, cvImport: false, publicProfiles: false, replyAnalysis: false, business: false, learning: false, apollo: false, emailTest: false, scheduler: false },
  run: { id: 'demo-run', mode: 'networking', goal_snapshot: DEMO_PROFILE.goal, status: 'completed', stage: 'done', sources: [src('s1', 'Nodo Litoral Labs · Team'), src('s2', 'Tech talks schedule'), src('s3', 'Comunidad IA Rosario · About'), src('s4', 'Call for speakers'), src('s5', 'Agentes del Sur · About')], strategy_snapshot: [], error_code: null, input_tokens: 0, output_tokens: 0, started_at: '2026-01-01T12:00:00Z', finished_at: '2026-01-01T12:01:00Z' },
  opportunities: [lucia, martin, tomas], conversations: [], learning: [],
  metrics: { evaluated: 3, selected: 2, approved: 0, contacted: null, replied: null, meetings_confirmed: null, reply_rate: null },
};
