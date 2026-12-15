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

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Date written in a Spanish/ISO text: "2025-03-14", "14/03/2025", "marzo de 2025", "2025". Month-only dates are the 15th, year-only July 1st (precision tells). */
export function parseFecha(text: string | null | undefined): { fecha: string; precision: 'dia' | 'mes' | 'año' } | null {
  const t = String(text ?? '').toLowerCase();
  let m = /\b(20\d{2}|19\d{2})-(\d{2})-(\d{2})\b/.exec(t); if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return { fecha: `${m[1]}-${m[2]}-${m[3]}`, precision: 'dia' };
  m = /\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2}|19\d{2})\b/.exec(t); if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return { fecha: `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`, precision: 'dia' };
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

/** Which of the 7 core fields the persona has. `detalle` says what filled it (or what is missing). */
export function nucleoDelPerfil(p: Profile, g: Puertas, hoy = new Date()): { key: NucleoKey; ok: boolean; detalle: string }[] {
  const ev = eventosDelPerfil(p, hoy);
  const vig = (t: Evento['tipo']) => ev.filter(e => e.tipo === t && e.vigente).length;
  const emp = g.empleados ? `${g.empleados.min} a ${g.empleados.max}` : p.empresa.tamano?.valor ?? null;
  return [
    { key: 'pais', ok: !!(g.paises.length || p.empresa.pais), detalle: g.paises.join(', ') || p.empresa.pais?.valor || 'falta' },
    { key: 'rubro', ok: !!(g.rubros_incluidos.length || p.empresa.rubro), detalle: g.rubros_incluidos.join(', ') || p.empresa.rubro?.valor || 'falta' },
    { key: 'empleados', ok: !!emp, detalle: emp ?? 'falta' },
    { key: 'etapa', ok: !!(g.etapas.length || p.empresa.etapa), detalle: g.etapas.join(', ') || p.empresa.etapa?.valor || 'falta' },
    { key: 'decisor', ok: !!p.decisor.firma, detalle: p.decisor.firma?.valor ?? 'falta' },
    { key: 'avisos_empleo', ok: vig('empleo') > 0, detalle: vig('empleo') ? `${vig('empleo')} vigente${vig('empleo') === 1 ? '' : 's'}` : 'ninguno vigente' },
    { key: 'eventos', ok: vig('evento') + vig('senal') > 0, detalle: vig('evento') + vig('senal') ? `${vig('evento') + vig('senal')} vigente${vig('evento') + vig('senal') === 1 ? '' : 's'}` : 'ninguno vigente' },
  ];
}

/** Plain-language summary of the company and the decision maker, built only from confirmed claims (dato or dueño); an inference is never written as fact. */
export function resumenDelPerfil(p: Profile): { empresa: string | null; decisor: string | null } {
  const ok = (c: Claim | null) => (c && c.tipo !== 'inferencia' ? c.valor.replace(/[.\s]+$/, '') : null);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const e = p.empresa;
  const partes = [ok(e.rubro), ok(e.pais) && `en ${ok(e.pais)}`, ok(e.tamano) && `con ${ok(e.tamano)} personas`, ok(e.etapa) && `etapa ${ok(e.etapa)}`, ok(e.modelo)].filter((x): x is string => !!x);
  const empresa = partes.length ? cap(partes.join(', ')) + '.' : null;
  const d = p.decisor;
  const roles = [ok(d.abre) && `abre la puerta: ${ok(d.abre)}`, ok(d.evalua) && `evalúa: ${ok(d.evalua)}`, ok(d.firma) && `firma: ${ok(d.firma)}`].filter((x): x is string => !!x);
  return { empresa, decisor: roles.length ? cap(roles.join('; ')) + '.' : null };
}
