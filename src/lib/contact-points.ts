/**
 * Contact points of a person: deterministic validation of what the model returned, recommendation order and dedupe.
 * Pure and client-safe (no server-only imports): the server validates and ranks, the panel reuses `channelRank` for old rows.
 * Rule of thumb: an invalid point is DROPPED, never corrected (we never show or "fix" made-up contact data).
 */
import { nameRemainderOk, nameTokens } from './name-tokens';

export const CONTACT_KINDS = ['email', 'whatsapp', 'phone', 'website', 'contact_form', 'linkedin', 'github', 'x', 'instagram', 'calendar', 'other'] as const;
export type ContactKind = typeof CONTACT_KINDS[number];
/** 'profile' = legacy manual channel (a public URL that is not a known social profile). Kept for old rows and as a last fallback. */
export type StoredKind = ContactKind | 'profile';
export type Confidence = 'high' | 'medium' | 'low';
/** 'page' = observed by the server's page reader (src/lib/page-reader.ts) in the HTML of a public page, never proposed by the model. */
export type Provenance = 'web' | 'user' | 'apollo' | 'fixture' | 'page';
export type ContactPoint = {
  kind: StoredKind; value: string; url: string | null; label: string;
  source_id: string | null; source_url: string | null; attribution: string;
  confidence: Confidence; sendable: boolean; provenance: Provenance;
  /** Mailbox check by the paid verifier (email only; absent = never checked). Informational: it never blocks a send. */
  mailbox?: MailboxState;
  /** The email was published on the person's own verified site (not on someone else's page). Absent on old rows. */
  own_site?: boolean;
};
export type MailboxState = 'valid' | 'unconfirmed' | 'bad';
/** ZeroBounce status → what the UI says: valid = verified; catch-all/unknown = could not confirm; invalid/spamtrap/abuse/do_not_mail = the verifier says it will bounce or harm. */
export const mailboxStateOf = (status: string): MailboxState | null =>
  status === 'valid' ? 'valid' : status === 'catch-all' || status === 'unknown' ? 'unconfirmed' : ['invalid', 'spamtrap', 'abuse', 'do_not_mail'].includes(status) ? 'bad' : null;
/** What the model returns (BatchSchema.contact_channels). */
export type RawPoint = { kind: string; value: string; url: string | null; source_id: string; attribution: string; confidence: string };
type Src = { id: string; url: string | null };
/**
 * A contact point the server itself observed in a page it downloaded (src/lib/page-extract.ts). `source_url` is the page where it
 * was seen. `via` says how (decoded Cloudflare, JSON-LD, mailto…). `own` = the page belongs to the person's own site (decided by the
 * reader from the identity source and the person's name). `confidence` is the extractor's hint; validation can only lower it.
 */
export type ObservedPoint = {
  kind: ContactKind; value: string; url: string | null; label: string; source_url: string;
  via: 'mailto' | 'jsonld' | 'cfemail' | 'text' | 'at_pattern' | 'link' | 'form';
  own: boolean; confidence: Confidence;
};

export const MAX_POINTS = 6;

// ---------- recommendation order (docs/diseno-contacto.md §1, decided: generic email goes below LinkedIn) ----------

/**
 * Rank of a channel: lower is better. email high > WhatsApp > LinkedIn (high/medium) > email medium > form > calendar > X >
 * Instagram > LinkedIn low > website > GitHub > phone > other > legacy profile. Missing confidence (old rows) counts as high.
 */
export function channelRank(kind: string, confidence?: Confidence | null): number {
  const conf = confidence ?? 'high';
  switch (kind) {
    case 'email': return conf === 'high' ? 0 : conf === 'medium' ? 3 : 90;
    case 'whatsapp': return 1;
    case 'linkedin': return conf === 'low' ? 8 : 2;
    case 'contact_form': return 4;
    case 'calendar': return 5;
    case 'x': return 6;
    case 'instagram': return 7;
    case 'website': return 9;
    case 'github': return 10;
    case 'phone': return 11;
    case 'other': return 12;
    case 'profile': return 13;
    default: return 99;
  }
}
const CONF_ORDER: Record<Confidence, number> = { high: 0, medium: 1, low: 2 };

/** Stable sort by recommendation order (then confidence), drop duplicates, keep at most MAX_POINTS. */
export function sortPoints(points: ContactPoint[]): ContactPoint[] {
  const seen = new Set<string>(); const out: ContactPoint[] = [];
  const sorted = points.map((p, i) => ({ p, i })).sort((a, b) =>
    channelRank(a.p.kind, a.p.confidence) - channelRank(b.p.kind, b.p.confidence) || CONF_ORDER[a.p.confidence] - CONF_ORDER[b.p.confidence] || a.i - b.i);
  for (const { p } of sorted) {
    const k = dedupeKey(p);
    if (seen.has(k)) continue;
    seen.add(k); out.push(p);
    if (out.length >= MAX_POINTS) break;
  }
  return out;
}
export const pointKey = (p: { kind: string; value: string; url?: string | null }) => dedupeKey(p as ContactPoint);
const dedupeKey = (p: ContactPoint) => {
  if (p.kind === 'email') return `email:${p.value.toLowerCase()}`;
  if (p.kind === 'whatsapp' || p.kind === 'phone') return `${p.kind}:${p.value.replace(/\D/g, '')}`;
  return `url:${urlKey(p.url ?? p.value) ?? p.value}`;
};

/** The server's recommended channel: the first by recommendation order, or null. */
export const recommendedOf = (points: ContactPoint[]): StoredKind | null => sortPoints(points)[0]?.kind ?? null;
/** Kinds that only allow contacting by hand from a page (no messaging inside the channel). */
export const MANUAL_KINDS: ReadonlySet<string> = new Set(['profile', 'website', 'other', 'github']);
export const isManualOnly = (points: ContactPoint[]) => points.length > 0 && points.every(p => MANUAL_KINDS.has(p.kind));
/** A shared company mailbox (info@, hello@, contacto@…): reaches the company's reception, not the person. */
export const isGenericEmail = (p: { kind: string; value?: string | null }) => p.kind === 'email' && GENERIC_LOCAL.test(String(p.value ?? '').split('@')[0].toLowerCase());
/** Has a published personal email or WhatsApp (a "real" direct channel). A shared mailbox does not count: it bounced for the owner (non-existent mailbox) and is not the person. */
/** An email only counts when its confidence is high (an address found on someone else's page, or that bounced before, is medium: it does not outrank WhatsApp or stop the reader). Old rows without confidence count as high. */
export const isTrustedEmail = (p: { kind: string; value?: string | null; confidence?: Confidence | null }) => p.kind === 'email' && !isGenericEmail(p) && (p.confidence ?? 'high') === 'high';
export const hasDirect = (points: ContactPoint[]) => points.some(p => isTrustedEmail(p) || p.kind === 'whatsapp');

// ---------- helpers ----------

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;
const OBFUSCATED = /\[\s*at\s*\]|\(\s*at\s*\)|\{\s*at\s*\}|\sat\s|\[\s*dot\s*\]|\(\s*dot\s*\)|\sdot\s|\[\s*arroba\s*\]|\(\s*arroba\s*\)|email[-_ ]?protect|cdn-cgi|\.(png|jpe?g|gif|svg|webp)$/i;
const GENERIC_LOCAL = /^(info|informes|informacion|hola|hello|hi|hey|contacto|contact|contactenos|contactanos|contactus|ventas|sales|admin|administracion|office|oficina|team|equipo|prensa|press|media|support|soporte|ayuda|help|consultas|mail|email|correo|comercial|rrhh|hr|jobs|careers|empleo|empleos|marketing|general|recepcion|reservas|booking|bookings|secretaria|staff|webmaster|newsletter|partners|business|negocios)([._+-].*)?$/i;
/** Shared mailbox names (info@, hola@, contacto@…): never a person's own address. */
export const GENERIC_MAILBOX = GENERIC_LOCAL;
const NOREPLY = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?)([._+-].*)?$/i;
const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'emailondeck.com', 'mohmal.com']);
/** Hosts that are never the person's own page: an email found there is at most "medium". */
const THIRD_PARTY = ['facebook.com', 'x.com', 'twitter.com', 'instagram.com', 'medium.com', 'eventbrite.com', 'luma.com', 'lu.ma', 'meetup.com', 'youtube.com', 'github.com', 'sessionize.com', 'crunchbase.com', 'wikipedia.org'];

const isHost = (h: string, d: string) => h === d || h.endsWith(`.${d}`);
export const isEmail = (v: string) => EMAIL_RE.test(v) && v.length <= 254 && !v.includes('..');
/** Template/placeholder/tracking addresses that sites ship by accident (never a person's channel). */
const PLACEHOLDER_DOMAINS = /^(example\.(com|org|net)|domain\.(com|tld)|yourdomain\.com|your-domain\.com|tudominio\.com|midominio\.com|dominio\.com|test\.com|company\.com|empresa\.com|website\.com|sitio\.com|localhost|sentry\.io|.*\.sentry\.io|wixpress\.com|.*\.wixpress\.com|sentry-next\.wixpress\.com|godaddy\.com|squarespace\.com|.*\.png|.*\.jpe?g|.*\.gif|.*\.svg|.*\.webp)$/i;
const PLACEHOLDER_LOCAL = /^(tu|tuemail|tucorreo|tunombre|tu\.?nombre|tu\.?email|your|youremail|yourname|your\.?name|your\.?email|name|nombre|email|correo|user|usuario|username|john\.?doe|jane\.?doe|juan\.?perez|someone|somebody|test|prueba|xxx+|abc|ejemplo|example)$/i;
export const isPlaceholderEmail = (email: string) => {
  const [local, domain] = email.toLowerCase().split('@');
  return !domain || PLACEHOLDER_DOMAINS.test(domain) || PLACEHOLDER_LOCAL.test(local) || /\.(png|jpe?g|gif|svg|webp|css|js)$/i.test(email);
};
const bareHost = (u: URL) => u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');

function httpsUrl(v: string | null | undefined): URL | null {
  const s = String(v ?? '').trim();
  if (!/^https:\/\//i.test(s) || /\s/.test(s)) return null;
  try { const u = new URL(s); return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password ? u : null; } catch { return null; }
}
/** Comparable key for a URL: host without www/m (any LinkedIn country subdomain → linkedin.com) + path without trailing slash. */
export function urlKey(v: string | null | undefined): string | null {
  const u = httpsUrl(v); if (!u) return null;
  let h = bareHost(u); if (isHost(h, 'linkedin.com')) h = 'linkedin.com';
  let path = u.pathname; try { path = decodeURIComponent(path); } catch { /* keep encoded */ }
  return `${h}${path.replace(/\/+$/, '')}`.toLowerCase();
}
/** "example.com" from "a.b.example.com"; keeps 3 labels for "estudio.com.ar"-style second-level domains. */
export function registrable(host: string): string {
  const p = host.toLowerCase().replace(/^www\./, '').split('.');
  if (p.length <= 2) return p.join('.');
  const sld = p[p.length - 2];
  return (p[p.length - 1].length === 2 && /^(com|org|net|gob|gov|edu|co|ac|nom|mil|int)$/.test(sld) ? p.slice(-3) : p.slice(-2)).join('.');
}
/** Hosts where each subdomain is a different owner (ana.github.io ≠ bruno.github.io). */
const MULTI_TENANT = ['github.io', 'gitlab.io', 'wixsite.com', 'blogspot.com', 'wordpress.com', 'netlify.app', 'vercel.app', 'pages.dev', 'carrd.co', 'notion.site', 'webflow.io', 'substack.com', 'medium.com', 'weebly.com', 'square.site', 'framer.website', 'super.site', 'herokuapp.com', 'glitch.me', 'neocities.org'];
/** Who owns a host: the registrable domain, or the full subdomain on multi-tenant hosting. */
export function siteKey(host: string): string {
  const h = host.toLowerCase().replace(/^(www|m)\./, '').replace(/\.$/, '');
  return MULTI_TENANT.some(d => h.endsWith(`.${d}`)) ? h : registrable(h);
}
const shortLabel = (u: URL) => { const s = `${bareHost(u)}${u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')}`; return s.length > 48 ? `${s.slice(0, 47)}…` : s; };
const minConf = (a: Confidence, b: Confidence): Confidence => (CONF_ORDER[a] >= CONF_ORDER[b] ? a : b);
const asConf = (v: string): Confidence | null => (v === 'high' || v === 'medium' || v === 'low' ? v : null);

/** Digits of an international number (8–15, no leading 0), or null. Accepts "+54 9 341 …", "00 54 …", wa.me/…, api.whatsapp.com/send?phone=… */
export function intlDigits(v: string | null | undefined): string | null {
  let s = String(v ?? '').trim();
  const wa = s.match(/wa\.me\/\+?(\d[\d\s().-]*)/i) ?? s.match(/whatsapp\.com\/send\/?\?(?:.*&)?phone=\+?(\d+)/i);
  let intl = !!wa;
  if (wa) s = wa[1];
  else {
    s = s.replace(/^tel:/i, '').trim();
    if (/[A-Za-z]/.test(s)) return null;
    if (s.startsWith('+')) intl = true;
    else if (s.startsWith('00')) { intl = true; s = s.slice(2); }
  }
  const d = s.replace(/\D/g, '');
  if (d.length < 8 || d.length > 15 || d.startsWith('0')) return null;
  // A bare national number ("341 555-0199") is not international: only accept it when it is long enough to carry a country code.
  return intl || d.length >= 11 ? d : null;
}
/** Phone-like tokens published in a text, as digits (wa.me links included). */
function publishedNumbers(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:wa\.me\/|phone=)?\+?\d[\d\s().-]{6,}\d/g)) {
    const raw = m[0]; const d = (raw.trim().startsWith('00') ? raw.trim().slice(2) : raw).replace(/\D/g, '');
    if (d.length >= 8) out.add(d);
  }
  return out;
}

type ProfileRule = { kind: 'linkedin' | 'github' | 'x' | 'instagram'; ok: (u: URL) => boolean };
const seg = (u: URL) => u.pathname.split('/').filter(Boolean);
const PROFILE_RULES: ProfileRule[] = [
  { kind: 'linkedin', ok: u => isHost(bareHost(u), 'linkedin.com') && (() => { const s = seg(u); return s.length === 2 && (s[0] === 'in' || s[0] === 'pub') && /^[\w%.-]{2,100}$/.test(s[1]); })() },
  { kind: 'github', ok: u => bareHost(u) === 'github.com' && (() => { const s = seg(u); return s.length === 1 && /^[A-Za-z0-9-]{1,39}$/.test(s[0]) && !GH_RESERVED.has(s[0].toLowerCase()); })() },
  { kind: 'x', ok: u => (bareHost(u) === 'x.com' || bareHost(u) === 'twitter.com') && (() => { const s = seg(u); return s.length === 1 && /^[A-Za-z0-9_]{1,15}$/.test(s[0]) && !X_RESERVED.has(s[0].toLowerCase()); })() },
  { kind: 'instagram', ok: u => bareHost(u) === 'instagram.com' && (() => { const s = seg(u); return s.length === 1 && /^[A-Za-z0-9._]{1,30}$/.test(s[0]) && !IG_RESERVED.has(s[0].toLowerCase()); })() },
];
const GH_RESERVED = new Set(['features', 'topics', 'search', 'explore', 'marketplace', 'pricing', 'login', 'join', 'about', 'sponsors', 'settings', 'notifications', 'collections', 'trending', 'events', 'enterprise', 'orgs', 'organizations', 'apps', 'security', 'site', 'contact', 'readme']);
const X_RESERVED = new Set(['home', 'search', 'explore', 'i', 'intent', 'share', 'hashtag', 'settings', 'notifications', 'messages', 'login', 'signup', 'tos', 'privacy', 'compose']);
const IG_RESERVED = new Set(['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'tv', 'direct', 'about', 'developer', 'legal']);
const SOCIAL_HOSTS = ['linkedin.com', 'lnkd.in', 'github.com', 'x.com', 'twitter.com', 'instagram.com', 'facebook.com', 'wa.me', 'whatsapp.com', 'tiktok.com', 'youtube.com'];
const CALENDAR_HOSTS = ['calendly.com', 'cal.com', 'zcal.co', 'savvycal.com', 'tidycal.com', 'calendar.app.google', 'meetings.hubspot.com', 'koalendar.com', 'youcanbook.me'];
export const isCalendarLink = (v: string | null | undefined) => { const u = httpsUrl(v); return !!u && isCalendarUrl(u); };
const isCalendarUrl = (u: URL) => {
  const h = bareHost(u);
  if (CALENDAR_HOSTS.some(d => isHost(h, d))) return seg(u).length >= 1 || h === 'calendar.app.google';
  if (h === 'calendar.google.com') return /\/(appointments|calendar\/appointments)/.test(u.pathname);
  if (h === 'outlook.office365.com' || h === 'outlook.office.com') return /\/bookings?\//i.test(u.pathname);
  return false;
};

/** The social kind of a profile URL (person profile path only: never feed/post/search), or null. */
export function socialProfileKind(v: string | null | undefined): ProfileRule['kind'] | null {
  const u = httpsUrl(v); if (!u) return null;
  return PROFILE_RULES.find(r => r.ok(u))?.kind ?? null;
}

// ---------- validation ----------

export type ValidateOpts = {
  /** Text of the research the evaluator read. Emails and numbers must appear in it literally. Omit only in tests of other rules. */
  researchText?: string;
  /** URL of the person's identity source (profile_source_id): an email published there counts as their own page. */
  profileUrl?: string | null;
  /**
   * Points the server's page reader observed in HTML it downloaded itself. For these ONLY, the literal-in-research rule and the
   * exact-catalog-URL rule are replaced by "the page is a catalog URL or a page of the same site", and the obfuscation regex does
   * not apply (the reader already decoded Cloudflare/entities exactly). Every other rule stays.
   */
  observed?: ObservedPoint[];
  /** The person's name and, when verified, their own site: an email from ANOTHER site must pass the "rest of the name" rule (src/lib/name-tokens.ts). */
  personName?: string | null;
  ownSiteUrl?: string | null;
  /** Called (once per dropped email, without the address) when the rule drops one. */
  onNameDrop?: () => void;
  /** Emails/numbers (pointKey) that two different people share in this run or among open rows: dropped here (docs/MOTOR-LOG.md 2026-12-16). Never persisted. */
  shared?: Set<string>;
  /** Lower-case emails that bounced for this user in the last 90 days: kept, but capped at medium confidence (a soft list, not a ban). */
  bounced?: Set<string>;
};

/**
 * Validates the model's contact points against the real source catalog. Every point needs a catalog source (https) and an attribution.
 * - email: well-formed, not obfuscated/no-reply/disposable, never sourced from LinkedIn, literally present in the research text, model
 *   confidence not "low" (deduced). Confidence = min(model, cap): generic mailbox or third-party page → medium; own/org page → high.
 * - whatsapp / phone: plausible international number (8–15 digits), published in the research text.
 * - linkedin / github / x / instagram: https profile URL (right host, profile path) that is itself a URL of the catalog.
 * - contact_form / calendar / website / other: https URL of the catalog; calendar needs a scheduling host; social hosts are refused.
 * Returns the valid points sorted by recommendation order, deduplicated, at most MAX_POINTS.
 */
export function validatePoints(raw: RawPoint[], catalog: Map<string, Src>, opts: ValidateOpts = {}, why?: string[]): ContactPoint[] {
  const out: ContactPoint[] = [];
  const text = opts.researchText;
  const textLower = text?.toLowerCase();
  const numbers = text !== undefined ? publishedNumbers(text) : null;
  const catalogKeys = new Set([...catalog.values()].map(s => urlKey(s.url)).filter((k): k is string => !!k));
  const profileKey = urlKey(opts.profileUrl);
  const drop = (p: RawPoint, msg: string) => { why?.push(`${p.kind} ${String(p.value).slice(0, 80)}: ${msg}`); };

  for (const p of raw ?? []) {
    const kind = p.kind as ContactKind;
    if (!(CONTACT_KINDS as readonly string[]).includes(kind)) { drop(p, 'unknown kind'); continue; }
    const src = catalog.get(p.source_id);
    const srcUrl = httpsUrl(src?.url);
    if (!src || !srcUrl) { drop(p, `source "${p.source_id}" is not in the real source catalog`); continue; }
    const attribution = String(p.attribution ?? '').trim();
    if (!attribution) { drop(p, 'missing attribution'); continue; }
    const modelConf = asConf(p.confidence) ?? 'medium';
    const base = { source_id: p.source_id, source_url: src.url, attribution, provenance: 'web' as const };

    if (kind === 'email') {
      const v = String(p.value ?? '').trim().replace(/^mailto:/i, '');
      if (OBFUSCATED.test(v)) { drop(p, 'obfuscated email'); continue; }
      if (!EMAIL_RE.test(v) || v.length > 254 || v.includes('..')) { drop(p, 'invalid email format'); continue; }
      const email = v.toLowerCase(); const [local, domain] = email.split('@');
      if (NOREPLY.test(local)) { drop(p, 'no-reply mailbox'); continue; }
      if (DISPOSABLE.has(domain)) { drop(p, 'disposable domain'); continue; }
      if (isHost(bareHost(srcUrl), 'linkedin.com')) { drop(p, 'emails sourced from LinkedIn are not accepted'); continue; }
      if (textLower !== undefined && !textLower.includes(email)) { drop(p, 'not published literally in the research'); continue; }
      if (modelConf === 'low') { drop(p, 'deduced email (low confidence)'); continue; }
      const srcHost = bareHost(srcUrl);
      const onOwnSite = !!opts.ownSiteUrl && siteKey(bareHost(httpsUrl(opts.ownSiteUrl) ?? srcUrl)) === siteKey(srcHost);
      if (opts.personName && !onOwnSite && !GENERIC_LOCAL.test(local) && !nameRemainderOk(local, opts.personName)) { why?.push('email: name remainder (belongs to someone else)'); opts.onNameDrop?.(); continue; }
      const ownPage = registrable(domain) === registrable(srcHost) || (!!profileKey && urlKey(src.url) === profileKey);
      const thirdParty = THIRD_PARTY.some(d => isHost(srcHost, d));
      const cap: Confidence = GENERIC_LOCAL.test(local) || thirdParty || !ownPage ? 'medium' : 'high';
      out.push({ ...base, kind, value: email, url: null, label: email, confidence: minConf(modelConf, cap), sendable: true, ...(onOwnSite || ownPage ? { own_site: true } : {}) });
      continue;
    }

    if (kind === 'whatsapp' || kind === 'phone') {
      const d = intlDigits(p.value) ?? (kind === 'whatsapp' ? intlDigits(p.url) : null);
      if (!d) { drop(p, 'invalid or non-international number'); continue; }
      if (numbers && !numbers.has(d)) { drop(p, 'number not published in the research'); continue; }
      if (modelConf === 'low') { drop(p, 'deduced number (low confidence)'); continue; }
      out.push({ ...base, kind, value: `+${d}`, url: kind === 'whatsapp' ? `https://wa.me/${d}` : null, label: `+${d}`, confidence: modelConf, sendable: false });
      continue;
    }

    // URL kinds: the URL itself must be a real catalog URL (never built from a name or handle).
    const u = httpsUrl(p.url) ?? httpsUrl(p.value);
    if (!u) { drop(p, 'not an https URL'); continue; }
    const key = urlKey(u.toString())!;
    const h = bareHost(u);
    if (kind === 'linkedin' || kind === 'github' || kind === 'x' || kind === 'instagram') {
      if (socialProfileKind(u.toString()) !== kind) { drop(p, `not a ${kind} profile URL`); continue; }
    } else if (kind === 'calendar') {
      if (!isCalendarUrl(u)) { drop(p, 'not a scheduling page'); continue; }
    } else if (SOCIAL_HOSTS.some(d => isHost(h, d))) { drop(p, `${kind} cannot be a social/messaging host`); continue; }
    if (!catalogKeys.has(key)) { drop(p, 'URL is not in the real source catalog'); continue; }
    u.hash = '';
    const url = u.toString();
    out.push({ ...base, kind, value: url, url, label: shortLabel(u), confidence: modelConf, sendable: false });
  }
  if (opts.observed?.length) out.push(...validateObserved(opts.observed, catalog, opts.profileUrl ?? null, why));
  const finalPts: ContactPoint[] = [];
  for (const p of out) {
    if (opts.shared?.size && (p.kind === 'whatsapp' || p.kind === 'phone' || (p.kind === 'email' && !isGenericEmail(p))) && opts.shared.has(pointKey(p))) { why?.push(`${p.kind}: shared with another person`); continue; }
    finalPts.push(p.kind === 'email' && p.confidence === 'high' && opts.bounced?.has(p.value.toLowerCase()) ? { ...p, confidence: 'medium' } : p);
  }
  return sortPoints(finalPts);
}

/**
 * Validation of points observed by the page reader (provenance 'page'). The evidence is the HTML the server downloaded, so the page
 * must be a catalog URL or a page of the same site as one (siteKey). Kept: email format, no-reply, disposable, placeholders, never
 * from LinkedIn, international numbers, exact profile paths per network, scheduling hosts, no social host as website/form.
 * Email confidence: high only when the email's domain is the page's site, or the page is the person's own site (`own`) and the same
 * site as the identity source (a personal site publishing a gmail); generic mailboxes, third-party pages and "[at]" patterns → medium.
 */
export function validateObserved(observed: ObservedPoint[], catalog: Map<string, Src>, profileUrl: string | null, why?: string[]): ContactPoint[] {
  const out: ContactPoint[] = [];
  const bySite = new Map<string, Src>(); const byKey = new Map<string, Src>();
  for (const s of catalog.values()) {
    const u = httpsUrl(s.url); if (!u) continue;
    byKey.set(urlKey(s.url)!, s);
    if (!bySite.has(siteKey(u.hostname))) bySite.set(siteKey(u.hostname), s);
  }
  const profileU = httpsUrl(profileUrl);
  const drop = (p: ObservedPoint, msg: string) => { why?.push(`page ${p.kind}: ${msg}`); };
  for (const p of observed ?? []) {
    if (!(CONTACT_KINDS as readonly string[]).includes(p.kind)) { drop(p, 'unknown kind'); continue; }
    const page = httpsUrl(p.source_url);
    if (!page) { drop(p, 'page is not https'); continue; }
    const pageHost = bareHost(page);
    if (SOCIAL_HOSTS.some(d => isHost(pageHost, d))) { drop(p, 'pages of social networks are not read'); continue; }
    const src = byKey.get(urlKey(page.toString())!) ?? bySite.get(siteKey(page.hostname));
    if (!src) { drop(p, 'page is not on a site of the real source catalog'); continue; }
    page.hash = '';
    const hint = asConf(p.confidence) ?? 'medium';
    const base = { source_id: src.id, source_url: page.toString(), attribution: p.own ? 'Published on their own website (read by RepMe)' : 'Published on a public page cited in the research (read by RepMe)', provenance: 'page' as const };

    if (p.kind === 'email') {
      const email = String(p.value ?? '').trim().replace(/^mailto:/i, '').toLowerCase();
      if (!isEmail(email)) { drop(p, 'invalid email format'); continue; }
      const [local, domain] = email.split('@');
      if (NOREPLY.test(local)) { drop(p, 'no-reply mailbox'); continue; }
      if (DISPOSABLE.has(domain)) { drop(p, 'disposable domain'); continue; }
      if (isPlaceholderEmail(email)) { drop(p, 'placeholder email'); continue; }
      if (isHost(pageHost, 'linkedin.com')) { drop(p, 'emails sourced from LinkedIn are not accepted'); continue; }
      if (p.via === 'at_pattern' && !p.own) { drop(p, '"[at]" pattern outside the person\'s own site'); continue; }
      const domainIsSite = siteKey(domain) === siteKey(page.hostname);
      const ownSite = p.own && !!profileU && siteKey(profileU.hostname) === siteKey(page.hostname);
      const thirdParty = THIRD_PARTY.some(d => isHost(pageHost, d));
      const cap: Confidence = GENERIC_LOCAL.test(local) || thirdParty || p.via === 'at_pattern' || !(domainIsSite || ownSite) ? 'medium' : 'high';
      out.push({ ...base, kind: 'email', value: email, url: null, label: email, confidence: minConf(hint, cap), sendable: true, ...(ownSite || domainIsSite ? { own_site: true } : {}) });
      continue;
    }
    if (p.kind === 'whatsapp' || p.kind === 'phone') {
      const d = intlDigits(p.value) ?? (p.kind === 'whatsapp' ? intlDigits(p.url) : null);
      if (!d) { drop(p, 'invalid or non-international number'); continue; }
      out.push({ ...base, kind: p.kind, value: `+${d}`, url: p.kind === 'whatsapp' ? `https://wa.me/${d}` : null, label: `+${d}`, confidence: hint, sendable: false });
      continue;
    }
    const u = httpsUrl(p.url) ?? httpsUrl(p.value);
    if (!u) { drop(p, 'not an https URL'); continue; }
    const h = bareHost(u);
    if (p.kind === 'linkedin' || p.kind === 'github' || p.kind === 'x' || p.kind === 'instagram') {
      if (socialProfileKind(u.toString()) !== p.kind) { drop(p, `not a ${p.kind} profile URL`); continue; }
    } else if (p.kind === 'calendar') {
      if (!isCalendarUrl(u)) { drop(p, 'not a scheduling page'); continue; }
    } else if (SOCIAL_HOSTS.some(d => isHost(h, d))) { drop(p, `${p.kind} cannot be a social/messaging host`); continue; }
    else if (siteKey(u.hostname) !== siteKey(page.hostname)) { drop(p, `${p.kind} must be on the same site as the page`); continue; }
    u.hash = '';
    const url = u.toString();
    out.push({ ...base, kind: p.kind, value: url, url, label: shortLabel(u), confidence: hint, sendable: false });
  }
  return out;
}

/**
 * Contact point built from the person's identity source (a catalog URL, never constructed): a typed social profile when the URL is one
 * (LinkedIn /in/…, GitHub user, X/Instagram handle), else the legacy manual 'profile' channel.
 */
export function profilePoint(profileUrl: string | null | undefined, sourceId: string | null): ContactPoint | null {
  const u = httpsUrl(profileUrl); if (!u) return null;
  const url = u.toString(); const kind = socialProfileKind(url);
  return kind
    ? { kind, value: url, url, label: shortLabel(u), source_id: sourceId, source_url: url, attribution: 'Public profile cited as the identity source', confidence: 'high', sendable: false, provenance: 'web' }
    : { kind: 'profile', value: url, url, label: shortLabel(u), source_id: sourceId, source_url: url, attribution: 'Public profile (contact by hand)', confidence: 'medium', sendable: false, provenance: 'web' };
}

/**
 * Keys (pointKey) of personal emails and numbers that appear for two DIFFERENT people. Same person = the name pieces of one are contained
 * in the other's ("Juan Pérez" / "Juan Pablo Pérez"). Shared company mailboxes are ignored. Pure; the caller decides what to do.
 */
export function sharedContactKeys(groups: { name: string; channels: { kind: string; value: string; url?: string | null }[] }[]): Set<string> {
  const owners = new Map<string, string[][]>();
  for (const g of groups) {
    const tokens = nameTokens(g.name); if (!tokens.length) continue;
    for (const c of g.channels) {
      if (!(c.kind === 'whatsapp' || c.kind === 'phone' || (c.kind === 'email' && !isGenericEmail(c)))) continue;
      const k = pointKey(c); const list = owners.get(k) ?? []; list.push(tokens); owners.set(k, list);
    }
  }
  const sameOne = (a: string[], b: string[]) => a.every(t => b.includes(t)) || b.every(t => a.includes(t));
  const out = new Set<string>();
  for (const [k, list] of owners) if (list.some((a, i) => list.slice(i + 1).some(b => !sameOne(a, b)))) out.add(k);
  return out;
}
/** An email the user should confirm before sending: medium confidence, personal, and NOT found on the person's own site (it came from someone else's page). Old rows without `own_site` count as off-site, the safe side. */
export const needsOffSiteAck = (c: { kind: string; value?: string | null; confidence?: Confidence | null; own_site?: boolean }) => c.kind === 'email' && !isGenericEmail(c) && c.confidence === 'medium' && !c.own_site;
/** Lower-case emails flagged as bounced in stored channels (rows of this user). */
export const bouncedEmails = (rows: { contact_channels?: unknown }[]): Set<string> => {
  const out = new Set<string>();
  for (const r of rows) for (const c of (Array.isArray(r.contact_channels) ? r.contact_channels : []) as { kind?: string; value?: string; bounced?: boolean }[]) if (c?.kind === 'email' && c.bounced && c.value) out.add(String(c.value).toLowerCase());
  return out;
};
