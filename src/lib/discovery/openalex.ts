/**
 * OpenAlex (CC0 data) as a DISCOVERY source for research and R&D goals (plan K.4): institutions of the city -> recent works on the mission's topics -> authors affiliated with those
 * institutions. The affiliation comes from OpenAlex's structured data, so it is a verified-by-source location; the work gives the dated professional hook. No contact is taken
 * here: OpenAlex has none, and an institutional page is not the person's own site, so the person arrives as a lead that the gates and page reader evaluate as usual.
 * The optional OPENALEX_API_KEY is added by the fetcher only for api.openalex.org (without a key OpenAlex shares a small daily budget per IP).
 */
import type { Cache, DiscoverySource, Lead } from './types';

const OA = 'https://api.openalex.org';
const SEL_I = 'id,display_name,homepage_url';
const SEL_W = 'id,title,publication_date,doi,authorships';
type Inst = { id: string; name: string; home: string | null };
type Work = { id: string; title: string | null; publication_date: string | null; doi: string | null; authorships?: { author: { id: string; display_name: string }; author_position?: string; institutions?: { id: string; display_name?: string }[] }[] };
const shortId = (id: string) => id.replace(/^https?:\/\/openalex\.org\//, '');
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Research-ish goals only (plan: no model). Matches the mission's own words, in Spanish or English. */
export const isResearchGoal = (topics: string[], goal = '') => /investig|research|scien|cient|academ|universit|doctor|phd|laborator|\bia\b|\bai\b|agent|automat|inteligencia|intelligence|llm|artificial|machine learning|aprendizaje|data|datos|bioinform|biotec/.test(norm(`${topics.join(' ')} ${goal}`));

/** OpenAlex searches text: "ai" means nothing there. */
export function searchTerms(topics: string[]): string {
  const out: string[] = [];
  for (const t of topics.slice(0, 3)) { const n = norm(t).replace(/[^a-z0-9 ]/g, '').trim(); if (!n) continue; out.push(n === 'ai' || n === 'ia' ? '"artificial intelligence"' : n.includes(' ') ? `"${n}"` : n); }
  return [...new Set(out)].join(' OR ');
}

export function leadsFromWorks(works: Work[], insts: Map<string, Inst>, city: string, exclude: (name: string) => boolean): Lead[] {
  const byAuthor = new Map<string, Lead>();
  for (const w of works) {
    if (!w.title || !w.publication_date) continue;
    for (const a of w.authorships ?? []) {
      const inst = (a.institutions ?? []).map(i => insts.get(shortId(i.id))).find(Boolean); if (!inst) continue;
      const name = (a.author.display_name ?? '').trim(); const words = name.split(/\s+/);
      if (words.length < 2 || words.some(x => x.replace(/\./g, '').length < 2) || exclude(name)) continue; // full names only (no "J. Pérez")
      const aid = shortId(a.author.id); if (byAuthor.has(aid)) continue;
      const wurl = w.doi?.startsWith('https://') ? w.doi : `https://openalex.org/${shortId(w.id)}`;
      byAuthor.set(aid, { source: 'openalex', key: `openalex.org/${aid.toLowerCase()}`, name, org: inst.name, bio: w.title.slice(0, 120), place: city, homepage: null,
        evidence: [
          { url: `https://openalex.org/${aid}`, title: `OpenAlex: ${name}`, claim: `OpenAlex lo asocia a ${inst.name}, institución de ${city}.`, date: null, kind: 'location', cityVerified: true },
          { url: wurl, title: w.title.slice(0, 100), claim: `Publicó "${w.title.slice(0, 140)}" (${w.publication_date}) con afiliación a ${inst.name}.`, date: w.publication_date, kind: 'professional_hook' },
        ], score: 3 + (a.author_position === 'first' || a.author_position === 'last' ? 1 : 0) });
    }
  }
  return [...byAuthor.values()];
}

export const openAlexSource = (): DiscoverySource => ({
  id: 'openalex',
  async discover(q, io): ReturnType<DiscoverySource['discover']> {
    const cc = q.center?.country?.toUpperCase();
    if (!cc || !isResearchGoal(q.topics)) return { leads: [], requests: 0, error: null, meta: { research_goal: 0 } };
    const terms = searchTerms(q.topics); if (!terms) return { leads: [], requests: 0, error: null };
    let requests = 0;
    const ckey = `openalex:inst:${cc}:${norm(q.city)}`;
    let insts = io.cache ? await io.cache.get<Inst[]>(ckey) : null;
    if (!insts) {
      requests++;
      const j = await io.json(`${OA}/institutions?filter=country_code:${cc},geo.city:${encodeURIComponent(q.city)}&per-page=15&select=${SEL_I}`, io.signal) as { results?: { id: string; display_name: string; homepage_url: string | null }[] } | null;
      if (!j?.results) return { leads: [], requests, error: 'openalex_unavailable' };
      insts = j.results.map(r => ({ id: shortId(r.id), name: r.display_name, home: r.homepage_url }));
      if (io.cache && insts.length) await io.cache.set(ckey, insts);
    }
    if (!insts.length || io.maxRequests - requests < 1) return { leads: [], requests, error: null, meta: { institutions: insts.length } };
    const since = new Date(q.now - 24 * 30 * 86400_000).toISOString().slice(0, 10);
    requests++;
    const url = `${OA}/works?filter=authorships.institutions.id:${insts.map(i => i.id).join('|')},title_and_abstract.search:${encodeURIComponent(terms)},from_publication_date:${since}&sort=publication_date:desc&per-page=25&select=${SEL_W}`;
    const w = await io.json(url, io.signal) as { results?: Work[] } | null;
    if (!w?.results) return { leads: [], requests, error: 'openalex_unavailable' };
    const map = new Map(insts.map(i => [i.id, i]));
    const leads = leadsFromWorks(w.results, map, q.city, name => q.excludeNames.has(norm(name).replace(/[^a-z0-9]+/g, ' ').trim()));
    return { leads: leads.slice(0, 8), requests, error: null, meta: { institutions: insts.length, works: w.results.length } };
  },
});
