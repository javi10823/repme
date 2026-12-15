'use client';
/**
 * "Clientes modelo" (docs/PLAN-LEADS-BUYER-PERSONA.md §11, §17). Owner only (the API refuses everyone else). Owner-facing beta
 * screen written in Spanish. Builds a perfil from a model client: the company site read by RepMe + what the owner pastes and
 * writes; every claim shows its level (Con cita / Lo sabés vos / Suposición) and the owner confirms or deletes suposiciones before saving.
 * Nothing pasted is stored: only the claims, the gates and anonymous exemplars.
 */
import { useCallback, useEffect, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown, Copy, Plus, Trash2, Sparkles, Eye, Tag } from 'lucide-react';
import { sb } from '@/lib/supabase-browser';
import type { Claim, Ejemplar, Persona, Profile, Puertas } from '@/lib/persona/schema';
import { ESTADOS_EJEMPLAR, ETAPAS, ORIGENES } from '@/lib/persona/schema';
import { Btn, Card, Chip, Spinner } from './ui';
import { cleanPasted } from '@/lib/persona/clean-paste';
import { mergeProfiles } from '@/lib/persona/merge';
import { evidenceFootprint } from '@/lib/persona/validate-claims';
import { eventosDelPerfil, NUCLEO_LABEL, nucleoDelPerfil, resumenDelPerfil } from '@/lib/persona/nucleo';

type Huella = { total: number; dato: number; dueno: number; inferencia: number; pct_dato: number };
type Listed = Persona & { id: string; version: number; huella: Huella; nivel: string; spec_text: string };
type Report = { dato: number; dueno: number; inferencia: number; bajados: number; descartados: { campo: string; valor: string; motivo: string }[]; fuentes_descartadas: { id: string; motivo: string }[] };
type Analysis = { web: { paginas: number; busquedas: number } | null; perfil: Profile; report: Report; huella: Huella; tecnologia: string[]; fuentes: { id: string; tipo: string; url: string | null; etiqueta: string | null }[]; sitio_descartadas: { url: string; motivo: string }[]; sitio_error: string | null; redaccion: Record<string, number> };
type R<T> = { ok: true; data: T } | { ok: false; message: string };

async function call<T>(method: string, path: string, json?: unknown): Promise<R<T>> {
  const token = (await sb().auth.getSession()).data.session?.access_token;
  if (!token) return { ok: false, message: 'Volvé a iniciar sesión.' };
  try {
    const res = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : undefined });
    const j = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data: j as T } : { ok: false, message: j.message ?? `Error ${res.status}` };
  } catch { return { ok: false, message: 'No se pudo conectar con el servidor.' }; }
}

const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink';
/** Native select without the browser arrow glued to the border: our chevron, with room on the right. */
const Select = ({ className = '', children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) =>
  <span className="relative mt-1 block"><select {...p} className={`${inp} mt-0 appearance-none pr-10 ${className}`}>{children}</select><ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink2" /></span>;
const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) =>
  <label className="block text-[13px] font-semibold">{label}{children}{hint && <span className="mt-0.5 block text-[12px] font-normal text-ink2">{hint}</span>}</label>;
const BADGE: Record<Claim['tipo'], { t: string; tone: 'green' | 'blue' | 'gray' }> = { dato: { t: 'Con cita', tone: 'green' }, 'dueño': { t: 'Lo sabés vos', tone: 'blue' }, inferencia: { t: 'Suposición', tone: 'gray' } };
const NIVEL = (n: string) => n === 'patrón' ? 'Patrón' : n === 'hipótesis' ? 'Hipótesis' : n;

const SINGLES: [string, string][] = [['empresa.rubro', 'Rubro'], ['empresa.pais', 'País'], ['empresa.modelo', 'Modelo de negocio'], ['empresa.etapa', 'Etapa'], ['empresa.tamano', 'Tamaño (personas)'], ['decisor.abre', 'Quien abre la puerta'], ['decisor.evalua', 'Quien evalúa'], ['decisor.firma', 'Quien firma']];
const LISTS: [string, string][] = [['empresa.financiacion', 'Financiación'], ['empresa.eventos', 'Eventos fechados'], ['empresa.busquedas', 'Búsquedas laborales'], ['dolores', 'Dolores'], ['disparadores', 'Disparadores de compra'], ['senales', 'Señales públicas'], ['objeciones', 'Objeciones'], ['por_que_compro', 'Por qué compró'], ['vocabulario', 'Vocabulario'], ['anti_patrones', 'A quién NO buscar'], ['angulo', 'Ángulo del mensaje']];
const get = (p: Profile, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], p);
function setPath(p: Profile, path: string, v: unknown): Profile {
  const out = structuredClone(p); const ks = path.split('.'); let o = out as unknown as Record<string, unknown>;
  for (const k of ks.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[ks[ks.length - 1]] = v; return out;
}

function ClaimRow({ c, onConfirm, onDelete, onEdit }: { c: Claim; onConfirm?: () => void; onDelete?: () => void; onEdit?: (valor: string) => void }) {
  const b = BADGE[c.tipo];
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(c.valor);
  if (editing && onEdit) return <li className="flex flex-wrap items-center gap-2 py-1.5">
    <input className={`${inp} mt-0 min-w-0 flex-1`} value={val} autoFocus onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && val.trim()) { onEdit(val.trim()); setEditing(false); } if (e.key === 'Escape') setEditing(false); }} aria-label="Texto de la línea" />
    <button onClick={() => { if (val.trim()) { onEdit(val.trim()); setEditing(false); } }} className="text-[12px] font-semibold text-primary">Listo</button>
    <button onClick={() => { setVal(c.valor); setEditing(false); }} className="text-[12px] font-semibold text-ink2">Cancelar</button>
  </li>;
  return <li className="flex flex-wrap items-start gap-2 py-1.5 text-[14px]">
    <Chip tone={b.tone} className="shrink-0">{b.t}</Chip>
    <span className={`min-w-0 flex-1 ${c.tipo === 'inferencia' ? 'text-ink2' : ''}`}>{c.valor}{c.cita && <span className="mt-0.5 block text-[12px] text-ink3">«{c.cita}» · {c.fuente_ids.join(', ')}</span>}</span>
    {onConfirm && c.tipo === 'inferencia' && <button onClick={onConfirm} aria-label={`Confirmar: ${c.valor}`} className="text-[12px] font-semibold text-primary">Confirmar</button>}
    {onEdit && <button onClick={() => { setVal(c.valor); setEditing(true); }} aria-label={`Editar: ${c.valor}`} className="text-[12px] font-semibold text-ink2">Editar</button>}
    {onDelete && <button onClick={onDelete} aria-label={`Borrar: ${c.valor}`} className="text-[12px] font-semibold text-err">Borrar</button>}
  </li>;
}

/** Inline "add a line" control: what the owner writes is an owner claim (Lo sabés vos), never a Con cita. */
function AddLine({ label, onAdd }: { label: string; onAdd: (valor: string) => void }) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState('');
  const done = () => { if (val.trim()) onAdd(val.trim()); setVal(''); setOpen(false); };
  if (!open) return <li className="py-1"><button onClick={() => setOpen(true)} aria-label={`Agregar en ${label}`} className="inline-flex items-center gap-1 text-[12px] font-semibold text-primary"><Plus size={12} aria-hidden /> Agregar</button></li>;
  return <li className="flex flex-wrap items-center gap-2 py-1.5">
    <input className={`${inp} mt-0 min-w-0 flex-1`} value={val} autoFocus placeholder={`Nueva línea en ${label.toLowerCase()}`} aria-label={`Nueva línea en ${label}`} onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'Escape') setOpen(false); }} />
    <button onClick={done} className="text-[12px] font-semibold text-primary">Agregar</button>
    <button onClick={() => { setVal(''); setOpen(false); }} className="text-[12px] font-semibold text-ink2">Cancelar</button>
  </li>;
}

const ownerClaim = (valor: string): Claim => ({ valor: valor.slice(0, 400), tipo: 'dueño', fuente_ids: ['dueño'], cita: null, confianza: 'alta' });

function ProfileView({ p, editable, onChange }: { p: Profile; editable?: boolean; onChange?: (p: Profile) => void }) {
  // Confirm turns an inference into an owner claim; edit rewrites the text (the cited quote no longer backs it, so it becomes Lo sabés vos too).
  const edit = (path: string, idx: number | null, op: 'confirm' | 'delete' | { valor: string }) => {
    if (!onChange) return;
    const cur = get(p, path);
    const next = (c: Claim): Claim | null => op === 'delete' ? null : op === 'confirm' ? { ...c, tipo: 'dueño' } : { ...ownerClaim(op.valor), confianza: c.confianza };
    if (idx === null) onChange(setPath(p, path, next(cur as Claim)));
    else { const arr = [...(cur as Claim[])]; const n = next(arr[idx]); if (n) arr[idx] = n; else arr.splice(idx, 1); onChange(setPath(p, path, arr)); }
  };
  const add = (path: string, valor: string, single: boolean) => {
    if (!onChange) return;
    onChange(setPath(p, path, single ? ownerClaim(valor) : [...((get(p, path) as Claim[]) ?? []), ownerClaim(valor)].slice(0, 12)));
  };
  const row = (c: Claim, path: string, idx: number | null) => <ClaimRow key={`${path}:${idx}:${c.valor}`} c={c}
    onConfirm={editable ? () => edit(path, idx, 'confirm') : undefined} onDelete={editable ? () => edit(path, idx, 'delete') : undefined} onEdit={editable ? v => edit(path, idx, { valor: v }) : undefined} />;
  const sec = (title: string, rows: ReactNode[]) => <div className="mt-4"><h4 className="text-[13px] font-bold uppercase tracking-wide text-ink3">{title}</h4><ul className="divide-y divide-line">{rows}</ul></div>;
  const singles = SINGLES.map(([path, label]) => { const c = get(p, path) as Claim | null; return <li key={path} className="py-1.5"><span className="text-[12px] font-semibold text-ink3">{label}</span><ul>{c ? row(c, path, null) : editable ? <AddLine label={label} onAdd={v => add(path, v, true)} /> : <li className="text-[13px] text-ink3">sin dato</li>}</ul></li>; });
  return <div>
    {editable && <p className="mt-3 text-[12px] text-ink2">Lo que agregás o editás vos queda como «Lo sabés vos». «Con cita» solo sale de una cita literal de una página que leyó RepMe.</p>}
    {sec('Empresa y decisor', singles)}
    {LISTS.map(([path, label]) => { const cs = (get(p, path) as Claim[]) ?? []; return cs.length || editable ? <div key={path}>{sec(label, [...cs.map((c, i) => row(c, path, i)), ...(editable && cs.length < 12 ? [<AddLine key="add" label={label} onAdd={v => add(path, v, false)} />] : [])])}</div> : null; })}
  </div>;
}

function Footprint({ h }: { h: Huella }) {
  const w = (n: number) => `${h.total ? (n / h.total) * 100 : 0}%`;
  return <div aria-label={`Verificado ${h.pct_dato} %`}>
    <div className="flex h-2.5 overflow-hidden rounded-full bg-neutral"><span className="bg-ok" style={{ width: w(h.dato) }} /><span className="bg-prov" style={{ width: w(h.dueno) }} /><span className="bg-ink3/40" style={{ width: w(h.inferencia) }} /></div>
    <p className="mt-1 text-[12px] text-ink2">{h.pct_dato} % verificado · {h.dato} con cita · {h.dueno} lo sabés vos · {h.inferencia} suposiciones</p>
  </div>;
}

const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);

/** Comma-separated list input: shows what the owner types (commas and spaces included) and reports the parsed list on each change. */
function ListInput({ value, parse, onChange }: { value: string[]; parse: (raw: string) => string[]; onChange: (v: string[]) => void }) {
  const [raw, setRaw] = useState(value.join(', '));
  return <input className={inp} value={raw} onChange={e => { setRaw(e.target.value); onChange(parse(e.target.value)); }} onBlur={() => setRaw(parse(raw).join(', '))} />;
}
const numOrNull = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Math.round(Number(s)));

function PuertasEditor({ v, onChange }: { v: Puertas; onChange: (v: Puertas) => void }) {
  const set = (k: Partial<Puertas>) => onChange({ ...v, ...k });
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field label="Empleados mínimo"><input className={inp} inputMode="numeric" value={v.empleados?.min ?? ''} onChange={e => { const n = numOrNull(e.target.value); set({ empleados: n === null && !v.empleados?.max ? null : { min: n ?? 0, max: v.empleados?.max ?? 100000 } }); }} /></Field>
    <Field label="Empleados máximo"><input className={inp} inputMode="numeric" value={v.empleados?.max ?? ''} onChange={e => { const n = numOrNull(e.target.value); set({ empleados: n === null && !v.empleados?.min ? null : { min: v.empleados?.min ?? 0, max: n ?? 100000 } }); }} /></Field>
    <Field label="Antigüedad mínima (años)"><input className={inp} inputMode="numeric" value={v.antiguedad_min ?? ''} onChange={e => set({ antiguedad_min: numOrNull(e.target.value) })} /></Field>
    <Field label="Área de IT máxima (personas)"><input className={inp} inputMode="numeric" value={v.it_max ?? ''} onChange={e => set({ it_max: numOrNull(e.target.value) })} /></Field>
    <Field label="Países (códigos, separados por coma)" hint="La geografía es un filtro, no un perfil."><ListInput value={v.paises} parse={r => csv(r).map(x => x.toUpperCase()).filter(x => /^[A-Z]{2}$/.test(x))} onChange={paises => set({ paises })} /></Field>
    <Field label="Dueño al frente"><Select value={v.dueno_al_frente === null ? '' : String(v.dueno_al_frente)} onChange={e => set({ dueno_al_frente: e.target.value === '' ? null : e.target.value === 'true' })}><option value="">No importa</option><option value="true">Sí</option><option value="false">No</option></Select></Field>
    <Field label="Rubros incluidos (coma)"><ListInput value={v.rubros_incluidos} parse={csv} onChange={rubros_incluidos => set({ rubros_incluidos })} /></Field>
    <Field label="Rubros excluidos (coma)"><ListInput value={v.rubros_excluidos} parse={csv} onChange={rubros_excluidos => set({ rubros_excluidos })} /></Field>
    <Field label="Etapas (coma)" hint={ETAPAS.join(' · ')}><ListInput value={v.etapas} parse={r => csv(r).map(x => x.toLowerCase()).filter(x => (ETAPAS as readonly string[]).includes(x))} onChange={etapas => set({ etapas: etapas as Puertas['etapas'] })} /></Field>
  </div>;
}

const COUNTRY: Record<string, string> = { argentina: 'AR', uruguay: 'UY', chile: 'CL', paraguay: 'PY', bolivia: 'BO', peru: 'PE', 'perú': 'PE', colombia: 'CO', mexico: 'MX', 'méxico': 'MX', brasil: 'BR', brazil: 'BR', 'españa': 'ES', spain: 'ES', 'estados unidos': 'US', 'ee. uu.': 'US', 'ee.uu.': 'US', eeuu: 'US', usa: 'US', 'united states': 'US', canada: 'CA', 'canadá': 'CA' };
/** Gates suggested from the profile, only where the owner left them empty: country, stage and size come straight from the claims. */
function suggestGates(p: Profile, g: Puertas): Puertas {
  const out = { ...g };
  const pais = (p.empresa.pais?.valor ?? '').toLowerCase();
  if (!out.paises.length) { const cc = Object.entries(COUNTRY).filter(([k]) => pais.includes(k)).map(([, v]) => v); if (cc.length) out.paises = [...new Set(cc)]; }
  const et = p.empresa.etapa?.valor; if (!out.etapas.length && et && (ETAPAS as readonly string[]).includes(et)) out.etapas = [et as Puertas['etapas'][number]];
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(p.empresa.tamano?.valor ?? ''); if (!out.empleados && m) out.empleados = { min: Number(m[1]), max: Number(m[2]) };
  return out;
}

const EMPTY_PUERTAS: Puertas = { empleados: null, antiguedad_min: null, paises: [], etapas: [], dueno_al_frente: null, it_max: null, rubros_excluidos: [], rubros_incluidos: [] };

function NewFromClient({ base, onSaved, onCancel }: { base: Listed | null; onSaved: () => void; onCancel: () => void }) {
  const [codigo, setCodigo] = useState(base?.codigo ?? 'P-');
  const [nombre, setNombre] = useState(base?.nombre ?? '');
  const [sitio, setSitio] = useState(''); const [texto, setTexto] = useState('');
  const [porQue, setPorQue] = useState(''); const [obj, setObj] = useState(''); const [nombres, setNombres] = useState(''); const [empresa, setEmpresa] = useState(base?.perfil.empresa.nombre?.valor ?? '');
  const [origen, setOrigen] = useState<Ejemplar['origen']>('frío'); const [estado, setEstado] = useState<Ejemplar['estado']>('en negociación');
  const [consent, setConsent] = useState(false);
  const [puertas, setPuertas] = useState<Puertas>(base?.puertas ?? EMPTY_PUERTAS);
  const [preview, setPreview] = useState<{ pegado: string; notas: string } | null>(null);
  const [an, setAn] = useState<Analysis | null>(null); const [perfil, setPerfil] = useState<Profile | null>(base?.perfil ?? null);
  const [reason, setReason] = useState(base ? '' : 'Alta desde un cliente modelo');
  const [nuevoCliente, setNuevoCliente] = useState(!base); // a new version usually re-analyzes the same client: it must not count twice
  const [busy, setBusy] = useState<'' | 'preview' | 'analyze' | 'save'>(''); const [err, setErr] = useState<string | null>(null);
  const owner = { nombre: nombre || codigo, sitio, texto, por_que_compro: porQue, objeciones: obj, nombres_a_redactar: csv(nombres), empresa: empresa.trim() || null };

  const doPreview = async () => { setBusy('preview'); setErr(null); const r = await call<{ pegado: string; notas: string }>('POST', '/api/persona', { action: 'preview', ...owner }); setBusy(''); if (r.ok) setPreview(r.data); else setErr(r.message); };
  const analyze = async () => { setBusy('analyze'); setErr(null); const r = await call<Analysis>('POST', '/api/persona', { action: 'analyze', consentimiento: true, ...owner }); setBusy(''); if (r.ok) { const merged = base ? mergeProfiles(base.perfil, r.data.perfil) : r.data.perfil; setAn(r.data); setPerfil(merged); setPuertas(p => suggestGates(merged, p)); } else setErr(r.message); };
  const save = async () => {
    if (!perfil) return;
    setBusy('save'); setErr(null);
    const nuevo: Ejemplar | null = an && nuevoCliente ? { rubro: perfil.empresa.rubro?.valor ?? null, etapa: (ETAPAS as readonly string[]).includes(perfil.empresa.etapa?.valor ?? '') ? perfil.empresa.etapa!.valor as Ejemplar['etapa'] : null, tamano: /^\d+-\d+$/.test(perfil.empresa.tamano?.valor ?? '') ? perfil.empresa.tamano!.valor.split('-').map(Number) as [number, number] : null, rol: perfil.decisor.abre?.valor ?? null, pais: puertas.paises[0] ?? null, origen, estado } : null;
    const perfilFinal: Profile = { ...perfil, empresa: { ...perfil.empresa, nombre: empresa.trim() ? ownerClaim(empresa.trim()) : null } };
    const persona = { codigo, nombre: nombre || codigo, puertas, perfil: perfilFinal, ejemplares: [...(base?.ejemplares ?? []), ...(nuevo ? [nuevo] : [])] };
    const r = await call<{ version: number }>('POST', '/api/persona', { action: 'save', persona, change_reason: reason || 'Ajuste del dueño', report: an?.report });
    setBusy(''); if (r.ok) onSaved(); else setErr(r.message);
  };

  return <Card>
    <div className="flex items-center justify-between gap-2"><h3 className="text-[18px] font-bold">{base ? `Nueva versión del perfil ${base.codigo}` : 'Nuevo perfil desde un cliente'}</h3><Btn v="ghost" onClick={onCancel}>Cancelar</Btn></div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Field label="Código" hint="Ej.: P-PYME, P-FOUNDER-IA"><input className={inp} value={codigo} disabled={!!base} onChange={e => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} /></Field>
      <Field label="Nombre"><input className={inp} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Pyme consolidada con IT mínimo" /></Field>
      <Field label="Sitio de la empresa del cliente" hint="RepMe lo lee con su propio lector (hasta 5 páginas). Nunca redes ni agregadores."><input className={inp} value={sitio} onChange={e => setSitio(e.target.value)} placeholder="empresa.com.ar" /></Field>
      <Field label="Empresa del cliente" hint="Se oculta en tus notas; RepMe la busca en la web pública (nunca redes) para completar la ficha con datos citados. Se guarda para mostrarla en la ficha (ej.: Nombre · ciudad); nunca se usa para buscar leads."><input className={inp} value={empresa} onChange={e => setEmpresa(e.target.value)} placeholder="Grupo Ejemplo S.A." /></Field>
      <Field label="Personas a ocultar (coma)" hint="El cliente y terceros: se reemplazan por [NOMBRE] en todo lo que se envía."><input className={inp} value={nombres} onChange={e => setNombres(e.target.value)} /></Field>
    </div>
    <Field label="Lo que sepas del cliente" hint={(base ? 'Nueva versión suma a lo anterior: lo que escribiste o confirmaste vos se conserva aunque estos campos estén vacíos; lo que RepMe había leído se vuelve a leer. ' : '') + (texto.trim() ? (() => { const n = cleanPasted(texto).length; return `Pegaste ${texto.length.toLocaleString('es-AR')} caracteres; limpiando enlaces y ruido quedan ${n.toLocaleString('es-AR')}. Se leen hasta 24.000${n > 24000 ? ` (se corta el final: pegá primero lo más importante, o una persona por vez)` : ''}.`; })() : 'Podés pegar el perfil completo de una o más personas: RepMe saca los enlaces y el ruido y se queda con el cargo, la experiencia y lo que publican.')}><textarea className={`${inp} min-h-40 py-2`} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Pegá notas de la venta, un email, la propuesta, o el texto del LinkedIn de la persona (RepMe no entra a LinkedIn: lo pegás vos)." /></Field>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Field label="Cómo llegó"><Select value={origen} onChange={e => setOrigen(e.target.value as Ejemplar['origen'])}>{ORIGENES.map(o => <option key={o}>{o}</option>)}</Select></Field>
      <Field label="Estado"><Select value={estado} onChange={e => setEstado(e.target.value as Ejemplar['estado'])}>{ESTADOS_EJEMPLAR.map(o => <option key={o}>{o}</option>)}</Select></Field>
      <Field label="Por qué compró"><textarea className={`${inp} min-h-20 py-2`} value={porQue} onChange={e => setPorQue(e.target.value)} /></Field>
      <Field label="Objeciones"><textarea className={`${inp} min-h-20 py-2`} value={obj} onChange={e => setObj(e.target.value)} /></Field>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Btn onClick={doPreview} disabled={!!busy}>{busy === 'preview' ? <Spinner /> : <Eye size={16} />} Ver qué se envía</Btn>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> Tengo derecho a usar esta información</label>
      <Btn v="primary" onClick={analyze} disabled={!!busy || !consent || (!sitio.trim() && !texto.trim() && !porQue.trim() && !obj.trim())}>{busy === 'analyze' ? <Spinner /> : <Sparkles size={16} />} Analizar (≈ 0,05 USD)</Btn>
    </div>
    {preview && <div className="mt-3 rounded-xl bg-neutral p-3 text-[13px]"><p className="font-semibold">Así sale hacia el modelo (redactado):</p><pre className="mt-1 whitespace-pre-wrap font-sans">{[preview.pegado, preview.notas].filter(Boolean).join('\n\n') || '(vacío)'}</pre></div>}
    {err && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
    {an && <div className="mt-4 rounded-xl border border-line p-3 text-[13px]">
      <Footprint h={evidenceFootprint(perfil ?? an.perfil)} />
      <p className="mt-2">Fuentes: {an.fuentes.map(f => f.etiqueta === 'web' ? `${f.url} (web)` : f.url ?? f.etiqueta ?? f.id).join(' · ') || 'ninguna'}</p>
      {an.web === null && <p className="text-ink2">{an.fuentes.some(f => /^s\d/.test(f.id)) ? 'No hubo búsqueda web: si Brave está apagado en Admin → Fuentes o falta su clave, no corre.' : `No se buscó en la web porque no se leyó el sitio de la empresa${an.sitio_error ? ` (${an.sitio_error})` : ': falta la dirección en «Sitio de la empresa del cliente»'}. La búsqueda web necesita el sitio para reconocer las páginas de la empresa.`}</p>}
      {an.tecnologia.length > 0 && <p>Tecnología visible: {an.tecnologia.join(', ')}</p>}
      {(an.sitio_descartadas.length > 0 || an.report.fuentes_descartadas.length > 0) && <p className="text-ink2">Descartado por la regla de redes y agregadores: {[...an.sitio_descartadas.map(d => `${d.url} (${d.motivo})`), ...an.report.fuentes_descartadas.map(d => `${d.id} (${d.motivo})`)].join(' · ')}</p>}
      {an.report.descartados.length > 0 && <details className="mt-1"><summary className="cursor-pointer">{an.report.descartados.length} afirmaciones descartadas por no tener base</summary><ul className="mt-1 list-disc pl-5">{an.report.descartados.map((d, i) => <li key={i}>{d.campo}: {d.valor} ({d.motivo})</li>)}</ul></details>}
    </div>}
    {perfil && <>
      <ProfileView p={perfil} editable onChange={setPerfil} />
      <h4 className="mt-5 text-[13px] font-bold uppercase tracking-wide text-ink3">Reglas</h4>
      <p className="mb-2 text-[12px] text-ink2">Las aplica el código al etiquetar un lead. Si falta un dato o encajan dos perfiles, queda «dudoso» y decidís vos.</p>
      <PuertasEditor key={an ? 'sug' : 'base'} v={puertas} onChange={setPuertas} />
      <div className="mt-4 flex flex-wrap items-end gap-2">
        {base && an && <label className="flex min-h-11 items-center gap-2 text-[14px]"><input type="checkbox" checked={nuevoCliente} onChange={e => setNuevoCliente(e.target.checked)} /> Es otro cliente modelo (se suma al perfil)</label>}
        <div className="min-w-60 flex-1"><Field label="Motivo de esta versión"><input className={inp} value={reason} onChange={e => setReason(e.target.value)} /></Field></div>
        <Btn v="primary" onClick={save} disabled={!!busy || !/^P-[A-Z0-9-]{2,30}$/.test(codigo) || !reason.trim()}>{busy === 'save' ? <Spinner /> : null} Guardar versión</Btn>
      </div>
    </>}
  </Card>;
}

function LabelTester() {
  const [f, setF] = useState({ empleados: '', fundada: '', pais: '', dueno: '', it: '', rubro: '', etapa: '' });
  const [res, setRes] = useState<string | null>(null);
  const run = async () => {
    const lead = { empleados: numOrNull(f.empleados), fundada: numOrNull(f.fundada), pais: f.pais.trim().toUpperCase().slice(0, 2) || null, dueno_al_frente: f.dueno === '' ? null : f.dueno === 'true', it_personas: numOrNull(f.it), rubro: f.rubro.trim() || null, etapa: f.etapa || null };
    const r = await call<{ etiqueta: string; via: string; candidatos: { codigo: string; faltan: string[] }[] }>('POST', '/api/persona', { action: 'label', lead });
    setRes(r.ok ? `${r.data.etiqueta} · ${r.data.via}${r.data.via === 'dudoso' ? ` (falta: ${r.data.candidatos.map(c => `${c.codigo}: ${c.faltan.join(', ') || 'encajan dos'}`).join('; ')})` : ''}` : r.message);
  };
  const s = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return <Card>
    <h3 className="flex items-center gap-2 text-[16px] font-bold"><Tag size={16} /> Probar la etiqueta de un lead</h3>
    <div className="mt-2 grid gap-2 sm:grid-cols-3">
      <Field label="Empleados"><input className={inp} inputMode="numeric" value={f.empleados} onChange={s('empleados')} /></Field>
      <Field label="Año de fundación"><input className={inp} inputMode="numeric" value={f.fundada} onChange={s('fundada')} /></Field>
      <Field label="País (AR, UY…)"><input className={inp} value={f.pais} onChange={s('pais')} /></Field>
      <Field label="Dueño al frente"><Select value={f.dueno} onChange={s('dueno')}><option value="">No sé</option><option value="true">Sí</option><option value="false">No</option></Select></Field>
      <Field label="Personas en IT"><input className={inp} inputMode="numeric" value={f.it} onChange={s('it')} /></Field>
      <Field label="Rubro"><input className={inp} value={f.rubro} onChange={s('rubro')} /></Field>
      <Field label="Etapa"><Select value={f.etapa} onChange={s('etapa')}><option value="">No sé</option>{ETAPAS.map(e => <option key={e} value={e}>{e}</option>)}</Select></Field>
    </div>
    <div className="mt-3 flex items-center gap-3"><Btn onClick={run}>Etiquetar</Btn>{res && <span className="text-[14px] font-semibold">{res}</span>}</div>
  </Card>;
}


/** Detail subpage of one perfil: summary numbers, charts and the layers below (design: Claude Design mockup 2026-12-15). */
type Ver = { version: number; change_reason: string; report: { dato?: number; dueno?: number; inferencia?: number } | null; created_at: string };
const pctOf = (r: Ver['report']) => { const t = (r?.dato ?? 0) + (r?.dueno ?? 0) + (r?.inferencia ?? 0); return t ? Math.round(((r?.dato ?? 0) / t) * 100) : 0; };
const GROUPS: [string, string[]][] = [['Empresa', ['empresa.rubro', 'empresa.pais', 'empresa.modelo', 'empresa.etapa', 'empresa.tamano', 'empresa.financiacion', 'empresa.eventos', 'empresa.busquedas']], ['Decisor', ['decisor.abre', 'decisor.evalua', 'decisor.firma']], ['Dolores y disparadores', ['dolores', 'disparadores']], ['Señales públicas', ['senales']], ['Objeciones y compra', ['objeciones', 'por_que_compro']], ['Mensaje', ['vocabulario', 'angulo', 'anti_patrones']]];

function Donut({ h }: { h: Huella }) {
  const R = 15.9, C = 2 * Math.PI * R; let off = 0;
  const seg = (n: number, color: string) => { const len = h.total ? (n / h.total) * C : 0; const el = <circle key={color} cx="21" cy="21" r={R} fill="none" stroke={color} strokeWidth="5" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 21 21)" />; off += len; return el; };
  return <svg width="150" height="150" viewBox="0 0 42 42" role="img" aria-label={`${h.dato} con cita, ${h.dueno} lo sabés vos, ${h.inferencia} suposiciones`} className="shrink-0">
    <circle cx="21" cy="21" r={R} fill="none" stroke="var(--color-neutral)" strokeWidth="5" />
    {seg(h.dato, 'var(--color-ok)')}{seg(h.dueno, 'var(--color-prov)')}{seg(h.inferencia, 'var(--color-ink2)')}
    <text x="21" y="23.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="var(--color-ink)">{h.total}</text>
  </svg>;
}

function PersonaDetail({ p, onBack, onNew, onDel, onCopy, copied }: { p: Listed; onBack: () => void; onNew: () => void; onDel: () => void; onCopy: () => void; copied: boolean }) {
  const [vers, setVers] = useState<Ver[] | null>(null);
  const [tab, setTab] = useState<'resumen' | 'detalle' | 'senales' | 'reglas' | 'versiones'>('resumen');
  useEffect(() => { let on = true; call<{ versions: Ver[] }>('GET', `/api/persona?id=${p.id}&versions=1`).then(r => { if (on) setVers(r.ok ? r.data.versions : []); }); return () => { on = false; }; }, [p.id, p.version]);
  const h = p.huella, g = p.puertas;
  const nucleo = nucleoDelPerfil(p.perfil, g), eventos = eventosDelPerfil(p.perfil), res = resumenDelPerfil(p.perfil);
  const count = (paths: string[]) => paths.reduce((a, path) => { const v = get(p.perfil, path) as Claim | Claim[] | null; const cs = Array.isArray(v) ? v : v ? [v] : []; for (const c of cs) a[c.tipo === 'dato' ? 0 : c.tipo === 'dueño' ? 1 : 2]++; return a; }, [0, 0, 0]);
  const señales = ((get(p.perfil, 'senales') as Claim[]) ?? []).filter(c => c.tipo !== 'inferencia').length;
  const stat = (label: string, big: ReactNode, sub: string) => <div className="rounded-2xl border border-line bg-surface p-4"><p className="text-[12px] font-bold uppercase tracking-wide text-ink3">{label}</p><p className="mt-1 text-[34px] font-bold leading-none">{big}</p><p className="mt-2 text-[12px] text-ink2">{sub}</p></div>;
  const chips = (xs: string[], tone: 'green' | 'red') => xs.length ? xs.map(x => <Chip key={x} tone={tone}>{x}</Chip>) : <span className="text-[13px] text-ink3">sin definir</span>;
  const gates = [g.empleados ? `${g.empleados.min} a ${g.empleados.max} empleados` : null, g.antiguedad_min != null ? `${g.antiguedad_min}+ años` : null, g.paises.length ? g.paises.join(', ') : null, g.etapas.length ? g.etapas.join(', ') : null, g.dueno_al_frente != null ? (g.dueno_al_frente ? 'dueño al frente' : 'sin dueño al frente') : null, g.it_max != null ? `IT hasta ${g.it_max}` : null].filter((x): x is string => !!x);
  const empresaNombre = p.perfil.empresa.nombre?.valor ?? null;
  const initials = ((empresaNombre ?? p.codigo.replace(/^P-/, '')).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) || 'P').toUpperCase();
  const rubro = p.perfil.empresa.rubro?.valor, pais = p.perfil.empresa.pais?.valor, tam = p.perfil.empresa.tamano?.valor;
  const sub = [rubro, pais, tam ? `${tam} personas` : null].filter(Boolean).join(' · ');
  const TABS: [typeof tab, string][] = [['resumen', 'Resumen'], ['detalle', 'Empresa y decisor'], ['senales', 'Señales'], ['reglas', 'Reglas'], ['versiones', 'Versiones']];
  return <div className="space-y-4">
    <button onClick={onBack} className="min-h-11 text-[14px] font-semibold text-ink2">← Clientes modelo</button>
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="h-24 bg-gradient-to-r from-okbg via-provbg to-neutral" />
      <div className="px-5 pb-0">
        <div className="-mt-10 flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-surface bg-neutral text-[24px] font-bold text-ink2" aria-hidden>{initials}</div>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-80">
            <div className="flex flex-wrap gap-1.5"><Chip tone={p.nivel === 'patrón' ? 'green' : 'amber'}>{NIVEL(p.nivel)}</Chip><Chip>{p.codigo} · v{p.version}</Chip><Chip>{p.ejemplares.length === 1 ? '1 cliente modelo' : `${p.ejemplares.length} clientes modelo`}</Chip></div>
            <h2 className="mt-2 text-[26px] font-bold leading-tight">{empresaNombre ?? p.nombre}</h2>
            {empresaNombre && <p className="text-[16px] font-semibold text-ink2">{p.nombre}</p>}
            {sub && <p className="mt-1 text-[14px] text-ink2">{sub}</p>}
          </div>
      <div className="flex flex-wrap gap-1"><Btn v="ghost" onClick={onCopy}><Copy size={14} /> {copied ? 'Copiada' : 'Ficha de búsqueda'}</Btn><Btn v="primary" onClick={onNew}>Nueva versión</Btn><button onClick={onDel} aria-label={`Borrar ${p.codigo}`} className="flex h-11 w-11 items-center justify-center text-err"><Trash2 size={16} /></button></div>
        </div>
        <div role="tablist" className="-mx-1 mt-3 flex flex-wrap border-t border-line">{TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 border-b-[3px] px-3 text-[14px] font-semibold ${tab === k ? 'border-ok text-ok' : 'border-transparent text-ink2'}`}>{label}</button>)}</div>
      </div>
    </div>
    {tab === 'resumen' && <>
    <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Acerca de</h4>
      <div className="mt-2 grid gap-4 md:grid-cols-2">
        <div><p className="text-[12px] font-semibold text-ink3">La empresa</p><p className="mt-1 text-[15px]">{res.empresa ?? 'Todavía no hay datos confirmados de la empresa.'}</p></div>
        <div><p className="text-[12px] font-semibold text-ink3">La persona que decide</p><p className="mt-1 text-[15px]">{res.decisor ?? 'Todavía no hay datos confirmados del decisor.'}</p></div>
      </div>
      <p className="mt-3 text-[12px] text-ink3">Armado solo con lo confirmado (con cita o lo sabés vos). El nombre de la empresa lo escribís vos en «Nueva versión» (campo «Empresa del cliente»); RepMe no lo busca ni lo usa para encontrar leads.</p></Card>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {stat('Verificado', <span className="text-ok">{h.pct_dato} %</span>, `${h.dato} de ${h.total} afirmaciones con cita`)}
      {stat('Lo sabés vos', h.dueno, 'lo que confirmaste o escribiste')}
      {stat('Clientes modelo', p.ejemplares.length, p.nivel === 'patrón' ? 'ya es un patrón' : 'es patrón con 3 clientes parecidos')}
      {stat('Señales fechadas', señales, señales ? 'confirmadas' : 'ninguna confirmada todavía')}
    </div>
    <div className="grid gap-3 md:grid-cols-2">
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Qué tan sólido es el perfil</h4>
        <div className="mt-3 flex flex-wrap items-center gap-6"><Donut h={h} />
          <ul className="min-w-[180px] flex-1 space-y-2 text-[14px]">
            {([['Con cita textual', h.dato, 'bg-ok'], ['Lo sabés vos', h.dueno, 'bg-prov'], ['Suposición, sin confirmar', h.inferencia, 'bg-ink2']] as const).map(([l, n, c]) => <li key={l} className="flex items-center gap-2"><span className={`h-3 w-3 shrink-0 rounded-sm ${c}`} /><span className="flex-1">{l}</span><b>{n}</b></li>)}
          </ul></div></Card>
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Afirmaciones por sección</h4>
        <ul className="mt-3 space-y-2.5">{GROUPS.map(([label, paths]) => { const [d, o, i] = count(paths), t = d + o + i; return <li key={label}>
          <div className="flex justify-between text-[13px]"><span>{label}</span><span className="text-ink2">{t ? `${d} con cita · ${o} lo sabés vos · ${i} suposiciones` : 'sin datos'}</span></div>
          <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-neutral">{t ? <><span className="bg-ok" style={{ width: `${(d / t) * 100}%` }} /><span className="bg-prov" style={{ width: `${(o / t) * 100}%` }} /><span className="bg-ink2/50" style={{ width: `${(i / t) * 100}%` }} /></> : null}</div></li>; })}</ul></Card>
    </div>
    </>}
    {tab === 'detalle' && <Card><ProfileView p={p.perfil} /></Card>}
    {tab === 'senales' && <div className="grid gap-3 md:grid-cols-2">
      <Card><div className="flex items-baseline justify-between"><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Núcleo de datos</h4><span className="text-[13px] font-semibold text-ink2">{nucleo.filter(n => n.ok).length} de 7</span></div>
        <p className="mt-1 text-[12px] text-ink2">Lo mínimo para buscar empresas parecidas. Lo que falta se completa con las reglas o la ficha.</p>
        <ul className="mt-3 divide-y divide-line">{nucleo.map(n => <li key={n.key} className="flex items-center gap-2 py-1.5 text-[14px]"><span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${n.ok ? 'bg-ok' : 'bg-neutral'}`} /><span className="flex-1">{NUCLEO_LABEL[n.key]}</span><span className={`max-w-[55%] truncate text-[13px] ${n.ok ? 'text-ink' : 'text-ink3'}`}>{n.ok ? n.detalle : 'falta'}</span></li>)}</ul></Card>
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Eventos fechados</h4>
        <p className="mt-1 text-[12px] text-ink2">Avisos de empleo (vigentes 90 días), eventos y señales (12 meses). Sin fecha, no cuenta como reciente.</p>
        {eventos.length === 0 ? <p className="mt-3 text-[13px] text-ink3">Ninguno todavía. Se completan al leer el sitio y al agregar «Eventos fechados» o «Señales públicas» en la ficha.</p> : <ul className="mt-3 divide-y divide-line">{eventos.slice(0, 8).map((e, i) => <li key={i} className="flex items-start gap-2 py-1.5 text-[13px]"><Chip tone={e.vigente ? 'green' : undefined}>{e.fecha ? e.fecha.slice(0, e.precision === 'año' ? 4 : 7) : 'sin fecha'}</Chip><span className="min-w-0 flex-1">{e.texto}</span><span className="shrink-0 text-ink3">{e.tipo === 'empleo' ? 'empleo' : e.tipo === 'senal' ? 'señal' : 'evento'}</span></li>)}</ul>}</Card>
    </div>}
    {tab === 'reglas' && <div className="space-y-3">
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Reglas</h4>
        <p className="mt-3 text-[12px] font-semibold text-ink3">Rubros incluidos</p><div className="mt-1 flex flex-wrap gap-1.5">{chips(g.rubros_incluidos, 'green')}</div>
        <p className="mt-3 text-[12px] font-semibold text-ink3">Rubros excluidos</p><div className="mt-1 flex flex-wrap gap-1.5">{chips(g.rubros_excluidos, 'red')}</div>
        <p className="mt-3 text-[12px] font-semibold text-ink3">Otras reglas</p><div className="mt-1 flex flex-wrap gap-1.5">{gates.length ? gates.map(x => <Chip key={x}>{x}</Chip>) : <span className="text-[13px] text-ink3">sin definir</span>}</div></Card>
    <Card><div className="flex items-center justify-between"><h4 className="text-[13px] font-bold">Ficha de búsqueda</h4><Btn v="ghost" onClick={onCopy}><Copy size={14} /> {copied ? 'Copiada' : 'Copiar'}</Btn></div><pre className="mt-1 whitespace-pre-wrap font-sans text-[13px]">{p.spec_text}</pre></Card>
    </div>}
    {tab === 'versiones' && <div className="grid gap-3 md:grid-cols-2">
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Evolución por versión</h4>
        {vers === null ? <Spinner /> : vers.length === 0 ? <p className="mt-3 text-[13px] text-ink3">Sin historial.</p> : <ul className="mt-3 space-y-3">{[...vers].reverse().map(v => { const pc = pctOf(v.report); return <li key={v.version}>
          <div className="flex justify-between gap-2 text-[13px]"><span className="min-w-0 truncate"><b>v{v.version}</b> · {v.change_reason}</span><span className="shrink-0 text-ink2">{pc} % verificado</span></div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-neutral"><span className="block h-full rounded-full bg-ok" style={{ width: `${pc}%` }} /></div></li>; })}</ul>}</Card>
    </div>}
  </div>;
}

export function ModelClients() {
  const [list, setList] = useState<Listed[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<Listed | 'new' | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await call<{ personas: Listed[] }>('GET', '/api/persona'); if (r.ok) { setList(r.data.personas); setErr(null); } else { setErr(r.message); setList([]); } }, []);
  useEffect(() => { load(); }, [load]);
  const del = async (p: Listed) => { if (!window.confirm(`¿Borrar el perfil ${p.codigo} y todas sus versiones? No se puede deshacer.`)) return; const r = await call('DELETE', `/api/persona?id=${p.id}`); if (r.ok) { setDetail(null); load(); } else setErr(r.message); };
  const copy = async (p: Listed) => { try { await navigator.clipboard.writeText(p.spec_text); setCopied(p.id); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ } };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-[22px] font-bold">Clientes modelo <Chip tone="mint">beta</Chip></h2><p className="text-[14px] text-ink2">Perfiles de cliente armados con clientes que ya te compraron o están por comprar. Solo los ves vos.</p></div>
      {!editing && <Btn v="primary" onClick={() => setEditing('new')}><Plus size={16} /> Nuevo perfil</Btn>}
    </div>
    {err && <p role="alert" className="rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
    {editing && <NewFromClient base={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    {list === null ? <Card><Spinner /></Card> : list.length === 0 && !editing ? <Card><p className="text-[14px] text-ink2">Todavía no hay perfiles. Empezá con uno que haya comprado o esté en negociación.</p></Card> : null}
    {detail && list?.find(x => x.id === detail) ? (() => { const p = list.find(x => x.id === detail)!; return <PersonaDetail p={p} onBack={() => setDetail(null)} onNew={() => { setEditing(p); }} onDel={() => del(p)} onCopy={() => copy(p)} copied={copied === p.id} />; })() : list?.map(p => <Card key={p.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h3 className="text-[17px] font-bold">{p.codigo} · {p.nombre}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5"><Chip tone={p.nivel === 'patrón' ? 'green' : 'amber'}>{NIVEL(p.nivel)}</Chip><Chip>v{p.version}</Chip><Chip>{p.ejemplares.length === 1 ? '1 cliente modelo' : `${p.ejemplares.length} clientes modelo`}</Chip></div></div>
        <div className="flex gap-1"><Btn v="ghost" onClick={() => setDetail(p.id)}>Ver ficha</Btn><Btn v="ghost" onClick={() => setEditing(p)}>Nueva versión</Btn><button onClick={() => del(p)} aria-label={`Borrar ${p.codigo}`} className="flex h-11 w-11 items-center justify-center text-err"><Trash2 size={16} /></button></div>
      </div>
      <div className="mt-3 max-w-md"><Footprint h={p.huella} /></div>
    </Card>)}
    {list && list.length > 0 && <LabelTester />}
  </div>;
}
