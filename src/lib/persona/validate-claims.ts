/**
 * Claim validator (docs/PLAN-LEADS-BUYER-PERSONA.md §3 "Reglas en código", §12 OpenAI.2, §13.6). The model PROPOSES levels; this
 * code DECIDES them. It is the real defense against invented data and prompt injection: no model output reaches `dato` unless
 * a verbatim quote is found in a page RepMe itself read, and the quote carries every number and proper noun of the value.
 *
 * Levels (highest first): dato (quote verified in a page RepMe read) > dueño (owner material: pasted text, form, Gmail) >
 * inferencia (editable hypothesis). A number or proper noun with no verified source is dropped ("sin dato"), never kept as inferencia.
 */
import { redact } from './redact';
import { fetchedPageAllowed, type BlockReason } from './hosts';
import { DATO_OK, ETAPAS, LIST_FIELDS, ProfileSchema, SINGLE_FIELDS, type Claim, type ClaimTipo, type Ejemplar, type FieldPath, type Profile } from './schema';

export type FuenteTipo = 'leida' | 'pegada' | 'dueño' | 'gmail';
/** A source in the catalog. `leida` = a page RepMe's own reader fetched (url + final url after redirects). The rest is owner material. */
export type Fuente = { id: string; tipo: FuenteTipo; texto: string; url?: string | null; final_url?: string | null; etiqueta?: string | null };

export type Dropped = { campo: FieldPath; valor: string; motivo: string };
export type ValidationReport = {
  dato: number; dueno: number; inferencia: number; bajados: number;
  descartados: Dropped[];
  fuentes_descartadas: { id: string; motivo: BlockReason | 'sin_url' }[];
};

export const MIN_QUOTE = 25;
const OWNER: ReadonlySet<FuenteTipo> = new Set(['pegada', 'dueño', 'gmail']);

/** Lower case, no accents, unified quotes/dashes, single spaces. Used on both sides of every comparison. */
export function normText(s: string): string {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[“”«»„]/g, '"').replace(/[‘’`´]/g, "'").replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ').trim();
}
const digits = (n: string) => n.replace(/[.,\s]/g, '');
/** Numbers in a text, separators removed ("1.000" → "1000"). */
export function numbersIn(s: string): string[] {
  return [...new Set((String(s).match(/\d+(?:[.,]\d+)*/g) ?? []).map(digits))];
}
const STOP_CAPS = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'en', 'de', 'del', 'y', 'o', 'con', 'por', 'para', 'su', 'sus', 'es', 'son', 'the', 'a', 'an', 'and', 'of', 'in', 'for', 'its', 'ceo', 'cto', 'coo', 'cfo']);
/** Proper nouns in a value: capitalized words after the first word, and acronyms anywhere (heuristic, errs on the strict side). */
export function properNouns(s: string): string[] {
  const words = String(s).split(/[\s,;:()/"«»]+/).filter(Boolean);
  const out: string[] = [];
  words.forEach((w, i) => {
    const clean = w.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '');
    if (clean.length < 2) return;
    const acronym = /^[\p{Lu}\d]{2,}$/u.test(clean) && /\p{Lu}/u.test(clean);
    const cap = /^\p{Lu}\p{Ll}{2,}/u.test(clean) && i > 0;
    if ((acronym || cap) && !STOP_CAPS.has(clean.toLowerCase())) out.push(normText(clean));
  });
  return [...new Set(out)];
}
/** The quote carries every number and proper noun of the value. */
export function quoteCovers(valor: string, cita: string): boolean {
  const c = normText(cita); const cNums = new Set(numbersIn(cita));
  return numbersIn(valor).every(n => cNums.has(n)) && properNouns(valor).every(p => c.includes(p));
}
const PEOPLE = /^\s*(?:\+\s*)?(?:de\s+)?(?:personas|colaboradores|empleados|trabajadores|integrantes|employees|people|staff|team members)/;
/** A size range "min-max" is backed by a text that states a head count inside it ("450 colaboradores" backs "201-1000"). */
export function sizeCovers(valor: string, text: string): boolean {
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(valor.trim()); if (!m) return false;
  const lo = Number(m[1]), hi = Number(m[2]); if (!(lo <= hi)) return false;
  const t = normText(text);
  for (const x of t.matchAll(/\d+(?:[.,]\d{3})*/g)) {
    const n = Number(digits(x[0])); const after = t.slice((x.index ?? 0) + x[0].length, (x.index ?? 0) + x[0].length + 30);
    if (n >= lo && n <= hi && PEOPLE.test(after)) return true;
  }
  return false;
}
const risky = (valor: string) => numbersIn(valor).length > 0 || properNouns(valor).length > 0;

/** Sources that may be cited: owner material always; a read page only if its requested and final URL are allowed. */
export function cleanCatalog(fuentes: Fuente[]): { catalog: Map<string, Fuente & { norm: string }>; rejected: ValidationReport['fuentes_descartadas'] } {
  const catalog = new Map<string, Fuente & { norm: string }>(); const rejected: ValidationReport['fuentes_descartadas'] = [];
  for (const f of fuentes) {
    if (!f || !f.id || catalog.has(f.id)) continue;
    if (f.tipo === 'leida') {
      if (!f.url) { rejected.push({ id: f.id, motivo: 'sin_url' }); continue; }
      const chk = fetchedPageAllowed(f.url, f.final_url || f.url);
      if (!chk.ok) { rejected.push({ id: f.id, motivo: chk.reason }); continue; }
    }
    catalog.set(f.id, { ...f, norm: normText(f.texto) });
  }
  return { catalog, rejected };
}

type Judged = { claim: Claim | null; motivo?: string; bajado: boolean };

/** Decides the level of one claim. Pure. */
export function judgeClaim(raw: Claim, campo: FieldPath, catalog: Map<string, Fuente & { norm: string }>): Judged {
  const valor = raw.valor.trim();
  if (campo === 'empresa.etapa' && !(ETAPAS as readonly string[]).includes(normText(valor).replace('recien', 'recién'))) return { claim: null, motivo: 'etapa fuera de la lista', bajado: false };
  if (campo === 'empresa.tamano' && !/^\d+\s*-\s*\d+$/.test(valor)) return { claim: null, motivo: 'tamaño sin rango min-max', bajado: false };
  const ids = [...new Set(raw.fuente_ids)].filter(id => catalog.has(id));
  const covers = (v: string, t: string) => quoteCovers(v, t) || (campo === 'empresa.tamano' && sizeCovers(v, t));
  const base = { valor, cita: null, confianza: raw.confianza };

  // 1. dato: only an aspect that may be dato, a read page, a long verbatim quote that carries the value's numbers and names.
  if (raw.tipo === 'dato' && DATO_OK.has(campo) && raw.cita) {
    const q = normText(raw.cita);
    if (q.length >= MIN_QUOTE && covers(valor, raw.cita)) {
      const src = ids.find(id => { const f = catalog.get(id)!; return f.tipo === 'leida' && f.norm.includes(q); });
      if (src) return { claim: { ...base, tipo: 'dato', fuente_ids: [src], cita: raw.cita.trim() }, bajado: false };
    }
  }
  // 2. dueño: backed by owner material; numbers and names must appear in that material.
  const ownerIds = ids.filter(id => OWNER.has(catalog.get(id)!.tipo));
  if (ownerIds.length && raw.tipo !== 'inferencia') {
    const text = ownerIds.map(id => catalog.get(id)!.texto).join('\n');
    if (covers(valor, text)) return { claim: { ...base, tipo: 'dueño', fuente_ids: ownerIds }, bajado: raw.tipo === 'dato' };
  }
  // 3. inferencia: never with a number or proper noun that no source sustains.
  if (risky(valor)) return { claim: null, motivo: 'número o nombre propio sin cita verificada', bajado: false };
  return { claim: { ...base, tipo: 'inferencia', fuente_ids: ids, confianza: raw.confianza === 'alta' ? 'media' : raw.confianza }, bajado: raw.tipo !== 'inferencia' };
}

const getAt = (p: Profile, path: FieldPath): unknown => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], p);
function setAt(p: Profile, path: FieldPath, v: unknown) {
  const ks = path.split('.'); let o = p as unknown as Record<string, unknown>;
  for (const k of ks.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[ks[ks.length - 1]] = v;
}

/** Validates a whole model output against the catalog. Unknown shapes throw (zod); every claim is re-judged; lists are de-duplicated. */
export function validateProfile(rawOutput: unknown, fuentes: Fuente[]): { profile: Profile; report: ValidationReport } {
  const parsed = ProfileSchema.parse(rawOutput);
  const { catalog, rejected } = cleanCatalog(fuentes);
  const report: ValidationReport = { dato: 0, dueno: 0, inferencia: 0, bajados: 0, descartados: [], fuentes_descartadas: rejected };
  const count = (t: ClaimTipo) => { if (t === 'dato') report.dato++; else if (t === 'dueño') report.dueno++; else report.inferencia++; };
  const run = (c: Claim, campo: FieldPath): Claim | null => {
    const j = judgeClaim(c, campo, catalog);
    if (!j.claim) { report.descartados.push({ campo, valor: c.valor.slice(0, 120), motivo: j.motivo ?? 'sin base' }); return null; }
    if (j.bajado) report.bajados++;
    count(j.claim.tipo); return j.claim;
  };
  for (const f of SINGLE_FIELDS) { const c = getAt(parsed, f) as Claim | null; setAt(parsed, f, c ? run(c, f) : null); }
  for (const f of LIST_FIELDS) {
    const seen = new Set<string>(); const out: Claim[] = [];
    for (const c of (getAt(parsed, f) as Claim[])) {
      const k = normText(c.valor); if (seen.has(k)) continue; seen.add(k);
      const j = run(c, f); if (j) out.push(j);
    }
    setAt(parsed, f, out);
  }
  return { profile: parsed, report };
}

/** All claims of a profile with their field, for display and metrics. */
export function allClaims(p: Profile): { campo: FieldPath; claim: Claim }[] {
  const out: { campo: FieldPath; claim: Claim }[] = [];
  for (const f of SINGLE_FIELDS) { const c = getAt(p, f) as Claim | null; if (c) out.push({ campo: f, claim: c }); }
  for (const f of LIST_FIELDS) for (const c of getAt(p, f) as Claim[]) out.push({ campo: f, claim: c });
  return out;
}

/** "Huella de evidencia" (§11): composition by level and % verified (dato over total). */
export function evidenceFootprint(p: Profile) {
  const cs = allClaims(p).map(x => x.claim.tipo);
  const total = cs.length; const dato = cs.filter(t => t === 'dato').length; const dueno = cs.filter(t => t === 'dueño').length;
  return { total, dato, dueno, inferencia: total - dato - dueno, pct_dato: total ? Math.round((dato / total) * 100) : 0 };
}

/**
 * Level of a persona from its exemplars (§3, §16.3): `patrón` needs ≥ 3 exemplars that reached RepMe without a prior relationship
 * (frío or aviso; referrals only feed vocabulary and objections), not lost, matching on rubro, etapa, size range overlap and role.
 */
export function personaLevel(ejemplares: Ejemplar[]): 'hipótesis' | 'patrón' {
  const eligible = ejemplares.filter(e => (e.origen === 'frío' || e.origen === 'aviso') && e.estado !== 'perdido');
  if (eligible.length < 3) return 'hipótesis';
  const same = (k: 'rubro' | 'rol' | 'etapa') => { const v = eligible.map(e => (e[k] ? normText(String(e[k])) : null)); return v[0] !== null && v.every(x => x === v[0]); };
  const sizes = eligible.map(e => e.tamano);
  const overlap = sizes.every(Boolean) && Math.max(...sizes.map(s => s![0])) <= Math.min(...sizes.map(s => s![1]));
  return same('rubro') && same('rol') && same('etapa') && overlap ? 'patrón' : 'hipótesis';
}

/**
 * Trust boundary on save: the owner may confirm an inference (→ dueño) or edit text, but a `dato` survives only with a source and a
 * quote of MIN_QUOTE+ characters, as the validator produced it. Anything else claimed as dato becomes dueño (the owner vouches).
 */
export type SaveTrust = {
  /** True when the claim carries the server's seal (seal.ts). With it, a `dato` that is not sealed and not already stored is a made-up quote. */
  verificar: (campo: FieldPath, c: Claim) => boolean;
  /** `campo|valor|cita` of the `dato` claims already stored for this perfil (verified when they were saved). */
  confiables: Set<string>;
};
export function sanitizeOnSave(p: Profile, trust?: SaveTrust): Profile {
  const out = ProfileSchema.parse(structuredClone(p));
  for (const { campo, claim } of allClaims(out)) {
    const c = claim as Claim;
    // A `dato` needs a source, a real quote, and a field that may be cited at all (dolores, ángulo, disparadores… never are).
    if (trust && c.tipo === 'dato' && !(trust.verificar(campo, c) || trust.confiables.has(`${campo}|${c.valor}|${c.cita ?? ''}`))) { c.tipo = 'dueño'; c.cita = null; }
    if (c.tipo === 'dato' && !(DATO_OK.has(campo) && c.cita && c.cita.trim().length >= MIN_QUOTE && c.fuente_ids.length)) { c.tipo = 'dueño'; c.cita = null; }
    // What the owner types by hand is stored as written, but never contact data or ID numbers (e-mails, phones, profile links, DNI).
    if (c.tipo !== 'dato') c.sello = undefined;
    c.valor = redact(c.valor).text.slice(0, 400);
    if (c.cita) c.cita = redact(c.cita).text;
  }
  if (out.empresa.nombre) out.empresa.nombre = { ...out.empresa.nombre, valor: redact(out.empresa.nombre.valor).text };
  return out;
}
