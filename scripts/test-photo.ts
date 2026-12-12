// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-photo.ts
// Person photo link: extraction only from the person's own page (JSON-LD Person.image, og:image on the own-site home), URL safety
// (safePhotoUrl, also the server-side revalidation), reader wiring and "never lose an existing photo". Offline, synthetic *.example data.
import assert from 'node:assert/strict';
import { extractPhoto, safePhotoUrl } from '../src/lib/page-extract';
import { readPages, type Fetcher } from '../src/lib/page-reader';
import { isMissingColumn, nextPhoto, rereadContacts } from '../src/lib/contact-refresh';

let passed = 0; const failed: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) { try { await fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

const HOME = 'https://anaperez.example/es/';
const NAME = 'Ana Pérez';
const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const page = (head: string, body = '<h1>Ana Pérez</h1>') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const own = { ownSite: true, nameOk: (n: string) => /ana|perez|pérez/i.test(n) };

async function main() {
  // ---------- JSON-LD ----------
  await test('JSON-LD Person.image as a string', () => {
    const r = extractPhoto(page(ld({ '@context': 'https://schema.org', '@type': 'Person', name: NAME, image: 'https://anaperez.example/img/ana.jpg' })), HOME, own);
    assert.deepEqual(r, { url: 'https://anaperez.example/img/ana.jpg', via: 'jsonld' });
  });
  await test('JSON-LD Person.image as ImageObject (url / contentUrl)', () => {
    assert.equal(extractPhoto(page(ld({ '@type': 'Person', name: NAME, image: { '@type': 'ImageObject', url: 'https://cdn.anaperez.example/ana.webp' } })), HOME, own)?.url, 'https://cdn.anaperez.example/ana.webp');
    assert.equal(extractPhoto(page(ld({ '@type': 'Person', image: { contentUrl: 'https://anaperez.example/p.png' } })), HOME, own)?.url, 'https://anaperez.example/p.png');
  });
  await test('JSON-LD image array: first valid one wins (logo skipped); Person inside @graph; type array', () => {
    const html = page(ld({ '@graph': [{ '@type': 'WebSite', image: 'https://anaperez.example/site.jpg' }, { '@type': ['Person'], name: NAME, image: ['https://anaperez.example/logo.png', { url: 'https://anaperez.example/retrato.jpg' }] }] }));
    assert.equal(extractPhoto(html, HOME, own)?.url, 'https://anaperez.example/retrato.jpg');
  });
  await test('JSON-LD relative image resolved against the final page URL', () => {
    assert.equal(extractPhoto(page(ld({ '@type': 'Person', name: NAME, image: '../img/ana.jpg' })), 'https://anaperez.example/es/sobre-mi/', own)?.url, 'https://anaperez.example/es/img/ana.jpg');
    assert.equal(extractPhoto(page(ld({ '@type': 'Person', name: NAME, image: '/ana.jpg' })), HOME, own)?.url, 'https://anaperez.example/ana.jpg');
  });
  await test('JSON-LD Person with another name (a colleague) is ignored; non-Person image ignored', () => {
    assert.equal(extractPhoto(page(ld({ '@type': 'Person', name: 'Bruno Gómez', image: 'https://anaperez.example/bruno.jpg' })), 'https://anaperez.example/equipo', own), null);
    assert.equal(extractPhoto(page(ld({ '@type': 'Organization', name: NAME, image: 'https://anaperez.example/org.jpg' })), 'https://anaperez.example/equipo', own), null);
  });
  await test('JSON-LD beats og:image', () => {
    const html = page(`<meta property="og:image" content="https://anaperez.example/og.jpg">${ld({ '@type': 'Person', name: NAME, image: 'https://anaperez.example/ld.jpg' })}`);
    assert.equal(extractPhoto(html, HOME, own)?.via, 'jsonld');
  });

  // ---------- og:image ----------
  await test('og:image accepted on the home of the own site (also twitter:image, relative)', () => {
    assert.deepEqual(extractPhoto(page('<meta property="og:image" content="https://anaperez.example/ana.jpg">'), HOME, own), { url: 'https://anaperez.example/ana.jpg', via: 'og' });
    assert.equal(extractPhoto(page('<meta name="twitter:image" content="/foto.jpg">'), 'https://anaperez.example/', own)?.url, 'https://anaperez.example/foto.jpg');
  });
  await test('og:image rejected on an inner page (article banner) and on a page that is not the own site', () => {
    const h = page('<meta property="og:image" content="https://anaperez.example/ana.jpg">');
    assert.equal(extractPhoto(h, 'https://anaperez.example/blog/mi-post', own), null);
    assert.equal(extractPhoto(h, 'https://estudio-norte.example/', { ownSite: false }), null);
    assert.equal(extractPhoto(page(ld({ '@type': 'Person', name: NAME, image: 'https://estudio-norte.example/ana.jpg' })), 'https://estudio-norte.example/equipo', { ownSite: false }), null);
  });
  await test('og-default / banner / cover og images rejected; arbitrary <img> never used', () => {
    for (const f of ['og-default.png', 'banner.jpg', 'cover-2024.jpg', 'site-logo.png', 'favicon.ico', 'placeholder.jpg', 'default-avatar.png'])
      assert.equal(extractPhoto(page(`<meta property="og:image" content="https://anaperez.example/${f}">`), HOME, own), null, f);
    assert.equal(extractPhoto(page('', '<img src="https://anaperez.example/ana.jpg" alt="Ana Pérez">'), HOME, own), null);
  });
  await test('broken HTML / bad JSON never throws', () => {
    assert.equal(extractPhoto('<html><script type="application/ld+json">{bad</script><meta property="og:image" content=', HOME, own), null);
  });

  // ---------- safePhotoUrl (also the server-side revalidation) ----------
  await test('safePhotoUrl accepts a plain https image link', () => {
    assert.equal(safePhotoUrl('https://anaperez.example/img/ana.jpg'), 'https://anaperez.example/img/ana.jpg');
    assert.equal(safePhotoUrl('https://anaperez.example/foto?w=200#x'), 'https://anaperez.example/foto?w=200');
    assert.equal(safePhotoUrl('https://anaperez.example:443/a.jpg'), 'https://anaperez.example/a.jpg');
  });
  await test('safePhotoUrl rejects http, data:, javascript:, protocol-relative without base, non-strings', () => {
    for (const u of ['http://anaperez.example/a.jpg', 'data:image/png;base64,AAAA', 'javascript:alert(1)', '//anaperez.example/a.jpg', '', '   '])
      assert.equal(safePhotoUrl(u), null, u);
    for (const v of [null, undefined, 42, {}, ['https://anaperez.example/a.jpg']]) assert.equal(safePhotoUrl(v), null);
  });
  await test('safePhotoUrl rejects credentials and odd ports', () => {
    assert.equal(safePhotoUrl('https://user:pass@anaperez.example/a.jpg'), null);
    assert.equal(safePhotoUrl('https://user@anaperez.example/a.jpg'), null);
    assert.equal(safePhotoUrl('https://anaperez.example:8443/a.jpg'), null);
  });
  await test('safePhotoUrl rejects IP literals and local hosts', () => {
    for (const u of ['https://127.0.0.1/a.jpg', 'https://10.0.0.5/a.jpg', 'https://[::1]/a.jpg', 'https://[fd00::1]/a.jpg', 'https://2130706433/a.jpg', 'https://0x7f000001/a.jpg', 'https://localhost/a.jpg', 'https://foo.localhost/a.jpg', 'https://nas.local/a.jpg', 'https://intranet/a.jpg'])
      assert.equal(safePhotoUrl(u), null, u);
  });
  await test('safePhotoUrl rejects logos, favicons, placeholders and non-image extensions', () => {
    for (const u of ['https://anaperez.example/logo.png', 'https://anaperez.example/img/Logo-Blanco.svg', 'https://anaperez.example/favicon.ico', 'https://anaperez.example/placeholder.jpg', 'https://anaperez.example/default.jpg', 'https://anaperez.example/banner.webp', 'https://anaperez.example/cover.jpg', 'https://anaperez.example/og-default.png', 'https://anaperez.example/apple-touch-icon.png', 'https://anaperez.example/ana.ico', 'https://anaperez.example/cv.pdf', 'https://anaperez.example/index.html'])
      assert.equal(safePhotoUrl(u), null, u);
    assert.equal(safePhotoUrl('https://anaperez.example/logos/ana.jpg'), 'https://anaperez.example/logos/ana.jpg', 'only the file name is checked');
  });
  await test('safePhotoUrl rejects social-network image CDNs (never a network photo)', () => {
    for (const u of ['https://media.licdn.com/dms/image/ana.jpg', 'https://pbs.twimg.com/profile_images/1/ana.jpg', 'https://scontent.cdninstagram.com/ana.jpg', 'https://scontent.xx.fbcdn.net/ana.jpg', 'https://avatars.githubusercontent.com/u/1', 'https://www.gravatar.com/avatar/abc'])
      assert.equal(safePhotoUrl(u), null, u);
  });
  await test('safePhotoUrl enforces the 500-char cap', () => {
    const base = 'https://anaperez.example/';
    assert.equal(safePhotoUrl(`${base}${'a'.repeat(500 - base.length - 4)}.jpg`)?.length, 500);
    assert.equal(safePhotoUrl(`${base}${'a'.repeat(500 - base.length - 3)}.jpg`), null);
  });
  await test('safePhotoUrl resolves relative URLs against a base', () => {
    assert.equal(safePhotoUrl('img/a.jpg', 'https://anaperez.example/es/'), 'https://anaperez.example/es/img/a.jpg');
    assert.equal(safePhotoUrl('//cdn.anaperez.example/a.jpg', 'https://anaperez.example/'), 'https://cdn.anaperez.example/a.jpg');
    assert.equal(safePhotoUrl('http://anaperez.example/a.jpg', 'https://anaperez.example/'), null);
  });

  // ---------- server: keep / replace ----------
  await test('nextPhoto: new valid photo replaces; none found keeps the existing one; invalid values never stored', () => {
    assert.deepEqual(nextPhoto(null, 'https://anaperez.example/a.jpg'), { photo_url: 'https://anaperez.example/a.jpg', changed: true });
    assert.deepEqual(nextPhoto('https://anaperez.example/a.jpg', undefined), { photo_url: 'https://anaperez.example/a.jpg', changed: false });
    assert.deepEqual(nextPhoto('https://anaperez.example/a.jpg', 'http://evil.example/x.jpg'), { photo_url: 'https://anaperez.example/a.jpg', changed: false });
    assert.deepEqual(nextPhoto(undefined, undefined), { photo_url: null, changed: false });
    assert.deepEqual(nextPhoto('https://127.0.0.1/a.jpg', null), { photo_url: null, changed: true });
  });
  await test('isMissingColumn recognizes Postgres/PostgREST errors', () => {
    assert.equal(isMissingColumn({ code: '42703', message: 'column "photo_url" does not exist' }), true);
    assert.equal(isMissingColumn({ code: 'PGRST204', message: "Could not find the 'photo_url' column of 'repme_opportunities' in the schema cache" }), true);
    assert.equal(isMissingColumn({ code: '23505', message: 'duplicate key' }), false);
    assert.equal(isMissingColumn(null), false);
  });

  // ---------- reader wiring ----------
  const fetcherOf = (pages: Record<string, string>): Fetcher => async url => (pages[url] !== undefined ? { ok: true, url, status: 200, html: pages[url], truncated: false, redirects: 0 } : { ok: false, reason: 'status', status: 404 });
  await test('readPages returns the photo of the own site only (not from an organization page)', async () => {
    const pages = {
      'https://anaperez.example/': page(ld({ '@type': 'Person', name: NAME, image: '/ana.jpg', email: 'hola@anaperez.example' })),
      'https://estudio-norte.example/contacto': page(ld({ '@type': 'Person', name: 'Beto Ruiz', image: 'https://estudio-norte.example/beto.jpg' }), '<a href="mailto:beto.ruiz@estudio-norte.example">x</a>'),
    };
    const r = await readPages([
      { key: 'ana', name: NAME, profileUrl: 'https://anaperez.example/', urls: [] },
      { key: 'beto', name: 'Beto Ruiz', profileUrl: 'https://estudio-norte.example/', urls: ['https://estudio-norte.example/contacto'] },
    ], fetcherOf(pages), { budgetMs: 2_000 });
    assert.equal(r.photos.get('ana'), 'https://anaperez.example/ana.jpg');
    assert.equal(r.photos.has('beto'), false);
  });
  await test('rereadContacts keeps the existing photo when the new read finds none', async () => {
    const o = { full_name: NAME, profile_url: 'https://anaperez.example/', photo_url: 'https://anaperez.example/vieja.jpg', contact_channels: [] };
    const r = await rereadContacts(o, fetcherOf({ 'https://anaperez.example/': page('', '<a href="mailto:hola@anaperez.example">x</a>') }), { budgetMs: 2_000 });
    assert.deepEqual(r.photo, { photo_url: 'https://anaperez.example/vieja.jpg', changed: false });
    const r2 = await rereadContacts(o, fetcherOf({ 'https://anaperez.example/': page(ld({ '@type': 'Person', name: NAME, image: '/nueva.jpg' })) }), { budgetMs: 2_000 });
    assert.deepEqual(r2.photo, { photo_url: 'https://anaperez.example/nueva.jpg', changed: true });
    // a site image that is only og:image (usually the logo/banner) is NOT taken as the person's photo
    const r3 = await readPages([{ key: 'ana', name: NAME, profileUrl: 'https://anaperez.example/', urls: [] }], fetcherOf({ 'https://anaperez.example/': page('<meta property="og:image" content="/banner.jpg">') }), { budgetMs: 2_000 });
    assert.equal(r3.photos.has('ana'), false);
  });

  console.log(`${passed} passed, ${failed.length} failed`);
  if (failed.length) { for (const f of failed) console.error(`  FAIL ${f}`); process.exit(1); }
}
main();
