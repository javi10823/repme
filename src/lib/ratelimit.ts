/**
 * Per-user / per-IP, per-route rate limit for the API routes that do NOT call OpenAI (those are already metered by guardCostly
 * quotas and the USD budget). Sliding-window log in memory.
 *
 * BEST EFFORT, PER INSTANCE: each Vercel function instance keeps its own counters, so with N warm instances a client can get up
 * to N x the limit, and a cold start resets them. It stops accidental loops and casual abuse, not a distributed attack.
 * A global limit would need a shared store with atomic ops: Upstash Redis / Vercel KV (@upstash/ratelimit, sliding window),
 * or a Postgres function `repme_rate_hit(key, window, limit)` over an unlogged table (one extra round trip per request),
 * or Vercel Firewall rate-limit rules in front of /api.
 *
 * Pure (no server-only, no I/O): the clock is injectable so scripts/test-ratelimit.ts can drive it.
 */

export type LimitClass = 'read' | 'write' | 'account' | 'admin' | 'signup';
export type Rule = { limit: number; windowMs: number };

export const RULES: Record<LimitClass, Rule> = {
  read: { limit: 120, windowMs: 60_000 },
  write: { limit: 60, windowMs: 60_000 },
  account: { limit: 5, windowMs: 3_600_000 }, // data export and account deletion
  admin: { limit: 120, windowMs: 60_000 },
  signup: { limit: 8, windowMs: 3_600_000 }, // invite claims (creates accounts): per IP, IP_FACTOR applies
};
/** Pre-auth limit per IP is looser: several users can share one NAT / office IP. */
export const IP_FACTOR = 3;

/** Routes not limited here: /api/run (guardCostly + run lock), CV import (guardCostly), cron (CRON_SECRET, Vercel only). */
const EXEMPT: RegExp[] = [/^\/api\/run(\/|$)/, /^\/api\/profile\/import-cv(\/|$)/, /^\/api\/cron\//];

/** Replaces ids in the path so /api/admin/usage/users/<uuid> shares one bucket per user, not one per target. */
export function routeKey(method: string, pathname: string): string {
  const p = pathname.replace(/\/+$/, '') || '/';
  const norm = p.split('/').map(s => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) || /^\d+$/.test(s) ? ':id' : s)).join('/');
  return `${method.toUpperCase()} ${norm}`;
}

/** Class for a route, or null when the route is exempt / not an API route. */
export function classify(method: string, pathname: string): LimitClass | null {
  if (!pathname.startsWith('/api/')) return null;
  if (EXEMPT.some(r => r.test(pathname))) return null;
  const m = method.toUpperCase();
  if (m === 'OPTIONS') return null;
  if (pathname.startsWith('/api/admin/')) return 'admin';
  if (/^\/api\/invite\/claim\/?$/.test(pathname) && m === 'POST') return 'signup';
  if (/^\/api\/account\/export\/?$/.test(pathname) || (/^\/api\/account\/?$/.test(pathname) && m === 'DELETE')) return 'account';
  return m === 'GET' || m === 'HEAD' ? 'read' : 'write';
}

/** First hop of x-forwarded-for (set by Vercel's edge, not by the client) or x-real-ip. */
export function clientIp(h: Headers): string {
  const raw = h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? '';
  const ip = raw.trim();
  return /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : 'unknown';
}

export type Hit = { ok: true; remaining: number } | { ok: false; retryAfterSec: number; firstDenial: boolean };

/**
 * Sliding-window log: keeps the timestamps of allowed hits inside the window. Denied hits are not recorded (a client that keeps
 * hammering is not locked out forever, it gets in again as soon as old hits leave the window).
 * Memory is bounded: at most `maxKeys` buckets (expired ones are swept first, then the oldest-touched are evicted).
 */
export class SlidingWindowLimiter {
  private buckets = new Map<string, { hits: number[]; denied: boolean; windowMs: number }>();
  constructor(private now: () => number = Date.now, private maxKeys = 10_000) {}

  hit(key: string, rule: Rule): Hit {
    const t = this.now();
    const from = t - rule.windowMs;
    let b = this.buckets.get(key);
    if (b) { this.buckets.delete(key); } // re-insert below: Map order = least recently touched first
    else b = { hits: [], denied: false, windowMs: rule.windowMs };
    b.windowMs = rule.windowMs;
    let i = 0; while (i < b.hits.length && b.hits[i] <= from) i++;
    if (i) b.hits.splice(0, i);
    let out: Hit;
    if (b.hits.length < rule.limit) {
      b.hits.push(t); b.denied = false;
      out = { ok: true, remaining: rule.limit - b.hits.length };
    } else {
      const retryAfterSec = Math.max(1, Math.ceil((b.hits[0] + rule.windowMs - t) / 1000));
      out = { ok: false, retryAfterSec, firstDenial: !b.denied };
      b.denied = true;
    }
    this.buckets.set(key, b);
    if (this.buckets.size > this.maxKeys) this.sweep(t);
    return out;
  }

  /** Drops buckets with no hit inside their own window, then evicts least-recently-touched ones until under the cap. */
  sweep(t = this.now()): void {
    for (const [k, b] of this.buckets) if (!b.hits.length || b.hits[b.hits.length - 1] <= t - b.windowMs) this.buckets.delete(k);
    for (const k of this.buckets.keys()) { if (this.buckets.size <= this.maxKeys) break; this.buckets.delete(k); }
  }

  get size(): number { return this.buckets.size; }
}

/** Bucket key. `who` is "u:<userId>" after auth or "ip:<addr>" before it. */
export const bucketKey = (who: string, method: string, pathname: string) => `${who}|${routeKey(method, pathname)}`;
