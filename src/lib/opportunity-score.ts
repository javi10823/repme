import type { Cand } from './ai';
import { RING_LABEL, RING_MIN, ringOf } from './affinity';
import { normPlace } from './geo';
import type { Area } from './prompts';

export const WEIGHTS = { goal: 30, mutual: 25, evidence: 20, timing: 15, feasibility: 10 } as const;
export type Dims = Record<keyof typeof WEIGHTS, { value: number }>;
export function baseScore(d: Dims) {
  return Math.round(Object.entries(WEIGHTS).reduce((s, [k, w]) => s + d[k as keyof typeof WEIGHTS].value * w / 100, 0));
}

export type Source = { id: string; title: string; url: string | null };
/** Minimum overall score to be recommended (lowered from 70 so strong close matches just under the line are not lost). */
export const MIN_BASE = 65;
export type GParams = Record<string, string | number>;
/** `code` + `params` are the language-neutral form of `reason` (English fallback text): the UI translates from them. */
export type Gate = { key: string; passed: boolean; reason: string; code?: string; params?: GParams };
export type Channel = { kind: 'email' | 'whatsapp' | 'profile'; value: string; source_url: string | null; source_id: string | null; attribution: string; provenance: 'web' | 'user' | 'apollo' | 'fixture' };

const EMAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+$/;
const isHttps = (u: string | null | undefined) => !!u && /^https:\/\//i.test(u);

export function identityKey(c: Cand, catalog: Map<string, Source>): string {
  const url = c.profile_source_id ? catalog.get(c.profile_source_id)?.url : null;
  if (url && isHttps(url)) {
    try {
      const u = new URL(url);
      return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase();
    } catch { /* fallthrough */ }
  }
  const norm = (s: string | null) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${norm(c.full_name)}|${norm(c.organization)}`;
}

export function validChannels(c: Cand, catalog: Map<string, Source>, why?: string[]): Channel[] {
  const out: Channel[] = [];
  for (const ch of c.contact_channels) {
    const src = catalog.get(ch.source_id);
    if (!src || !isHttps(src.url)) { why?.push(`${ch.kind} ${ch.value}: source "${ch.source_id}" is not in the real source catalog`); continue; }
    if (!ch.attribution.trim()) { why?.push(`${ch.kind} ${ch.value}: missing attribution`); continue; }
    const v = ch.value.trim();
    if (ch.kind === 'email' && !EMAIL.test(v)) { why?.push(`${ch.kind} ${ch.value}: invalid email format`); continue; }
    if (ch.kind === 'whatsapp') {
      const d = v.replace(/\D/g, '');
      if (d.length < 8 || d.length > 15) { why?.push(`${ch.kind} ${ch.value}: invalid number`); continue; }
    }
    out.push({ kind: ch.kind, value: v, source_url: src.url, source_id: ch.source_id, attribution: ch.attribution, provenance: 'web' });
  }
  return out;
}

/** Where the person is: the main city, or one town from OUR nearby list (distance never comes from the model). */
export function placeOf(c: Cand, area: Area | null): { kind: 'city' } | { kind: 'near'; name: string; km: number } | { kind: 'unmatched' } {
  const p = c.place ? normPlace(c.place) : '';
  if (!area || !p || p === normPlace(area.name)) return { kind: 'city' };
  const hits = area.nearby.filter(n => normPlace(n.name) === p);
  if (hits.length === 1) return { kind: 'near', name: hits[0].name, km: hits[0].km };
  // "Rosario, Santa Fe" / "Rosario Argentina" still means the main city when no nearby town is named in it.
  const centre = normPlace(area.name);
  return (' ' + p + ' ').includes(' ' + centre + ' ') && !area.nearby.some(n => (' ' + p + ' ').includes(' ' + normPlace(n.name) + ' ')) ? { kind: 'city' } : { kind: 'unmatched' };
}

export function professionalGates(c: Cand, catalog: Map<string, Source>, blocked: boolean, area: Area | null = null): Gate[] {
  const where = placeOf(c, area);
  const locCited = (name: string) => c.evidence.some(e => e.kind === 'location' && catalog.has(e.source_id) && normPlace(e.claim).includes(normPlace(name)));
  const ev = c.evidence;
  const idsOk = ev.every(e => catalog.has(e.source_id)) && c.strategy.source_ids.every(s => catalog.has(s)) &&
    (c.profile_source_id === null || catalog.has(c.profile_source_id));
  const evIds = new Set(ev.map(e => e.id));
  const hook = ev.find(e => e.kind === 'professional_hook' && catalog.has(e.source_id));
  return [
    { key: 'identity', passed: !!c.profile_source_id && catalog.has(c.profile_source_id) && ev.some(e => catalog.has(e.source_id) && (e.kind === 'identity' || e.source_id === c.profile_source_id)), reason: 'Individual identity backed by a cited source', code: 'identity' },
    where.kind === 'city'
      ? { key: 'local', passed: c.city_supported && ev.some(e => e.kind === 'location' && catalog.has(e.source_id)), reason: 'Documented link to the target city (not inferred from company HQ)', code: 'city' }
      : where.kind === 'near'
        ? { key: 'local', passed: c.city_supported && locCited(where.name), reason: `Documented link to ${where.name}, about ${where.km} km from ${area!.name} (distance computed from the town list, not from the source)`, code: 'near', params: { place: where.name, km: where.km, city: area!.name } }
        : { key: 'local', passed: false, reason: 'Location not matched to your search area', code: 'unmatched' },
    { key: 'professional_hook', passed: !!hook, reason: 'A specific professional fact with a cited source', code: 'hook' },
    { key: 'source_ids', passed: idsOk && evIds.size === ev.length, reason: 'All evidence/strategy source IDs exist in the real source catalog', code: 'source_ids' },
    { key: 'mutual', passed: c.strategy.value_we_offer.trim().length > 0 && c.strategy.value_for_user.trim().length > 0, reason: 'Value for both sides is stated', code: 'mutual' },
    { key: 'eligible', passed: c.eligible, reason: c.eligible ? 'Evaluator marked eligible' : (c.rejection_reason ?? 'Evaluator marked not eligible'), code: c.eligible ? 'ok' : 'no', params: { reason: c.eligible ? '' : (c.rejection_reason ?? '') } },
    { key: 'no_contact_list', passed: !blocked, reason: blocked ? 'Identity is on the do-not-contact list' : 'Not on the do-not-contact list', code: blocked ? 'blocked' : 'ok' },
  ];
}

/** A near-miss may be shown as "medium affinity" only when nothing else is recommendable. */
export const NEAR_MISS = 5;
export type Decision = 'selected' | 'reserve' | 'rejected' | 'pending_contact';
export type Scored = {
  c: Cand; key: string; gates: Gate[]; channels: Channel[]; base: number;
  decision: Decision; manual?: boolean; near_miss?: boolean; reason: string; reason_code?: string; reason_params?: GParams; place?: string | null; place_km?: number | null;
};

export function decide(cands: Cand[], catalog: Map<string, Source>, blockedKeys: Set<string>, batchSize: number, area: Area | null = null): Scored[] {
  const seen = new Set<string>();
  const scored: Scored[] = [];
  for (const c of cands) {
    const key = identityKey(c, catalog);
    const dup = seen.has(key); seen.add(key);
    const gates = professionalGates(c, catalog, blockedKeys.has(key), area);
    const where = placeOf(c, area);
    gates.push({ key: 'not_duplicate', passed: !dup, reason: dup ? 'Duplicate identity within this run' : 'Unique within this run', code: dup ? 'dup' : 'unique' });
    const base = baseScore(c.dimensions);
    const thr: Gate[] = [
      { key: 'threshold_goal', passed: c.dimensions.goal.value >= RING_MIN[3], reason: `Topic fit with your goal ${c.dimensions.goal.value}${ringOf(c.dimensions.goal.value) ? ` (${RING_LABEL[ringOf(c.dimensions.goal.value)!]})` : ''}; min ${RING_MIN[3]}`, code: 'v', params: { v: c.dimensions.goal.value, min: RING_MIN[3], ring: ringOf(c.dimensions.goal.value) ?? 0 } },
      { key: 'threshold_base', passed: base >= MIN_BASE, reason: `Overall score ${base} (min ${MIN_BASE})`, code: 'v', params: { v: base, min: MIN_BASE } },
      { key: 'threshold_evidence', passed: c.dimensions.evidence.value >= 60, reason: `Evidence ${c.dimensions.evidence.value} (min 60)`, code: 'v', params: { v: c.dimensions.evidence.value, min: 60 } },
      { key: 'threshold_mutual', passed: c.dimensions.mutual.value >= 60, reason: `Mutual value ${c.dimensions.mutual.value} (min 60)`, code: 'v', params: { v: c.dimensions.mutual.value, min: 60 } },
    ];
    const why: string[] = [];
    const channels = validChannels(c, catalog, why);
    const failedPro = gates.find(g => !g.passed);
    const failedThrs = thr.filter(g => !g.passed);
    const failedThr = failedThrs[0];
    // No published email/WhatsApp: a verified person with a real public profile can still be recommended, but the USER contacts them by hand from that profile.
    const profileUrl = c.profile_source_id ? catalog.get(c.profile_source_id)?.url ?? null : null;
    const manual = !channels.length && !failedPro && !failedThr && isHttps(profileUrl) && !!c.body?.trim();
    if (manual) channels.push({ kind: 'profile', value: profileUrl as string, source_url: profileUrl, source_id: c.profile_source_id, attribution: 'Public profile (contact by hand)', provenance: 'web' });
    const channelGate: Gate = { key: 'direct_channel', passed: channels.length > 0, code: manual ? 'profile' : channels.length ? 'ok' : 'none', params: { kinds: channels.map(x => x.kind).join(' + '), why: why.join('; ') }, reason: manual ? 'No published email/WhatsApp; public profile available for contacting by hand' : channels.length ? `Published ${channels.map(x => x.kind).join(' + ')} with source` : 'No professional email/WhatsApp with a source was found' };
    const all = [...gates, ...thr, channelGate];
    // Near miss: exactly one score threshold failed, by NEAR_MISS points or less, and every identity/location/source gate passed.
    const gap = (g: Gate) => Number(g.params?.min ?? 0) - Number(g.params?.v ?? 0);
    const nearMiss = !failedPro && failedThrs.length === 1 && failedThr.key !== 'threshold_goal' && gap(failedThr) <= NEAR_MISS && (ringOf(c.dimensions.goal.value) ?? 9) <= 2 && !!c.body?.trim() && isHttps(profileUrl);
    if (nearMiss && !channels.length) channels.push({ kind: 'profile', value: profileUrl as string, source_url: profileUrl, source_id: c.profile_source_id, attribution: 'Public profile (contact by hand)', provenance: 'web' });
    let decision: Decision; let reason: string; let rc = 'valid'; let rp: GParams = {};
    if (failedPro) { decision = 'rejected'; reason = `Failed gate "${failedPro.key}": ${failedPro.reason}`; rc = 'failed_gate'; rp = { gate: failedPro.key }; }
    else if (nearMiss) { decision = 'rejected'; reason = `Almost: ${failedThr.reason}`; rc = 'near_miss'; rp = { gate: failedThr.key }; }
    else if (failedThr) { decision = 'rejected'; reason = `Below threshold: ${failedThr.reason}`; rc = 'below_threshold'; rp = { gate: failedThr.key }; }
    else if (!channels.length) { decision = 'pending_contact'; reason = 'Passes all professional gates but no direct professional channel with a source was found'; rc = 'pending'; }
    else { decision = 'reserve'; reason = 'Valid candidate; awaiting ranking'; rc = 'valid'; }
    scored.push({ c, key, gates: all, channels, base, decision, manual, near_miss: nearMiss, reason, reason_code: rc, reason_params: rp, place: where.kind === 'near' ? where.name : null, place_km: where.kind === 'near' ? where.km : null });
  }
  rank(scored, batchSize);
  return scored;
}

/** Ranks the valid ('reserve') candidates: affinity ring first, then score. Only rings 1-2 can be recommended; ring 3 stays in reserve. */
export function rank(scored: Scored[], batchSize: number) {
  const valid = scored.filter(s => s.decision === 'reserve').sort((a, b) =>
    Number(!!a.manual) - Number(!!b.manual) || // people with a published email/WhatsApp come first
    (ringOf(a.c.dimensions.goal.value) ?? 9) - (ringOf(b.c.dimensions.goal.value) ?? 9) ||
    b.base - a.base || b.c.dimensions.evidence.value - a.c.dimensions.evidence.value || (a.place_km ?? 0) - (b.place_km ?? 0) || a.key.localeCompare(b.key));
  const top = Math.min(batchSize, 2); let n = 0;
  for (const s of valid) {
    const ring = ringOf(s.c.dimensions.goal.value) ?? 3;
    if (ring <= 2 && n < top) { n++; s.decision = 'selected'; s.reason = `Selected #${n}: ${RING_LABEL[ring as 1 | 2]} (topic fit ${s.c.dimensions.goal.value}), score ${s.base}, direct channel with source`; s.reason_code = s.manual ? 'selected_manual' : 'selected'; s.reason_params = { n, ring, goal: s.c.dimensions.goal.value, base: s.base }; }
    else if (ring === 3) { s.decision = 'reserve'; s.reason = `Community connector (topic fit ${s.c.dimensions.goal.value}): useful for introductions, never recommended first`; s.reason_code = 'connector'; s.reason_params = { goal: s.c.dimensions.goal.value }; }
    else { s.decision = 'reserve'; s.reason = `Valid but outside the ${top}-slot cap (score ${s.base}); kept in reserve`; s.reason_code = 'cap'; s.reason_params = { top, base: s.base }; }
  }
}
