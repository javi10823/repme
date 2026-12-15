/** Shared pieces of the "Clientes modelo" screen: types, the authenticated fetch, form atoms and the evidence indicator. */
import { type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { sb } from '@/lib/supabase-browser';
import type { Claim, Persona, Profile, Puertas } from '@/lib/persona/schema';
import { moverNombreEmpresa } from '@/lib/persona/clientes';

export type Huella = { total: number; dato: number; dueno: number; inferencia: number; pct_dato: number };
export type Listed = Persona & { id: string; version: number; huella: Huella; nivel: string; spec_text: string };
export type Report = { dato: number; dueno: number; inferencia: number; bajados: number; descartados: { campo: string; valor: string; motivo: string }[]; fuentes_descartadas: { id: string; motivo: string }[] };
export type Analysis = { web: { paginas: number; busquedas: number } | null; perfil: Profile; report: Report; huella: Huella; tecnologia: string[]; fuentes: { id: string; tipo: string; url: string | null; etiqueta: string | null }[]; sitio_descartadas: { url: string; motivo: string }[]; sitio_error: string | null; redaccion: Record<string, number> };
export type R<T> = { ok: true; data: T } | { ok: false; message: string };

export async function call<T>(method: string, path: string, json?: unknown): Promise<R<T>> {
  const token = (await sb().auth.getSession()).data.session?.access_token;
  if (!token) return { ok: false, message: 'Volvé a iniciar sesión.' };
  try {
    const res = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : undefined });
    const j = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data: j as T } : { ok: false, message: j.message ?? `Error ${res.status}` };
  } catch { return { ok: false, message: 'No se pudo conectar con el servidor.' }; }
}

/** Every save goes through here: the old profile-level company name moves to the first model client without one (the earlier versions stay untouched). */
export const guardarPersona = (persona: Persona, change_reason: string, report: unknown, version_esperada: number) =>
  call<{ version: number }>('POST', '/api/persona', { action: 'save', persona: moverNombreEmpresa(persona), change_reason, report, version_esperada });

export const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink';
/** Native select without the browser arrow glued to the border: our chevron, with room on the right. */
export const Select = ({ className = '', children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) =>
  <span className="relative mt-1 block"><select {...p} className={`${inp} mt-0 appearance-none pr-10 ${className}`}>{children}</select><ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink2" /></span>;
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) =>
  <label className="block text-[13px] font-semibold">{label}{children}{hint && <span className="mt-0.5 block text-[12px] font-normal text-ink2">{hint}</span>}</label>;
export const BADGE: Record<Claim['tipo'], { t: string; tone: 'green' | 'blue' | 'gray' }> = { dato: { t: 'Con cita', tone: 'green' }, 'dueño': { t: 'Lo sabés vos', tone: 'blue' }, inferencia: { t: 'Suposición', tone: 'gray' } };
export const NIVEL = (n: string) => n === 'patrón' ? 'Patrón' : n === 'hipótesis' ? 'Hipótesis' : n;

export const SINGLES: [string, string][] = [['empresa.rubro', 'Rubro'], ['empresa.pais', 'País'], ['empresa.modelo', 'Modelo de negocio'], ['empresa.etapa', 'Etapa'], ['empresa.tamano', 'Tamaño (personas)'], ['decisor.abre', 'Quien abre la puerta'], ['decisor.evalua', 'Quien evalúa'], ['decisor.firma', 'Quien firma']];
export const LISTS: [string, string][] = [['empresa.financiacion', 'Financiación'], ['empresa.eventos', 'Eventos fechados'], ['empresa.busquedas', 'Búsquedas laborales'], ['dolores', 'Dolores'], ['disparadores', 'Disparadores de compra'], ['senales', 'Señales públicas'], ['objeciones', 'Objeciones'], ['por_que_compro', 'Por qué compró'], ['vocabulario', 'Vocabulario'], ['anti_patrones', 'A quién NO buscar'], ['angulo', 'Ángulo del mensaje']];
export const get = (p: Profile, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], p);
export function setPath(p: Profile, path: string, v: unknown): Profile {
  const out = structuredClone(p); const ks = path.split('.'); let o = out as unknown as Record<string, unknown>;
  for (const k of ks.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[ks[ks.length - 1]] = v; return out;
}

/** Main indicator: confirmed = con cita + lo sabés vos (levels and the citation rule are unchanged; only what the screen leads with). */
export const pctConf = (dato: number, dueno: number, total: number) => total ? Math.round(((dato + dueno) / total) * 100) : 0;
export const porConfirmar = (n: number) => n === 0 ? 'nada por confirmar' : n === 1 ? '1 suposición por confirmar' : `${n} suposiciones por confirmar`;

export function Footprint({ h }: { h: Huella }) {
  const w = (n: number) => `${h.total ? (n / h.total) * 100 : 0}%`;
  const pct = pctConf(h.dato, h.dueno, h.total);
  return <div aria-label={`Confirmado ${pct} %`}>
    <div className="flex h-2.5 overflow-hidden rounded-full bg-neutral"><span className="bg-ok" style={{ width: w(h.dato) }} /><span className="bg-prov" style={{ width: w(h.dueno) }} /><span className="bg-ink3/40" style={{ width: w(h.inferencia) }} /></div>
    <p className="mt-1 text-[13px] font-semibold text-ink">{pct} % confirmado · {porConfirmar(h.inferencia)}</p>
    <p className="text-[11px] text-ink2">{h.dato} con cita · {h.dueno} lo sabés vos · {h.inferencia} suposiciones</p>
  </div>;
}

export const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
export const numOrNull = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Math.round(Number(s)));

export const EMPTY_PUERTAS: Puertas = { empleados: null, antiguedad_min: null, paises: [], etapas: [], dueno_al_frente: null, it_max: null, rubros_excluidos: [], rubros_incluidos: [] };

/** «P-» + name without accents, uppercase, non-alphanumerics to «-», collapsed and trimmed, cut to 30; under 2 chars stays «P-». */
export function codigoDesdeNombre(nombre: string): string {
  const slug = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 30).replace(/-$/, '');
  return slug.length < 2 ? 'P-' : `P-${slug}`;
}
export const CODIGO_OK = /^P-[A-Z0-9-]{2,30}$/;
