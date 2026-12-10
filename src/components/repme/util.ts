import type { DimensionKey, OpportunityView } from '@/types/ui';

export const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
export const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('');
export const DIMS: { key: DimensionKey; label: string; weight: number }[] = [
  { key: 'goal', label: 'Fit with your goal', weight: 30 }, { key: 'mutual', label: 'Mutual value', weight: 25 },
  { key: 'evidence', label: 'Evidence quality', weight: 20 }, { key: 'timing', label: 'Context and timing', weight: 15 },
  { key: 'feasibility', label: 'Outreach feasibility', weight: 10 },
];
export const GATE_LABEL: Record<string, string> = {
  identity: 'Identity confirmed by a cited source', local: 'Documented connection to the city', professional_hook: 'Specific professional evidence',
  source_ids: 'All cited sources are real', mutual: 'Mutual value stated', eligible: 'Evaluator found the person eligible',
  no_contact_list: 'Not on the do-not-contact list', not_duplicate: 'Not a duplicate', threshold_base: 'Overall score at least 70',
  threshold_evidence: 'Evidence at least 60', threshold_mutual: 'Mutual value at least 60', direct_channel: 'Direct professional contact channel',
};
export const KIND_LABEL: Record<string, string> = {
  identity: 'I confirmed who they are', location: 'I found a local connection', professional_hook: 'I found professional activity', business_signal: 'I found a business signal',
};
export const decisionLabel = (o: OpportunityView) =>
  o.skipped ? 'Skipped by you' : ({ selected: 'Recommended', reserve: 'Reserve', pending_contact: 'Pending contact details', rejected: 'Not recommended' } as const)[o.decision];
export const channelLabel = (o: OpportunityView) => {
  const k = o.recommended_channel ?? o.contact_channels[0]?.kind;
  return k === 'email' ? 'Email' : k === 'whatsapp' ? 'WhatsApp' : 'No direct channel';
};
export const words = (s: string | null | undefined) => (s?.trim() ? s.trim().split(/\s+/).length : 0);
export const PLACEHOLDER = /\[[^\]]{1,40}\]|\{\{.*?\}\}|<[A-Za-z ]{2,30}>|\bXXX\b|lorem ipsum/i;
export const uuid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`.replace(/\./g, '').padEnd(36, '0').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, '$1-$2-$3-$4-$5'));
