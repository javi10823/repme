/** Shared pieces of the "Clientes modelo" screen: types, the authenticated fetch, form atoms and the evidence indicator. */
import { type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { useT, type T, type TParams } from '@/i18n';
import type { TKey } from '@/i18n/dict';
import { errText } from '@/i18n/errors';
import { sb } from '@/lib/supabase-browser';
import { SINGLE_FIELDS, type Claim, type FieldPath, type Persona, type Profile, type Puertas } from '@/lib/persona/schema';
import { RUBROS } from '@/lib/empresas/rubros';
import { moverNombreEmpresa } from '@/lib/persona/clientes';

export type Huella = { total: number; dato: number; dueno: number; inferencia: number; pct_dato: number };
import type { SearchSpec } from '@/lib/persona/to-search';
export type Listed = Persona & { id: string; version: number; huella: Huella; nivel: string; spec_text: string; spec: SearchSpec };
export type Report = { dato: number; dueno: number; inferencia: number; bajados: number; descartados: { campo: string; valor: string; motivo: string }[]; fuentes_descartadas: { id: string; motivo: string }[] };
export type Analysis = { web: { paginas: number; busquedas: number } | null; perfil: Profile; report: Report; huella: Huella; tecnologia: string[]; fuentes: { id: string; tipo: string; url: string | null; etiqueta: string | null }[]; sitio_descartadas: { url: string; motivo: string }[]; sitio_error: string | null; redaccion: Record<string, number> };
export type R<D> = { ok: true; data: D } | { ok: false; message: string };
/** t() for a key built at run time (the keys are checked by the tests of the dictionaries, not by the compiler). */
export const tk = (t: T, k: string, p?: TParams) => t(k as TKey, p);

/** An error from the server, in the owner's language: by its code (errors.<CODE>) when there is a key, else the server's own message. */
function mensajeError(t: T, code: string | undefined, message: string | undefined, json: unknown, status: number): string {
  if (!code) return message ?? t('persona.err.http', { status });
  // Two codes carry a variable text on the server: the key of the variant is picked from the request / the message.
  if (code === 'PERSONA_CONFLICT' && (json as { version_esperada?: number } | undefined)?.version_esperada === 0) {
    const codigo = (json as { persona?: { codigo?: string } }).persona?.codigo ?? '';
    return t('errors.PERSONA_CONFLICT_NEW', { codigo });
  }
  if (code === 'PERSONA_NO_SOURCES') {
    const m = /^No pude leer el sitio \((.*)\) y no hay texto pegado ni notas\.$/s.exec(message ?? '');
    if (m) return t('errors.PERSONA_NO_SOURCES_SITE', { error: m[1] });
  }
  return errText(t, code, message ?? t('persona.err.http', { status }));
}

export async function call<D>(t: T, method: string, path: string, json?: unknown): Promise<R<D>> {
  const token = (await sb().auth.getSession()).data.session?.access_token;
  if (!token) return { ok: false, message: t('persona.err.relogin') };
  try {
    const res = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : undefined });
    const j = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data: j as D } : { ok: false, message: mensajeError(t, j.code, j.message, json, res.status) };
  } catch { return { ok: false, message: t('persona.err.network') }; }
}

/** Every save goes through here: the old profile-level company name moves to the first model client without one (the earlier versions stay untouched). */
export const guardarPersona = (t: T, persona: Persona, change_reason: string, report: unknown, version_esperada: number) =>
  call<{ id: string; version: number }>(t, 'POST', '/api/persona', { action: 'save', persona: moverNombreEmpresa(persona), change_reason, report, version_esperada });

export const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink';
/** Native select without the browser arrow glued to the border: our chevron, with room on the right. */
export const Select = ({ className = '', children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) =>
  <span className="relative mt-1 block"><select {...p} className={`${inp} mt-0 appearance-none pr-10 ${className}`}>{children}</select><ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink2" /></span>;
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) =>
  <label className="block text-[13px] font-semibold">{label}{children}{hint && <span className="mt-0.5 block text-[12px] font-normal text-ink2">{hint}</span>}</label>;
export const BADGE: Record<Claim['tipo'], { k: TKey; tone: 'green' | 'blue' | 'gray' }> = { dato: { k: 'persona.badge.dato', tone: 'green' }, 'dueño': { k: 'persona.badge.dueno', tone: 'blue' }, inferencia: { k: 'persona.badge.inferencia', tone: 'gray' } };
export const NIVEL = (t: T, n: string) => n === 'patrón' ? t('persona.nivel.patron') : n === 'hipótesis' ? t('persona.nivel.hipotesis') : n;
/** An enum value of a model client (origen / estado) in the owner's language; the stored value stays the Spanish one. */
export const valorEjemplar = (t: T, tipo: 'origen' | 'estado', v: string) => tk(t, `persona.${tipo}.${v}`);

/** The profile on screen, by group (the schema does not change: every path comes from SINGLE_FIELDS / LIST_FIELDS and the type below fails to compile if one is left out). */
export const ETIQUETA: Record<FieldPath, TKey> = {
  'empresa.rubro': 'persona.f.empresa.rubro', 'empresa.pais': 'persona.f.empresa.pais', 'empresa.modelo': 'persona.f.empresa.modelo', 'empresa.etapa': 'persona.f.empresa.etapa', 'empresa.tamano': 'persona.f.empresa.tamano', 'empresa.financiacion': 'persona.f.empresa.financiacion',
  'decisor.abre': 'persona.f.decisor.abre', 'decisor.evalua': 'persona.f.decisor.evalua', 'decisor.firma': 'persona.f.decisor.firma',
  disparadores: 'persona.f.disparadores', 'empresa.eventos': 'persona.f.empresa.eventos',
  senales: 'persona.f.senales', 'empresa.busquedas': 'persona.f.empresa.busquedas',
  dolores: 'persona.f.dolores',
  por_que_compro: 'persona.f.por_que_compro', objeciones: 'persona.f.objeciones', vocabulario: 'persona.f.vocabulario', angulo: 'persona.f.angulo',
  anti_patrones: 'persona.f.anti_patrones',
};
export const GRUPOS = [
  { id: 'empresa', campos: ['empresa.rubro', 'empresa.pais', 'empresa.modelo', 'empresa.etapa', 'empresa.tamano', 'empresa.financiacion'] },
  { id: 'decide', campos: ['decisor.abre', 'decisor.evalua', 'decisor.firma'] },
  { id: 'antes', campos: ['disparadores', 'empresa.eventos'] },
  { id: 'afuera', campos: ['senales', 'empresa.busquedas'] },
  { id: 'dolores', campos: ['dolores'] },
  { id: 'mensaje', campos: ['por_que_compro', 'objeciones', 'vocabulario', 'angulo'] },
  { id: 'anti', campos: ['anti_patrones'] },
] as const satisfies readonly { id: string; campos: readonly FieldPath[] }[];
const _todosEnGrupos: Exclude<FieldPath, (typeof GRUPOS)[number]['campos'][number]> extends never ? true : never = true; void _todosEnGrupos;
export const esSingular = (path: string) => (SINGLE_FIELDS as readonly string[]).includes(path);
/** Label of a field of the profile in the owner's language; a name that is not a field stays as it came. */
export const etiquetaDe = (t: T, campo: string) => { const k = (ETIQUETA as Record<string, TKey>)[campo]; return k ? t(k) : campo; };
export const tituloGrupo = (t: T, id: string) => tk(t, `persona.g.${id}`);
export const MAX_LINEAS = 12;
export const get = (p: Profile, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], p);
export function setPath(p: Profile, path: string, v: unknown): Profile {
  const out = structuredClone(p); const ks = path.split('.'); let o = out as unknown as Record<string, unknown>;
  for (const k of ks.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[ks[ks.length - 1]] = v; return out;
}

/** Main indicator: confirmed = con cita + lo sabés vos (levels and the citation rule are unchanged; only what the screen leads with). */
export const pctConf = (dato: number, dueno: number, total: number) => total ? Math.round(((dato + dueno) / total) * 100) : 0;
export const porConfirmar = (t: T, n: number) => n === 0 ? t('persona.pending.none') : t('persona.pending', { count: n });

export function Footprint({ h }: { h: Huella }) {
  const t = useT();
  const w = (n: number) => `${h.total ? (n / h.total) * 100 : 0}%`;
  const pct = pctConf(h.dato, h.dueno, h.total);
  return <div aria-label={t('persona.fp.aria', { pct })}>
    <div className="flex h-2.5 overflow-hidden rounded-full bg-neutral"><span className="bg-ok" style={{ width: w(h.dato) }} /><span className="bg-prov" style={{ width: w(h.dueno) }} /><span className="bg-ink3/40" style={{ width: w(h.inferencia) }} /></div>
    <p className="mt-1 text-[13px] font-semibold text-ink">{t('persona.fp.line', { pct, pending: porConfirmar(t, h.inferencia) })}</p>
    <p className="text-[11px] text-ink2">{t('persona.fp.legend', { dato: h.dato, dueno: h.dueno, inferencia: h.inferencia })}</p>
  </div>;
}

export const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
export const numOrNull = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Math.round(Number(s)));
/** «1.000» and «1 000» are one thousand (dots and spaces as thousands separators); «2,5» or letters are not a whole number → null. */
export function numMiles(s: string): number | null {
  const t = s.trim().replace(/\s/g, ''); if (!t) return null;
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** Country names (and the usual short forms) → ISO code. Used to read the rules, to suggest them from the profile and to show names. */
export const COUNTRY: Record<string, string> = { argentina: 'AR', uruguay: 'UY', chile: 'CL', paraguay: 'PY', bolivia: 'BO', peru: 'PE', 'perú': 'PE', colombia: 'CO', mexico: 'MX', 'méxico': 'MX', brasil: 'BR', brazil: 'BR', 'españa': 'ES', spain: 'ES', 'estados unidos': 'US', 'ee. uu.': 'US', 'ee.uu.': 'US', eeuu: 'US', usa: 'US', 'united states': 'US', canada: 'CA', 'canadá': 'CA' };
export const PAIS_NOMBRE: Record<string, string> = { AR: 'Argentina', UY: 'Uruguay', CL: 'Chile', PY: 'Paraguay', BO: 'Bolivia', PE: 'Perú', CO: 'Colombia', MX: 'México', BR: 'Brasil', ES: 'España', US: 'Estados Unidos', CA: 'Canadá' };
const sinTildes = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const PAIS_POR_NOMBRE = new Map(Object.entries(COUNTRY).map(([k, v]) => [sinTildes(k), v]));
/** «Argentina (AR)» for a known code, the bare code otherwise. */
export const nombrePais = (t: T, cc: string) => PAIS_NOMBRE[cc] ? `${tk(t, `persona.pais.${cc}`)} (${cc})` : cc;
/** Reads «Argentina, UY, chile»: names or two-letter codes. What it cannot read is returned apart so the screen can say so instead of dropping it. */
export function leerPaises(raw: string): { codigos: string[]; desconocidos: string[] } {
  const codigos: string[] = [], desconocidos: string[] = [];
  for (const t of csv(raw)) {
    const cc = PAIS_POR_NOMBRE.get(sinTildes(t)) ?? (/^[A-Za-z]{2}$/.test(t) ? t.toUpperCase() : null);
    if (!cc) desconocidos.push(t); else if (!codigos.includes(cc)) codigos.push(cc);
  }
  return { codigos: codigos.slice(0, 30), desconocidos };
}
/** Industries suggested to the owner: the labels of the fixed table the rules are matched against (empresas/rubros.ts). */
export const RUBROS_SUGERIDOS: string[] = Object.values(RUBROS).map(r => r.label);

export const EMPTY_PUERTAS: Puertas = { empleados: null, antiguedad_min: null, paises: [], etapas: [], dueno_al_frente: null, it_max: null, rubros_excluidos: [], rubros_incluidos: [] };

/** «P-» + name without accents, uppercase, non-alphanumerics to «-», collapsed and trimmed, cut to 30; under 2 chars stays «P-». */
export function codigoDesdeNombre(nombre: string): string {
  const slug = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 30).replace(/-$/, '');
  return slug.length < 2 ? 'P-' : `P-${slug}`;
}
export const CODIGO_OK = /^P-[A-Z0-9-]{2,30}$/;
