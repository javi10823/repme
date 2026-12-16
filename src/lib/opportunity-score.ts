import { complementOk, type AffinityPrefs } from './complement';
import { cityEvidenceOk, identityOk, isRunDate, type EvLite } from './semantic-gates';
import type { Cand } from './ai';
import { RING_LABEL, RING_MIN, ringOf } from './affinity';
import { normPlace } from './geo';
import type { Area } from './prompts';
import { hasDirect, isGenericEmail, isManualOnly, isTrustedEmail, profilePoint, sortPoints, validatePoints, type ContactPoint, type ObservedPoint, type ValidateOpts } from './contact-points';

import { isOwnSite } from './page-reader';
import { WEIGHTS } from './score-weights';
export { WEIGHTS };
export type Dims = Record<keyof typeof WEIGHTS, { value: number }>;
export function baseScore(d: Dims) {
  return Math.round(Object.entries(WEIGHTS).reduce((s, [k, w]) => s + d[k as keyof typeof WEIGHTS].value * w / 100, 0));
}

export type Source = { id: string; title: string; url: string | null };

/**
 * Recency of what the person is doing, decided in code from the dates that survive the filter (the model used to say 50 almost always).
 * A date counts when it is a plain ISO date/month/year, is not the run's own date (a model without a real date writes today's), and cites a
 * source that is in the catalog. Most recent valid date wins (a month/year counts from its start): within 12 months back (or 12 ahead, an upcoming
 * event) → 100; older → 50; no valid date at all → 60 (unknown is not the same as stale).
 */
export function timingFromDates(evidence: { source_id: string; date: string | null; kind: string }[], catalog: Map<string, { id: string }>, today = new Date()): { value: 100 | 60 | 50; reason: string } {
  const todayIso = today.toISOString();
  let best: number | null = null; let bestStr = '';
  for (const e of evidence) {
    if (e.kind !== 'professional_hook' && e.kind !== 'business_signal') continue;
    if (!catalog.has(e.source_id)) continue;
    const d = String(e.date ?? '').trim();
    if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(d) || isRunDate(d, todayIso)) continue;
    const t = Date.parse(d.length === 4 ? `${d}-01-01` : d.length === 7 ? `${d}-01` : d);
    if (Number.isNaN(t)) continue;
    if (best === null || t > best) { best = t; bestStr = d; }
  }
  if (best === null) return { value: 60, reason: 'No verifiable date in the cited evidence' };
  const yearMs = 365 * 86400_000, now = today.getTime();
  return best >= now - yearMs && best <= now + yearMs ? { value: 100, reason: `Most recent dated evidence: ${bestStr}` } : { value: 50, reason: `Most recent dated evidence is old: ${bestStr}` };
}
/** The model's default scores (75,75,75,50,75: goal, mutual, evidence, timing, feasibility) say it did not differentiate: used only as a tie-break against, never as a rejection. */
export const isFlatDims = (d: Dims) => d.goal.value === 75 && d.mutual.value === 75 && d.evidence.value === 75 && d.timing.value === 50 && d.feasibility.value === 75;
/** Minimum overall score to be recommended (lowered from 70 so strong close matches just under the line are not lost). */
export const MIN_BASE = 65;
export type GParams = Record<string, string | number>;
/** `code` + `params` are the language-neutral form of `reason` (English fallback text): the UI translates from them. */
export type Gate = { key: string; passed: boolean; reason: string; code?: string; params?: GParams };
/** A validated contact point (src/lib/contact-points.ts). */
export type Channel = ContactPoint;

const isHttps = (u: string | null | undefined) => !!u && /^https:\/\//i.test(u);

export function identityKey(c: Cand, catalog: Map<string, Source>): string {
  const url = c.profile_source_id ? catalog.get(c.profile_source_id)?.url : null;
  if (url && isHttps(url)) {
    try {
      const u = new URL(url);
      return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.hash.startsWith('#rm=') ? u.hash : ''}`.toLowerCase();
    } catch { /* fallthrough */ }
  }
  const norm = (s: string | null) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${norm(c.full_name)}|${norm(c.organization)}`;
}

/** Valid contact points of a candidate (deterministic; invalid ones are dropped and explained in `why`). */
export function validChannels(c: Cand, catalog: Map<string, Source>, why?: string[], opts: ValidateOpts = {}): Channel[] {
  const profileUrl = c.profile_source_id ? catalog.get(c.profile_source_id)?.url ?? null : null;
  return validatePoints(c.contact_channels, catalog, { profileUrl, personName: c.full_name, ownSiteUrl: profileUrl && isOwnSite(c.full_name, profileUrl) ? profileUrl : null, ...opts }, why);
}

/** Where the person is: the main city, or one town from OUR nearby list (distance never comes from the model). */
export function placeOf(c: Cand, area: Area | null): { kind: 'city' } | { kind: 'near'; name: string; km: number } | { kind: 'unmatched' } {
  const p = c.place ? normPlace(c.place) : '';
  if (!area || !p || p === normPlace(area.name)) return { kind: 'city' };
  // "Rosario, Santa Fe, Argentina": once the zone is the province, "Santa Fe" is also a listed city. Our own label says which parts are just the province and country of the main city.
  const centre0 = normPlace(area.name);
  if ((' ' + p + ' ').includes(' ' + centre0 + ' ')) {
    let q = ' ' + p + ' ';
    const parts = area.label.split(',').slice(1).map(normPlace).filter(Boolean);
    for (const e of parts.includes('ar') ? [...parts, 'argentina', 'arg'] : parts) q = q.split(' ' + e + ' ').join(' ');
    if (q.trim() === centre0) return { kind: 'city' };
  }
  const hits = area.nearby.filter(n => normPlace(n.name) === p);
  if (hits.length === 1) return { kind: 'near', name: hits[0].name, km: hits[0].km };
  // "San Lorenzo, Santa Fe": the model added the province. Accept it only when exactly one listed town is named in the text (the longest wins: "San Lorenzo" over "Lorenzo").
  const inText = area.nearby.filter(n => (' ' + p + ' ').includes(' ' + normPlace(n.name) + ' ')).sort((x, y) => y.name.length - x.name.length);
  if (inText.length >= 1 && (inText.length === 1 || normPlace(inText[0].name).length > normPlace(inText[1].name).length) && !(' ' + p + ' ').includes(' ' + normPlace(area.name) + ' ')) return { kind: 'near', name: inText[0].name, km: inText[0].km };
  // "Rosario, Santa Fe" / "Rosario Argentina" still means the main city when no nearby town is named in it.
  const centre = normPlace(area.name);
  return (' ' + p + ' ').includes(' ' + centre + ' ') && !area.nearby.some(n => (' ' + p + ' ').includes(' ' + normPlace(n.name) + ' ')) ? { kind: 'city' } : { kind: 'unmatched' };
}

/** `remote`: the user searches far from where they live (>1000 km): the meeting is a video call, so the person need not be a documented local. A cited location source naming the city (or the listed town) is enough;
 *  the evaluator's own `city_supported` flag and the "not company HQ" rule are not required. Evidence is still required: nothing is inferred without a source. */
export function professionalGates(c: Cand, catalog: Map<string, Source>, blocked: boolean, area: Area | null = null, remote = false): Gate[] {
  const where = placeOf(c, area);
  const locCited = (name: string) => c.evidence.some(e => e.kind === 'location' && catalog.has(e.source_id) && normPlace(e.claim).includes(normPlace(name)));
  const ev = c.evidence;
  const idsOk = ev.every(e => catalog.has(e.source_id)) && c.strategy.source_ids.every(s => catalog.has(s)) &&
    (c.profile_source_id === null || catalog.has(c.profile_source_id));
  const evIds = new Set(ev.map(e => e.id));
  const hook = ev.find(e => e.kind === 'professional_hook' && catalog.has(e.source_id));
  // Content checks (audit M1): the cited pages, not only the evaluator's claims, must tie the person to the city and name them.
  const lite: EvLite[] = ev.map(e => ({ kind: e.kind, claim: e.claim, url: catalog.get(e.source_id)?.url ?? null, title: catalog.get(e.source_id)?.title ?? null }));
  const parts = area ? area.label.split(',').slice(1).map(x => x.trim()).filter(Boolean) : [];
  const lastPart = parts[parts.length - 1] ?? ''; const country = /^[A-Za-z]{2}$/.test(lastPart) ? lastPart.toLowerCase() : parts.some(x => normPlace(x) === 'argentina') ? 'ar' : null;
  const cityOk = !area || cityEvidenceOk(lite, area.name, country, parts);
  const idOk = identityOk(lite, c.full_name, c.organization);
  return [
    { key: 'identity', passed: !!c.profile_source_id && catalog.has(c.profile_source_id) && ev.some(e => catalog.has(e.source_id) && (e.kind === 'identity' || e.source_id === c.profile_source_id)) && idOk, reason: 'Individual identity backed by a cited source', code: 'identity' },
    where.kind === 'city'
      ? { key: 'local', passed: (remote || c.city_supported) && ev.some(e => e.kind === 'location' && catalog.has(e.source_id)) && cityOk, reason: 'Documented link to the target city (not inferred from company HQ)', code: 'city' }
      : where.kind === 'near'
        ? { key: 'local', passed: remote ? (locCited(where.name) || (ev.some(e => e.kind === 'location' && catalog.has(e.source_id)) && cityOk)) : c.city_supported && locCited(where.name), reason: `Documented link to ${where.name}, about ${where.km} km from ${area!.name} (distance computed from the town list, not from the source)`, code: 'near', params: { place: where.name, km: where.km, city: area!.name } }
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
  /** manual: only hand-contact channels (website/profile/GitHub). direct: has a published email or WhatsApp. */
  /** dims: the model's scores with `timing` recomputed in code; flat: the model's scores were the default pattern (tie-break only). */
  dims?: Cand['dimensions']; flat?: boolean;
  decision: Decision; manual?: boolean; direct?: boolean; near_miss?: boolean; reason: string; reason_code?: string; reason_params?: GParams; place?: string | null; place_km?: number | null;
};

/**
 * `opts.researchText`: the research the evaluator read; emails and numbers must appear in it literally (always passed by the run).
 * `opts.observed`: contact points the server's page reader saw in the person's own/cited pages (provenance 'page'; see validateObserved).
 */
export function decide(cands: Cand[], catalog: Map<string, Source>, blockedKeys: Set<string>, batchSize: number, area: Area | null = null, opts: { affinity?: AffinityPrefs; remote?: boolean; researchText?: string; observed?: (c: Cand) => ObservedPoint[] | undefined; onNameDrop?: (c: Cand) => void; shared?: Set<string>; bounced?: Set<string>; today?: Date } = {}): Scored[] {
  const seen = new Set<string>();
  const scored: Scored[] = [];
  for (const c of cands) {
    const key = identityKey(c, catalog);
    const dup = seen.has(key); seen.add(key);
    const gates = professionalGates(c, catalog, blockedKeys.has(key), area, !!opts.remote);
    const where = placeOf(c, area);
    // Complementary candidates (docs/PLAN-COMPLEMENTARIOS.md): same verification as everyone, plus the person's own role/organization/claims must name a chosen discipline.
    const isComp = !!opts.affinity && opts.affinity.mode !== 'same' && c.strategy.key === 'complementary_expertise';
    if (isComp) { const okc = complementOk(opts.affinity!, [c.role, c.organization, ...c.evidence.filter(e => e.kind === 'professional_hook').map(e => e.claim)]); gates.push({ key: 'complement', passed: okc, reason: okc ? 'Their work matches a complementary discipline you chose' : 'Their work does not match a complementary discipline you chose', code: okc ? 'ok' : 'no' }); }
    gates.push({ key: 'not_duplicate', passed: !dup, reason: dup ? 'Duplicate identity within this run' : 'Unique within this run', code: dup ? 'dup' : 'unique' });
    const tm = timingFromDates(c.evidence, catalog, opts.today ?? new Date());
    const dims = { ...c.dimensions, timing: { ...c.dimensions.timing, value: tm.value, reason: tm.reason } };
    const flat = isFlatDims(c.dimensions as Dims);
    const base = baseScore(dims);
    const thr: Gate[] = [
      { key: 'threshold_goal', passed: c.dimensions.goal.value >= RING_MIN[3], reason: `Topic fit with your goal ${c.dimensions.goal.value}${ringOf(c.dimensions.goal.value) ? ` (${RING_LABEL[ringOf(c.dimensions.goal.value)!]})` : ''}; min ${RING_MIN[3]}`, code: 'v', params: { v: c.dimensions.goal.value, min: RING_MIN[3], ring: ringOf(c.dimensions.goal.value) ?? 0 } },
      { key: 'threshold_base', passed: base >= MIN_BASE, reason: `Overall score ${base} (min ${MIN_BASE})`, code: 'v', params: { v: base, min: MIN_BASE } },
      { key: 'threshold_evidence', passed: c.dimensions.evidence.value >= 60, reason: `Evidence ${c.dimensions.evidence.value} (min 60)`, code: 'v', params: { v: c.dimensions.evidence.value, min: 60 } },
      { key: 'threshold_mutual', passed: c.dimensions.mutual.value >= (isComp ? 70 : 60), reason: `Mutual value ${c.dimensions.mutual.value} (min ${isComp ? 70 : 60})`, code: 'v', params: { v: c.dimensions.mutual.value, min: isComp ? 70 : 60 } },
    ];
    const why: string[] = [];
    let channels = validChannels(c, catalog, why, { researchText: opts.researchText, observed: opts.observed?.(c), onNameDrop: () => opts.onNameDrop?.(c), shared: opts.shared, bounced: opts.bounced });
    const failedPro = gates.find(g => !g.passed);
    const failedThrs = thr.filter(g => !g.passed);
    const failedThr = failedThrs[0];
    const profileUrl = c.profile_source_id ? catalog.get(c.profile_source_id)?.url ?? null : null;
    const fromProfile = profilePoint(profileUrl, c.profile_source_id);
    // Owner's rule: a missing email/WhatsApp never blocks a person (only ranks them last); only having NO way at all to reach them (no site, no public profile) does. The draft is written afterwards for the selected, so it is not required here.
    const passesPro = !failedPro && !failedThr;
    // The identity source itself is a real catalog URL: when it is a social profile (LinkedIn /in/…), it is a channel too.
    // Without any other channel it is only used, as before, for a person who passes everything and has a draft (else: pending contact).
    if (fromProfile && fromProfile.kind !== 'profile' && (channels.length || passesPro)) channels = sortPoints([...channels, fromProfile]);
    // Legacy fallback: no channel at all, but a verified person with a public (non-social) page; the USER contacts them by hand from it.
    if (!channels.length && passesPro && fromProfile) channels = [fromProfile];
    // Near miss: exactly one score threshold failed, by NEAR_MISS points or less, and every identity/location/source gate passed.
    const gap = (g: Gate) => Number(g.params?.min ?? 0) - Number(g.params?.v ?? 0);
    const nearMiss = !failedPro && failedThrs.length === 1 && failedThr.key !== 'threshold_goal' && gap(failedThr) <= NEAR_MISS && (ringOf(c.dimensions.goal.value) ?? 9) <= 2 && !!c.body?.trim() && isHttps(profileUrl);
    if (nearMiss && !channels.length && fromProfile) channels = [fromProfile];
    const manual = isManualOnly(channels);
    const direct = hasDirect(channels);
    const legacy = channels.length > 0 && channels.every(x => x.kind === 'profile');
    const kinds = channels.map(x => x.kind).join(' + ');
    const channelGate: Gate = { key: 'direct_channel', passed: channels.length > 0, code: legacy ? 'profile' : channels.length ? 'ok' : 'none', params: { kinds, why: why.join('; ') }, reason: legacy ? 'No published contact point; public profile available for contacting by hand' : channels.length ? `Published ${kinds} with source` : 'No published contact point with a source was found' };
    const all = [...gates, ...thr, channelGate];
    let decision: Decision; let reason: string; let rc = 'valid'; let rp: GParams = {};
    if (failedPro) { decision = 'rejected'; reason = `Failed gate "${failedPro.key}": ${failedPro.reason}`; rc = 'failed_gate'; rp = { gate: failedPro.key }; }
    else if (nearMiss) { decision = 'rejected'; reason = `Almost: ${failedThr.reason}`; rc = 'near_miss'; rp = { gate: failedThr.key }; }
    else if (failedThr) { decision = 'rejected'; reason = `Below threshold: ${failedThr.reason}`; rc = 'below_threshold'; rp = { gate: failedThr.key }; }
    else if (!channels.length) { decision = 'rejected'; reason = 'Passes every professional gate but there is no way to reach them: no email, WhatsApp, site or public profile'; rc = 'failed_gate'; rp = { gate: 'direct_channel' }; }
    else { decision = 'reserve'; reason = 'Valid candidate; awaiting ranking'; rc = 'valid'; }
    scored.push({ c, key, gates: all, channels, base, dims, flat, decision, manual, direct, near_miss: nearMiss, reason, reason_code: rc, reason_params: rp, place: where.kind === 'near' ? where.name : null, place_km: where.kind === 'near' ? where.km : null });
  }
  rank(scored, batchSize);
  return scored;
}

/** Ranks the valid ('reserve') candidates: affinity ring first, then score. Only rings 1-2 can be recommended; ring 3 stays in reserve. */
/** Channel priority (owner's rule): published email first, WhatsApp second, then other messaging channels (LinkedIn…), then hand-contact pages. */
export const tierOf = (s: Scored) => (s.channels.some(c => isTrustedEmail(c)) ? 0 : s.channels.some(c => c.kind === 'whatsapp') ? 1 : s.manual ? 3 : 2);
/** Own site or contact page among the verified channels: a place where an email or WhatsApp can be published. */
export const hasOwnSite = (s: Scored) => s.channels.some(c => c.kind === 'website' || c.kind === 'contact_form');
export function rank(scored: Scored[], batchSize: number) {
  const valid = scored.filter(s => s.decision === 'reserve').sort((a, b) =>
    tierOf(a) - tierOf(b) || // email, then WhatsApp, then the rest
    (ringOf(a.c.dimensions.goal.value) ?? 9) - (ringOf(b.c.dimensions.goal.value) ?? 9) ||
    Math.floor(b.base / 5) - Math.floor(a.base / 5) || // scores within the same 5-point band count as similar: then the model's default-pattern scores lose, then the person with an own site (more likely to publish an email)
    Number(!!a.flat) - Number(!!b.flat) ||
    Number(hasOwnSite(b)) - Number(hasOwnSite(a)) ||
    b.base - a.base || b.c.dimensions.evidence.value - a.c.dimensions.evidence.value || (a.place_km ?? 0) - (b.place_km ?? 0) || a.key.localeCompare(b.key));
  const top = Math.min(Math.max(1, batchSize), 5); let n = 0; // the owner's "how many to select" setting (1-5)
  for (const s of valid) {
    const ring = ringOf(s.c.dimensions.goal.value) ?? 3;
    if (ring <= 2 && n < top) { n++; s.decision = 'selected'; s.reason = `Selected #${n}: ${RING_LABEL[ring as 1 | 2]} (topic fit ${s.c.dimensions.goal.value}), score ${s.base}, direct channel with source`; s.reason_code = s.manual ? 'selected_manual' : 'selected'; s.reason_params = { n, ring, goal: s.c.dimensions.goal.value, base: s.base }; }
    else if (ring === 3) { s.decision = 'reserve'; s.reason = `Community connector (topic fit ${s.c.dimensions.goal.value}): useful for introductions, never recommended first`; s.reason_code = 'connector'; s.reason_params = { goal: s.c.dimensions.goal.value }; }
    else { s.decision = 'reserve'; s.reason = `Valid but outside the ${top}-slot cap (score ${s.base}); kept in reserve`; s.reason_code = 'cap'; s.reason_params = { top, base: s.base }; }
  }
}
