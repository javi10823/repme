// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-page-reader.ts
// Extractor, page reader, validation of observed points, decide() integration and on-demand refresh.
// No network, no OpenAI: synthetic pages (scripts/fixtures/pages.ts) and a fake fetcher. Fictional people, *.example domains.
import assert from 'node:assert/strict';
import { contactLinks, decodeCfEmail, decodeEntities, extractContacts } from '../src/lib/page-extract';
import { carriesName, filterForPerson, isOwnSite, nameTokens, pickUrls, readPages, type Fetcher } from '../src/lib/page-reader';
import { validatePoints, type ObservedPoint, type RawPoint } from '../src/lib/contact-points';
import { decide, type Source } from '../src/lib/opportunity-score';
import { catalogOf, mergeChannels, rereadContacts, withChannelGate } from '../src/lib/contact-refresh';
import type { Cand } from '../src/lib/ai';
import type { FetchResult } from '../src/lib/safe-fetch';
import { BROKEN, CONTACT_FORM, MIXED, NO_CONTACT, ORG_TEAM, PERSONAL_CF, encodeCf } from './fixtures/pages';

let passed = 0; const failed: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) { try { await fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }
const SITE = 'https://anaperez.example/es/';
const GMAIL = 'ana.perez.design@gmail.com';
const kv = (ps: ObservedPoint[]) => ps.map(p => `${p.kind}:${p.value}`);

/** Fake fetcher: a map of URL → HTML; records every URL asked. */
function fakeFetcher(pages: Record<string, string | FetchResult>, delayMs = 0) {
  const asked: string[] = [];
  const f: Fetcher = async (url, signal) => {
    asked.push(url);
    if (delayMs) await new Promise<void>((res, rej) => { const t = setTimeout(res, delayMs); signal?.addEventListener('abort', () => { clearTimeout(t); rej(new Error('aborted')); }); }).catch(() => null);
    if (signal?.aborted) return { ok: false, reason: 'timeout' };
    const p = pages[url];
    if (p === undefined) return { ok: false, reason: 'status', status: 404 };
    return typeof p === 'string' ? { ok: true, url, status: 200, html: p, truncated: false, redirects: 0 } : p;
  };
  return { f, asked };
}

async function main() {
  // ---------- decoders ----------
  await test('Cloudflare: decodeCfEmail inverts the XOR encoding (any key); junk → null', () => {
    assert.equal(decodeCfEmail(encodeCf(GMAIL)), GMAIL);
    assert.equal(decodeCfEmail(encodeCf('josé@anaperez.example', 0x7a)), 'josé@anaperez.example');
    for (const bad of ['', 'zz', 'abc', '4e']) assert.equal(decodeCfEmail(bad), null, bad);
  });
  await test('entities: &#64; &#x40; &commat; &amp; decoded, unknown kept', () => {
    assert.equal(decodeEntities('ana&#64;x.example ana&#x40;x.example ana&commat;x.example a&amp;b &foo;'), 'ana@x.example ana@x.example ana@x.example a&b &foo;');
  });

  // ---------- extractor ----------
  await test('real-case pattern: cfemail (both variants) + JSON-LD mailto → ONE gmail, high on own site; LinkedIn and GitHub found', () => {
    const ps = extractContacts(PERSONAL_CF, SITE, { ownSite: true });
    const emails = ps.filter(p => p.kind === 'email');
    assert.deepEqual(emails.map(e => e.value), [GMAIL]);
    assert.equal(emails[0].confidence, 'high'); assert.equal(emails[0].source_url, SITE); assert.equal(emails[0].own, true);
    assert.deepEqual(ps.filter(p => p.kind !== 'email').map(p => `${p.kind}:${p.value}`).sort(), ['github:https://github.com/ana-example', 'linkedin:https://www.linkedin.com/in/ana-perez-example']);
  });
  await test('each Cloudflare variant works alone (no JSON-LD): data-cfemail and /cdn-cgi/l/email-protection#hex', () => {
    const noLd = PERSONAL_CF.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
    const onlyAttr = noLd.replace(/<a class="btn"[^>]*>Escribime<\/a>/, '');
    const onlyHref = noLd.replace(/<span class="__cf_email__"[^>]*>[^<]*<\/span>/, '');
    for (const [n, h] of [['attr', onlyAttr], ['href', onlyHref]] as const) {
      const e = extractContacts(h, SITE, { ownSite: true }).filter(p => p.kind === 'email');
      assert.deepEqual(e.map(x => [x.value, x.via]), [[GMAIL, 'cfemail']], n);
    }
  });
  await test('gmail on a page that is NOT the person\'s own site → medium hint', () => {
    const e = extractContacts(PERSONAL_CF, 'https://diario.example/nota', { ownSite: false }).find(p => p.kind === 'email')!;
    assert.equal(e.confidence, 'medium');
  });
  await test('MIXED: JSON-LD @graph contactPoint, entities, %40, wa.me, api.whatsapp, calendly, X, Instagram; drops placeholders, scripts, comments, images, national tel, company page', () => {
    const ps = extractContacts(MIXED, 'https://anaperez.example/', { ownSite: true });
    const emails = ps.filter(p => p.kind === 'email').map(p => p.value).sort();
    assert.deepEqual(emails, ['ana@anaperez.example', 'contacto@anaperez.example']);
    assert.ok(!emails.some(e => /hidden|old|example\.com|tu@|sentry|wixpress|png|imagen/.test(e)));
    const k = kv(ps);
    assert.ok(k.includes('whatsapp:+5493415550188')); assert.ok(k.includes('whatsapp:+5493415550177'));
    assert.ok(k.includes('phone:+5493415550199'), 'JSON-LD telephone');
    assert.ok(!k.some(x => x.includes('3415550100')), 'national tel: refused');
    assert.ok(k.includes('calendar:https://calendly.com/ana-perez-example/30min'));
    assert.ok(k.includes('x:https://x.com/anaperez_ex')); assert.ok(k.includes('instagram:https://www.instagram.com/ana.perez.example/'));
    assert.ok(!k.some(x => x.includes('/company/')));
  });
  await test('"[at]" strict pattern: accepted on own site (medium, via at_pattern); never on third-party pages', () => {
    const own = extractContacts('<p>ana [at] anaperez [dot] example</p><p>bruno(arroba)anaperez(punto)example</p><p>carla at anaperez dot example</p>', 'https://anaperez.example/', { ownSite: true });
    assert.deepEqual(own.map(p => [p.value, p.via, p.confidence]), [['ana@anaperez.example', 'at_pattern', 'medium'], ['bruno@anaperez.example', 'at_pattern', 'medium']]);
    assert.equal(extractContacts('<p>ana [at] anaperez [dot] example</p>', 'https://diario.example/', { ownSite: false }).length, 0);
  });
  await test('"[email protected]" text and Cloudflare placeholder never produce an email', () => {
    assert.equal(extractContacts('<p>[email&#160;protected]</p><p>[email protected]</p>', SITE, { ownSite: true }).length, 0);
  });
  await test('contact form only on a contact page with an email field', () => {
    assert.deepEqual(kv(extractContacts(CONTACT_FORM, 'https://anaperez.example/contacto')), ['contact_form:https://anaperez.example/contacto']);
    assert.equal(extractContacts(CONTACT_FORM, 'https://anaperez.example/blog').length, 0);
    assert.equal(extractContacts('<form><input name="q"></form>', 'https://anaperez.example/contacto').length, 0);
  });
  await test('broken HTML / empty / garbage never throws', () => {
    assert.doesNotThrow(() => extractContacts(BROKEN, SITE));
    assert.deepEqual(extractContacts('', SITE), []);
    assert.deepEqual(extractContacts('<<<>>>\u0000', 'not a url'), []);
    const huge = '<a href="mailto:ana@anaperez.example">x</a>' + '<div>'.repeat(200_000);
    assert.equal(extractContacts(huge, SITE, { ownSite: true }).length, 1);
  });
  await test('contactLinks: same-site contact/about/team links, contact first, no fragments/off-site/files', () => {
    const h = '<a href="/es/contacto">Contacto</a><a href="https://otro.example/contact">x</a><a href="/equipo">Equipo</a><a href="/cv.pdf">contacto pdf</a><a href="#contact">Contacto</a><a href="/blog">Blog</a>';
    assert.deepEqual(contactLinks(h, 'https://anaperez.example/es/'), ['https://anaperez.example/es/contacto', 'https://anaperez.example/equipo']);
  });

  // ---------- reader: page choice and person filter ----------
  await test('nameTokens / carriesName / isOwnSite', () => {
    assert.deepEqual(nameTokens('Ana María de la Peña'), ['ana', 'maria', 'pena']);
    assert.ok(carriesName('aperez', nameTokens('Ana Pérez'))); assert.ok(carriesName('ana.p', nameTokens('Ana Pérez')));
    assert.ok(!carriesName('bruno.sosa', nameTokens('Ana Pérez')));
    assert.equal(isOwnSite('Ana Pérez', 'https://anaperez.example/es/'), true);
    assert.equal(isOwnSite('Ana Pérez', 'https://ana-perez.github.io/'), true);
    assert.equal(isOwnSite('Ana Pérez', 'https://estudionorte.example/equipo'), false);
    assert.equal(isOwnSite('Ana Pérez', 'https://www.linkedin.com/in/ana-perez-example'), false);
    assert.equal(isOwnSite('Ana Pérez', null), false);
  });
  await test('pickUrls: own site first, then contact/team pages; never social, search, aggregators, news or PDFs; max 3', () => {
    const urls = ['https://www.linkedin.com/in/ana-perez-example', 'https://x.com/anaperez_ex', 'https://www.google.com/search?q=ana', 'https://diario.example/notas/ana',
      'https://estudionorte.example/equipo', 'https://anaperez.example/cv.pdf', 'https://www.eventbrite.com/e/1', 'https://anaperez.example/proyectos', 'http://anaperez.example/contacto', 'https://rocketreach.co/ana'];
    const r = pickUrls({ key: 'k', name: 'Ana Pérez', profileUrl: 'https://anaperez.example/es/#contact', urls });
    assert.deepEqual(r, [{ url: 'https://anaperez.example/es/', own: true }, { url: 'https://anaperez.example/proyectos', own: true }, { url: 'https://estudionorte.example/equipo', own: false }]);
    assert.deepEqual(pickUrls({ key: 'k', name: 'Ana Pérez', profileUrl: 'https://www.linkedin.com/in/x', urls: ['https://github.com/ana-example'] }), []);
  });
  await test('org team page: keeps the person\'s own email and profile, generic mailbox as medium; drops colleagues and the org phone', () => {
    const ps = filterForPerson(extractContacts(ORG_TEAM, 'https://estudionorte.example/equipo'), 'Ana Pérez');
    assert.deepEqual(kv(ps).sort(), ['email:aperez@estudionorte.example', 'email:hola@estudionorte.example', 'linkedin:https://www.linkedin.com/in/ana-perez-example']);
    assert.equal(ps.find(p => p.value.startsWith('hola@'))!.confidence, 'medium');
  });
  await test('readPages: personal home without contact → follows its contact link (same site); stops once an email is found', async () => {
    const { f, asked } = fakeFetcher({ 'https://anaperez.example/es/': NO_CONTACT, 'https://anaperez.example/es/contacto': `<a href="mailto:ana@anaperez.example">x</a>`, 'https://anaperez.example/blog': 'x' });
    const { observed, stats } = await readPages([{ key: 'a', name: 'Ana Pérez', profileUrl: 'https://anaperez.example/es/', urls: [] }], f);
    assert.deepEqual(asked, ['https://anaperez.example/es/', 'https://anaperez.example/es/contacto']);
    assert.deepEqual(kv(observed.get('a')!), ['email:ana@anaperez.example']);
    assert.equal(observed.get('a')![0].confidence, 'high'); assert.equal(stats.pages, 2); assert.equal(stats.ok, 2);
  });
  await test('readPages: home with no contact link → tries /<lang>/contacto, /contacto, /contact (max 3 pages per person)', async () => {
    const { f, asked } = fakeFetcher({ 'https://anaperez.example/es/': '<p>hola</p>', 'https://anaperez.example/contact': '<a href="mailto:ana@anaperez.example">m</a>' });
    const { observed } = await readPages([{ key: 'a', name: 'Ana Pérez', profileUrl: 'https://anaperez.example/es/', urls: [] }], f);
    assert.deepEqual(asked, ['https://anaperez.example/es/', 'https://anaperez.example/es/contacto', 'https://anaperez.example/contacto']);
    assert.equal(observed.get('a'), undefined, 'the 4th page (/contact) is over the per-person cap');
  });
  await test('readPages: at most 10 pages per search, blocked/robots pages counted and not retried', async () => {
    const pages: Record<string, string | FetchResult> = {};
    const targets = Array.from({ length: 8 }, (_, i) => {
      const n = ['ana', 'bruno', 'carla', 'diego', 'elena', 'fede', 'gala', 'hugo'][i];
      pages[`https://${n}sosa.example/`] = i === 0 ? { ok: false, reason: 'robots' } : i === 1 ? { ok: false, reason: 'blocked', status: 403 } : '<p>nada</p>';
      return { key: n, name: `${n} Sosa`, profileUrl: `https://${n}sosa.example/`, urls: [] };
    });
    const { f, asked } = fakeFetcher(pages);
    const { stats } = await readPages(targets, f, { maxPages: 10 });
    assert.equal(stats.pages, 10); assert.equal(asked.length, 10); assert.equal(stats.blocked, 2);
    assert.equal(asked.filter(u => u === 'https://anasosa.example/').length, 1);
  });
  await test('readPages: wall budget stops scheduling and aborts pages in flight', async () => {
    const { f } = fakeFetcher({ 'https://anaperez.example/': '<p>x</p>' }, 400);
    const t0 = Date.now();
    const { stats } = await readPages([{ key: 'a', name: 'Ana Pérez', profileUrl: 'https://anaperez.example/', urls: [] }, { key: 'b', name: 'Bruno Pérez', profileUrl: 'https://brunoperez.example/', urls: [] }], f, { budgetMs: 100 });
    assert.ok(Date.now() - t0 < 1_000, `took ${Date.now() - t0}ms`);
    assert.equal(stats.ok, 0);
  });
  await test('readPages: okKeys lists only people with a page actually read (blocked/failed/unreached are not "read")', async () => {
    const { f } = fakeFetcher({ 'https://anasosa.example/': '<p>nada</p>', 'https://brunososa.example/': { ok: false, reason: 'blocked', status: 403 } });
    const t = (n: string) => ({ key: n, name: `${n} Sosa`, profileUrl: `https://${n}sosa.example/`, urls: [] });
    const { okKeys } = await readPages([t('ana'), t('bruno'), t('carla')], f, { maxPages: 10 });
    assert.deepEqual([...okKeys], ['ana']);
    const capped = await readPages([t('ana'), t('bruno')], f, { maxPages: 0 });
    assert.equal(capped.okKeys.size, 0);
  });

  // ---------- validation of observed points ----------
  const SOURCES: Source[] = [
    { id: 's2', title: 'LinkedIn', url: 'https://ar.linkedin.com/in/ana-perez-example' },
    { id: 's9', title: 'Sitio', url: 'https://anaperez.example/es/' },
    { id: 's1', title: 'Equipo', url: 'https://estudionorte.example/equipo' },
  ];
  const CAT = new Map(SOURCES.map(s => [s.id, s]));
  const obs = (o: Partial<ObservedPoint>): ObservedPoint => ({ kind: 'email', value: GMAIL, url: null, label: GMAIL, source_url: 'https://anaperez.example/es/', via: 'jsonld', own: true, confidence: 'high', ...o });
  await test('observed email: no literal-in-research needed, catalog subpage of the same site OK, provenance page, high on own site', () => {
    const why: string[] = [];
    const [p] = validatePoints([], CAT, { researchText: 'nada', profileUrl: 'https://anaperez.example/es/', observed: [obs({ source_url: 'https://anaperez.example/es/contacto' })] }, why);
    assert.equal(p.kind, 'email'); assert.equal(p.provenance, 'page'); assert.equal(p.confidence, 'high'); assert.equal(p.source_id, 's9');
    assert.equal(p.source_url, 'https://anaperez.example/es/contacto'); assert.equal(why.length, 0);
  });
  await test('observed email: the SAME email proposed by the model is still dropped (literal rule unchanged for the model)', () => {
    const why: string[] = [];
    const model: RawPoint = { kind: 'email', value: GMAIL, url: null, source_id: 's9', attribution: 'x', confidence: 'high' };
    assert.equal(validatePoints([model], CAT, { researchText: 'nada', profileUrl: 'https://anaperez.example/es/' }, why).length, 0);
    const cdn: RawPoint = { ...model, value: '/cdn-cgi/l/email-protection#4e2d' };
    assert.equal(validatePoints([cdn], CAT, { researchText: '/cdn-cgi/l/email-protection#4e2d' }, why).length, 0);
    assert.ok(why.some(w => /obfuscated/.test(w)));
  });
  await test('observed: page outside the catalog sites, LinkedIn pages, placeholders, no-reply, "[at]" off-site → dropped', () => {
    const why: string[] = [];
    const r = validatePoints([], CAT, { profileUrl: 'https://anaperez.example/es/', observed: [
      obs({ source_url: 'https://otro.example/contacto' }),
      obs({ source_url: 'https://www.linkedin.com/in/ana-perez-example' }),
      obs({ value: 'tu@email.com' }), obs({ value: 'noreply@anaperez.example' }), obs({ value: 'x@mailinator.com' }),
      obs({ value: 'ana@estudionorte.example', source_url: 'https://estudionorte.example/equipo', via: 'at_pattern', own: false }),
      obs({ kind: 'phone', value: '341 555-0100' }),
      obs({ kind: 'website', value: 'https://www.instagram.com/x/', url: 'https://www.instagram.com/x/' }),
      obs({ kind: 'contact_form', value: 'https://otro.example/form', url: 'https://otro.example/form' }),
    ] }, why);
    assert.equal(r.length, 0, JSON.stringify(r)); assert.equal(why.length, 9);
    assert.ok(why.every(w => !w.includes('@')), 'drop reasons never carry the email');
  });
  await test('observed confidence: gmail on an org page → medium; org-domain email → high; generic mailbox → medium; LinkedIn/GitHub from own site valid without catalog', () => {
    const r = validatePoints([], CAT, { profileUrl: 'https://anaperez.example/es/', observed: [
      obs({ value: 'otra.ana@gmail.com', source_url: 'https://estudionorte.example/equipo', own: false }),
      obs({ value: 'aperez@estudionorte.example', source_url: 'https://estudionorte.example/equipo', own: false }),
      obs({ value: 'hola@anaperez.example' }),
      obs({ kind: 'linkedin', value: 'https://www.linkedin.com/in/ana-perez-example', url: 'https://www.linkedin.com/in/ana-perez-example', via: 'link' }),
      obs({ kind: 'github', value: 'https://github.com/ana-example', url: 'https://github.com/ana-example', via: 'link' }),
    ] });
    const by = (v: string) => r.find(p => p.value === v)!;
    assert.equal(by('otra.ana@gmail.com').confidence, 'medium');
    assert.equal(by('aperez@estudionorte.example').confidence, 'high');
    assert.equal(by('hola@anaperez.example').confidence, 'medium');
    assert.ok(by('https://github.com/ana-example')); assert.equal(by('https://www.linkedin.com/in/ana-perez-example').provenance, 'page');
  });

  // ---------- decide() integration ----------
  const dims = (n = 85) => Object.fromEntries((['goal', 'mutual', 'evidence', 'timing', 'feasibility'] as const).map(k => [k, { value: n, reason: 'r' }])) as Cand['dimensions'];
  const siteOnly = (): Cand => ({
    full_name: 'Ana Pérez', role: 'Diseñadora', organization: null, profile_source_id: 's9', city_supported: true, place: null,
    contact_channels: [], recommended_channel: null,
    evidence: [
      { id: 'e1', source_id: 's9', claim: 'Diseñadora en Rosario', date: null, relevance: 'r', kind: 'identity' },
      { id: 'e2', source_id: 's9', claim: 'Vive en Rosario', date: null, relevance: 'r', kind: 'location' },
      { id: 'e3', source_id: 's9', claim: 'Diseña servicios', date: null, relevance: 'r', kind: 'professional_hook' },
    ],
    eligible: true, rejection_reason: null, dimensions: dims(85),
    strategy: { key: 'shared_topic', why_this_person: 'w', value_we_offer: 'a', value_for_user: 'b', opening_angle: 'o', uncertainty: 'u', desired_outcome: 'd', next_action: 'n', source_ids: ['s9'], opening_evidence_id: 'e1', profile_basis: null, channel_reason: null },
    subject: null, greeting: 'Hola Ana,', paragraphs: ['p'], body: 'Hola Ana,\n\np',
  });
  await test('decide: "site only" person → website/profile manual before; with observed from the page → email high, recommended email, direct, LinkedIn+GitHub valid', () => {
    const before = decide([siteOnly()], CAT, new Set(), 2, null, { researchText: 'resumen sin email' })[0];
    assert.equal(before.direct, false); assert.equal(before.manual, true); assert.equal(before.reason_code, 'selected_manual');
    const observed = extractContacts(PERSONAL_CF, 'https://anaperez.example/es/', { ownSite: isOwnSite('Ana Pérez', 'https://anaperez.example/es/') });
    const after = decide([siteOnly()], CAT, new Set(), 2, null, { researchText: 'resumen sin email', observed: () => observed })[0];
    assert.equal(after.decision, 'selected'); assert.equal(after.reason_code, 'selected');
    assert.equal(after.channels[0].kind, 'email'); assert.equal(after.channels[0].value, GMAIL); assert.equal(after.channels[0].confidence, 'high');
    assert.equal(after.channels[0].provenance, 'page'); assert.equal(after.direct, true); assert.equal(after.manual, false);
    assert.deepEqual(after.channels.map(c => c.kind), ['email', 'linkedin', 'github']);
    assert.equal(after.gates.find(g => g.key === 'direct_channel')!.passed, true);
  });
  await test('decide: no draft and no email yet is not blocked (site as hand channel); an observed email takes over as the channel', () => {
    const c = { ...siteOnly(), body: null, greeting: null, paragraphs: [] };
    const first = decide([c], CAT, new Set(), 2)[0]; assert.notEqual(first.decision, 'pending_contact'); assert.equal(first.direct, false);
    const obsEmail = [obs({})];
    const s = decide([c], CAT, new Set(), 2, null, { observed: () => obsEmail })[0];
    assert.notEqual(s.decision, 'pending_contact'); assert.equal(s.channels[0].kind, 'email');
  });

  // ---------- on-demand refresh (promote / refresh_contacts) ----------
  const ROW = {
    full_name: 'Ana Pérez', profile_url: 'https://anaperez.example/es/',
    evidence: [{ source_id: 's9', source: { id: 's9', url: 'https://anaperez.example/es/' } }, { source_id: 's2', source: { id: 's2', url: 'https://ar.linkedin.com/in/ana-perez-example' } }],
    contact_channels: [{ kind: 'website' as const, value: 'https://anaperez.example/es/', url: 'https://anaperez.example/es/', label: 'anaperez.example/es', source_id: 's9', source_url: 'https://anaperez.example/es/', attribution: 'x', confidence: 'medium' as const, sendable: false, provenance: 'web' as const }],
    gates: [{ key: 'identity', passed: true, reason: 'r' }, { key: 'direct_channel', passed: false, reason: 'none', code: 'none', params: { kinds: '', why: 'w' } }],
  };
  await test('catalogOf: evidence ids kept, identity URL and channel sources added once', () => {
    const cat = catalogOf(ROW);
    assert.deepEqual([...cat.values()].map(s => `${s.id}=${s.url}`), ['s9=https://anaperez.example/es/', 's2=https://ar.linkedin.com/in/ana-perez-example']);
  });
  await test('rereadContacts: site-only saved row → gains the gmail (high, page) + profiles, keeps the website, recommends email; LinkedIn never fetched', async () => {
    const { f, asked } = fakeFetcher({ 'https://anaperez.example/es/': PERSONAL_CF });
    const r = await rereadContacts(ROW, f);
    assert.deepEqual(asked, ['https://anaperez.example/es/']);
    assert.equal(r.recommended, 'email');
    assert.deepEqual(r.channels.map(c => c.kind), ['email', 'linkedin', 'website', 'github']);
    assert.equal(r.channels[0].confidence, 'high'); assert.equal(r.added.length, 3);
    const g = withChannelGate(ROW.gates as never, r.channels).find(x => x.key === 'direct_channel')!;
    assert.equal(g.passed, true); assert.equal(g.params!.why, 'w'); assert.match(String(g.params!.kinds), /^email/);
  });
  await test('rereadContacts: pending_contact row with NO channels → gains channels (promote no longer NO_CHANNEL)', async () => {
    const { f } = fakeFetcher({ 'https://anaperez.example/es/': PERSONAL_CF });
    const r = await rereadContacts({ ...ROW, contact_channels: [] }, f);
    assert.equal(r.channels[0].kind, 'email'); assert.ok(r.channels.length >= 1);
  });
  await test('mergeChannels: never loses existing channels, no duplicates, no cap', () => {
    const ex = Array.from({ length: 6 }, (_, i) => ({ kind: 'website' as const, value: `https://s${i}.example/`, url: `https://s${i}.example/`, confidence: 'medium' as const }));
    const fresh = validatePoints([], CAT, { profileUrl: 'https://anaperez.example/es/', observed: [obs({})] });
    const m = mergeChannels(ex, [...fresh, ...fresh]);
    assert.equal(m.channels.length, 7); assert.equal(m.added.length, 1); assert.equal(m.channels[0].kind, 'email');
  });
  await test('rereadContacts: unreachable/blocked site → nothing added, existing kept, never throws', async () => {
    const { f } = fakeFetcher({ 'https://anaperez.example/es/': { ok: false, reason: 'blocked', status: 403 } });
    const r = await rereadContacts(ROW, f);
    assert.equal(r.added.length, 0); assert.deepEqual(r.channels.map(c => c.kind), ['website']); assert.equal(r.stats.blocked, 1);
  });

  if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
  console.log(`OK ${passed} tests`);
}
main().catch(e => { console.error(e); process.exit(1); });

import { orgHostOk } from '../src/lib/page-reader';
test('org home page: read only when the host carries the organization name; articles and generic hosts stay out', () => {
  assert.equal(orgHostOk('Magic Brain', 'www.magicbrain.com.ar'), true);
  assert.equal(orgHostOk('Magic Brain', 'www.diario.com.ar'), false);
  assert.equal(orgHostOk('Estudio Digital', 'www.estudio.com'), false); // only generic words
  assert.equal(orgHostOk(null, 'www.magicbrain.com.ar'), false);
  assert.equal(orgHostOk('LinkedIn', 'www.linkedin.com'), false);
  const urls = ['https://www.magicbrain.com.ar/', 'https://www.diario.com.ar/', 'https://www.diario.com.ar/nota/largo-articulo-sobre-ia'];
  const r = pickUrls({ key: 'k', name: 'Martina Zeta', profileUrl: 'https://www.linkedin.com/in/martina-zeta', urls, org: 'Magic Brain' });
  assert.deepEqual(r.map(x => x.url), ['https://www.magicbrain.com.ar/']);
  assert.deepEqual(pickUrls({ key: 'k', name: 'Martina Zeta', profileUrl: 'https://www.linkedin.com/in/martina-zeta', urls }), []); // without org: unchanged behavior
});
import { orgHomesOf } from '../src/lib/page-reader';
test('orgHomesOf: origin of search-result URLs whose host carries the organization name; max 2, no duplicates', () => {
  const r = orgHomesOf('Magic Brain', ['https://www.magicbrain.com.ar/equipo/ana', 'https://www.magicbrain.com.ar/blog', 'https://www.diario.com.ar/nota', null, 'http://magicbrain.com/x', 'https://app.magicbrain.io/']);
  assert.deepEqual(r, ['https://www.magicbrain.com.ar/', 'https://app.magicbrain.io/']);
  assert.deepEqual(orgHomesOf(null, ['https://www.magicbrain.com.ar/']), []);
});
