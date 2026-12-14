import 'server-only';
import { resolveMx } from 'node:dns/promises';

/** Free, deterministic pre-check of an email's DOMAIN (docs/PLAN-VERIFICACION-EMAILS.md). It catches domains that cannot receive mail at all (no MX, or the RFC 7505 "null MX").
 *  It CANNOT tell whether the mailbox exists: that needs an SMTP-level verifier (paid, not enabled). Never throws; DNS trouble gives 'unknown' (the address is kept, not dropped). */
export type DomainStatus = 'ok' | 'no_mx' | 'unknown';
const CACHE = new Map<string, { status: DomainStatus; at: number }>();
const TTL_MS = 7 * 24 * 3600_000;

export async function checkEmailDomain(email: string, lookup: (d: string) => Promise<{ exchange: string; priority: number }[]> = d => resolveMx(d)): Promise<DomainStatus> {
  const domain = String(email).split('@')[1]?.toLowerCase().trim();
  if (!domain || !domain.includes('.')) return 'no_mx';
  const hit = CACHE.get(domain); if (hit && Date.now() - hit.at < TTL_MS) return hit.status;
  let status: DomainStatus = 'unknown';
  try {
    const mx = await Promise.race([lookup(domain), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000))]);
    status = mx.length && !(mx.length === 1 && (mx[0].exchange === '' || mx[0].exchange === '.')) ? 'ok' : 'no_mx';
  } catch (e) {
    const code = (e as { code?: string }).code;
    // ENOTFOUND / ENODATA = the domain has no mail records; anything else (timeout, SERVFAIL) is inconclusive.
    status = code === 'ENOTFOUND' || code === 'ENODATA' ? 'no_mx' : 'unknown';
  }
  if (status !== 'unknown') CACHE.set(domain, { status, at: Date.now() });
  return status;
}
export const _clearEmailCache = () => CACHE.clear();

/* ───────── Paid layer: ZeroBounce (mailbox existence). Only for emails that are about to be recommended. Never throws; no key / no budget / API trouble → 'skipped' (the address is kept). ───────── */
import { createHash } from 'node:crypto';
import { admin } from './supabase-server';
import { log } from './log';
import { sourceControl } from './source-control';

export type MailboxStatus = 'valid' | 'invalid' | 'catch-all' | 'unknown' | 'spamtrap' | 'abuse' | 'do_not_mail';
export type MailboxResult = { status: MailboxStatus | 'skipped'; cached: boolean; billed: boolean; mode: 'shadow' | 'testing' | 'on' };
const ZB_STATUSES: MailboxStatus[] = ['valid', 'invalid', 'catch-all', 'unknown', 'spamtrap', 'abuse', 'do_not_mail'];
const CACHE_DAYS = 30;
/** Statuses where sending would hurt: a dead mailbox, a trap, a complainer, or an address the provider flags as not mailable. */
export const BAD_MAILBOX = new Set<string>(['invalid', 'spamtrap', 'abuse', 'do_not_mail']);
/** Owner decision (2026-12-14): move ZeroBounce from shadow/testing to 'on' once 30 mailboxes were verified. 'off' is never overridden. */
export const PROMOTE_AFTER_CHECKS = 30;
export const shouldPromoteEmailVerify = (mode: string | undefined, checked: number) => (mode === undefined || mode === 'shadow' || mode === 'testing') && checked >= PROMOTE_AFTER_CHECKS;
export const emailHash = (e: string) => createHash('sha256').update(e.trim().toLowerCase()).digest('hex');

type Fetcher = (url: string) => Promise<{ status?: string; sub_status?: string } | null>;
const zbFetch: Fetcher = async url => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; }
};

/** mode: 'on' enforces (the caller drops bad mailboxes); 'shadow'/'testing' only record. An absent settings row counts as shadow. A monthly cap stops the spend. */
export async function verifyMailbox(email: string, deps: { fetcher?: Fetcher; key?: string | undefined; now?: number } = {}): Promise<MailboxResult> {
  const key = (deps.key ?? process.env.ZEROBOUNCE_API_KEY ?? '').trim();
  const { rows, spend } = await sourceControl();
  const s = rows.get('email_verify');
  const mode = s?.mode === 'on' ? 'on' : s?.mode === 'testing' ? 'testing' : 'shadow';
  const skip: MailboxResult = { status: 'skipped', cached: false, billed: false, mode };
  if (!key || s?.mode === 'off') return skip;
  const hash = emailHash(email);
  try {
    const db = admin();
    const { data } = await db.from('repme_email_checks').select('status,checked_at').eq('email_hash', hash).maybeSingle();
    if (data && ((deps.now ?? Date.now()) - new Date(data.checked_at as string).getTime()) < CACHE_DAYS * 86400_000) return { status: data.status as MailboxStatus, cached: true, billed: false, mode };
    if (s?.monthly_cap_usd != null && (spend.get('email_verify') ?? 0) >= s.monthly_cap_usd) { log('warn', 'run', 'SOURCE_CAP_REACHED', 'Source email_verify reached its monthly cap', { source: 'email_verify' }); return skip; }
    const res = await (deps.fetcher ?? zbFetch)(`https://api.zerobounce.net/v2/validate?api_key=${encodeURIComponent(key)}&email=${encodeURIComponent(email)}&ip_address=`);
    const st = String(res?.status ?? '').toLowerCase().replace('catch_all', 'catch-all') as MailboxStatus;
    if (!res || !ZB_STATUSES.includes(st)) { log('warn', 'run', 'EMAIL_VERIFY_UNAVAILABLE', 'ZeroBounce gave no usable answer (bad key, no credits, or blocked): the address was kept unverified', { source: 'email_verify' }); return skip; }
    await db.from('repme_email_checks').upsert({ email_hash: hash, domain: email.split('@')[1]?.toLowerCase() ?? '', status: st, sub_status: res.sub_status ?? null, checked_at: new Date().toISOString() });
    return { status: st, cached: false, billed: true, mode };
  } catch { return skip; }
}
