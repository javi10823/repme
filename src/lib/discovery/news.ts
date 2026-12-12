/**
 * Local news as a DISCOVERY source (plan K.2). Level 1 only: the outlet's own RSS feed or news-sitemap (published for syndication) gives title, summary, link and date;
 * the article is never opened and nothing is stored. A model reads those short lines and names people (always checked in code against the text); the contact is never
 * taken from the outlet: the page reader looks for it later on the person's or organization's own site.
 * Outlets whose robots.txt blocks AI crawlers are not used, even if RepMeBot is not named (the text goes to an AI model; that block states the outlet's wish).
 */
import { robotsAllows } from '../safe-fetch';
import { decodeEntities } from '../page-extract';
import outlets from '../../data/news-outlets.json';
import type { DiscoverySource, Lead } from './types';

export type Outlet = { id: string; name: string; host: string; feeds?: string[]; sitemaps?: string[]; cities: string[]; country: string };
export type NewsItem = { url: string; title: string; summary: string; date: string | null; outlet: string };
export const OUTLETS = (outlets as { outlets: Outlet[] }).outlets;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const outletsFor = (city: string): Outlet[] => { const c = norm(city).trim(); return OUTLETS.filter(o => o.cities.includes(c)); };

const strip = (s: string) => decodeEntities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const tag = (block: string, name: string) => { const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(block); return m ? strip(m[1]) : ''; };
const isoDate = (s: string): string | null => { const t = Date.parse(s); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; };
const httpsUrl = (u: string): string | null => { try { const x = new URL(u.trim()); return x.protocol === 'https:' ? x.toString() : null; } catch { return null; } };

/** RSS 2.0, Atom and Google news-sitemaps in one parser: title, summary, link and date only. Items without a date are dropped (freshness is mandatory). */
export function parseNews(xml: string, outlet: string): NewsItem[] {
  const out: NewsItem[] = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>|<url\b[\s\S]*?<\/url>/gi)) {
    const b = m[0];
    const link = tag(b, 'link') || /<link\b[^>]*href="([^"]+)"/i.exec(b)?.[1] || tag(b, 'loc');
    const url = link ? httpsUrl(decodeEntities(link)) : null;
    const title = tag(b, 'news:title') || tag(b, 'title');
    const date = isoDate(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'news:publication_date') || tag(b, 'dc:date'));
    if (!url || !title || !date) continue;
    out.push({ url, title: title.slice(0, 200), summary: (tag(b, 'description') || tag(b, 'summary') || tag(b, 'content:encoded')).slice(0, 300), date, outlet });
  }
  return out;
}

/** Topic words to the stems news is written with ("agent" -> "agente", "automation" -> "automatiz", "ai" -> "inteligencia artificial"). */
export function topicStems(topics: string[]): RegExp[] {
  const out: RegExp[] = [];
  for (const raw of topics) {
    const t = norm(raw).replace(/[^a-z0-9]/g, ''); if (!t) continue;
    if (t === 'ai' || t === 'ia') { out.push(/\binteligencia artificial\b/, /\b(ia|ai)\b/); continue; }
    if (t.startsWith('automat')) { out.push(/automati[zc]/); continue; }
    out.push(new RegExp(`\\b${t.length > 6 ? t.slice(0, 6) : t}`));
  }
  return out;
}
/** News rarely uses the mission's words. Second tier: a business/people-in-action word AND a technology word in the same item (the extractor and the code gates decide the rest). */
const ACTION = /\b(emprend|startup|empresa|fundad|fund[oó]|lanz[oó]|lanza|innov|pyme|inversi|ronda|charla|congreso|premio|programa|incubad|acelerad|laborator|investigador|cientific|desarroll)/;
const TECH = /\b(tecnolog|software|digital|datos|inteligencia artificial|automati|robot|plataforma|aplicaci[oó]n|\bapp\b|\bia\b|\bai\b|algoritm|ciberseg|fintech|agtech|biotec|nube|cloud)/;
export function selectItems(items: NewsItem[], topics: string[], now: number, days = 90, max = 12): NewsItem[] {
  const stems = topicStems(topics); if (!stems.length) return [];
  const scored: { i: NewsItem; s: number }[] = [];
  for (const i of items) {
    if (!i.date || now - Date.parse(i.date) > days * 86400_000 || Date.parse(i.date) > now + 86400_000) continue;
    const t = norm(`${i.title} ${i.summary}`);
    const s = stems.some(r => r.test(t)) ? 2 : ACTION.test(t) && TECH.test(t) ? 1 : 0;
    if (s) scored.push({ i, s });
  }
  return scored.sort((a, b) => b.s - a.s || Date.parse(b.i.date!) - Date.parse(a.i.date!)).slice(0, max).map(x => x.i);
}

/** An outlet that blocks AI crawlers in robots.txt is not used. */
export const AI_BOTS = ['GPTBot', 'ClaudeBot', 'CCBot', 'Google-Extended', 'anthropic-ai'];
export const blocksAI = (robotsTxt: string | null) => !!robotsTxt && AI_BOTS.some(b => !robotsAllows(robotsTxt, '/', b));

export type NewsPeople = { index: number; full_name: string; organization: string | null; role: string | null; claim: string }[];
export type NewsDeps = {
  /** Text of a feed or robots.txt (an https URL on the outlet's host); null on any failure. */
  text: (url: string, signal?: AbortSignal) => Promise<string | null>;
  /** Names people in the items. Absent in shadow mode: nothing is spent, only the selection is measured. */
  extract?: (items: NewsItem[]) => Promise<NewsPeople>;
};

/** People named in an item, kept only if the FULL name appears literally in that item's title or summary (the model can be wrong; the text cannot). */
export function leadsFromNews(items: NewsItem[], people: NewsPeople, city: string): Lead[] {
  const out: Lead[] = [];
  for (const p of people) {
    const it = items[p.index]; if (!it) continue;
    const text = norm(`${it.title} ${it.summary}`); const name = p.full_name.trim();
    const toks = norm(name).split(/[^a-z0-9]+/).filter(t => t.length >= 2);
    if (toks.length < 2 || !toks.every(t => text.includes(t))) continue;
    const org = p.organization && text.includes(norm(p.organization).slice(0, 12)) ? p.organization.trim() : null;
    out.push({ source: 'news_local', key: `${new URL(it.url).hostname.replace(/^www\./, '')}/${norm(name).replace(/[^a-z0-9]+/g, '-')}`, name, org, bio: p.role, place: city, homepage: null,
      evidence: [{ url: it.url, title: `${it.outlet}: ${it.title.slice(0, 90)}`, claim: `${it.outlet} (${it.date}): ${p.claim.slice(0, 220)}`, date: it.date, kind: 'professional_hook' }],
      score: 4 + (org ? 2 : 0) + (p.role ? 1 : 0) });
  }
  return out;
}

export const newsSource = (deps: NewsDeps): DiscoverySource => ({
  id: 'news_local',
  async discover(q, io) {
    const outs = outletsFor(q.city); if (!outs.length) return { leads: [], requests: 0, error: null, meta: { outlets: 0 } };
    const t0 = Date.now(); let requests = 0; let truncated = false; let usable = 0; let blocked = 0;
    const all: NewsItem[] = [];
    await Promise.all(outs.slice(0, 4).map(async o => {
      if (Date.now() - t0 > io.budgetMs || io.signal?.aborted || requests >= io.maxRequests) { truncated = true; return; }
      requests++; const robots = await deps.text(`https://${o.host}/robots.txt`, io.signal);
      if (blocksAI(robots)) { blocked++; return; }
      for (const u of [...(o.feeds ?? []), ...(o.sitemaps ?? [])].slice(0, 1)) {
        requests++; const xml = await deps.text(u, io.signal); if (!xml) continue;
        const items = parseNews(xml, o.name); if (items.length) { usable++; all.push(...items); }
      }
    }));
    const picked = selectItems(all, q.topics, q.now);
    const meta = { outlets: outs.length, usable, ai_blocked: blocked, items: all.length, selected: picked.length };
    if (!deps.extract || !picked.length) return { leads: [], requests, truncated, error: null, meta };
    const people = await deps.extract(picked).catch(() => []);
    return { leads: leadsFromNews(picked, people, q.city), requests, truncated, error: null, meta: { ...meta, named: people.length } };
  },
});
