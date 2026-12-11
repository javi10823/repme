/** Pure helpers for the "organization -> team page -> people" discovery (plan §C3/C4): OpenStreetMap organizations with a website, and the people a team page names.
 *  Deterministic and conservative: a name must look like a full person name AND sit next to a role word. Everything it returns still goes through the same gates. */
import { nameTokens } from '../page-reader';
import { decodeEntities } from '../page-extract';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const NOT_ORG_HOSTS = ['facebook.com', 'instagram.com', 'linkedin.com', 'x.com', 'twitter.com', 'youtube.com', 'wa.me', 'linktr.ee', 'google.com', 'wikipedia.org', 'wixsite.com', 'blogspot.com', 'tripadvisor.com', 'booking.com'];
export type Org = { name: string; website: string; host: string; kind: string };

/** Overpass query: IT offices, coworkings, research centres and universities WITH a website, around a point. Small output on purpose. */
export const overpassQuery = (lat: number, lon: number, radiusM: number) =>
  `[out:json][timeout:12];(nwr["office"="it"]["website"](around:${Math.round(radiusM)},${lat},${lon});nwr["amenity"="coworking_space"]["website"](around:${Math.round(radiusM)},${lat},${lon});nwr["office"="research"]["website"](around:${Math.round(radiusM)},${lat},${lon});nwr["office"="company"]["website"]["name"~"tech|soft|digital|data|sistem|labs|ia|ai|innov|tecnolog|desarroll",i](around:${Math.round(radiusM)},${lat},${lon}););out tags 80;`;

export function orgsFromOverpass(json: unknown): Org[] {
  const els = (json as { elements?: { tags?: Record<string, string> }[] } | null)?.elements; if (!Array.isArray(els)) return [];
  const out: Org[] = []; const seen = new Set<string>();
  for (const e of els) {
    const t = e.tags ?? {}; const name = (t.name ?? '').trim(); const raw = (t.website ?? t['contact:website'] ?? '').trim();
    if (!name || !raw) continue;
    let u: URL; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { continue; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
    u.protocol = 'https:';
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (!host.includes('.') || NOT_ORG_HOSTS.some(h => host === h || host.endsWith('.' + h)) || seen.has(host)) continue;
    seen.add(host); out.push({ name: name.slice(0, 80), website: `https://${u.hostname}${u.pathname === '/' ? '/' : u.pathname}`, host, kind: t.office ?? t.amenity ?? 'org' });
  }
  return out;
}

const ROLE = /\b(ceo|cto|coo|cfo|cio|founder|co-?founder|fundador[a]?|cofundador[a]?|director[a]?|directora?|gerente|head of|lead|l[ií]der|jefe[a]?|presidente[a]?|socio[a]?|partner|manager|engineer|ingenier[oa]|desarrollador[a]?|developer|arquitect[oa]|consultor[a]?|investigador[a]?|profesor[a]?|coordinador[a]?|owner|due[ñn]o[a]?)\b/i;
const PARTICLE = new Set(['de', 'del', 'la', 'las', 'los', 'da', 'do', 'dos', 'di', 'van', 'von', 'y']);
/** "Ana Pérez", "Juan Carlos De Castro": 2 to 4 capitalized words (particles allowed), no digits or symbols. */
export function looksLikePersonName(s: string): boolean {
  const t = s.trim(); if (t.length < 5 || t.length > 40 || /[\d@:/_|•·]/.test(t)) return false;
  const w = t.split(/\s+/); if (w.length < 2 || w.length > 5) return false;
  const caps = w.filter(x => !PARTICLE.has(norm(x)));
  return caps.length >= 2 && caps.length <= 4 && caps.every(x => /^\p{Lu}[\p{L}'’.-]{1,19}$/u.test(x)) && !ROLE.test(t) && !/\b(chief|officer|executive|vice|senior|junior|designer|dise[ñn]ador[a]?|analyst|analista|specialist|especialista|contacto|nuestro|nuestra|equipo|servicios?|productos?|empresa|nosotros|inicio|blog)\b/i.test(t) && !/\b(inc|llc|s\.?a\.?|s\.?r\.?l\.?|labs?|tech|software|group|grupo|team|equipo)\b/i.test(t);
}

const textLines = (html: string) => decodeEntities(html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<\/(p|div|li|h[1-6]|br|tr|td|section|article|figcaption|span|a)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

export type TeamPerson = { name: string; role: string | null };
/** People a team/about page names: JSON-LD `Person`, else "Name" followed by a role line (or "Name — Role" in one line). At most 12. */
export function extractTeam(html: string): TeamPerson[] {
  const out: TeamPerson[] = []; const seen = new Set<string>();
  const add = (name: string, role: string | null) => { const k = nameTokens(name).join(' '); if (!k || seen.has(k) || !looksLikePersonName(name)) return; seen.add(k); out.push({ name: name.trim(), role: role ? role.trim().slice(0, 80) : null }); };
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (n: unknown) => { if (Array.isArray(n)) return n.forEach(walk); if (n && typeof n === 'object') { const o = n as Record<string, unknown>; if (o['@type'] === 'Person' && typeof o.name === 'string') add(o.name, typeof o.jobTitle === 'string' ? o.jobTitle : null); Object.values(o).forEach(walk); } };
      walk(JSON.parse(m[1]));
    } catch { /* malformed JSON-LD */ }
  }
  const lines = textLines(html);
  for (let i = 0; i < lines.length && out.length < 12; i++) {
    const l = lines[i];
    const one = /^(.{5,40}?)\s+[–—|·-]\s+(.{3,70})$/.exec(l);
    if (one && ROLE.test(one[2]) && looksLikePersonName(one[1])) { add(one[1], one[2]); continue; }
    if (looksLikePersonName(l)) for (const next of lines.slice(i + 1, i + 3)) if (next.length <= 70 && ROLE.test(next) && !looksLikePersonName(next)) { add(l, next); break; }
  }
  return out.slice(0, 12);
}
