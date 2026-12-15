/**
 * F5 regulatory changes by industry (docs/PLAN-LEADS-FUENTES-EMPRESA.md §2, reduced scope): a dated rule change that pushes every company of
 * an industry to update its systems (e-invoicing, tax filing, traceability…). RepMe does NOT read the Boletín Oficial (its terms forbid it), so
 * this is a short catalogue the owner curates by hand in `regulacion.data.ts`: each entry needs an official https source and a date.
 * Nothing is invented here: an empty catalogue gives no signal. Pure; the I/O does not exist.
 */
import type { RubroKey } from './rubros';
import { RUBROS } from './rubros';
import type { Senal } from './senales';

export type CambioRegulatorio = {
  rubros: RubroKey[];          // industries it applies to
  titulo: string;              // what changes, in one line
  fecha: string;               // YYYY-MM-DD, publication
  vigencia?: string;           // YYYY-MM-DD, when it starts to apply
  fuente_url: string;          // official page (https)
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (s: string) => DAY.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

/** Drops entries without a valid date, an https source, a known industry or a title. */
export function validarRegulacion(list: unknown): CambioRegulatorio[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((x): CambioRegulatorio[] => {
    const r = (x ?? {}) as Record<string, unknown>;
    const rubros = (Array.isArray(r.rubros) ? r.rubros : []).filter((k): k is RubroKey => typeof k === 'string' && k in RUBROS);
    const titulo = typeof r.titulo === 'string' ? r.titulo.trim().slice(0, 140) : '';
    const fecha = typeof r.fecha === 'string' ? r.fecha : '';
    const vigencia = typeof r.vigencia === 'string' ? r.vigencia : undefined;
    const url = typeof r.fuente_url === 'string' ? r.fuente_url : '';
    if (!rubros.length || !titulo || !validDay(fecha) || !/^https:\/\/[^\s]+$/.test(url) || (vigencia !== undefined && !validDay(vigencia))) return [];
    return [{ rubros, titulo, fecha, vigencia, fuente_url: url }];
  });
}

/** Changes that touch any of the industries and are recent (published within `dias`) or about to apply (within `proximos` days ahead). */
export function cambiosPara(catalogo: CambioRegulatorio[], rubros: RubroKey[], hoy = new Date(), dias = 365, proximos = 180): Senal[] {
  const t = hoy.getTime();
  return validarRegulacion(catalogo).filter(c => c.rubros.some(k => rubros.includes(k))).filter(c => {
    const pub = (t - Date.parse(c.fecha + 'T00:00:00Z')) / 864e5;
    const vig = c.vigencia ? (Date.parse(c.vigencia + 'T00:00:00Z') - t) / 864e5 : null;
    return (pub >= 0 && pub <= dias) || (vig !== null && vig >= 0 && vig <= proximos);
  }).map(c => ({ tipo: 'novedad' as const, titulo: c.titulo, fecha: c.fecha, url: c.fuente_url, fuente: 'regulacion' }));
}
