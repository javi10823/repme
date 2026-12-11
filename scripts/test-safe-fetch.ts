// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-safe-fetch.ts
// No network: the DNS resolver and the transport are injected fakes. A spy records every IP the transport is asked to connect to,
// so the tests prove that no private address is ever contacted. Synthetic *.example hosts only.
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import {
  checkUrl, isPrivateIp, robotsAllows, safeFetch, createFetcher, MAX_BYTES,
  type Resolver, type Transport, type TransportResponse,
} from '../src/lib/safe-fetch';

let passed = 0; const failed: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) { if (process.env.DBG) console.log("..", name); try { await fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

// ---------- fakes ----------
type Page = { status?: number; headers?: Record<string, string>; body?: string | Buffer | (() => AsyncIterable<Uint8Array>) };
const PUBLIC = '93.184.216.34';
function world(dns: Record<string, string[]>, pages: Record<string, Page>) {
  const connected: { ip: string; url: string; ua: string }[] = []; const resolved: string[] = [];
  const resolver: Resolver = async host => {
    resolved.push(host);
    const a = dns[host]; if (!a) throw new Error('ENOTFOUND');
    return a.map(address => ({ address, family: address.includes(':') ? 6 : 4 }));
  };
  const transport: Transport = async ({ url, ip, headers, signal }) => {
    connected.push({ ip, url: url.toString(), ua: headers['user-agent'] });
    const p = pages[url.toString()] ?? (url.pathname === '/robots.txt' ? { status: 404, headers: { 'content-type': 'text/html' }, body: 'nf' } : { status: 404, body: '' });
    const raw = p.body; const body = typeof raw === 'function' ? raw() : (async function* () { yield typeof raw === 'string' || raw === undefined ? Buffer.from(raw ?? '') : raw; })();
    if (signal.aborted) throw new Error('aborted');
    const res: TransportResponse = { status: p.status ?? 200, headers: { 'content-type': 'text/html; charset=utf-8', ...(p.headers ?? {}) }, body, destroy: () => {} };
    return res;
  };
  return { resolver, transport, connected, resolved, noPrivate: () => connected.every(c => !isPrivateIp(c.ip)) };
}
const html = (s: string): Page => ({ body: `<html><body>${s}</body></html>` });

async function main() {
// ---------- isPrivateIp ----------
await test('isPrivateIp: private, loopback, link-local, metadata, CGNAT, multicast, reserved IPv4 are refused', () => {
  for (const ip of ['127.0.0.1', '127.255.255.254', '10.0.0.1', '10.255.255.255', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '169.254.0.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '192.0.2.5', '198.18.0.1'])
    assert.equal(isPrivateIp(ip), true, ip);
});
await test('isPrivateIp: public IPv4 allowed (172.15/172.32 are outside 172.16/12)', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', PUBLIC, '172.15.255.255', '172.32.0.1', '100.128.0.1', '11.0.0.1'])
    assert.equal(isPrivateIp(ip), false, ip);
});
await test('isPrivateIp: IPv6 loopback, ULA fc00::/7, link-local fe80::/10, mapped/compatible IPv4, NAT64, doc, 6to4-private refused', () => {
  for (const ip of ['::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'febf::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', '::ffff:169.254.169.254', '::127.0.0.1', '64:ff9b::7f00:1', '2001:db8::1', '2002:0a00:0001::1', '2001:0:4136:e378::1', '[::1]', 'fe80::1%en0'])
    assert.equal(isPrivateIp(ip), true, ip);
});
await test('isPrivateIp: global IPv6 allowed; junk is refused', () => {
  for (const ip of ['2606:4700:4700::1111', '2a00:1450:4001::200e', '2002:5db8:d822::1']) assert.equal(isPrivateIp(ip), false, ip);
  for (const ip of ['not-an-ip', '1.2.3', '::g']) assert.equal(isPrivateIp(ip), true, ip);
});

// ---------- checkUrl ----------
await test('checkUrl: only https, port 443, no credentials, dotted non-local hostname, never IP literals (decimal/octal/hex/IPv6 too)', () => {
  const r = (u: string) => { const c = checkUrl(u); return c.ok ? 'ok' : c.reason; };
  assert.equal(r('https://anaperez.example/'), 'ok');
  assert.equal(r('https://anaperez.example:443/x'), 'ok');
  assert.equal(r('http://anaperez.example/'), 'scheme');
  assert.equal(r('ftp://anaperez.example/'), 'scheme');
  assert.equal(r('file:///etc/passwd'), 'scheme');
  assert.equal(r('https://anaperez.example:8080/'), 'port');
  assert.equal(r('https://user:pw@anaperez.example/'), 'credentials');
  assert.equal(r('https://127.0.0.1/'), 'private_ip');
  assert.equal(r('https://2130706433/'), 'private_ip'); // decimal
  assert.equal(r('https://0177.0.0.1/'), 'private_ip'); // octal
  assert.equal(r('https://0x7f.0.0.1/'), 'private_ip'); // hex
  assert.equal(r('https://0x7f000001/'), 'private_ip');
  assert.equal(r('https://169.254.169.254/latest/meta-data/'), 'private_ip');
  assert.equal(r('https://10.1.2.3/'), 'private_ip');
  assert.equal(r('https://[::1]/'), 'private_ip');
  assert.equal(r('https://[::ffff:7f00:1]/'), 'private_ip');
  assert.equal(r('https://[fd00::1]/'), 'private_ip');
  assert.equal(r('https://8.8.8.8/'), 'ip_literal');
  assert.equal(r('https://localhost/'), 'host');
  assert.equal(r('https://printer.local/'), 'host');
  assert.equal(r('https://metadata.google.internal/'), 'host');
  assert.equal(r('https://intranet/'), 'host');
  assert.equal(r('not a url'), 'invalid_url');
});

// ---------- DNS ----------
await test('DNS resolving to a private IP (10.x, 172.16, 192.168, 169.254.169.254, ::1, fe80::) → refused, transport never called', async () => {
  for (const ip of ['10.0.0.5', '172.20.1.1', '192.168.0.10', '169.254.169.254', '::1', 'fe80::1', 'fc00::2', '::ffff:10.0.0.1', '127.0.0.1']) {
    const w = world({ 'evil.example': [ip] }, {});
    const r = await safeFetch('https://evil.example/', { resolver: w.resolver, transport: w.transport, robots: false });
    assert.deepEqual(r, { ok: false, reason: 'private_ip' }, ip);
    assert.equal(w.connected.length, 0, ip);
  }
});
await test('DNS with one public and one private address → refused (any private address blocks the host)', async () => {
  const w = world({ 'mixed.example': [PUBLIC, '10.0.0.1'] }, {});
  const r = await safeFetch('https://mixed.example/', { resolver: w.resolver, transport: w.transport, robots: false });
  assert.equal(r.ok, false); assert.equal(!r.ok && r.reason, 'private_ip'); assert.equal(w.connected.length, 0);
});
await test('DNS failure → dns, no connection', async () => {
  const w = world({}, {});
  const r = await safeFetch('https://nx.example/', { resolver: w.resolver, transport: w.transport, robots: false });
  assert.equal(!r.ok && r.reason, 'dns'); assert.equal(w.connected.length, 0);
});
await test('anti DNS rebinding: the connection goes to the IP that was validated (resolver called once per hop)', async () => {
  let calls = 0;
  const w = world({}, { 'https://rebind.example/': html('ok') });
  const resolver: Resolver = async () => (++calls === 1 ? [{ address: PUBLIC, family: 4 }] : [{ address: '127.0.0.1', family: 4 }]);
  const r = await safeFetch('https://rebind.example/', { resolver, transport: w.transport, robots: false });
  assert.equal(r.ok, true); assert.equal(calls, 1);
  assert.deepEqual(w.connected.map(c => c.ip), [PUBLIC]);
});

// ---------- redirects ----------
await test('redirect to a host that resolves to a private IP → refused; only the public IP was contacted', async () => {
  const w = world({ 'a.example': [PUBLIC], 'internal.example': ['192.168.1.1'] }, { 'https://a.example/': { status: 302, headers: { location: 'https://internal.example/admin' } } });
  const r = await safeFetch('https://a.example/', { resolver: w.resolver, transport: w.transport, robots: false });
  assert.equal(!r.ok && r.reason, 'private_ip'); assert.ok(w.noPrivate()); assert.deepEqual(w.connected.map(c => c.ip), [PUBLIC]);
});
await test('redirect to an IP literal / metadata / http → refused', async () => {
  for (const [loc, reason] of [['https://169.254.169.254/latest/meta-data/', 'private_ip'], ['https://[::1]/', 'private_ip'], ['http://a.example/', 'scheme'], ['https://a.example:8443/', 'port']] as const) {
    const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': { status: 301, headers: { location: loc } } });
    const r = await safeFetch('https://a.example/', { resolver: w.resolver, transport: w.transport, robots: false });
    assert.equal(!r.ok && r.reason, reason, loc); assert.ok(w.noPrivate());
  }
});
await test('relative redirect followed; more than 3 redirects → too_many_redirects', async () => {
  const w = world({ 'a.example': [PUBLIC] }, {
    'https://a.example/': { status: 301, headers: { location: '/es/' } }, 'https://a.example/es/': html('<p>hola</p>'),
  });
  const r = await safeFetch('https://a.example/', { resolver: w.resolver, transport: w.transport, robots: false });
  assert.equal(r.ok, true); assert.equal(r.ok && r.url, 'https://a.example/es/'); assert.equal(r.ok && r.redirects, 1);
  const loop = world({ 'l.example': [PUBLIC] }, Object.fromEntries([0, 1, 2, 3, 4].map(i => [`https://l.example/${i}`, { status: 302, headers: { location: `/${i + 1}` } }])));
  const r2 = await safeFetch('https://l.example/0', { resolver: loop.resolver, transport: loop.transport, robots: false });
  assert.equal(!r2.ok && r2.reason, 'too_many_redirects'); assert.equal(loop.connected.length, 4);
});

// ---------- robots ----------
await test('robots.txt Disallow for RepMeBot → robots; the page itself is never requested', async () => {
  const w = world({ 'a.example': [PUBLIC] }, {
    'https://a.example/robots.txt': { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nAllow: /\n\nUser-agent: RepMeBot\nDisallow: /' },
    'https://a.example/': html('x'),
  });
  const f = createFetcher({ resolver: w.resolver, transport: w.transport });
  const r = await f('https://a.example/');
  assert.equal(!r.ok && r.reason, 'robots');
  assert.deepEqual(w.connected.map(c => new URL(c.url).pathname), ['/robots.txt']);
  await f('https://a.example/otra'); // cached per host: robots.txt not fetched again
  assert.equal(w.connected.length, 1);
});
await test('robots: other bots blocked but * allowed (real-case shape) → allowed; 404 → allowed; 403/5xx/unreachable → not read', async () => {
  const txt = 'User-agent: *\nContent-Signal: search=yes\nAllow: /\nUser-agent: GPTBot\nDisallow: /\nUser-agent: ClaudeBot\nDisallow: /';
  const ok = world({ 'a.example': [PUBLIC] }, { 'https://a.example/robots.txt': { headers: { 'content-type': 'text/plain' }, body: txt }, 'https://a.example/es/': html('x') });
  assert.equal((await createFetcher(ok)('https://a.example/es/')).ok, true);
  const nf = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': html('x') });
  assert.equal((await createFetcher(nf)('https://a.example/')).ok, true);
  for (const st of [403, 401, 500, 503]) {
    const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/robots.txt': { status: st, headers: { 'content-type': 'text/plain' }, body: '' }, 'https://a.example/': html('x') });
    const r = await createFetcher(w)('https://a.example/');
    assert.equal(!r.ok && r.reason, 'robots', String(st)); assert.equal(w.connected.length, 1);
  }
});
await test('robotsAllows: longest match wins, Allow wins ties, * and $ wildcards, specific group beats *', () => {
  const t = 'User-agent: *\nDisallow: /private\nAllow: /private/ok\nDisallow: /*.php$\n\nUser-agent: OtherBot\nDisallow: /';
  assert.equal(robotsAllows(t, '/'), true);
  assert.equal(robotsAllows(t, '/private/x'), false);
  assert.equal(robotsAllows(t, '/private/ok/page'), true);
  assert.equal(robotsAllows(t, '/a/b.php'), false);
  assert.equal(robotsAllows(t, '/a/b.php?x=1'), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /\n\nUser-agent: repmebot\nAllow: /', '/x'), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow:', '/x'), true);
  assert.equal(robotsAllows('', '/x'), true);
});

// ---------- responses ----------
await test('content-type not HTML (PDF, JSON, image) → content_type', async () => {
  for (const ct of ['application/pdf', 'application/json', 'image/png']) {
    const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/cv.pdf': { headers: { 'content-type': ct }, body: '%PDF' } });
    const r = await safeFetch('https://a.example/cv.pdf', { resolver: w.resolver, transport: w.transport, robots: false });
    assert.equal(!r.ok && r.reason, 'content_type', ct);
  }
});
await test('401/403/429 and a Cloudflare challenge → blocked (no retry: one request only)', async () => {
  for (const st of [401, 403, 429]) {
    const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': { status: st, body: 'no' } });
    const r = await safeFetch('https://a.example/', { resolver: w.resolver, transport: w.transport, robots: false });
    assert.equal(!r.ok && r.reason, 'blocked'); assert.equal(w.connected.length, 1);
  }
  const ch = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': { body: '<html><head><title>Just a moment...</title></head><body><script>window._cf_chl_opt={}</script></body></html>' } });
  const r = await safeFetch('https://a.example/', { resolver: ch.resolver, transport: ch.transport, robots: false });
  assert.equal(!r.ok && r.reason, 'blocked');
  const cfm = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': { headers: { 'cf-mitigated': 'challenge' }, body: '<html></html>' } });
  assert.equal((await safeFetch('https://a.example/', { resolver: cfm.resolver, transport: cfm.transport, robots: false })).ok, false);
});
await test('a contact page that merely contains a reCAPTCHA form is NOT treated as a block', async () => {
  const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/contacto': html('<form><input type="email" name="email"><div class="g-recaptcha"></div></form> captcha') });
  assert.equal((await safeFetch('https://a.example/contacto', { resolver: w.resolver, transport: w.transport, robots: false })).ok, true);
});
await test('page of 2 MB → cut at 1 MB while streaming (truncated), not an error', async () => {
  const big = '<html><body>' + 'a'.repeat(2_000_000) + '</body></html>';
  const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': { body: () => (async function* () { for (let i = 0; i < big.length; i += 64_000) yield Buffer.from(big.slice(i, i + 64_000)); })() } });
  const r = await safeFetch('https://a.example/', { resolver: w.resolver, transport: w.transport, robots: false });
  assert.equal(r.ok, true); assert.equal(r.ok && r.truncated, true); assert.equal(r.ok && r.html.length, MAX_BYTES);
});
await test('gzip body is decompressed (and the cap applies to decompressed bytes)', async () => {
  const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': { headers: { 'content-encoding': 'gzip' }, body: gzipSync('<html><body>hola gzip</body></html>') } });
  const r = await safeFetch('https://a.example/', { resolver: w.resolver, transport: w.transport, robots: false });
  assert.equal(r.ok && r.html.includes('hola gzip'), true);
  const bomb = world({ 'b.example': [PUBLIC] }, { 'https://b.example/': { headers: { 'content-encoding': 'gzip' }, body: gzipSync(Buffer.alloc(5_000_000, 97)) } });
  const rb = await safeFetch('https://b.example/', { resolver: bomb.resolver, transport: bomb.transport, robots: false });
  assert.equal(rb.ok && rb.html.length, MAX_BYTES);
});
await test('latin-1 charset is decoded', async () => {
  const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': { headers: { 'content-type': 'text/html; charset=iso-8859-1' }, body: Buffer.from('<p>Pérez</p>', 'latin1') } });
  const r = await safeFetch('https://a.example/', { resolver: w.resolver, transport: w.transport, robots: false });
  assert.equal(r.ok && r.html.includes('Pérez'), true);
});
await test('timeout: a server that never answers → timeout after timeoutMs', async () => {
  const transport: Transport = ({ signal }) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(new Error('aborted'))); });
  const t0 = Date.now();
  const r = await safeFetch('https://slow.example/', { resolver: async () => [{ address: PUBLIC, family: 4 }], transport, robots: false, timeoutMs: 150 });
  assert.equal(!r.ok && r.reason, 'timeout'); assert.ok(Date.now() - t0 < 2_000);
  const stall: Transport = async ({ signal }) => ({ status: 200, headers: { 'content-type': 'text/html' }, destroy: () => {}, body: (async function* () { yield Buffer.from('<html>'); await new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))); })() });
  const r2 = await safeFetch('https://slow.example/', { resolver: async () => [{ address: PUBLIC, family: 4 }], transport: stall, robots: false, timeoutMs: 150 });
  assert.equal(!r2.ok && r2.reason, 'timeout');
});
await test('honest User-Agent: RepMeBot with a /bot URL on every request (robots.txt included)', async () => {
  const w = world({ 'a.example': [PUBLIC] }, { 'https://a.example/': html('x') });
  await createFetcher(w)('https://a.example/');
  assert.ok(w.connected.length >= 2);
  for (const c of w.connected) assert.match(c.ua, /^RepMeBot\/1\.0 \(\+.*\/bot\)$/);
});
await test('global spy: across every scenario above no private IP was ever handed to the transport', async () => {
  const w = world({ 'a.example': [PUBLIC], 'b.example': ['10.0.0.1'], 'c.example': ['::1'] }, { 'https://a.example/': { status: 302, headers: { location: 'https://b.example/' } } });
  for (const u of ['https://a.example/', 'https://b.example/', 'https://c.example/', 'https://127.0.0.1/', 'https://[fe80::1]/']) await safeFetch(u, { resolver: w.resolver, transport: w.transport, robots: false });
  assert.ok(w.noPrivate()); assert.deepEqual(w.connected.map(c => c.ip), [PUBLIC]);
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
}
main().catch(e => { console.error(e); process.exit(1); });
