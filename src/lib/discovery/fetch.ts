import 'server-only';
import { userAgent } from '../safe-fetch';
import type { JsonFetcher } from './types';

/** Production JSON fetcher: fixed API hosts only (GitHub, OpenAlex, Brave, Overpass; it cannot be pointed anywhere else), 4 s (9 s Overpass) timeout, 300 KB cap, no redirects.
 *  The GitHub token (read-only public data) is sent only to api.github.com and is never logged. */
export function discoveryJson(): JsonFetcher {
  const token = process.env.GITHUB_TOKEN; const oaKey = process.env.OPENALEX_API_KEY; const braveKey = process.env.BRAVE_API_KEY;
  return async (url, signal) => {
    let u: URL; try { u = new URL(url); } catch { return null; }
    const gh = u.hostname === 'api.github.com'; const oa = u.hostname === 'api.openalex.org'; const br = u.hostname === 'api.search.brave.com';
    if (u.protocol !== 'https:' || (!gh && !oa && !br && u.hostname !== 'overpass-api.de')) return null;
    if (br && !braveKey) return null; // paid: never without the key
    if (oa && oaKey && !u.searchParams.has('api_key')) u.searchParams.set('api_key', oaKey); // sent only to api.openalex.org, never logged
    try {
      const r = await fetch(u, { headers: { 'User-Agent': userAgent(), Accept: gh ? 'application/vnd.github+json' : 'application/json', ...(gh && token ? { Authorization: `Bearer ${token}` } : {}), ...(br ? { 'X-Subscription-Token': braveKey! } : {}) }, signal: AbortSignal.any([AbortSignal.timeout(gh ? 4_000 : 9_000), ...(signal ? [signal] : [])]), redirect: 'error' });
      if (!r.ok) return null;
      const txt = await r.text(); if (txt.length > 300_000) return null;
      return JSON.parse(txt);
    } catch { return null; }
  };
}
