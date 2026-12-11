import type { T } from '@/i18n';
import type { TKey } from '@/i18n/dict';
import type { OpportunityView } from '@/types/ui';
import { gateLabel } from '@/components/repme/util';

type G = OpportunityView['gates'][number];
const has = (t: T, k: string) => t(k as TKey) !== k;

/** Gate explanation in the UI language; rows saved before reason codes existed keep their stored (English) text. */
export function gateReason(t: T, g: G): string {
  if (!g.code) return g.reason;
  let k = `gate.reason.${g.key}.${g.code}`;
  if (g.key === 'eligible' && g.code === 'no' && g.params?.reason) k += '_why';
  return has(t, k) ? t(k as TKey, g.params) : g.reason;
}

/** Decision explanation in the UI language (falls back to the stored text for legacy rows). */
export function decisionReason(t: T, o: OpportunityView): string {
  const code = o.reason_code;
  if (!code) return o.decision_reason;
  const k = `decision.reason.${code}`;
  if (!has(t, k)) return o.decision_reason;
  const p = { ...(o.reason_params ?? {}) } as Record<string, string | number>;
  if (code === 'failed_gate' || code === 'below_threshold') {
    const g = o.gates.find(x => x.key === p.gate);
    p.detail = g ? gateReason(t, g) : '';
    p.gate = gateLabel(t, String(p.gate));
  }
  if (code === 'selected') p.ring = t(`ring.${p.ring}` as TKey);
  const text = t(k as TKey, p);
  return o.refilled && code !== 'refill_cap' ? t('decision.reason.refilled_prefix') + text : text;
}
