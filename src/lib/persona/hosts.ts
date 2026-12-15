/**
 * Host policy for buyer-persona research (docs/PLAN-LEADS-BUYER-PERSONA.md §13.5, §14). Separate from page-reader's NEVER list
 * (which also blocks Wikipedia, GitHub, job boards… for a different purpose) so Networking stays untouched.
 * SOCIAL: RepMe never reads, scrapes or cites them (CLAUDE.md). BROKERS: people-data aggregators, never a source.
 * A fetched page is acceptable only when BOTH the requested and the final URL (after redirects) pass.
 */
export const SOCIAL = [
  'linkedin.com', 'lnkd.in', 'x.com', 'twitter.com', 'instagram.com', 'facebook.com', 'fb.com', 'fb.me', 'tiktok.com', 'youtube.com', 'youtu.be',
  'threads.net', 'threads.com', 'pinterest.com', 'reddit.com', 'bsky.app', 'mastodon.social', 'snapchat.com', 'twitch.tv', 'discord.com', 'discord.gg',
  'wa.me', 'whatsapp.com', 't.me', 'telegram.me', 'medium.com',
] as const;
export const BROKERS = [
  'crunchbase.com', 'zoominfo.com', 'rocketreach.co', 'apollo.io', 'signalhire.com', 'contactout.com', 'lusha.com', 'hunter.io', 'clearbit.com',
  'theorg.com', 'prospeo.io', 'datanyze.com', 'leadiq.com', 'seamless.ai', 'kaspr.io', 'snov.io', 'peopledatalabs.com', 'pitchbook.com', 'cbinsights.com',
] as const;

export type BlockReason = 'social' | 'broker' | 'invalid';

function hostOf(url: string): string | null {
  try { const u = new URL(url); return u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname.toLowerCase().replace(/\.$/, '') : null; } catch { return null; }
}
const inList = (h: string, list: readonly string[]) => list.some(d => h === d || h.endsWith(`.${d}`));

/** Why a URL may not be a persona source, or null when it may. Mastodon instances other than mastodon.social are caught by path (/@user). */
export function blockedHost(url: string): BlockReason | null {
  const h = hostOf(url);
  if (!h) return 'invalid';
  if (inList(h, SOCIAL) || /^mastodon\./.test(h)) return 'social';
  if (inList(h, BROKERS)) return 'broker';
  return null;
}

/** A page read by RepMe counts only if neither the requested nor the final URL is blocked (a redirect to a network is rejected). */
export function fetchedPageAllowed(requested: string, final: string): { ok: true } | { ok: false; reason: BlockReason; at: 'requested' | 'final' } {
  const a = blockedHost(requested); if (a) return { ok: false, reason: a, at: 'requested' };
  const b = blockedHost(final); if (b) return { ok: false, reason: b, at: 'final' };
  return { ok: true };
}
