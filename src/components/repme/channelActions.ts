/**
 * Contact channels and per-channel actions for the contact panel. Pure functions (no React, no DOM):
 * tested by scripts/test-channel-actions.ts.
 *
 * The backend stores typed contact points (src/lib/contact-points.ts: email, whatsapp, linkedin, contact_form…, with confidence).
 * Old rows only have `email | whatsapp | profile` (profile = a public URL): those URLs are still classified by host.
 */
import type { ContactConfidence, OpportunityView } from '@/types/ui';
import { channelRank } from '../../lib/contact-points';
import { msgChannelOf, type Channel as StyleChannel } from '../../lib/style';

export type ChannelKind =
  | 'email' | 'whatsapp' | 'phone' | 'website' | 'contact_form' | 'linkedin'
  | 'github' | 'x' | 'instagram' | 'calendar' | 'other';

export const CHANNEL_KINDS: readonly ChannelKind[] = ['email', 'whatsapp', 'phone', 'website', 'contact_form', 'linkedin', 'github', 'x', 'instagram', 'calendar', 'other'];

/** Recommendation order when the backend does not name one (docs/diseno-contacto.md §1): first available wins. A generic (medium) email goes below LinkedIn: see channelRank. */
export const CHANNEL_PRIORITY: readonly ChannelKind[] = ['email', 'whatsapp', 'linkedin', 'contact_form', 'calendar', 'x', 'instagram', 'website', 'github', 'phone', 'other'];

export type DerivedChannel = {
  kind: ChannelKind;
  /** Raw kind as stored (`email | whatsapp | profile` today). Used to match `recommended_channel`. */
  raw: string;
  /** Normalized value: email address, phone digits (no "+"), or absolute http(s) URL. */
  value: string;
  /** Link to open the channel (profile/site/form/calendar URL). Never set for email/phone/whatsapp. */
  url?: string;
  /** Display text: the address, a masked number, or a short URL. */
  label: string;
  /** Where we found it (http/https only). */
  source_url?: string;
  /** Server confidence (high | medium | low). Missing on old rows. */
  confidence?: ContactConfidence;
  /** The email came from the person's own verified site (missing on old rows). */
  own_site?: boolean;
  /** Paid mailbox check (email only; missing = never checked). Informational: never blocks a send. */
  mailbox?: 'valid' | 'unconfirmed' | 'bad';
  recommended: boolean;
  /** RepMe itself can send it (Gmail): only the email that the server draft is addressed to. */
  sendable: boolean;
};

export const LINKEDIN_NOTE_LIMIT = 300;
export const linkedinNoteLimit = LINKEDIN_NOTE_LIMIT;
export const SOCIAL_LIMIT = 280;
export const socialLimit = SOCIAL_LIMIT;
export const MAILTO_LIMIT = 1800;

/** Character limit of the text for a channel, or null when there is none worth enforcing. */
export function limitFor(kind: ChannelKind, linkedinNote = true): number | null {
  if (kind === 'linkedin') return linkedinNote ? LINKEDIN_NOTE_LIMIT : null;
  if (kind === 'x' || kind === 'instagram') return SOCIAL_LIMIT;
  return null;
}

// ---------- validation / normalization ----------

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function normalizeEmail(v: string | null | undefined): string | null {
  const s = String(v ?? '').trim().replace(/^mailto:/i, '').split('?')[0].trim();
  if (!s || s.length > 254 || /\s/.test(s) || s.includes('..') || !EMAIL_RE.test(s)) return null;
  const tld = s.split('.').pop() ?? '';
  return /^[A-Za-z]{2,}$/.test(tld) ? s.toLowerCase() : null;
}

/** Digits only (E.164 without "+"). Accepts "+54 9 (11) 5555-1234", "00 54 …", "wa.me/…". Null if not 8–15 digits. */
export function normalizePhone(v: string | null | undefined): string | null {
  let s = String(v ?? '').trim();
  const wa = s.match(/wa\.me\/(\+?[\d\s().-]+)/i); if (wa) s = wa[1];
  if (/[A-Za-z]/.test(s.replace(/^tel:/i, ''))) return null;
  let d = s.replace(/\D/g, '');
  if (s.replace(/^tel:/i, '').trim().startsWith('00')) d = d.replace(/^00/, '');
  return d.length >= 8 && d.length <= 15 ? d : null;
}

/** Absolute http(s) URL or null. Adds https:// to bare hosts ("linkedin.com/in/x"); rejects other schemes (javascript:, data:, mailto:…). */
export function normalizeUrl(v: string | null | undefined): URL | null {
  let s = String(v ?? '').trim();
  if (!s || /\s/.test(s)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) { if (!/^[\w-]+(\.[\w-]+)+(\/|$|\?)/.test(s)) return null; s = `https://${s}`; }
  try {
    const u = new URL(s);
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname.includes('.') || u.username || u.password) return null;
    return u;
  } catch { return null; }
}

const host = (u: URL) => u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
const isHost = (h: string, d: string) => h === d || h.endsWith(`.${d}`);

/** Kind of a public URL, from its host (and path, for forms). */
export function kindFromUrl(u: URL): ChannelKind {
  const h = host(u); const p = u.pathname.toLowerCase();
  if (isHost(h, 'linkedin.com') || h === 'lnkd.in') return 'linkedin';
  if (isHost(h, 'github.com')) return 'github';
  if (h === 'x.com' || isHost(h, 'twitter.com')) return 'x';
  if (isHost(h, 'instagram.com')) return 'instagram';
  if (h === 'wa.me' || isHost(h, 'whatsapp.com')) return 'whatsapp';
  if (isHost(h, 'calendly.com') || h === 'cal.com' || h === 'zcal.co' || h === 'calendar.app.google' || h === 'calendar.google.com') return 'calendar';
  if (/\/(contact|contacto|contact-us|contactanos|contactenos)(\/|$|\.)/.test(p) || /(^|\.)forms\.gle$|docs\.google\.com$|typeform\.com$|tally\.so$/.test(h)) return 'contact_form';
  return 'website';
}

/** Known social hosts are always https: an http:// link to them is upgraded. */
const HTTPS_ONLY: ChannelKind[] = ['linkedin', 'github', 'x', 'instagram', 'calendar'];

/** "estudionorte.example/equipo" (no protocol, no www, no trailing slash, no query). */
export function shortUrl(v: string | null | undefined, max = 48): string {
  const u = normalizeUrl(v); if (!u) return '';
  const s = `${host(u)}${u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')}`;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** "+54 ••• ••34": country prefix and last two digits only. The full number only goes into the wa.me link. */
export function maskPhone(n: string | null | undefined): string {
  const d = normalizePhone(n);
  if (!d) return '•••';
  return `+${d.slice(0, 2)} ••• ••${d.slice(-2)}`;
}

// ---------- channels ----------

type RawChannel = { kind: string; value: string; url?: string | null; source_url?: string | null; confidence?: string | null; sendable?: boolean; mailbox?: string | null; own_site?: boolean };

function toChannel(c: RawChannel): Omit<DerivedChannel, 'recommended' | 'sendable'> | null {
  const raw = String(c.kind ?? '');
  const src = normalizeUrl(c.source_url)?.toString();
  const conf: ContactConfidence | undefined = c.confidence === 'high' || c.confidence === 'medium' || c.confidence === 'low' ? c.confidence : undefined;
  const base = { raw, ...(src ? { source_url: src } : {}), ...(conf ? { confidence: conf } : {}), ...(c.own_site ? { own_site: true } : {}) };
  if (raw === 'email') { const e = normalizeEmail(c.value); return e ? { ...base, kind: 'email', value: e, label: e, ...(c.mailbox === 'valid' || c.mailbox === 'unconfirmed' || c.mailbox === 'bad' ? { mailbox: c.mailbox } : {}) } : null; }
  if (raw === 'whatsapp' || raw === 'phone') { const d = normalizePhone(c.value); return d ? { ...base, kind: raw, value: d, label: maskPhone(d) } : null; }
  // URL-like: typed kinds (linkedin, calendar…) are kept; legacy 'profile' and website/other are classified by host.
  if (raw === 'profile' || (CHANNEL_KINDS as readonly string[]).includes(raw)) {
    const u = normalizeUrl(c.url || c.value); if (!u) return null;
    let kind = kindFromUrl(u);
    if (raw !== 'profile' && raw !== 'website' && raw !== 'other') kind = raw as ChannelKind;
    if (kind === 'whatsapp') { const d = normalizePhone(u.toString()); return d ? { ...base, kind, value: d, label: maskPhone(d) } : null; }
    if (HTTPS_ONLY.includes(kind) && u.protocol === 'http:') u.protocol = 'https:';
    const url = u.toString();
    return { ...base, kind, value: url, url, label: shortUrl(url) || url };
  }
  return null;
}

/**
 * Channels of a person, validated and deduplicated, recommended first then by CHANNEL_PRIORITY.
 * Malformed values are dropped (we never show or "fix" made-up data). `recommended` follows the backend's
 * `recommended_channel`; when that channel is missing or invalid, the first by priority is recommended.
 */
export function deriveChannels(o: Pick<OpportunityView, 'contact_channels' | 'recommended_channel'>): DerivedChannel[] {
  const seen = new Set<string>(); const out: Omit<DerivedChannel, 'recommended' | 'sendable'>[] = [];
  for (const c of o.contact_channels ?? []) {
    const d = c && toChannel(c as RawChannel);
    if (!d) continue;
    const key = `${d.kind}:${d.value.replace(/\/$/, '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push(d);
  }
  const rank = (c: { kind: ChannelKind; confidence?: ContactConfidence }) => channelRank(c.kind, c.confidence);
  const notSendable = new Set((o.contact_channels ?? []).filter(c => c && c.kind === 'email' && c.sendable === false).map(c => normalizeEmail(c.value)));
  let recIdx = o.recommended_channel ? out.findIndex(c => c.raw === o.recommended_channel) : -1;
  if (recIdx < 0 && out.length) recIdx = out.reduce((best, c, i) => (rank(c) < rank(out[best]) ? i : best), 0);
  const all: DerivedChannel[] = out.map((c, i) => ({
    ...c, recommended: i === recIdx,
    sendable: c.kind === 'email' && c.raw === 'email' && o.recommended_channel === 'email' && i === recIdx && !notSendable.has(c.value),
  }));
  return all.sort((a, b) => (a.recommended === b.recommended ? rank(a) - rank(b) : a.recommended ? -1 : 1));
}

// ---------- actions ----------

export type ActionId =
  | 'send_gmail' | 'copy_mail' | 'copy_linkedin' | 'open_wa' | 'copy_form'
  | 'copy_profile' | 'copy_site' | 'open_calendar' | 'copy_phone' | 'copy';

export type ActionLabelKey =
  | 'cp.act.sendGmail' | 'cp.act.copyMail' | 'cp.act.copyLinkedIn' | 'cp.act.openWa' | 'cp.act.copyForm'
  | 'cp.act.copyProfile' | 'cp.act.copySite' | 'cp.act.openCalendar' | 'cp.act.copyPhone' | 'cp.act.copy';

export type ChannelAction = {
  id: ActionId; labelKey: ActionLabelKey;
  /** Always the one primary button of the panel; secondaries ("Copiar", "Saltar") are text buttons. */
  primary: true;
  /** Opens another tab/app: after it, ask "did you send it?" when the user comes back. */
  external: boolean;
  /** Needs a confirmation dialog first (Gmail send, WhatsApp). */
  confirm: boolean;
  /** Copies text to the clipboard as part of the action. */
  copies: boolean;
};

const A = (id: ActionId, labelKey: ActionLabelKey, external: boolean, confirm: boolean, copies: boolean): ChannelAction => ({ id, labelKey, primary: true, external, confirm, copies });

/** The single primary action for a channel. `sendable` defaults to true for email (pass the channel's own flag). */
export function actionFor(kind: ChannelKind, opts: { gmailConnected: boolean; sendable?: boolean }): ChannelAction {
  switch (kind) {
    case 'email': return opts.gmailConnected && opts.sendable !== false ? A('send_gmail', 'cp.act.sendGmail', false, true, false) : A('copy_mail', 'cp.act.copyMail', true, false, true);
    case 'linkedin': return A('copy_linkedin', 'cp.act.copyLinkedIn', true, false, true);
    case 'whatsapp': return A('open_wa', 'cp.act.openWa', true, true, false);
    case 'contact_form': return A('copy_form', 'cp.act.copyForm', true, false, true);
    case 'x': case 'instagram': case 'github': return A('copy_profile', 'cp.act.copyProfile', true, false, true);
    case 'website': return A('copy_site', 'cp.act.copySite', true, false, true);
    case 'calendar': return A('open_calendar', 'cp.act.openCalendar', true, false, false);
    case 'phone': return A('open_wa', 'cp.act.openWa', true, true, false); // un teléfono se escribe por WhatsApp: abre wa.me con el mensaje; el dueño toca enviar
    default: return A('copy', 'cp.act.copy', false, false, true);
  }
}

/** mailto: with subject and body, or null when the address is invalid or the link would exceed ~1800 chars (then: copy only). */
export function buildMailto(to: string, subject: string | null | undefined, body: string | null | undefined): string | null {
  const e = normalizeEmail(to); if (!e) return null;
  const q: string[] = [];
  if (subject?.trim()) q.push(`subject=${encodeURIComponent(subject.trim())}`);
  if (body?.trim()) q.push(`body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`);
  const url = `mailto:${e}${q.length ? `?${q.join('&')}` : ''}`;
  return url.length > MAILTO_LIMIT ? null : url;
}

/** https://wa.me/<digits>?text=… or null for an invalid number. */
export function buildWaLink(number: string | null | undefined, text?: string | null): string | null {
  const d = normalizePhone(number); if (!d) return null;
  return text?.trim() ? `https://wa.me/${d}?text=${encodeURIComponent(text.trim())}` : `https://wa.me/${d}`;
}

// ---------- text adaptation ----------

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s()<>]*[^\s()<>.,;:!?'"]|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|dev|app|ar|es|mx|co|cl|uy|example)\b(?:\/[^\s()<>]*[^\s()<>.,;:!?'"])?/gi;
const CLOSING_LINE = /^(saludos|abrazo|un abrazo|abrazos|cordialmente|atentamente|gracias|muchas gracias|best|best regards|regards|thanks|thank you|cheers|sincerely)[,.!]*$/i;

/** Removes an email sign-off (closing word + signature lines) from the last lines of a message. */
export function stripSignoff(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').trimEnd().split('\n');
  for (let i = lines.length - 1; i >= Math.max(1, lines.length - 7); i--) {
    if (CLOSING_LINE.test(lines[i].trim())) return lines.slice(0, i).join('\n').trimEnd();
  }
  return lines.join('\n');
}

export const hasUrl = (s: string) => { URL_RE.lastIndex = 0; const r = URL_RE.test(s); URL_RE.lastIndex = 0; return r; };

/**
 * LinkedIn connection note from a message: no sign-off, no URLs, whitespace collapsed, and at most `limit` chars.
 * Cuts at the last full sentence that fits; if none is long enough, at the last whole word (with "…"). Never mid-word.
 */
export function trimNote(text: string | null | undefined, limit = LINKEDIN_NOTE_LIMIT): string {
  let s = stripSignoff(String(text ?? ''));
  s = s.replace(/[^\s()<>]+@[\w-]+(?:\.[\w-]+)+/g, '').replace(URL_RE, '').replace(/\(\s*\)|\[\s*\]/g, '').replace(/[ \t]{2,}/g, ' ');
  s = s.split(/\n{2,}/).map(p => p.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()).filter(Boolean).join('\n\n');
  s = s.replace(/[,;:]\s*$/, '').trim();
  if (s.length <= limit) return s;
  const head = s.slice(0, limit);
  // Last sentence end inside the limit (". ", "! ", "? " or end of a paragraph).
  let cut = -1;
  for (const m of head.matchAll(/[.!?](?=\s|$)/g)) cut = m.index! + 1;
  if (cut >= Math.min(120, limit * 0.4)) return head.slice(0, cut).trim();
  const room = head.slice(0, limit - 1);
  const sp = room.search(/\s\S*$/);
  const w = (sp > 0 ? room.slice(0, sp) : '').replace(/[,;:\s]+$/, '');
  return w ? `${w}…` : '';
}

/** Style channel for checkDraft (src/lib/style.ts): email | whatsapp | linkedin | x | instagram | profile (everything else). */
export const styleChannel = (k: ChannelKind): StyleChannel => msgChannelOf(k);

/** Follow-up date shown after "marked as sent": the server's next_action_at, else now + 7 days. */
export function followUpDate(nextActionAt: string | null | undefined, now = new Date()): Date {
  const d = nextActionAt ? new Date(nextActionAt) : null;
  return d && !Number.isNaN(d.getTime()) ? d : new Date(now.getTime() + 7 * 86400_000);
}

export const LOCKED_STATUSES: readonly OpportunityView['status'][] = ['contacted', 'replied', 'meeting_proposed', 'meeting_confirmed', 'closed', 'do_not_contact'];
export const isLocked = (s: OpportunityView['status']) => LOCKED_STATUSES.includes(s);
