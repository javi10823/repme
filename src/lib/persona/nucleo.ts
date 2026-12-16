/**
 * Common core of a buyer persona + dated-event engine (docs/PLAN-LEADS-FUENTES-EMPRESA.md §9, from the 2026-12-15 data review).
 * The core is the 7 fields every persona type needs to find look-alike leads; per-type extras wait for a second exemplar of that type.
 * Events are dated things visible from outside (job posts, launches, openings, rounds, regulation) with their source; one engine
 * serves every persona type. Pure and deterministic: no network, no AI. A fact without a date never counts as recent.
 */
import type { Claim, Profile, Puertas } from './schema';

export const NUCLEO = ['pais', 'rubro', 'empleados', 'etapa', 'decisor', 'avisos_empleo', 'eventos'] as const;
export type NucleoKey = (typeof NUCLEO)[number];
export const NUCLEO_LABEL: Record<NucleoKey, string> = { pais: 'País y región', rubro: 'Rubro', empleados: 'Empleados (rango)', etapa: 'Etapa', decisor: 'Quién firma', avisos_empleo: 'Avisos de empleo (90 días)', eventos: 'Eventos fechados (12 meses)' };

export type Lang = 'es' | 'en';
export const NUCLEO_LABEL_EN: Record<NucleoKey, string> = { pais: 'Country and region', rubro: 'Industry', empleados: 'Employees (range)', etapa: 'Stage', decisor: 'Who signs', avisos_empleo: 'Job postings (90 days)', eventos: 'Dated events (12 months)' };
export const nucleoLabel = (k: NucleoKey, lang: Lang = 'es') => (lang === 'en' ? NUCLEO_LABEL_EN : NUCLEO_LABEL)[k];

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pad = (n: number) => String(n).padStart(2, '0');
/** A real calendar day (31/02 does not exist). */
const realDay = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };

/** Date written in a Spanish/ISO text: "2025-03-14", "14/03/2025", "marzo de 2025", "2025". Month-only dates are the 15th, year-only July 1st (precision tells). */
export function parseFecha(text: string | null | undefined): { fecha: string; precision: 'dia' | 'mes' | 'año' } | null {
  const t = String(text ?? '').toLowerCase();
  let m = /\b(20\d{2}|19\d{2})-(\d{2})-(\d{2})\b/.exec(t); if (m && realDay(+m[1], +m[2], +m[3])) return { fecha: `${m[1]}-${m[2]}-${m[3]}`, precision: 'dia' };
  m = /\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2}|19\d{2})\b/.exec(t); if (m && realDay(+m[3], +m[2], +m[1])) return { fecha: `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`, precision: 'dia' };
  m = new RegExp(`\\b(${MESES.join('|')}|setiembre)\\s+(?:de\\s+|del\\s+)?(20\\d{2}|19\\d{2})\\b`).exec(t);
  if (m) { const i = m[1] === 'setiembre' ? 8 : MESES.indexOf(m[1]); return { fecha: `${m[2]}-${pad(i + 1)}-15`, precision: 'mes' }; }
  m = /(?<![/.\-\d])(20\d{2}|19\d{2})(?![/\-\d])/.exec(t); if (m) return { fecha: `${m[1]}-07-01`, precision: 'año' };
  return null;
}

export type Evento = { tipo: 'empleo' | 'evento' | 'senal'; texto: string; fecha: string | null; precision: 'dia' | 'mes' | 'año' | null; vigente: boolean; nivel: Claim['tipo']; fuente: string | null };

const VENTANA: Record<Evento['tipo'], number> = { empleo: 90, evento: 365, senal: 365 };
const days = (a: string, hoy: Date) => (hoy.getTime() - Date.parse(a + 'T00:00:00Z')) / 864e5;

/** All dated events of a profile (events, job posts, public signals), newest first; `vigente` = inside its window (90 days for jobs, 12 months for the rest). */
export function eventosDelPerfil(p: Profile, hoy = new Date()): Evento[] {
  const from = (cs: Claim[], tipo: Evento['tipo']): Evento[] => cs.map(c => {
    const d = parseFecha(c.valor) ?? parseFecha(c.cita);
    const edad = d ? days(d.fecha, hoy) : null;
    return { tipo, texto: c.valor, fecha: d?.fecha ?? null, precision: d?.precision ?? null, nivel: c.tipo, fuente: c.fuente_ids[0] ?? null, vigente: edad != null && edad >= -1 && edad <= VENTANA[tipo] };
  });
  return [...from(p.empresa.eventos, 'evento'), ...from(p.empresa.busquedas, 'empleo'), ...from(p.senales, 'senal')]
    .sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? ''));
}

/**
 * Puts a month and year on an undated event line, from the owner's own input («2026-03» → «… (marzo de 2026)»). The line is then
 * the owner's (the original quote no longer backs the new text). Returns the profile unchanged when the line or the month is not valid.
 */
export function fecharEvento(p: Profile, tipo: Evento['tipo'], texto: string, mes: string): Profile {
  const m = /^(20\d{2}|19\d{2})-(0[1-9]|1[0-2])$/.exec(mes);
  if (!m) return p;
  const lista = (tipo === 'evento' ? p.empresa.eventos : tipo === 'empleo' ? p.empresa.busquedas : p.senales);
  const i = lista.findIndex(c => c.valor === texto);
  if (i < 0 || parseFecha(lista[i].valor)) return p;
  const valor = `${texto.replace(/[.\s]+$/, '')} (${MESES[+m[2] - 1]} de ${m[1]})`.slice(0, 400);
  const nueva: Claim = { valor, tipo: 'dueño', fuente_ids: ['dueño'], cita: null, confianza: 'alta' };
  const lista2 = lista.map((c, j) => (j === i ? nueva : c));
  return tipo === 'evento' ? { ...p, empresa: { ...p.empresa, eventos: lista2 } } : tipo === 'empleo' ? { ...p, empresa: { ...p.empresa, busquedas: lista2 } } : { ...p, senales: lista2 };
}

/** Which of the 7 core fields the persona has. `detalle` says what filled it (or what is missing). */
export function nucleoDelPerfil(p: Profile, g: Puertas, hoy = new Date(), lang: Lang = 'es'): { key: NucleoKey; ok: boolean; detalle: string }[] {
  const en = lang === 'en';
  const ev = eventosDelPerfil(p, hoy);
  // Only what is confirmed counts: a claim still marked «inferencia» is a guess, so the field stays open until the owner confirms it.
  const vig = (t: Evento['tipo']) => ev.filter(e => e.tipo === t && e.vigente && e.nivel !== 'inferencia').length;
  const conf = (c: Claim | null | undefined) => (c && c.tipo !== 'inferencia' ? c.valor : null);
  const emp = g.empleados ? `${g.empleados.min} ${en ? 'to' : 'a'} ${g.empleados.max}` : conf(p.empresa.tamano);
  const falta = (c: Claim | null | undefined) => (c ? (en ? 'unconfirmed' : 'sin confirmar') : (en ? 'missing' : 'falta'));
  const vigTxt = (n: number) => (n ? (en ? `${n} current` : `${n} vigente${n === 1 ? '' : 's'}`) : (en ? 'none current' : 'ninguno vigente'));
  const pais = g.paises.join(', ') || conf(p.empresa.pais), rubro = g.rubros_incluidos.join(', ') || conf(p.empresa.rubro), etapa = g.etapas.join(', ') || conf(p.empresa.etapa), firma = conf(p.decisor.firma);
  return [
    { key: 'pais', ok: !!pais, detalle: pais ?? falta(p.empresa.pais) },
    { key: 'rubro', ok: !!rubro, detalle: rubro ?? falta(p.empresa.rubro) },
    { key: 'empleados', ok: !!emp, detalle: emp ?? falta(p.empresa.tamano) },
    { key: 'etapa', ok: !!etapa, detalle: etapa ?? falta(p.empresa.etapa) },
    { key: 'decisor', ok: !!firma, detalle: firma ?? falta(p.decisor.firma) },
    { key: 'avisos_empleo', ok: vig('empleo') > 0, detalle: vigTxt(vig('empleo')) },
    { key: 'eventos', ok: vig('evento') + vig('senal') > 0, detalle: vigTxt(vig('evento') + vig('senal')) },
  ];
}

/** Plain-language summary of the company and the decision maker, built only from confirmed claims (dato or dueño); an inference is never written as fact. */
export function resumenDelPerfil(p: Profile, lang: Lang = 'es'): { empresa: string | null; decisor: string | null } {
  const en = lang === 'en';
  const ok = (c: Claim | null) => (c && c.tipo !== 'inferencia' ? c.valor.replace(/[.\s]+$/, '') : null);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const e = p.empresa;
  const partes = [ok(e.rubro), ok(e.pais) && `${en ? 'in' : 'en'} ${ok(e.pais)}`, ok(e.tamano) && (en ? `with ${ok(e.tamano)} people` : `con ${ok(e.tamano)} personas`), ok(e.etapa) && `${en ? 'stage' : 'etapa'} ${ok(e.etapa)}`].filter((x): x is string => !!x);
  // The business model is its own sentence: glued after a comma it left a capital letter in the middle of the line.
  const modelo = ok(e.modelo);
  const frases = [partes.length ? cap(partes.join(', ')) + '.' : null, modelo ? cap(modelo) + '.' : null].filter((x): x is string => !!x);
  const empresa = frases.length ? frases.join(' ') : null;
  const d = p.decisor;
  const roles = [ok(d.abre) && `${en ? 'first contact' : 'primer contacto'}: ${ok(d.abre)}`, ok(d.evalua) && `${en ? 'evaluates' : 'evalúa'}: ${ok(d.evalua)}`, ok(d.firma) && `${en ? 'signs' : 'firma'}: ${ok(d.firma)}`].filter((x): x is string => !!x);
  return { empresa, decisor: roles.length ? cap(roles.join('; ')) + '.' : null };
}
