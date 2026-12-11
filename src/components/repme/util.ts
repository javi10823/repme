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
import { RING_LABEL, ringOf } from '@/lib/affinity';
/** Honest affinity label from the topic-fit score, e.g. "Close match · 95". Null when the score is not usable. */
export const ringLabel = (o: OpportunityView): { ring: 1 | 2 | 3; text: string } | null => {
  const g = o.dimensions?.goal?.value; const ring = ringOf(g);
  return ring ? { ring, text: `${RING_LABEL[ring]} · fit ${g}` } : null;
};
export const channelLabel = (o: OpportunityView) => {
  const k = o.recommended_channel ?? o.contact_channels[0]?.kind;
  return k === 'email' ? 'Email' : k === 'whatsapp' ? 'WhatsApp' : 'No direct channel';
};
export const words = (s: string | null | undefined) => (s?.trim() ? s.trim().split(/\s+/).length : 0);
export const PLACEHOLDER = /\[[^\]]{1,40}\]|\{\{.*?\}\}|<[A-Za-z ]{2,30}>|\bXXX\b|lorem ipsum/i;
export const uuid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`.replace(/\./g, '').padEnd(36, '0').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, '$1-$2-$3-$4-$5'));

/** Tiny dependency-free confetti burst (Web Animations API). Skipped for reduced motion. */
export function confetti(origin?: HTMLElement | null) {
  if (typeof document === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = origin?.getBoundingClientRect();
  const cx = r ? r.left + r.width / 2 : innerWidth / 2, cy = r ? r.top + r.height / 2 : innerHeight / 3;
  const colors = ['#135A42', '#B8EFD0', '#2E8B65', '#F5C451', '#F28B82', '#7BB6F2'];
  for (let i = 0; i < 36; i++) {
    const el = document.createElement('i');
    const s = 6 + Math.random() * 6;
    Object.assign(el.style, { position: 'fixed', left: `${cx}px`, top: `${cy}px`, width: `${s}px`, height: `${s * 0.6}px`, background: colors[i % colors.length], borderRadius: '2px', zIndex: '9999', pointerEvents: 'none' });
    document.body.appendChild(el);
    const a = Math.random() * Math.PI * 2, d = 70 + Math.random() * 130;
    el.animate([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d - 60}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${Math.cos(a) * d * 1.15}px, ${Math.sin(a) * d + 160}px) rotate(${Math.random() * 900}deg)`, opacity: 0 },
    ], { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => el.remove();
  }
}

/** Honest location label: the town and the distance WE computed (town centre to city centre), or null for people in the main city. */
export const placeLabel = (o: OpportunityView, city?: string) =>
  o.place && o.place_km != null ? `${o.place} · about ${o.place_km} km${city ? ` from ${city.split(',')[0].trim()}` : ' away'}` : null;
