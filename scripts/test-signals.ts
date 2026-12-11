import { collectSignals, fullNameIn, httpJson, type JsonFetcher } from '../src/lib/signals';

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('FAIL', m); } };

ok(fullNameIn('Ana María Pérez de Córdoba', 'Ana Pérez'), 'full name in longer name');
ok(!fullNameIn('Ana López', 'Ana Pérez'), 'different surname rejected');
ok(!fullNameIn('Ana', 'Ana'), 'single token never matches');

const NOW = Date.parse('2026-12-11T12:00:00Z');
const fake: JsonFetcher = async url => {
  if (url.includes('api.github.com/search/users')) return { items: [{ login: 'anaperez' }, { login: 'other' }] };
  if (url.includes('api.github.com/users/anaperez')) return { name: 'Ana Pérez', location: 'Rosario, Argentina', company: 'Acme SA', html_url: 'https://github.com/anaperez', updated_at: '2026-11-01T00:00:00Z', public_repos: 12 };
  if (url.includes('wikidata')) return { search: [{ id: 'Q1', label: 'Ana Pérez', description: 'empresaria de Rosario' }, { id: 'Q2', label: 'Ana Pérez', description: 'futbolista de España' }] };
  if (url.includes('gdeltproject')) return { articles: [
    { url: 'https://diario.example/a', title: 'Ana Pérez de Acme abre una planta', seendate: '20261120T000000Z', domain: 'diario.example' },
    { url: 'https://diario.example/b', title: 'Ana Pérez gana un premio de natación', seendate: '20261120T000000Z', domain: 'diario.example' },
    { url: 'https://diario.example/c', title: 'Ana Pérez de Acme en 2019', seendate: '20190101T000000Z', domain: 'diario.example' },
    { url: 'http://insecure.example/d', title: 'Ana Pérez de Acme', seendate: '20261120T000000Z', domain: 'x' },
  ] };
  if (url.includes('nominatim')) return [{ name: 'Acme', display_name: 'Acme, Rosario, Santa Fe', osm_type: 'node', osm_id: 42 }];
  return null;
};

(async () => {
  const r = await collectSignals([{ key: 'ana perez', name: 'Ana Pérez', org: 'Acme SA', city: 'Rosario' }], fake, { now: () => NOW });
  const s = r.signals.get('ana perez') ?? [];
  ok(s.some(x => x.source === 'github'), 'github matched with corroboration');
  ok(s.some(x => x.source === 'wikidata' && x.url.endsWith('Q1')), 'wikidata picks the corroborated entity');
  ok(!s.some(x => x.url.endsWith('Q2')), 'wikidata drops the other Ana Pérez');
  const news = s.filter(x => x.source === 'gdelt');
  ok(news.length === 1 && news[0].url === 'https://diario.example/a', 'only the recent, corroborated, https article');
  ok(s.some(x => x.source === 'osm'), 'osm place found');
  ok(s.every(x => x.url.startsWith('https://')), 'all urls https');

  // Same name but nothing corroborates: nothing kept.
  const lone = await collectSignals([{ key: 'ana perez', name: 'Ana Pérez', org: 'Otra SRL', city: 'Salta' }], fake, { now: () => NOW });
  ok((lone.signals.get('ana perez') ?? []).length === 0, 'no corroboration, no signal');

  // Failing fetcher never throws; at most 4 people.
  const bad = await collectSignals(Array.from({ length: 6 }, (_, i) => ({ key: `p${i}`, name: `Persona Numero${i}`, org: null, city: null })), async () => null, { now: () => NOW });
  ok(bad.signals.size === 0 && bad.stats.people === 4, 'failures are silent and capped at 4 people');

  // Production fetcher refuses any host outside the fixed list.
  ok((await httpJson('https://evil.example/x')) === null, 'foreign host refused');
  ok((await httpJson('http://api.github.com/x')) === null, 'http refused');

  console.log(fails ? `${fails} FAILED` : 'OK signals');
  process.exit(fails ? 1 : 0);
})();
