// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-discovery.ts
// Discovery: topics, GitHub lead rules, prefilter, seeds. Fake fetcher: no network, no token. Fictional people.
import assert from 'node:assert/strict';
import { cityIs, githubSource, toLead, topicsOf } from '../src/lib/discovery/github';
import { prefilter, runDiscovery, toSeeds } from '../src/lib/discovery';
import { pickUrls } from '../src/lib/page-reader';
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
