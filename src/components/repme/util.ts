import type { DimensionKey, OpportunityView } from '@/types/ui';
import { ringOf } from '@/lib/affinity';
import type { T } from '@/i18n';
import type { TKey } from '@/i18n/dict';

export const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
export const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('');
export const DIMS: { key: DimensionKey; weight: number }[] = [
  { key: 'goal', weight: 30 }, { key: 'mutual', weight: 25 }, { key: 'evidence', weight: 20 }, { key: 'timing', weight: 15 }, { key: 'feasibility', weight: 10 },
];
/** Translated label helpers: always pass `t` from useT(). Unknown keys fall back to the raw key. */
export const dimLabel = (t: T, k: DimensionKey) => t(`dim.${k}` as TKey);
export const gateLabel = (t: T, k: string) => t(`gate.${k}` as TKey);
export const kindLabel = (t: T, k: string) => t(`kind.${k}` as TKey);
export const decisionLabel = (t: T, o: OpportunityView) => t(o.skipped ? 'decision.skipped' : (`decision.${o.decision}` as TKey));
/** Honest affinity label from the topic-fit score, e.g. "Close match · fit 95". Null when the score is not usable. */
export const ringLabel = (t: T, o: OpportunityView): { ring: 1 | 2 | 3; text: string } | null => {
  const g = o.dimensions?.goal?.value; const ring = ringOf(g);
  return ring ? { ring, text: t('ring.label', { label: t(`ring.${ring}` as TKey), n: g as number }) } : null;
};
export const channelLabel = (t: T, o: OpportunityView) => {
  const k = o.recommended_channel ?? o.contact_channels[0]?.kind;
  return k === 'email' ? t('channel.email') : k === 'whatsapp' ? t('channel.whatsapp') : k === 'profile' ? t('channel.profile') : t('channel.none');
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
export const placeLabel = (t: T, o: OpportunityView, city?: string) =>
  o.place && o.place_km != null ? (city ? t('place.from', { place: o.place, km: o.place_km, city: city.split(',')[0].trim() }) : t('place.label', { place: o.place, km: o.place_km })) : null;
