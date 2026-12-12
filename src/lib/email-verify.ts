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
