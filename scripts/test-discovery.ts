// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-discovery.ts
// Discovery: topics, GitHub lead rules, prefilter, seeds. Fake fetcher: no network, no token. Fictional people.
import assert from 'node:assert/strict';
import { cityIs, githubSource, toLead, topicsOf } from '../src/lib/discovery/github';
import { prefilter, runDiscovery, toSeeds } from '../src/lib/discovery';
import { pickUrls } from '../src/lib/page-reader';
import { orgsFromOverpass, extractTeam, looksLikePersonName } from '../src/lib/discovery/team';
import { orgTeamSource } from '../src/lib/discovery/orgs';
import { identityKey } from '../src/lib/opportunity-score';
import { braveSource, braveQueries, sitesFromResults, nameNearCity, locateWithBrave, pageDate, activityWithBrave } from '../src/lib/discovery/brave';
import { openAlexSource, searchTerms, isResearchGoal, leadsFromWorks } from '../src/lib/discovery/openalex';
import { parseNews, selectItems, blocksAI, leadsFromNews, newsSource, outletsFor } from '../src/lib/discovery/news';
import type { JsonFetcher } from '../src/lib/discovery/types';

let passed = 0;
const test = async (n: string, f: () => void | Promise<void>) => { try { await f(); passed++; } catch (e) { console.error('FAIL', n, (e as Error).message); process.exit(1); } };
async function main() {
const now = Date.parse('2026-12-11');
const q = { city: 'Rosario', country: 'Argentina', topics: ['llm', 'agentes'], now };
const user = (o: Record<string, unknown> = {}) => ({ login: 'anaperez', type: 'User', name: 'Ana Pérez Gómez', company: '@Acme Labs', blog: 'anaperez.example', location: 'Rosario, Argentina', bio: 'LLM agents and automation', html_url: 'https://github.com/anaperez', updated_at: '2026-10-01T10:00:00Z', public_repos: 20, followers: 9, email: 'secret@example.com', ...o });
const repos = [{ name: 'agent-kit', html_url: 'https://github.com/anaperez/agent-kit', pushed_at: '2026-11-20T00:00:00Z', language: 'Python', description: 'LLM agent toolkit', fork: false }];

await test('topicsOf: specialties and skills first, no stop words, no places', () => {
  const t = topicsOf({ specialties: ['agentes de IA'], skills: ['Python', 'RAG'], goal: 'Meet AI agent professionals and suggest a coffee' });
  assert.deepEqual(t.slice(0, 3), ['agent', 'agentes', 'python']); assert.ok(!t.includes('coffee') && !t.includes('meet') && !t.includes('professionals'));
  assert.ok(!topicsOf({ specialties: ['Software engineering', 'systems'] }).length);
});
await test('toLead: good profile becomes a lead with dated evidence and an own site, and never carries an email', () => {
  const l = toLead(user(), repos, q)!;
  assert.equal(l.key, 'github.com/anaperez'); assert.equal(l.name, 'Ana Pérez Gómez'); assert.equal(l.org, 'Acme Labs'); assert.equal(l.homepage, 'https://anaperez.example/');
  assert.ok(l.evidence.some(e => e.kind === 'professional_hook' && e.date === '2026-11-20')); assert.ok(!JSON.stringify(l).includes('secret@example.com'));
});
await test('toLead: rejects a handle-only name, another country, no location, other type and dormant accounts', () => {
  assert.equal(toLead(user({ name: 'anaperez' }), repos, q), null);
  assert.equal(toLead(user({ location: 'Rosario, Colombia' }), repos, q), null);
  assert.equal(toLead(user({ location: 'Buenos Aires' }), repos, q), null);
  assert.equal(toLead(user({ location: null }), repos, q), null);
  assert.equal(toLead(user({ type: 'Organization' }), repos, q), null);
  assert.equal(toLead(user({ updated_at: '2022-01-01T00:00:00Z' }), [], q), null);
});
await test('toLead: a profile with nothing about the topic is not a lead', () => assert.equal(toLead(user({ bio: 'I like cooking' }), [{ ...repos[0], name: 'recipes', description: 'cooking', language: 'Go' }], q), null));
await test('pickUrls: a site declared on the person\'s own profile is read as their own site, even if the domain has no name in it', () => {
  const t = { key: 'k', name: 'Ana Pérez Gómez', profileUrl: 'https://github.com/anaperez', urls: ['https://github.com/anaperez'] };
  assert.deepEqual(pickUrls(t).map(x => x.url), []);
  const d = pickUrls({ ...t, declared: ['https://acmelabs.example/'] }); assert.equal(d.length, 1); assert.equal(d[0].own, true);
});
await test('orgsFromOverpass: needs name and a real website, drops social hosts and duplicates, forces https', () => {
  const o = orgsFromOverpass({ elements: [{ tags: { name: 'Acme Labs', website: 'http://www.acme.example/' } }, { tags: { name: 'Acme again', website: 'https://acme.example/x' } }, { tags: { name: 'Fb', website: 'https://facebook.com/acme' } }, { tags: { name: 'NoSite' } }, { tags: { website: 'x.example' } }] });
  assert.deepEqual(o.map(x => x.host), ['acme.example']); assert.ok(o[0].website.startsWith('https://'));
});
await test('looksLikePersonName: people yes, roles and companies no', () => {
  for (const ok of ['Ana Pérez', 'Juan Carlos De Castro', 'María del Carmen Sosa']) assert.ok(looksLikePersonName(ok), ok);
  for (const no of ['Acme Labs', 'Chief Executive Officer', 'Nuestro Equipo', 'ana pérez', 'Ana', 'Contacto 2024', 'Tech Group SA']) assert.ok(!looksLikePersonName(no), no);
});
await test('extractTeam: JSON-LD, "Name — Role" and name-then-role lines; ignores nav text and duplicates', () => {
  const html = `<script type="application/ld+json">{"@type":"Person","name":"Ana Pérez","jobTitle":"CTO"}</script><nav>Inicio Nosotros Contacto</nav>
    <div><h3>Beto Díaz — Founder & CEO</h3></div><div><h4>Carla Ruiz</h4><p>Directora de ingeniería</p></div><p>Ana Pérez</p><p>CTO</p><h2>Nuestro Equipo</h2>`;
  const t = extractTeam(html); assert.deepEqual(t.map(x => x.name), ['Ana Pérez', 'Beto Díaz', 'Carla Ruiz']); assert.equal(t[1].role, 'Founder & CEO');
});
await test('orgTeamSource: reads a team page of each org, turns people into leads with the page as evidence, uses the cache and never calls a network by itself', async () => {
  const store = new Map<string, unknown>(); const cache = { get: async <T,>(k: string) => (store.get(k) as T) ?? null, set: async (k: string, v: unknown) => { store.set(k, v); } };
  const calls: string[] = [];
  const json: JsonFetcher = async url => { calls.push(url); return { elements: [{ tags: { name: 'Acme Labs', office: 'it', website: 'https://acme.example/' } }] }; };
  const pages: Record<string, string> = {
    'https://acme.example/': '<a href="/equipo">Nuestro equipo</a>',
    'https://acme.example/equipo': '<h3>Carla Ruiz</h3><p>Directora de ingeniería</p>',
  };
  const page = async (u: string) => (pages[u] ? { ok: true as const, html: pages[u], url: u } : { ok: false as const });
  const run = () => orgTeamSource(page).discover({ ...q, center: { lat: -32.9, lon: -60.6 }, radiusKm: 20, excludeNames: new Set(), excludeKeys: new Set() }, { json, budgetMs: 8000, maxRequests: 20, cache });
  const r = await run(); assert.equal(r.leads.length, 1); assert.equal(r.leads[0].name, 'Carla Ruiz'); assert.equal(r.leads[0].evidence[0].url, 'https://acme.example/equipo'); assert.equal(r.leads[0].org, 'Acme Labs');
  await run(); assert.equal(calls.length, 1); // second run: organizations come from the cache
  const none = await orgTeamSource(page).discover({ ...q, excludeNames: new Set(), excludeKeys: new Set() }, { json, budgetMs: 1000, maxRequests: 5 }); assert.deepEqual(none.leads, []);
  const down = await orgTeamSource(page).discover({ ...q, center: { lat: 1, lon: 1 }, excludeNames: new Set(), excludeKeys: new Set() }, { json: async () => null, budgetMs: 1000, maxRequests: 5 }); assert.equal(down.error, 'overpass_unavailable');
});
await test('news: parses RSS, Atom and news-sitemaps; drops items without date or https link', () => {
  const rss = '<rss><channel><item><title><![CDATA[Fundó Acme en Rosario]]></title><link>https://x.example/a</link><description>Ana Pérez lidera agentes de IA</description><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item><item><title>Sin fecha</title><link>https://x.example/b</link></item><item><title>http</title><link>http://x.example/c</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
  const atom = '<feed><entry><title>Otro</title><link href="https://x.example/d"/><updated>2026-11-30T10:00:00Z</updated><summary>s</summary></entry></feed>';
  const sm = '<urlset><url><loc>https://x.example/e</loc><news:news><news:publication_date>2026-12-02</news:publication_date><news:title>Mapa</news:title></news:news></url></urlset>';
  assert.deepEqual(parseNews(rss, 'X').map(i => i.url), ['https://x.example/a']); assert.equal(parseNews(atom, 'X')[0].date, '2026-11-30'); assert.equal(parseNews(sm, 'X')[0].title, 'Mapa');
});
await test('news: select by topic and age; robots that block AI bots exclude the outlet; outlets by city', () => {
  const now = Date.parse('2026-12-11'); const mk = (title: string, date: string) => ({ url: 'https://x.example/' + title.length, title, summary: '', date, outlet: 'X' });
  const sel = selectItems([mk('Startup de inteligencia artificial', '2026-12-01'), mk('Fútbol', '2026-12-02'), mk('Agentes de IA viejo', '2026-01-01'), mk('Automatización en pymes', '2026-11-20')], ['ai', 'automation'], now);
  assert.equal(sel.length, 2); assert.equal(sel[0].title, 'Startup de inteligencia artificial');
  const sel2 = selectItems([mk('Emprendedora rosarina lanzó una plataforma digital', '2026-12-03'), mk('Lanzó una nueva línea de helados', '2026-12-03'), mk('Startup de IA', '2026-12-05')], ['ai'], now);
  assert.deepEqual(sel2.map(i => i.title), ['Startup de IA', 'Emprendedora rosarina lanzó una plataforma digital']); // topic first, then business+tech; unrelated business news stays out
  assert.ok(blocksAI('User-agent: GPTBot\nDisallow: /')); assert.ok(!blocksAI('User-agent: *\nAllow: /')); assert.ok(!blocksAI(null)); assert.ok(!blocksAI(''));
  assert.ok(outletsFor('Rosario').some(o => o.id === 'lacapital')); assert.equal(outletsFor('Atlantis').length, 0);
});
await test('news: a name is kept only if it appears literally in the item; the contact never comes from the outlet', () => {
  const items = [{ url: 'https://lacapital.com.ar/n', title: 'Ana Pérez fundó Acme Labs', summary: 'Escribile a ana@acme.example o al +54 341 555 1234', date: '2026-12-01', outlet: 'La Capital' }];
  const leads = leadsFromNews(items, [{ index: 0, full_name: 'Ana Pérez', organization: 'Acme Labs', role: 'fundadora', claim: 'Fundó Acme Labs' }, { index: 0, full_name: 'Beto Gómez', organization: null, role: null, claim: 'inventado' }, { index: 5, full_name: 'Ana Pérez', organization: null, role: null, claim: 'x' }], 'Rosario');
  assert.equal(leads.length, 1); assert.equal(leads[0].evidence[0].kind, 'professional_hook'); assert.equal(leads[0].org, 'Acme Labs');
  assert.ok(!JSON.stringify(leads).includes('ana@acme') && !JSON.stringify(leads).includes('555'));
});
await test('newsSource: skips outlets that block AI bots, shadow mode (no extractor) spends nothing, extractor result becomes leads', async () => {
  const feed = '<rss><channel>' + Array.from({ length: 3 }, (_, i) => `<item><title>Startup de IA ${i}: Ana Pérez</title><link>https://www.lacapital.com.ar/n${i}</link><description>d</description><pubDate>${new Date(Date.now() - 86400000).toUTCString()}</pubDate></item>`).join('') + '</channel></rss>';
  const mkText = (robots: string) => async (u: string) => (u.endsWith('/robots.txt') ? robots : feed);
  const qq = { ...q, city: 'Rosario', topics: ['ai'], now: Date.now(), excludeNames: new Set<string>(), excludeKeys: new Set<string>() }; const io = { json: async () => null, budgetMs: 5000, maxRequests: 20 };
  const shadow = await newsSource({ text: mkText('User-agent: *\nAllow: /') }).discover(qq, io); assert.deepEqual(shadow.leads, []); assert.ok((shadow.meta?.selected ?? 0) >= 1);
  const blocked = await newsSource({ text: mkText('User-agent: GPTBot\nDisallow: /') }).discover(qq, io); assert.equal(blocked.meta?.selected, 0); assert.ok((blocked.meta?.ai_blocked ?? 0) >= 1);
  const on = await newsSource({ text: mkText(''), extract: async () => [{ index: 0, full_name: 'Ana Pérez', organization: null, role: null, claim: 'lidera una startup de IA' }] }).discover(qq, io);
  assert.equal(on.leads.length, 1); assert.equal(on.leads[0].source, 'news_local');
});
await test('openalex: research goals only, search terms in English, full names only, affiliation from structured data', () => {
  assert.ok(isResearchGoal(['ai', 'agent'])); assert.ok(!isResearchGoal(['panaderia', 'ventas']));
  assert.equal(searchTerms(['ai', 'machine learning', 'agent']), '"artificial intelligence" OR "machine learning" OR agent');
  const insts = new Map([['I1', { id: 'I1', name: 'Universidad X', home: null }]]);
  const w = [{ id: 'https://openalex.org/W1', title: 'Agentes de IA', publication_date: '2026-03-01', doi: 'https://doi.org/10.1/abc', authorships: [
    { author: { id: 'https://openalex.org/A1', display_name: 'Ana Pérez' }, author_position: 'first', institutions: [{ id: 'https://openalex.org/I1' }] },
    { author: { id: 'https://openalex.org/A2', display_name: 'J. Gómez' }, institutions: [{ id: 'https://openalex.org/I1' }] },
    { author: { id: 'https://openalex.org/A3', display_name: 'Luis Ramos' }, institutions: [{ id: 'https://openalex.org/I999' }] },
    { author: { id: 'https://openalex.org/A4', display_name: 'Eva Lima' }, institutions: [{ id: 'https://openalex.org/I1' }] }] }];
  const l = leadsFromWorks(w, insts, 'Rosario', n => n === 'Eva Lima');
  assert.deepEqual(l.map(x => x.name), ['Ana Pérez']); assert.equal(l[0].evidence[0].kind, 'location'); assert.equal(l[0].evidence[1].url, 'https://doi.org/10.1/abc'); assert.equal(l[0].homepage, null);
});
await test('openalex source: institutions cached, degrades without network, skips non-research goals', async () => {
  const store = new Map<string, unknown>(); const cache = { get: async <T,>(k: string) => (store.get(k) as T) ?? null, set: async (k: string, v: unknown) => { store.set(k, v); } };
  const urls: string[] = [];
  const json: JsonFetcher = async u => { urls.push(u); return u.includes('/institutions') ? { results: [{ id: 'https://openalex.org/I1', display_name: 'Universidad X', homepage_url: null }] } : { results: [{ id: 'https://openalex.org/W1', title: 'T', publication_date: '2026-03-01', doi: null, authorships: [{ author: { id: 'https://openalex.org/A1', display_name: 'Ana Pérez' }, institutions: [{ id: 'https://openalex.org/I1' }] }] }] }; };
  const qq = { ...q, center: { lat: 1, lon: 1, country: 'AR' }, topics: ['ai'], excludeNames: new Set<string>(), excludeKeys: new Set<string>() };
  const r = await openAlexSource().discover(qq, { json, budgetMs: 5000, maxRequests: 10, cache }); assert.equal(r.leads.length, 1); assert.equal(r.requests, 2);
  const r2 = await openAlexSource().discover(qq, { json, budgetMs: 5000, maxRequests: 10, cache }); assert.equal(r2.requests, 1); // institutions from cache
  assert.equal((await openAlexSource().discover({ ...qq, topics: ['panaderia'] }, { json, budgetMs: 5000, maxRequests: 10 })).requests, 0);
  assert.equal((await openAlexSource().discover(qq, { json: async () => null, budgetMs: 5000, maxRequests: 10 })).error, 'openalex_unavailable');
});
await test('brave: Spanish queries, sites from results (no social/jobs hosts, one per host), people read by OUR reader, results not kept', async () => {
  assert.equal(braveQueries('Rosario', ['ai', 'agent', 'automation'])[0], 'empresa inteligencia artificial agentes Rosario'); assert.deepEqual(braveQueries('Rosario', []), []);
  const sites = sitesFromResults([{ url: 'https://acme.example/', title: 'Acme IA - Agencia de IA en Rosario' }, { url: 'https://acme.example/blog', title: 'dup' }, { url: 'https://www.linkedin.com/company/x', title: 'LI' }, { url: 'https://ar.indeed.com/x', title: 'jobs' }]);
  assert.deepEqual(sites.map(s => s.host), ['acme.example']); assert.equal(sites[0].name, 'Acme IA');
  const urls: string[] = [];
  const json: JsonFetcher = async u => { urls.push(u); return { web: { results: [{ url: 'https://acme.example/', title: 'Acme IA - x' }] } }; };
  const pages: Record<string, string> = { 'https://acme.example/': '<a href="/equipo">Equipo</a>', 'https://acme.example/equipo': '<h3>Carla Ruiz</h3><p>Directora de ingeniería</p>' };
  const page = async (u: string) => (pages[u] ? { ok: true as const, html: pages[u], url: u } : { ok: false as const });
  const r = await braveSource(page).discover({ ...q, center: { lat: 1, lon: 1, country: 'AR' }, topics: ['ai'], excludeNames: new Set(), excludeKeys: new Set() }, { json, budgetMs: 8000, maxRequests: 20 });
  assert.equal(urls.length, 3); /* 2 discovery queries + 1 location query for the one person */ assert.ok(urls[0].includes('country=AR') && urls[0].includes('search_lang=es'));
  assert.equal(r.leads.length, 1); assert.equal(r.leads[0].source, 'brave'); assert.equal(r.leads[0].evidence[0].url, 'https://acme.example/equipo');
  assert.equal((await braveSource(page).discover({ ...q, topics: ['ai'], excludeNames: new Set(), excludeKeys: new Set() }, { json: async () => null, budgetMs: 8000, maxRequests: 20 })).error, 'brave_unavailable');
});
await test('brave location: name AND city close together on a page our reader fetched; snippets, social hosts and far-apart mentions do not count', async () => {
  assert.ok(nameNearCity('<p>Carla Ruiz, ingeniera de software. Vive y trabaja en Rosario, Santa Fe.</p>', 'Carla Ruiz', 'Rosario'));
  assert.ok(!nameNearCity('<p>Carla Ruiz habló en Buenos Aires.</p><p>' + 'x '.repeat(400) + 'Evento en Rosario</p>', 'Carla Ruiz', 'Rosario'));
  assert.ok(!nameNearCity('<p>Equipo de Rosario</p>', 'Carla Ruiz', 'Rosario'));
  const lead = { source: 'brave', key: 'a/b', name: 'Carla Ruiz', org: 'Acme', bio: null, place: 'Rosario', homepage: null, evidence: [], score: 3 };
  const json: JsonFetcher = async () => ({ web: { results: [{ url: 'https://www.linkedin.com/in/x', title: 'li' }, { url: 'https://otro.example/nota', title: 'n' }, { url: 'https://acme.example/', title: 'a' }] } });
  const fetched: string[] = [];
  const page = async (u: string) => { fetched.push(u); return u === 'https://otro.example/nota' ? { ok: true as const, html: '<p>Carla Ruiz, de Rosario, lidera Acme.</p>', url: u } : { ok: false as const }; };
  const r = await locateWithBrave(lead, { city: 'Rosario', center: { country: 'AR' } }, json, page);
  assert.equal(r.evidence?.url, 'https://otro.example/nota'); assert.equal(r.evidence?.cityVerified, true); assert.ok(!fetched.some(u => u.includes('linkedin')));
  assert.equal((await locateWithBrave(lead, { city: 'Rosario' }, async () => null, page)).evidence, null);
});
await test('people on the same team page get distinct source URLs and identity keys (they were collapsing into one person)', () => {
  const mk = (name: string) => ({ source: 'brave', key: 'acme.example/' + name, name, org: 'Acme', bio: 'CTO', place: 'Rosario', homepage: 'https://acme.example/', score: 3,
    evidence: [{ url: 'https://acme.example/equipo', title: 'Página de Acme', claim: 'Figura en el sitio.', date: '2026-12-01', kind: 'identity' as const }] });
  const s = toSeeds([mk('Ana Pérez'), mk('Beto Díaz')]);
  assert.equal(s.catalog.length, 2); assert.notEqual(s.catalog[0].url, s.catalog[1].url);
  const cat = new Map(s.catalog.map(c => [c.id, c] as const));
  const k = (id: string) => identityKey({ full_name: 'x', organization: null, profile_source_id: id } as never, cat as never);
  assert.notEqual(k('d1'), k('d2')); assert.ok(k('d1').startsWith('acme.example/equipo#rm='));
  const gh = toSeeds([{ ...mk('Ana Pérez'), source: 'github' }]); assert.equal(gh.catalog[0].url, 'https://acme.example/equipo'); // other sources keep their URL
});
await test('brave activity: only a page with its OWN date, in the last 24 months, naming the person counts as the professional hook', async () => {
  assert.equal(pageDate('<meta property="article:published_time" content="2026-11-05T10:00:00Z">'), '2026-11-05'); assert.equal(pageDate('<script type="application/ld+json">{"datePublished":"2026-10-01"}</script>'), '2026-10-01');
  assert.equal(pageDate('<p>Publicado hace poco</p>'), null);
  const now = Date.parse('2026-12-12'); const lead = { source: 'brave', key: 'a/b', name: 'Carla Ruiz', org: 'Acme', bio: null, place: 'Rosario', homepage: null, evidence: [], score: 3 };
  const pages: Record<string, string> = {
    'https://viejo.example/n': '<title>Charla</title><meta property="article:published_time" content="2020-01-01"><p>Carla Ruiz habló de agentes</p>',
    'https://sinfecha.example/n': '<title>Nota</title><p>Carla Ruiz lidera agentes</p>',
    'https://otra.example/n': '<title>Otra persona</title><meta property="article:published_time" content="2026-11-05"><p>Beto Díaz habló</p>',
    'https://bien.example/n': '<title>Carla Ruiz presentó su plataforma de agentes</title><meta property="article:published_time" content="2026-11-05"><p>Carla Ruiz presentó su plataforma.</p>' };
  const json: JsonFetcher = async () => ({ web: { results: Object.keys(pages).map(url => ({ url })) } });
  const page = async (u: string) => (pages[u] ? { ok: true as const, html: pages[u], url: u } : { ok: false as const });
  // only 3 pages are read per person; order them so the good one is third to prove the others are skipped for the right reason
  const r = await activityWithBrave(lead, { topics: ['ai'], now }, json, page);
  assert.equal(r.evidence, null); // viejo, sinfecha, otra: none qualifies within the 3 read
  const json2: JsonFetcher = async () => ({ web: { results: [{ url: 'https://viejo.example/n' }, { url: 'https://bien.example/n' }] } });
  const r2 = await activityWithBrave(lead, { topics: ['ai'], now }, json2, page);
  assert.equal(r2.evidence?.url, 'https://bien.example/n'); assert.equal(r2.evidence?.date, '2026-11-05'); assert.equal(r2.evidence?.kind, 'professional_hook');
});
await test('reopen: a recently rejected person returns only with verified city AND a dated hook at a URL not cited before', () => {
  const mk = (over: Record<string, unknown> = {}) => ({ source: 'brave', key: 'acme.example/ana-perez', name: 'Ana Pérez', org: 'Acme', bio: null, place: 'Rosario', homepage: null, score: 5,
    evidence: [{ url: 'https://acme.example/equipo', title: 't', claim: 'c', date: '2026-12-01', kind: 'identity' as const }, { url: 'https://n.example/a', title: 'l', claim: 'c', date: null, kind: 'location' as const, cityVerified: true }, { url: 'https://n.example/b', title: 'h', claim: 'c', date: '2026-07-01', kind: 'professional_hook' as const }], ...over });
  const qq = { excludeNames: new Set(['ana perez']), excludeKeys: new Set<string>(), reopen: new Map([['ana perez', new Set(['https://acme.example/equipo'])]]) };
  assert.equal(prefilter([mk()], qq).length, 1); // new verified evidence
  assert.equal(prefilter([mk()], { ...qq, reopen: new Map([['ana perez', new Set(['https://n.example/b'])]]) }).length, 0); // the hook was already cited before
  assert.equal(prefilter([mk({ evidence: [mk().evidence[0], mk().evidence[2]] })], qq).length, 0); // no verified city
  assert.equal(prefilter([mk()], { excludeNames: new Set(['ana perez']), excludeKeys: new Set<string>() }).length, 0); // not a reopenable rejection (selected / identity-gate / not recent)
});
await test('cityIs: exact city only', () => {
  for (const ok of ['Rosario', 'Rosario, Santa Fe', 'Rosario, Argentina', 'rosario - Argentina', 'Rosario, Santa Fe, Argentina']) assert.ok(cityIs(ok, 'Rosario'), ok);
  for (const no of ['Villa del Rosario, Córdoba, Argentina', 'Rosario / Albuquerque, NM', 'Rosarito', 'Buenos Aires', 'Rosario, Colombia', '', 'Gran Rosario']) assert.ok(!cityIs(no, 'Rosario'), no);
});
await test('toLead: social links are never an own site; "Rosario" inside another word does not match', () => {
  assert.equal(toLead(user({ blog: 'https://linkedin.com/in/ana' }), repos, q)!.homepage, null);
  assert.equal(toLead(user({ location: 'Rosarito, Mexico' }), repos, q), null);
});
await test('prefilter: drops seen names/keys and duplicates, best score first', () => {
  const a = toLead(user(), repos, q)!; const b = { ...a, key: 'github.com/other', name: 'Beto Díaz', score: 1 }; const c = { ...a, key: 'github.com/dup' };
  const out = prefilter([b, a, c], { excludeNames: new Set(['beto diaz']), excludeKeys: new Set() });
  assert.deepEqual(out.map(x => x.key), ['github.com/anaperez']);
  assert.equal(prefilter([a], { excludeNames: new Set(), excludeKeys: new Set(['github.com/anaperez']) }).length, 0);
});
const fake = (log: string[], over: Record<string, unknown> = {}): JsonFetcher => async url => {
  log.push(url);
  if (url.includes('/search/users')) return { items: [{ login: 'anaperez' }, { login: 'seenone' }, { login: 'bad login!' }] };
  if (url.endsWith('/users/anaperez')) return user();
  if (url.includes('/users/anaperez/repos')) return repos;
  return over[url] ?? null;
};
await test('github source: searches by topic, skips seen logins, reads dated repos only for good profiles, respects the request cap', async () => {
  const log: string[] = [];
  const r = await githubSource().discover({ ...q, excludeNames: new Set(), excludeKeys: new Set(['github.com/seenone']) }, { json: fake(log), budgetMs: 5000, maxRequests: 25 });
  assert.equal(r.leads.length, 1); assert.ok(!log.some(u => u.includes('seenone') && u.includes('/users/seenone'))); assert.ok(!log.some(u => u.includes('bad%20login')));
  assert.ok(log.filter(u => u.includes('/search/users')).length === 2);
  const capped: string[] = []; const r2 = await githubSource().discover({ ...q, excludeNames: new Set(), excludeKeys: new Set() }, { json: fake(capped), budgetMs: 5000, maxRequests: 2 });
  assert.equal(capped.length, 2); assert.equal(r2.truncated, true);
});
await test('runDiscovery: a failing or slow source degrades silently to no leads, with its error code', async () => {
  const boom = { id: 'x', discover: async () => { throw new Error('nope'); } };
  const slow = { id: 'y', discover: () => new Promise<never>(() => {}) };
  const { leads, stats } = await runDiscovery([boom, slow, githubSource()], { ...q, excludeNames: new Set(), excludeKeys: new Set() }, fake([]), { budgetMs: 300 });
  assert.equal(leads.length, 1); assert.deepEqual(stats.map(s => s.error), ['failed', 'timeout', null]);
});
await test('toSeeds: every fact cites a catalog id and no email appears', () => {
  const l = toLead(user(), repos, q)!; const s = toSeeds([l]);
  assert.ok(s.catalog.length >= 3 && s.catalog.every(c => c.url.startsWith('https://'))); assert.ok(/\[fuente d1\]/.test(s.text)); assert.ok(!/@.*\./.test(s.text.replace(/@Acme/g, '')));
  assert.deepEqual(s.cityUrls, ['https://github.com/anaperez']); // only the profile that states the code-verified city
});
  console.log(`OK ${passed} discovery tests`);
}
main();
