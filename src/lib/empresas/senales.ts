/**
 * F5 public signals of a company (docs/PLAN-LEADS-FUENTES-EMPRESA.md §2): dated things anyone can see from outside that suggest
 * "now" (job posts, news, the company's own announcements). Pure parsers; the I/O lives in scripts/senales.ts.
 * Sources: the company's own site (schema.org JobPosting, dated news pages), public ATS boards linked from that site
 * (Greenhouse, Lever, Workable, Ashby), Get on Board's public API and GDELT. Never social networks; only titles, dates and links
 * are kept (no job descriptions, no article text).
 */
export type Senal = { tipo: 'empleo' | 'noticia' | 'novedad'; titulo: string; fecha: string | null; url: string; fuente: string; sistemas?: boolean };

const norm = (s: string) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const isoDay = (v: unknown): string | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v < 1e12 ? v * 1000 : v).toISOString().slice(0, 10);
  const t = Date.parse(String(v ?? '')); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
};
/** A job in IT/systems: the signal that matters for "IT area of 1–2 people that cannot keep up". */
export const esSistemas = (titulo: string) => /\b(sistemas|it|informatic|desarrollador|developer|programador|software|devops|soporte tecnico|analista funcional|data|datos|erp|sap|infraestructura|ciberseguridad)\b/i.test(norm(titulo));

/** schema.org JobPosting objects in a page's JSON-LD (also inside @graph and arrays). */
export function jobPostingsIn(html: string, pageUrl: string, fuente = 'sitio'): Senal[] {
  const out: Senal[] = [];
  const visit = (o: unknown) => {
    if (Array.isArray(o)) { o.forEach(visit); return; }
    if (!o || typeof o !== 'object') return;
    const r = o as Record<string, unknown>;
    const t = r['@type']; const types = Array.isArray(t) ? t : [t];
    if (types.includes('JobPosting') && typeof r.title === 'string') {
      const titulo = r.title.trim().slice(0, 140);
      out.push({ tipo: 'empleo', titulo, fecha: isoDay(r.datePosted), url: typeof r.url === 'string' ? r.url : pageUrl, fuente, sistemas: esSistemas(titulo) });
    }
    if (r['@graph']) visit(r['@graph']);
  };
  for (const m of String(html).matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(m[1].trim())); } catch { /* broken JSON-LD: ignored */ }
  }
  return out;
}

export type Ats = { ats: 'greenhouse' | 'lever' | 'workable' | 'ashby'; token: string };
/** Public ATS boards linked from the company's site. */
export function atsBoards(html: string): Ats[] {
  const out = new Map<string, Ats>();
  const add = (ats: Ats['ats'], token: string) => { if (/^[\w-]{2,60}$/.test(token)) out.set(`${ats}:${token.toLowerCase()}`, { ats, token }); };
  for (const m of String(html).matchAll(/https?:\/\/(?:boards|job-boards)\.greenhouse\.io\/(?:embed\/job_board\?for=)?([\w-]+)/gi)) add('greenhouse', m[1]);
  for (const m of String(html).matchAll(/https?:\/\/jobs\.lever\.co\/([\w-]+)/gi)) add('lever', m[1]);
  for (const m of String(html).matchAll(/https?:\/\/apply\.workable\.com\/([\w-]+)/gi)) add('workable', m[1]);
  for (const m of String(html).matchAll(/https?:\/\/jobs\.ashbyhq\.com\/([\w-]+)/gi)) add('ashby', m[1]);
  return [...out.values()].filter(a => !/^(embed|api|jobs|v1)$/i.test(a.token));
}

/** Public JSON endpoint of each ATS board (read-only, no key). */
export const atsUrl = (a: Ats) => ({
  greenhouse: `https://boards-api.greenhouse.io/v1/boards/${a.token}/jobs`,
  lever: `https://api.lever.co/v0/postings/${a.token}?mode=json`,
  workable: `https://apply.workable.com/api/v1/widget/accounts/${a.token}`,
  ashby: `https://api.ashbyhq.com/posting-api/job-board/${a.token}`,
}[a.ats]);

/** Jobs from an ATS answer (each ATS has its own shape). */
export function atsJobs(a: Ats, j: unknown): Senal[] {
  const r = (j ?? {}) as Record<string, unknown>;
  const list: Record<string, unknown>[] = a.ats === 'lever' ? (Array.isArray(j) ? j as Record<string, unknown>[] : []) : ((r.jobs as Record<string, unknown>[]) ?? []);
  return list.slice(0, 30).map(x => {
    const titulo = String(x.title ?? x.text ?? '').trim().slice(0, 140);
    const fecha = isoDay(x.updated_at ?? x.createdAt ?? x.published_on ?? x.publishedAt ?? x.created_at);
    const url = String(x.absolute_url ?? x.hostedUrl ?? x.url ?? x.jobUrl ?? '');
    return { tipo: 'empleo' as const, titulo, fecha, url, fuente: a.ats, sistemas: esSistemas(titulo) };
  }).filter(s => s.titulo && /^https:\/\//.test(s.url));
}

/** Same-site pages that usually carry dated signals: jobs, news, press, blog. */
export function signalPages(html: string, pageUrl: string, max = 4): string[] {
  const base = new URL(pageUrl); const host = base.hostname.replace(/^www\./, '');
  const out = new Set<string>();
  for (const m of String(html).matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) {
    let u: URL; try { u = new URL(m[1], base); } catch { continue; }
    if (u.hostname.replace(/^www\./, '') !== host || !/(trabaj|empleo|careers|jobs|rrhh|busquedas|sumate|novedades|noticias|prensa|blog|news)/i.test(u.pathname)) continue;
    u.hash = ''; u.search = ''; out.add(u.toString()); if (out.size >= max) break;
  }
  return [...out];
}

/** Get on Board jobs of THIS company: same web domain, or the same normalized name. */
export function getOnBoardJobs(j: unknown, empresa: { nombre?: string | null; dominio?: string | null }): Senal[] {
  const data = ((j as { data?: unknown[] })?.data ?? []) as { id?: string; attributes?: Record<string, unknown> }[];
  const n = norm(empresa.nombre ?? ''); const d = String(empresa.dominio ?? '').toLowerCase().replace(/^www\./, '');
  return data.flatMap(x => {
    const a = x.attributes ?? {}; const c = ((a.company as { data?: { attributes?: Record<string, unknown> } })?.data?.attributes) ?? {};
    const web = String(c.web ?? '').toLowerCase(); const cn = norm(String(c.name ?? ''));
    const same = (d && web.includes(d)) || (n.length >= 4 && cn === n);
    if (!same) return [];
    const titulo = String(a.title ?? '').slice(0, 140);
    return [{ tipo: 'empleo' as const, titulo, fecha: isoDay(a.published_at), url: `https://www.getonbrd.com/jobs/${x.id}`, fuente: 'getonbrd', sistemas: esSistemas(titulo) }];
  });
}

/** GDELT articles whose TITLE names the company (full name of 2+ words or 6+ letters, so a short brand does not pull noise). */
export function gdeltNews(j: unknown, nombre: string): Senal[] {
  const n = norm(nombre); if (!(n.length >= 6 || n.split(' ').length >= 2)) return [];
  const arts = ((j as { articles?: { url?: string; title?: string; seendate?: string; domain?: string }[] })?.articles ?? []);
  return arts.filter(a => a.url?.startsWith('https://') && a.title && norm(a.title).includes(n)).slice(0, 5).map(a => ({
    tipo: 'noticia' as const, titulo: a.title!.slice(0, 140), url: a.url!, fuente: `gdelt:${a.domain ?? ''}`,
    fecha: a.seendate ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}` : null,
  }));
}

/** Within the freshness window (days), at `hoy`. A signal without a date never counts as recent. */
export const reciente = (s: Senal, dias = 180, hoy = new Date()) => !!s.fecha && (hoy.getTime() - Date.parse(s.fecha + 'T00:00:00Z')) / 864e5 <= dias && Date.parse(s.fecha) <= hoy.getTime() + 864e5;
