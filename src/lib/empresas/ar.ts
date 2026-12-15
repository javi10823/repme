/**
 * Argentina's company registry (Registro Nacional de Sociedades, datos.jus.gob.ar, CC BY 4.0): pure helpers to match a lead to its
 * registry row (docs/PLAN-LEADS-FUENTES-EMPRESA.md §2, F1). Only legal entities; nothing about people.
 * Matching order: the CUIT the company publishes on its own site (Argentine sites usually show it in the footer or the fiscal-data
 * badge), then the normalized legal name with the province. A name that matches several companies is reported as ambiguous,
 * never guessed.
 */

/** CUIT check digit (modulo 11, weights 5432765432). */
export function isValidCuit(c: string): boolean {
  const d = String(c ?? '').replace(/\D/g, ''); if (!/^(20|23|24|27|30|33|34)\d{9}$/.test(d)) return false;
  const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = w.reduce((s, x, i) => s + x * Number(d[i]), 0);
  let v = 11 - (sum % 11); if (v === 11) v = 0; if (v === 10) return false; // ARCA never issues it (it changes the prefix instead)
  return v === Number(d[10]);
}

/** Company CUITs (prefix 30, 33, 34: legal entities) written in a text: "30-12345678-9", "30 12345678 9", "30.123.456.78-9" or "30123456789". */
export function companyCuitsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of String(text ?? '').matchAll(/\b(3[034])[\s.\-]?(\d{2}[\s.]?\d{3}[\s.]?\d{3})[\s.\-/]?(\d)\b/g)) {
    const c = `${m[1]}${m[2].replace(/\D/g, '')}${m[3]}`;
    if (c.length === 11 && isValidCuit(c)) out.add(c);
  }
  return [...out];
}

const FORMS = [
  'sociedad anonima unipersonal', 'sociedad anonima', 'sociedad de responsabilidad limitada', 'sociedad por accion simplificada',
  'sociedad por acciones simplificada', 'sociedad en comandita por acciones', 'sociedad colectiva',
  'saicyf', 'saiyc', 'saicif', 'saciyf', 'saicya', 'saic', 'saci', 'sacif', 'saif', 'sau', 'srl', 'sas', 'sa', 'sca', 'y cia', 'y compania', 'cia',
];
/** Legal name without the company form, accents or punctuation: "TUBOS TRANS ELECTRIC S.A." → "tubos trans electric". */
export function nombreNorm(razon: string): string {
  let s = String(razon ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\b([a-z])\.\s?(?=[a-z]\b\.?)/g, '$1').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  // "s a", "s r l", "s a i c" written with spaces after removing dots
  s = s.replace(/\b(s) (a|r l|a s|a u|a i c|a c i|a i c y f|c a)\b/g, (_m, a, b) => a + String(b).replace(/ /g, ''));
  // "sa i y c", "sa i c y f": the trailing letters of the form, glued
  s = s.replace(/\b(sa|sr)((?: (?:[a-z]|y))+)$/, (_m, a, rest) => a + String(rest).replace(/ /g, ''));
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of FORMS) { if (s === f) continue; if (s.endsWith(' ' + f)) { s = s.slice(0, -f.length - 1).trim(); changed = true; } }
  }
  return s;
}

/** Contract date "1968-10-01-00:00" → "1968-10-01"; filler values of the registry (1900/1901-01-01) → null. */
export function fechaContrato(s: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? '')); if (!m) return null;
  const y = Number(m[1]); if (y < 1850 || (m[2] === '01' && m[3] === '01' && (y === 1900 || y === 1901))) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Province name as the registry writes it ("CIUDAD AUTONOMA BUENOS AIRES") from free text ("Rosario, Santa Fe", "CABA", "Córdoba"). */
export function provinciaDe(text: string | null | undefined): string | null {
  const t = String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  if (/\bCABA\b|CIUDAD (AUTONOMA )?DE BUENOS AIRES|CAPITAL FEDERAL/.test(t)) return 'CIUDAD AUTONOMA BUENOS AIRES';
  const P = ['BUENOS AIRES', 'CATAMARCA', 'CHACO', 'CHUBUT', 'CORDOBA', 'CORRIENTES', 'ENTRE RIOS', 'FORMOSA', 'JUJUY', 'LA PAMPA', 'LA RIOJA', 'MENDOZA', 'MISIONES', 'NEUQUEN', 'RIO NEGRO', 'SALTA', 'SAN JUAN', 'SAN LUIS', 'SANTA CRUZ', 'SANTA FE', 'SANTIAGO DEL ESTERO', 'TIERRA DEL FUEGO', 'TUCUMAN'];
  const CITY: Record<string, string> = { ROSARIO: 'SANTA FE', RAFAELA: 'SANTA FE', 'VILLA MARIA': 'CORDOBA', 'RIO CUARTO': 'CORDOBA', 'MAR DEL PLATA': 'BUENOS AIRES', 'LA PLATA': 'BUENOS AIRES', 'BAHIA BLANCA': 'BUENOS AIRES' };
  for (const [c, p] of Object.entries(CITY)) if (t.includes(c)) return p;
  return P.find(p => new RegExp(`\\b${p}\\b`).test(t)) ?? null;
}

/** One company of the local index (one JSON line). */
export type EmpresaAR = { cuit: string; razon: string; nombre: string; tipo: string; fundada: string | null; provincia: string | null; localidad: string | null; actividades: string[] };
export type Match = { via: 'cuit' | 'nombre'; empresa: EmpresaAR } | { via: 'ambiguo'; candidatas: EmpresaAR[] } | { via: 'sin_dato' };

/** Pure matcher over an in-memory index. */
export function matchEmpresa(ix: { byCuit: Map<string, EmpresaAR>; byNombre: Map<string, EmpresaAR[]> }, q: { cuits?: string[]; nombre?: string | null; provincia?: string | null }): Match {
  for (const c of q.cuits ?? []) { const e = ix.byCuit.get(c); if (e) return { via: 'cuit', empresa: e }; }
  const n = q.nombre ? nombreNorm(q.nombre) : ''; if (!n) return { via: 'sin_dato' };
  let cs = ix.byNombre.get(n) ?? [];
  if (cs.length > 1 && q.provincia) { const p = provinciaDe(q.provincia) ?? q.provincia; const f = cs.filter(e => e.provincia === p); if (f.length) cs = f; }
  if (cs.length === 1) return { via: 'nombre', empresa: cs[0] };
  if (cs.length > 1) return { via: 'ambiguo', candidatas: cs.slice(0, 5) };
  return { via: 'sin_dato' };
}

/** Whole years since the contract date, at `hoy`. */
export const antiguedad = (fundada: string | null, hoy = new Date()) => {
  if (!fundada) return null; const f = new Date(fundada + 'T00:00:00Z');
  let y = hoy.getUTCFullYear() - f.getUTCFullYear(); if (hoy.getUTCMonth() < f.getUTCMonth() || (hoy.getUTCMonth() === f.getUTCMonth() && hoy.getUTCDate() < f.getUTCDate())) y--;
  return y;
};
