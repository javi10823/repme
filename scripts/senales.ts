/**
 * F5 signals of a company, read from public pages only (docs/PLAN-LEADS-FUENTES-EMPRESA.md §2): job posts of the company's own site
 * (schema.org JobPosting), public ATS boards it links (Greenhouse, Lever, Workable, Ashby) and the regulatory changes of its industries.
 * Uses RepMe's own reader (robots.txt respected, no social networks). Costs nothing but makes real requests to the company's site:
 * run it only with the owner's OK. Needs NODE_OPTIONS=--conditions=react-server.
 *
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/senales.ts '[{"nombre":"Acme SA","sitio":"acme.com.ar","rubros":["industria"]}]'
 *
 * Prints one JSON line per company: only titles, dates and links (never descriptions), and what counts as recent (jobs 90 days, rest 365).
 */
import { atsBoards, atsJobs, atsUrl, jobPostingsIn, reciente, signalPages, type Senal } from '../src/lib/empresas/senales';
import { cambiosPara } from '../src/lib/empresas/regulacion';
import { REGULACION } from '../src/lib/empresas/regulacion.data';
import type { RubroKey } from '../src/lib/empresas/rubros';

type Q = { nombre?: string; sitio?: string; rubros?: RubroKey[] };

async function una(q: Q) {
  const { createFetcher } = await import('../src/lib/safe-fetch');
  const { normalizeSiteUrl } = await import('../src/lib/persona/research');
  const { blockedHost } = await import('../src/lib/persona/hosts');
  const hoy = new Date(); const senales: Senal[] = []; let error: string | null = null; let paginas = 0;
  const start = q.sitio ? normalizeSiteUrl(q.sitio) : null;
  if (!start) error = 'sin_sitio'; else if (blockedHost(start)) error = 'red_o_agregador';
  else {
    const fetcher = createFetcher({ timeoutMs: 6_000 });
    const home = await fetcher(start);
    if (!home.ok) error = home.reason;
    else {
      paginas++; senales.push(...jobPostingsIn(home.html, home.url));
      const boards = atsBoards(home.html);
      for (const u of signalPages(home.html, home.url, 3)) { const r = await fetcher(u); if (!r.ok) continue; paginas++; senales.push(...jobPostingsIn(r.html, r.url)); boards.push(...atsBoards(r.html)); }
      for (const b of boards.slice(0, 2)) {
        const r = await fetcher(atsUrl(b));
        if (r.ok) { try { senales.push(...atsJobs(b, JSON.parse(r.html))); } catch { /* not JSON: ignored */ } }
      }
    }
  }
  senales.push(...cambiosPara(REGULACION, q.rubros ?? [], hoy));
  const vistas = new Set<string>(); const unicas = senales.filter(s => { const k = `${s.tipo}|${s.titulo}|${s.fecha}`; if (vistas.has(k)) return false; vistas.add(k); return true; });
  const vigentes = unicas.filter(s => reciente(s, s.tipo === 'empleo' ? 90 : 365, hoy));
  console.log(JSON.stringify({
    consulta: q.nombre ?? q.sitio, error, paginas_leidas: paginas, total: unicas.length, vigentes: vigentes.length,
    empleos_sistemas_90d: vigentes.filter(s => s.tipo === 'empleo' && s.sistemas).length, cambios_regulatorios: vigentes.filter(s => s.fuente === 'regulacion').length,
    senales: vigentes.slice(0, 10).map(s => ({ tipo: s.tipo, titulo: s.titulo, fecha: s.fecha, url: s.url, fuente: s.fuente })),
  }));
}

(async () => { for (const q of JSON.parse(process.argv[2] ?? '[]') as Q[]) await una(q); })().catch(e => { console.error(String(e?.message ?? e)); process.exit(1); });
