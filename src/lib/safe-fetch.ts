/**
 * SSRF-safe GET of public HTML pages (docs/PLAN-SCRAPING-CONTACTO.md §3). Used only by the page reader (src/lib/page-reader.ts).
 * - Only https, port 443, a dotted hostname, no credentials, never an IP literal or a local name.
 * - Own DNS resolution (all addresses): refused if ANY address is private/loopback/link-local/CGNAT/metadata/multicast/IPv6 local
 *   or IPv4-mapped. The TCP connection goes to the validated IP (https.request `lookup` pinned to it), so a second DNS answer
 *   (DNS rebinding) is never used; TLS SNI and certificate checks still use the hostname.
 * - Manual redirects (max 3), each hop re-validated (scheme, host, DNS, robots).
 * - 6 s per page, body cut at 1 MB (decompressed) while streaming, content-type must be text/html.
 * - Honest User-Agent with a /bot URL; robots.txt respected (cached per host for the session). 401/403/429 or a challenge
 *   page = give up, no retries, no UA rotation: blocks are never evaded.
 * Nothing here logs URLs or content. Resolver and transport are injectable for tests (scripts/test-safe-fetch.ts).
 */
import 'server-only';
import { lookup as dnsLookup } from 'node:dns/promises';
import https from 'node:https';
import { isIP } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';

export const PAGE_TIMEOUT_MS = 6_000;
export const MAX_BYTES = 1_000_000;
export const MAX_REDIRECTS = 3;
const ROBOTS_MAX_BYTES = 256_000;
export const BOT_TOKEN = 'RepMeBot';

/** Public base URL of the app (for the /bot link in the User-Agent). */
function siteBase(): string {
  const s = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  return s.replace(/\/+$/, '');
}
export const userAgent = () => `${BOT_TOKEN}/1.0 (+${siteBase()}/bot)`;

// ---------------------------------------------------------------- IP classification

function v4ToInt(ip: string): number | null {
  const p = ip.split('.');
  if (p.length !== 4) return null;
  let n = 0;
  for (const x of p) { if (!/^\d{1,3}$/.test(x) || Number(x) > 255) return null; n = n * 256 + Number(x); }
  return n >>> 0;
}
const V4_BLOCKS: [string, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const V4_MASKS = V4_BLOCKS.map(([b, bits]) => ({ base: v4ToInt(b)!, mask: bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0 }));
function privateV4(ip: string): boolean {
  const n = v4ToInt(ip); if (n === null) return true;
  return V4_MASKS.some(({ base, mask }) => ((n & mask) >>> 0) === ((base & mask) >>> 0));
}
/** 8 hextets of an IPv6 address (handles "::" and an embedded dotted IPv4), or null. */
function v6Words(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const dotted = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) { const n = v4ToInt(dotted[2]); if (n === null) return null; s = `${dotted[1]}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`; }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const part = (x: string) => (x ? x.split(':') : []);
  const head = part(halves[0]); const tail = halves.length === 2 ? part(halves[1]) : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 0) return null;
  const all = [...head, ...Array(halves.length === 2 ? fill : 0).fill('0'), ...tail];
  if (all.length !== 8 || all.some(w => !/^[0-9a-f]{1,4}$/.test(w))) return null;
  return all.map(w => parseInt(w, 16));
}
/**
 * True when the address must never be contacted: every non-public IPv4 range (private, loopback, link-local incl. 169.254.169.254,
 * CGNAT, documentation, benchmarking, multicast, reserved) and every IPv6 address outside global unicast 2000::/3, plus inside it
 * documentation, Teredo and 6to4 wrapping a private IPv4. IPv4-mapped/compatible IPv6 (::ffff:a.b.c.d) is always refused.
 */
export function isPrivateIp(ip: string): boolean {
  const fam = isIP(ip.replace(/^\[|\]$/g, '').replace(/%.*$/, ''));
  if (fam === 4) return privateV4(ip);
  if (fam !== 6) return true; // not an IP: never connect
  const w = v6Words(ip); if (!w) return true;
  if ((w[0] & 0xe000) !== 0x2000) return true; // outside 2000::/3: ::, ::1, ::ffff:*, fc00::/7, fe80::/10, ff00::/8, 64:ff9b::…
  if (w[0] === 0x2001 && w[1] === 0x0db8) return true; // documentation
  if (w[0] === 0x2001 && w[1] === 0x0000) return true; // Teredo
  if (w[0] === 0x2002) return privateV4(`${w[1] >> 8}.${w[1] & 255}.${w[2] >> 8}.${w[2] & 255}`); // 6to4
  return false;
}

// ---------------------------------------------------------------- URL checks

export type FailReason =
  | 'invalid_url' | 'scheme' | 'port' | 'credentials' | 'host' | 'ip_literal' | 'private_ip' | 'dns' | 'robots'
  | 'blocked' | 'status' | 'content_type' | 'too_many_redirects' | 'timeout' | 'network';

const LOCAL_SUFFIX = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|home\.arpa)\.?$/i;

/** Static checks of a URL before any DNS or network: https, port 443, credentials, hostname shape, IP literals. */
export function checkUrl(raw: string | URL): { ok: true; url: URL } | { ok: false; reason: FailReason } {
  let u: URL;
  try { u = new URL(String(raw)); } catch { return { ok: false, reason: 'invalid_url' }; }
  if (u.protocol !== 'https:') return { ok: false, reason: 'scheme' };
  if (u.port && u.port !== '443') return { ok: false, reason: 'port' };
  if (u.username || u.password) return { ok: false, reason: 'credentials' };
  const h = u.hostname.replace(/^\[|\]$/g, '');
  // WHATWG URL already turns decimal/octal/hex hosts (2130706433, 0177.0.0.1, 0x7f.1) into dotted IPv4.
  if (isIP(h)) return { ok: false, reason: isPrivateIp(h) ? 'private_ip' : 'ip_literal' };
  if (!h.includes('.') || LOCAL_SUFFIX.test(h) || !/^[a-z0-9.-]+$/i.test(h)) return { ok: false, reason: 'host' };
  u.hash = '';
  return { ok: true, url: u };
}

// ---------------------------------------------------------------- injectable I/O

export type Resolved = { address: string; family: number };
export type Resolver = (host: string) => Promise<Resolved[]>;
export type TransportRequest = { url: URL; ip: string; family: number; headers: Record<string, string>; signal: AbortSignal };
export type TransportResponse = { status: number; headers: Record<string, string | string[] | undefined>; body: AsyncIterable<Uint8Array>; destroy: () => void };
export type Transport = (r: TransportRequest) => Promise<TransportResponse>;

export const systemResolver: Resolver = async host => (await dnsLookup(host, { all: true, verbatim: true })).map(a => ({ address: a.address, family: a.family }));

/** Real transport: https.request whose DNS lookup is pinned to the validated IP (no second resolution, no rebinding). */
export const httpsTransport: Transport = ({ url, ip, family, headers, signal }) => new Promise((resolve, reject) => {
  const options = {
    protocol: 'https:', hostname: url.hostname, servername: url.hostname, port: 443, method: 'GET',
    path: `${url.pathname}${url.search}`, headers, signal, agent: false, autoSelectFamily: false,
    lookup: ((_h: string, opts: { all?: boolean } | undefined, cb: (...a: unknown[]) => void) => {
      if (opts && opts.all) cb(null, [{ address: ip, family }]); else cb(null, ip, family);
    }) as never,
  } as https.RequestOptions;
  const req = https.request(options, res => {
    resolve({ status: res.statusCode ?? 0, headers: res.headers, body: res, destroy: () => res.destroy() });
  });
  req.on('error', reject);
  req.end();
});

// ---------------------------------------------------------------- robots.txt (RFC 9309, product token RepMeBot)

type Rule = { allow: boolean; pattern: string };
/** Rules that apply to `agent`: the groups naming it, else the "*" groups. */
export function robotsRules(txt: string, agent = BOT_TOKEN): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let cur: { agents: string[]; rules: Rule[] } | null = null; let lastWasAgent = false;
  for (const line of txt.split(/\r?\n/)) {
    const m = line.replace(/#.*$/, '').trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase(); const val = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase()); lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && cur) {
      lastWasAgent = false;
      if (val) cur.rules.push({ allow: key === 'allow', pattern: val });
    } else lastWasAgent = false;
  }
  const a = agent.toLowerCase();
  const mine = groups.filter(g => g.agents.some(x => x !== '*' && a.startsWith(x)));
  return (mine.length ? mine : groups.filter(g => g.agents.includes('*'))).flatMap(g => g.rules);
}
const patRe = (p: string) => new RegExp('^' + p.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$|\$$/, '$'));
/** Longest matching rule wins; on a tie Allow wins; no rule = allowed. `path` includes the query. */
export function robotsAllows(txt: string, path: string, agent = BOT_TOKEN): boolean {
  let best: Rule | null = null; let len = -1;
  for (const r of robotsRules(txt, agent)) {
    let ok = false; try { ok = patRe(r.pattern).test(path); } catch { ok = false; }
    if (!ok) continue;
    const l = r.pattern.length;
    if (l > len || (l === len && r.allow)) { best = r; len = l; }
  }
  return !best || best.allow;
}

// ---------------------------------------------------------------- fetch

export type FetchOk = { ok: true; url: string; status: number; html: string; truncated: boolean; redirects: number };
export type FetchFail = { ok: false; reason: FailReason; status?: number };
export type FetchResult = FetchOk | FetchFail;
export type SafeFetchOpts = {
  resolver?: Resolver; transport?: Transport; signal?: AbortSignal; timeoutMs?: number; maxBytes?: number;
  /** Robots cache per host (share it across one search). Pass `false` to skip robots (only for robots.txt itself). */
  robots?: Map<string, string | null> | false;
};

/** Cloudflare-style interstitial (not a page with a captcha in a form, which is fine to read). */
const CHALLENGE = /<title>\s*(Just a moment|Attention Required)/i;

function header(h: TransportResponse['headers'], k: string): string {
  const v = h[k] ?? h[k.toLowerCase()];
  return Array.isArray(v) ? v.join(', ') : (v ?? '');
}
function decodeStream(body: AsyncIterable<Uint8Array>, enc: string): AsyncIterable<Uint8Array> {
  const e = enc.trim().toLowerCase();
  const z = e === 'gzip' || e === 'x-gzip' ? createGunzip() : e === 'deflate' ? createInflate() : e === 'br' ? createBrotliDecompress() : null;
  if (!z) return body;
  (async () => { try { for await (const c of body) if (!z.write(c)) await new Promise(r => z.once('drain', r)); z.end(); } catch (err) { z.destroy(err as Error); } })();
  return z as unknown as Readable;
}
async function readCapped(body: AsyncIterable<Uint8Array>, max: number): Promise<{ buf: Buffer; truncated: boolean }> {
  const chunks: Buffer[] = []; let size = 0; let truncated = false;
  for await (const c of body) {
    const b = Buffer.from(c);
    if (size + b.length >= max) { chunks.push(b.subarray(0, max - size)); size = max; truncated = true; break; }
    chunks.push(b); size += b.length;
  }
  return { buf: Buffer.concat(chunks, size), truncated };
}
function toText(buf: Buffer, contentType: string): string {
  let cs = contentType.match(/charset\s*=\s*"?([\w-]+)/i)?.[1];
  if (!cs) cs = buf.subarray(0, 2048).toString('latin1').match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1];
  try { return new TextDecoder((cs ?? 'utf-8').toLowerCase()).decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}

async function connectHop(url: URL, opts: Required<Pick<SafeFetchOpts, 'resolver' | 'transport'>>, headers: Record<string, string>, signal: AbortSignal): Promise<TransportResponse | FetchFail> {
  let addrs: Resolved[];
  try { addrs = await opts.resolver(url.hostname); } catch { return { ok: false, reason: 'dns' }; }
  if (!addrs.length) return { ok: false, reason: 'dns' };
  if (addrs.some(a => isPrivateIp(a.address))) return { ok: false, reason: 'private_ip' };
  const pick = addrs.find(a => a.family === 4) ?? addrs[0];
  try { return await opts.transport({ url, ip: pick.address, family: pick.family, headers, signal }); }
  catch { return { ok: false, reason: signal.aborted ? 'timeout' : 'network' }; }
}

async function robotsFor(url: URL, cache: Map<string, string | null>, base: Required<Pick<SafeFetchOpts, 'resolver' | 'transport'>>, signal: AbortSignal): Promise<string | null> {
  const host = url.hostname.toLowerCase();
  if (cache.has(host)) return cache.get(host)!;
  // null = "disallow everything" (robots unreachable or forbidding); '' = no robots.txt (allow all).
  let txt: string | null = null;
  const r = await fetchRaw(`https://${host}/robots.txt`, { ...base, signal, timeoutMs: 3_000, maxBytes: ROBOTS_MAX_BYTES, robots: false }, 'text');
  if (r.ok) txt = r.html;
  else if (r.reason === 'status' && r.status && r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 403 && r.status !== 429) txt = '';
  else if (r.reason === 'content_type') txt = '';
  cache.set(host, txt);
  return txt;
}

async function fetchRaw(raw: string, o: SafeFetchOpts, accept: 'html' | 'text' | 'xml'): Promise<FetchResult> {
  const base = { resolver: o.resolver ?? systemResolver, transport: o.transport ?? httpsTransport };
  // A ref'd timer (AbortSignal.timeout is unref'd and would not keep a stalled read alive until it fires).
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? PAGE_TIMEOUT_MS);
  const signal = AbortSignal.any([ctl.signal, ...(o.signal ? [o.signal] : [])]);
  try { return await fetchHops(raw, o, accept, base, signal); } finally { clearTimeout(timer); }
}

async function fetchHops(raw: string, o: SafeFetchOpts, accept: 'html' | 'text' | 'xml', base: Required<Pick<SafeFetchOpts, 'resolver' | 'transport'>>, signal: AbortSignal): Promise<FetchResult> {
  const headers = {
    'user-agent': userAgent(), accept: accept === 'html' ? 'text/html,application/xhtml+xml;q=0.9' : accept === 'xml' ? 'application/rss+xml,application/atom+xml,application/xml;q=0.9,text/xml;q=0.9' : 'text/plain',
    'accept-encoding': 'gzip, deflate, br', 'accept-language': 'es,en;q=0.8',
  };
  let next: string = raw;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (signal.aborted) return { ok: false, reason: 'timeout' };
    const c = checkUrl(next); if (!c.ok) return c;
    const url = c.url;
    if (o.robots !== false) {
      const txt = await robotsFor(url, o.robots ?? new Map(), base, signal);
      if (txt === null || !robotsAllows(txt, `${url.pathname}${url.search}`)) return { ok: false, reason: 'robots' };
    }
    const res = await connectHop(url, base, headers, signal);
    if ('ok' in res) return res;
    try {
      const st = res.status;
      if (st >= 300 && st < 400) {
        const loc = header(res.headers, 'location');
        if (!loc) return { ok: false, reason: 'status', status: st };
        if (hop === MAX_REDIRECTS) return { ok: false, reason: 'too_many_redirects' };
        try { next = new URL(loc, url).toString(); } catch { return { ok: false, reason: 'invalid_url' }; }
        continue;
      }
      if (st === 401 || st === 403 || st === 429 || (st === 503 && header(res.headers, 'cf-mitigated'))) return { ok: false, reason: 'blocked', status: st };
      if (st < 200 || st >= 300) return { ok: false, reason: 'status', status: st };
      const ct = header(res.headers, 'content-type').toLowerCase();
      const okType = accept === 'html' ? /^(text\/html|application\/xhtml\+xml)\b/.test(ct) : accept === 'xml' ? /xml/.test(ct) || /^text\/plain\b/.test(ct) || ct === '' : /^text\/plain\b/.test(ct) || ct === '';
      if (!okType) return { ok: false, reason: 'content_type', status: st };
      const { buf, truncated } = await readCapped(decodeStream(res.body, header(res.headers, 'content-encoding')), o.maxBytes ?? MAX_BYTES);
      const html = toText(buf, ct);
      const challenge = accept === 'html' && (!!header(res.headers, 'cf-mitigated') || (html.length < 20_000 && CHALLENGE.test(html) && /cf_chl_opt|challenge-platform/i.test(html)));
      if (challenge) return { ok: false, reason: 'blocked', status: st };
      return { ok: true, url: url.toString(), status: st, html, truncated, redirects: hop };
    } catch {
      return { ok: false, reason: signal.aborted ? 'timeout' : 'network' };
    } finally {
      res.destroy();
    }
  }
  return { ok: false, reason: 'too_many_redirects' };
}

/** GET one public HTML page with every SSRF and politeness rule above. Never throws. */
export function safeFetch(url: string, opts: SafeFetchOpts = {}): Promise<FetchResult> {
  return fetchRaw(url, opts, 'html').catch((): FetchResult => ({ ok: false, reason: 'network' }));
}

/** A syndication feed or news-sitemap (RSS, Atom, XML) as text: same SSRF guard, robots.txt and size limits as pages. */
export function safeFetchXml(url: string, opts: SafeFetchOpts = {}): Promise<FetchResult> {
  return fetchRaw(url, opts, 'xml').catch((): FetchResult => ({ ok: false, reason: 'network' }));
}

/** A plain-text file (robots.txt). robots itself is not consulted for it. */
export function safeFetchText(url: string, opts: SafeFetchOpts = {}): Promise<FetchResult> {
  return fetchRaw(url, { ...opts, robots: false, timeoutMs: opts.timeoutMs ?? 3_000 }, 'text').catch((): FetchResult => ({ ok: false, reason: 'network' }));
}

/** A fetcher bound to one search: shared robots cache, optional injected I/O. */
export function createFetcher(base: Omit<SafeFetchOpts, 'robots' | 'signal'> = {}) {
  const robots = new Map<string, string | null>();
  return (url: string, signal?: AbortSignal) => safeFetch(url, { ...base, robots, signal });
}
export type PageFetcher = ReturnType<typeof createFetcher>;
