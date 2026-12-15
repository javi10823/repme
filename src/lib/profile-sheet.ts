/**
 * Pure model of the "Descargar ficha (PDF)" sheet of one opportunity (src/components/repme/ProfileSheet.tsx).
 * Everything here comes from the OpportunityView; nothing is invented. The model never carries contact data:
 * no email, phone, WhatsApp, channel, source URL or domain, message or subject. Free texts written by the evaluator
 * (claims, reasons, strategy) go through `scrub`, which drops any email, URL, domain or phone number they may quote.
 */
import type { DimensionKey, EvidenceView, OpportunityView, StrategyView } from '@/types/ui';
import { WEIGHTS } from './score-weights';
import { ringOf, type Ring } from './affinity';

export const SHEET_DIMS: DimensionKey[] = ['goal', 'mutual', 'evidence', 'timing', 'feasibility'];
const MAX_WEIGHT = Math.max(...Object.values(WEIGHTS));

// ---------- Text hygiene ----------
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
// Bare domains such as estudio.com.ar or foo.io/path (a known TLD at the end, so "S.A." or "3.5" are kept).
const DOMAIN = /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|ar|ai|co|dev|app|edu|gob|gov|info|biz|me|tech|uy|cl|mx|es|br|pe|py|bo|ec|ve|us|uk|de|fr|it)\b(?:\/[^\s<>"')\]]*)?/gi;
const PHONE = /\+?\d[\d\s().-]{6,}\d/g;
const notPhone = (s: string) =>
  /^\d{4}-\d{2}(-\d{2})?$/.test(s) || /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(s) || /^\d{4}\s*-\s*\d{4}$/.test(s) || /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s);

/** Removes emails, URLs, bare domains and phone numbers from a free text; collapses the leftovers. */
export function scrub(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(EMAIL, '')
    .replace(URL_RE, '')
    .replace(DOMAIN, '')
    .replace(PHONE, m => (m.replace(/\D/g, '').length >= 8 && !notPhone(m.trim()) ? '' : m))
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/([,;:])\1+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;:.-]+|[\s,;:-]+$/g, '')
    .trim();
}

/** True if the text still holds an email, URL, domain or phone number (used by the tests over the whole model). */
export function leaksContact(text: string): boolean {
  if (EMAIL.test(text) || URL_RE.test(text)) { EMAIL.lastIndex = 0; URL_RE.lastIndex = 0; return true; }
  EMAIL.lastIndex = 0; URL_RE.lastIndex = 0;
  const dom = text.match(DOMAIN); if (dom?.length) return true;
  return (text.match(PHONE) ?? []).some(m => m.replace(/\D/g, '').length >= 8 && !notPhone(m.trim()));
}

// ---------- Generic source type (never the URL) ----------
export type SourceType = 'own_site' | 'news' | 'institution' | 'event' | 'code' | 'profile' | 'media' | 'web';
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const NEWS = /(news|noticia|diario|periodico|lacapital|clarin|lanacion|infobae|pagina12|perfil\.com|ambito|cronista|rosario3|eldiario|lavoz|losandes|eltribuno|telam|prensa|press|revista|magazine|blog)/;
const EVENT = /(eventbrite|meetup|sympla|lu\.ma|evento|event|congreso|jornada|summit|conf|feria|expo|hackathon)/;
const MEDIA = /(youtube|youtu\.be|vimeo|spotify|podcast|ivoox|soundcloud)/;
const CODE = /(github|gitlab|bitbucket|npmjs|pypi)/;
const PROFILE = /(linkedin|twitter|x\.com|instagram|facebook|about\.me|behance|dribbble|medium\.com)/;
const INST = /(\.gob\.|\.gov\.|\.gob$|\.gov$|\.edu\.|\.edu$|\.ac\.|universidad|unr\.|utn\.|conicet|municipalidad|camara|colegio|consejo)/;

/** Generic kind of a source, from its host (and title as a fallback). The host itself never leaves this function. */
export function sourceType(url: string | null | undefined, title: string | null | undefined, organization: string | null | undefined): SourceType {
  let host = '';
  try { host = url ? new URL(url).hostname.replace(/^www\./, '').toLowerCase() : ''; } catch { host = ''; }
  const hay = host || norm(title ?? '');
  if (!hay) return 'web';
  if (CODE.test(hay)) return 'code';
  if (PROFILE.test(hay)) return 'profile';
  if (MEDIA.test(hay)) return 'media';
  if (host && organization) {
    const label = host.split('.')[0].replace(/-/g, '');
    const words = norm(organization).split(/[^a-z0-9]+/).filter(w => w.length >= 4);
    if (words.some(w => label.includes(w)) || (label.length >= 4 && norm(organization).replace(/[^a-z0-9]/g, '').includes(label))) return 'own_site';
  }
  if (INST.test(hay)) return 'institution';
  if (EVENT.test(hay)) return 'event';
  if (NEWS.test(hay)) return 'news';
  return 'web';
}

// ---------- Dates ----------
/** Parses the evidence date when it is ISO-like (2026, 2026-09, 2026-09-12). Free text dates are treated as undated. */
export function parseEvDate(s: string | null | undefined): Date | null {
  const m = /^\s*(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/.exec(s ?? '');
  if (!m) return null;
  const y = +m[1], mo = m[2] ? +m[2] - 1 : 0, d = m[3] ? +m[3] : 1;
  if (y < 1990 || y > 2100 || mo > 11 || d > 31) return null;
  return new Date(Date.UTC(y, mo, d));
}
const DAY = 86_400_000;

// ---------- Charts ----------
/** Radar vertex for axis i of n at fraction f (0..1), first axis pointing up. */
export function radarPoint(i: number, n: number, f: number, cx: number, cy: number, r: number): [number, number] {
  const a = -Math.PI / 2 + i * 2 * Math.PI / n;
  const round = (x: number) => Math.round(x * 100) / 100;
  return [round(cx + Math.cos(a) * r * f), round(cy + Math.sin(a) * r * f)];
}
export function radarPolygon(values: (number | null)[], cx: number, cy: number, r: number): [number, number][] {
  return values.map((v, i) => radarPoint(i, values.length, clamp01((v ?? 0) / 100), cx, cy, r));
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export type DimRow = { key: DimensionKey; weight: number; value: number | null; reason: string; points: number; trackPct: number };
/** One row per criterion: value 0..100, weight, the points it adds (value × weight / 100) and the bar length (weight relative to the heaviest). */
export function weightBars(o: Pick<OpportunityView, 'dimensions'>): DimRow[] {
  return SHEET_DIMS.map(key => {
    const d = o.dimensions?.[key];
    const value = typeof d?.value === 'number' && Number.isFinite(d.value) ? Math.max(0, Math.min(100, Math.round(d.value))) : null;
    const weight = WEIGHTS[key];
    return { key, weight, value, reason: scrub(d?.reason), points: value == null ? 0 : Math.round(value * weight) / 100, trackPct: Math.round(weight / MAX_WEIGHT * 1000) / 10 };
  });
}

// ---------- Why connect ----------
export type ConnectReason =
  | { kind: 'local'; place: string }
  | { kind: 'affinity'; ring: 1 | 2; value: number }
  | { kind: 'strategy'; key: StrategyView['key'] };
/** Up to three deterministic reasons; each one is left out when its data is missing. */
export function connectReasons(o: Pick<OpportunityView, 'evidence' | 'place' | 'city' | 'dimensions' | 'strategy_key' | 'gates'>): ConnectReason[] {
  const out: ConnectReason[] = [];
  const place = scrub((o.place || o.city || '').split(',')[0]);
  const localGate = o.gates?.find(g => g.key === 'local');
  if (place && (o.evidence ?? []).some(e => e.kind === 'location') && localGate?.passed !== false) out.push({ kind: 'local', place });
  const g = o.dimensions?.goal?.value; const ring = ringOf(g);
  if ((ring === 1 || ring === 2) && typeof g === 'number') out.push({ kind: 'affinity', ring, value: Math.round(g) });
  if (o.strategy_key) out.push({ kind: 'strategy', key: o.strategy_key });
  return out;
}

// ---------- Evidence ----------
export type SheetEvidence = { id: string; kind: EvidenceView['kind']; claim: string; date: string | null; source: SourceType };
export const MAX_SHEET_EVIDENCE = 4;
const KIND_ORDER: EvidenceView['kind'][] = ['identity', 'professional_hook', 'location', 'business_signal'];

export type Timeline = {
  /** Fractions 0..1 along the axis. */
  points: number[]; today: number; windowStart: number;
  months: { x: number; month: number; year: number }[];
  /** Days since the most recent dated fact (null without dated facts). */
  lastDays: number | null;
};
/** Time axis from at least ~4 months before today (or the earliest fact, capped at a year) to a little after today. */
export function timeline(dates: Date[], today: Date): Timeline {
  const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const past = dates.map(d => d.getTime()).filter(x => x <= t0 + DAY);
  const earliest = Math.max(Math.min(t0 - 120 * DAY, ...past), t0 - 365 * DAY);
  const s = new Date(earliest); const start = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1);
  const end = t0 + 15 * DAY;
  const x = (ms: number) => Math.round(clamp01((ms - start) / (end - start)) * 1000) / 1000;
  const months: Timeline['months'] = [];
  for (let m = new Date(start); m.getTime() <= end; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) months.push({ x: x(m.getTime()), month: m.getUTCMonth(), year: m.getUTCFullYear() });
  const last = past.length ? Math.max(...past) : null;
  return { points: past.map(x).sort((a, b) => a - b), today: x(t0), windowStart: x(t0 - 30 * DAY), months, lastDays: last == null ? null : Math.max(0, Math.round((t0 - last) / DAY)) };
}

// ---------- The whole sheet ----------
export type SheetModel = {
  name: string; role: string; organization: string; place: string;
  score: number; ring: Ring | null; goal: number | null; adjustment: number;
  identityOk: boolean; nEvidence: number; nSources: number;
  dims: DimRow[];
  hook: string; youBring: string; theyBring: string;
  reasons: ConnectReason[];
  evidence: SheetEvidence[];
  confidence: { value: number | null; level: 'high' | 'medium' | 'low' | null; aboutPerson: number; dated: number; sourceTypes: number };
  timing: number | null; timeline: Timeline;
  gates: { key: string; passed: boolean }[];
};

export const confidenceLevel = (v: number | null): SheetModel['confidence']['level'] => (v == null ? null : v >= 80 ? 'high' : v >= 60 ? 'medium' : 'low');

export function sheetModel(o: OpportunityView, nSources: number, today = new Date()): SheetModel {
  const dims = weightBars(o);
  const ev = o.evidence ?? [];
  const items = ev.map(e => ({ id: e.id, kind: e.kind, claim: scrub(e.claim), date: parseEvDate(e.date), source: sourceType(e.source?.url, e.source?.title, o.organization) }));
  const shown = items.filter(e => e.claim)
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0))
    .slice(0, MAX_SHEET_EVIDENCE)
    .map(e => ({ id: e.id, kind: e.kind, claim: e.claim, date: e.date ? e.date.toISOString().slice(0, 10) : null, source: e.source }));
  const dated = items.filter(e => e.date).map(e => e.date as Date);
  const evVal = dims.find(d => d.key === 'evidence')?.value ?? null;
  const s = o.strategy;
  return {
    name: scrub(o.full_name), role: scrub(o.role), organization: scrub(o.organization), place: scrub(o.place || o.city),
    score: Math.round(o.final_score), ring: ringOf(o.dimensions?.goal?.value), goal: dims[0].value, adjustment: Math.round(o.feedback_adjustment ?? 0),
    identityOk: !!o.gates?.find(g => g.key === 'identity')?.passed,
    nEvidence: ev.length, nSources: Math.max(0, nSources | 0),
    dims,
    hook: scrub(s?.why_this_person), youBring: scrub(s?.value_we_offer), theyBring: scrub(s?.value_for_user),
    reasons: connectReasons(o),
    evidence: shown,
    confidence: { value: evVal, level: confidenceLevel(evVal), aboutPerson: ev.filter(e => e.kind !== 'business_signal').length, dated: dated.length, sourceTypes: new Set(items.map(e => e.source)).size },
    timing: dims.find(d => d.key === 'timing')?.value ?? null,
    timeline: timeline(dated, today),
    gates: (o.gates ?? []).map(g => ({ key: g.key, passed: !!g.passed })),
  };
}

/** Suggested PDF name (document.title while printing): "<prefix> - <name>", without characters a file name cannot hold. */
export function sheetDocTitle(prefix: string, name: string): string {
  const clean = name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return clean ? `${prefix} - ${clean}` : prefix;
}
