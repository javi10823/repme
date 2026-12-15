/**
 * F1 Argentina (docs/PLAN-LEADS-FUENTES-EMPRESA.md): local index of the Registro Nacional de Sociedades and lookup for candidates.
 * No database, no OpenAI: the index lives OUTSIDE the repo (REPME_DATA_DIR, default ~/.repme-data/empresas) and is rebuilt when
 * datos.jus.gob.ar publishes a new file. Only legal entities with a profit form and at least one active activity are kept.
 *
 *   npx tsx scripts/empresas-ar.ts build <registro-nacional-sociedades-AAAA.zip>
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/empresas-ar.ts lookup '[{"nombre":"…","provincia":"…","sitio":"empresa.com.ar"}]'
 *
 * Only a match by the CUIT the company publishes is used as a fact; a name match is a hint to check by hand.
 * lookup prints one line per candidate: how it matched (cuit from the site / name / ambiguous / no data), founding date, age,
 * province and industries. The site is read with RepMe's own reader (robots.txt respected), only to find the CUIT it publishes.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createGunzip, createGzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { antiguedad, companyCuitsIn, fechaContrato, matchEmpresa, nombreNorm, type EmpresaAR } from '../src/lib/empresas/ar';
import { normActivity, rubrosOfActivity } from '../src/lib/empresas/rubros';

const DIR = process.env.REPME_DATA_DIR ?? join(homedir(), '.repme-data', 'empresas');
const LUCRO = new Set(['SOCIEDAD DE RESPONSABILIDAD LIMITADA', 'SOCIEDAD ANONIMA', 'SOCIEDAD POR ACCION SIMPLIFICADA', 'SOCIEDAD LEY 19550 CAPITULO I SECCION IV', 'SOCIEDAD EN COMANDITA POR ACCIONES', 'SOCIEDAD ANONIMA UNIPERSONAL']);
const TIPO: Record<string, string> = { 'SOCIEDAD DE RESPONSABILIDAD LIMITADA': 'SRL', 'SOCIEDAD ANONIMA': 'SA', 'SOCIEDAD POR ACCION SIMPLIFICADA': 'SAS', 'SOCIEDAD LEY 19550 CAPITULO I SECCION IV': 'SECCION IV', 'SOCIEDAD EN COMANDITA POR ACCIONES': 'SCA', 'SOCIEDAD ANONIMA UNIPERSONAL': 'SAU' };

/** Minimal CSV line parser (quotes, doubled quotes). */
function parseCsvLine(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}

async function build(zip: string) {
  mkdirSync(DIR, { recursive: true });
  // The date of the data is in the CSV's own name (registro-nacional-sociedades-20260918.csv), not in the ZIP's.
  const inner = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n')[0] ?? '';
  const stamp = /(20\d{6})\.csv$/.exec(inner)?.[1] ?? new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const unz = spawn('unzip', ['-p', zip]);
  const rl = createInterface({ input: unz.stdout, crlfDelay: Infinity });
  let header: string[] | null = null; const idx: Record<string, number> = {};
  const all = new Map<string, EmpresaAR & { _ok: boolean }>();
  let rows = 0;
  for await (const raw of rl) {
    const line = raw.replace(/^﻿/, '');
    if (!header) { header = parseCsvLine(line); header.forEach((h, i) => { idx[h] = i; }); continue; }
    const f = parseCsvLine(line); rows++;
    const cuit = f[idx.cuit]; const tipo = f[idx.tipo_societario];
    if (!LUCRO.has(tipo)) continue;
    let e = all.get(cuit);
    if (!e) {
      e = { cuit, razon: f[idx.razon_social], nombre: nombreNorm(f[idx.razon_social]), tipo: TIPO[tipo] ?? tipo, fundada: fechaContrato(f[idx.fecha_hora_contrato_social]),
        provincia: f[idx.dom_fiscal_provincia] || f[idx.dom_legal_provincia] || null, localidad: f[idx.dom_fiscal_localidad] || null, actividades: [], _ok: false };
      all.set(cuit, e);
    }
    const a = normActivity(f[idx.actividad_codigo]);
    if (a && f[idx.actividad_estado] === 'AC') { e._ok = true; if (!e.actividades.includes(a)) (f[idx.actividad_orden] === '1' ? e.actividades.unshift(a) : e.actividades.push(a)); }
  }
  const out = join(DIR, `ar-rns-${stamp}.jsonl.gz`);
  const gz = createGzip(); const ws = createWriteStream(out); gz.pipe(ws);
  let kept = 0;
  for (const e of all.values()) { if (!e._ok) continue; const { _ok, ...x } = e; void _ok; gz.write(JSON.stringify(x) + '\n'); kept++; }
  gz.end(); await new Promise(r => ws.on('finish', r));
  console.log(JSON.stringify({ filas: rows, sociedades_con_fines_de_lucro: all.size, con_actividad_vigente: kept, indice: out }));
}

async function loadIndex() {
  const files = existsSync(DIR) ? readdirSync(DIR).filter(f => /^ar-rns-\d+\.jsonl\.gz$/.test(f)).sort() : [];
  if (!files.length) throw new Error(`No hay índice en ${DIR}: corré "build" con el ZIP del RNS.`);
  const byCuit = new Map<string, EmpresaAR>(); const byNombre = new Map<string, EmpresaAR[]>();
  const rl = createInterface({ input: createReadStream(join(DIR, files[files.length - 1])).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue; const e = JSON.parse(line) as EmpresaAR;
    byCuit.set(e.cuit, e); const l = byNombre.get(e.nombre); if (l) l.push(e); else byNombre.set(e.nombre, [e]);
  }
  return { byCuit, byNombre, file: files[files.length - 1] };
}

/** CUITs the company publishes on its own site: home plus up to 3 pages that usually carry them (contact, about, legal). */
async function siteCuits(sitio: string): Promise<{ cuits: string[]; error?: string }> {
  const { createFetcher } = await import('../src/lib/safe-fetch');
  const { normalizeSiteUrl } = await import('../src/lib/persona/research');
  const { blockedHost } = await import('../src/lib/persona/hosts');
  const start = normalizeSiteUrl(sitio); if (!start) return { cuits: [], error: 'url_invalida' };
  if (blockedHost(start)) return { cuits: [], error: 'red_o_agregador' };
  const fetcher = createFetcher({ timeoutMs: 6_000 });
  const home = await fetcher(start); if (!home.ok) return { cuits: [], error: home.reason };
  const found = new Set(companyCuitsIn(home.html));
  if (!found.size) {
    const links = [...home.html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)].map(m => { try { return new URL(m[1], home.url); } catch { return null; } })
      .filter((u): u is URL => !!u && u.hostname === new URL(home.url).hostname && /(contacto|contact|nosotros|empresa|legal|terminos|privacidad|quienes)/i.test(u.pathname)).map(u => u.toString());
    for (const u of [...new Set(links)].slice(0, 3)) { const r = await fetcher(u); if (r.ok) companyCuitsIn(r.html).forEach(c => found.add(c)); if (found.size) break; }
  }
  return { cuits: [...found] };
}

async function lookup(json: string) {
  const qs = JSON.parse(json) as { nombre?: string; provincia?: string; sitio?: string }[];
  const ix = await loadIndex();
  const hoy = new Date();
  for (const q of qs) {
    const site = q.sitio ? await siteCuits(q.sitio) : { cuits: [] as string[] };
    const m = matchEmpresa(ix, { cuits: site.cuits, nombre: q.nombre, provincia: q.provincia });
    const e = m.via === 'cuit' || m.via === 'nombre' ? m.empresa : null;
    console.log(JSON.stringify({
      consulta: q.nombre ?? q.sitio, via: m.via,
      // Only a CUIT published on the company's own site is a fact. A name match is a hint (1 in 5 were wrong in the 2026-12-15 test).
      confianza: m.via === 'cuit' ? 'dato' : m.via === 'nombre' ? 'pista (por nombre, no usar como dato)' : null, cuits_en_sitio: site.cuits.length, sitio_error: (site as { error?: string }).error ?? null,
      ...(e ? { razon: e.razon, tipo: e.tipo, fundada: e.fundada, antiguedad: antiguedad(e.fundada, hoy), provincia: e.provincia, actividad: e.actividades[0] ?? null, rubros: [...new Set(e.actividades.flatMap(rubrosOfActivity))] } : {}),
      ...(m.via === 'ambiguo' ? { candidatas: m.candidatas.map(c => `${c.razon} (${c.provincia ?? '?'})`) } : {}),
    }));
  }
}

const [cmd, arg] = process.argv.slice(2);
(cmd === 'build' && arg ? build(arg) : cmd === 'lookup' && arg ? lookup(arg) : Promise.reject(new Error('Uso: build <zip> | lookup <json>')))
  .catch(e => { console.error(String(e?.message ?? e)); process.exit(1); });
