'use client';
/**
 * "Clientes modelo" (docs/PLAN-LEADS-BUYER-PERSONA.md §11, §17). Owner only (the API refuses everyone else). Owner-facing beta
 * screen written in Spanish. Builds a buyer persona from a model client: the company site read by RepMe + what the owner pastes and
 * writes; every claim shows its level (Dato / Dueño / Inferencia) and the owner confirms or deletes inferences before saving.
 * Nothing pasted is stored: only the claims, the gates and anonymous exemplars.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Copy, Plus, Trash2, Sparkles, Eye, Tag } from 'lucide-react';
import { sb } from '@/lib/supabase-browser';
import type { Claim, Ejemplar, Persona, Profile, Puertas } from '@/lib/persona/schema';
import { ESTADOS_EJEMPLAR, ETAPAS, ORIGENES } from '@/lib/persona/schema';
import { Btn, Card, Chip, Spinner } from './ui';

type Huella = { total: number; dato: number; dueno: number; inferencia: number; pct_dato: number };
type Listed = Persona & { id: string; version: number; huella: Huella; nivel: string; spec_text: string };
type Report = { dato: number; dueno: number; inferencia: number; bajados: number; descartados: { campo: string; valor: string; motivo: string }[]; fuentes_descartadas: { id: string; motivo: string }[] };
type Analysis = { perfil: Profile; report: Report; huella: Huella; tecnologia: string[]; fuentes: { id: string; tipo: string; url: string | null; etiqueta: string | null }[]; sitio_descartadas: { url: string; motivo: string }[]; sitio_error: string | null; redaccion: Record<string, number> };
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
const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) =>
  <label className="block text-[13px] font-semibold">{label}{children}{hint && <span className="mt-0.5 block text-[12px] font-normal text-ink2">{hint}</span>}</label>;
const BADGE: Record<Claim['tipo'], { t: string; tone: 'green' | 'blue' | 'gray' }> = { dato: { t: 'Dato', tone: 'green' }, 'dueño': { t: 'Dueño', tone: 'blue' }, inferencia: { t: 'Inferencia', tone: 'gray' } };

const SINGLES: [string, string][] = [['empresa.rubro', 'Rubro'], ['empresa.pais', 'País'], ['empresa.modelo', 'Modelo de negocio'], ['empresa.etapa', 'Etapa'], ['empresa.tamano', 'Tamaño (personas)'], ['decisor.abre', 'Quien abre la puerta'], ['decisor.evalua', 'Quien evalúa'], ['decisor.firma', 'Quien firma']];
const LISTS: [string, string][] = [['empresa.financiacion', 'Financiación'], ['empresa.eventos', 'Eventos fechados'], ['empresa.busquedas', 'Búsquedas laborales'], ['dolores', 'Dolores'], ['disparadores', 'Disparadores de compra'], ['senales', 'Señales públicas'], ['objeciones', 'Objeciones'], ['por_que_compro', 'Por qué compró'], ['vocabulario', 'Vocabulario'], ['anti_patrones', 'A quién NO buscar'], ['angulo', 'Ángulo del mensaje']];
const get = (p: Profile, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], p);
function setPath(p: Profile, path: string, v: unknown): Profile {
  const out = structuredClone(p); const ks = path.split('.'); let o = out as unknown as Record<string, unknown>;
  for (const k of ks.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[ks[ks.length - 1]] = v; return out;
}

function ClaimRow({ c, onConfirm, onDelete }: { c: Claim; onConfirm?: () => void; onDelete?: () => void }) {
  const b = BADGE[c.tipo];
  return <li className="flex flex-wrap items-start gap-2 py-1.5 text-[14px]">
    <Chip tone={b.tone} className="shrink-0">{b.t}</Chip>
    <span className={`min-w-0 flex-1 ${c.tipo === 'inferencia' ? 'text-ink2' : ''}`}>{c.valor}{c.cita && <span className="mt-0.5 block text-[12px] text-ink3">«{c.cita}» · {c.fuente_ids.join(', ')}</span>}</span>
    {onConfirm && c.tipo === 'inferencia' && <button onClick={onConfirm} className="text-[12px] font-semibold text-primary">Confirmar</button>}
    {onDelete && <button onClick={onDelete} aria-label="Borrar" className="text-[12px] font-semibold text-err">Borrar</button>}
  </li>;
}

function ProfileView({ p, editable, onChange }: { p: Profile; editable?: boolean; onChange?: (p: Profile) => void }) {
  const edit = (path: string, idx: number | null, op: 'confirm' | 'delete') => {
    if (!onChange) return;
    const cur = get(p, path);
    if (idx === null) onChange(setPath(p, path, op === 'delete' ? null : { ...(cur as Claim), tipo: 'dueño' }));
    else { const arr = [...(cur as Claim[])]; if (op === 'delete') arr.splice(idx, 1); else arr[idx] = { ...arr[idx], tipo: 'dueño' }; onChange(setPath(p, path, arr)); }
  };
  const sec = (title: string, rows: ReactNode[]) => <div className="mt-4"><h4 className="text-[13px] font-bold uppercase tracking-wide text-ink3">{title}</h4><ul className="divide-y divide-line">{rows}</ul></div>;
  const singles = SINGLES.map(([path, label]) => { const c = get(p, path) as Claim | null; return <li key={path} className="py-1.5"><span className="text-[12px] font-semibold text-ink3">{label}</span>{c ? <ul><ClaimRow c={c} onConfirm={editable ? () => edit(path, null, 'confirm') : undefined} onDelete={editable ? () => edit(path, null, 'delete') : undefined} /></ul> : <span className="block text-[13px] text-ink3">sin dato</span>}</li>; });
  return <div>
    {sec('Empresa y decisor', singles)}
    {LISTS.map(([path, label]) => { const cs = (get(p, path) as Claim[]) ?? []; return cs.length ? <div key={path}>{sec(label, cs.map((c, i) => <ClaimRow key={i} c={c} onConfirm={editable ? () => edit(path, i, 'confirm') : undefined} onDelete={editable ? () => edit(path, i, 'delete') : undefined} />))}</div> : null; })}
  </div>;
}

function Footprint({ h }: { h: Huella }) {
  const w = (n: number) => `${h.total ? (n / h.total) * 100 : 0}%`;
  return <div aria-label={`Verificado ${h.pct_dato} %`}>
    <div className="flex h-2.5 overflow-hidden rounded-full bg-neutral"><span className="bg-ok" style={{ width: w(h.dato) }} /><span className="bg-prov" style={{ width: w(h.dueno) }} /><span className="bg-ink3/40" style={{ width: w(h.inferencia) }} /></div>
    <p className="mt-1 text-[12px] text-ink2">{h.pct_dato} % verificado · {h.dato} dato · {h.dueno} dueño · {h.inferencia} inferencia</p>
  </div>;
}

const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
const numOrNull = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Math.round(Number(s)));

function PuertasEditor({ v, onChange }: { v: Puertas; onChange: (v: Puertas) => void }) {
  const set = (k: Partial<Puertas>) => onChange({ ...v, ...k });
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field label="Empleados mínimo"><input className={inp} inputMode="numeric" value={v.empleados?.min ?? ''} onChange={e => { const n = numOrNull(e.target.value); set({ empleados: n === null && !v.empleados?.max ? null : { min: n ?? 0, max: v.empleados?.max ?? 100000 } }); }} /></Field>
    <Field label="Empleados máximo"><input className={inp} inputMode="numeric" value={v.empleados?.max ?? ''} onChange={e => { const n = numOrNull(e.target.value); set({ empleados: n === null && !v.empleados?.min ? null : { min: v.empleados?.min ?? 0, max: n ?? 100000 } }); }} /></Field>
    <Field label="Antigüedad mínima (años)"><input className={inp} inputMode="numeric" value={v.antiguedad_min ?? ''} onChange={e => set({ antiguedad_min: numOrNull(e.target.value) })} /></Field>
    <Field label="Área de IT máxima (personas)"><input className={inp} inputMode="numeric" value={v.it_max ?? ''} onChange={e => set({ it_max: numOrNull(e.target.value) })} /></Field>
    <Field label="Países (códigos, separados por coma)" hint="La geografía es un filtro, no un persona."><input className={inp} value={v.paises.join(', ')} onChange={e => set({ paises: csv(e.target.value).map(x => x.toUpperCase().slice(0, 2)).filter(x => x.length === 2) })} /></Field>
    <Field label="Dueño al frente"><select className={inp} value={v.dueno_al_frente === null ? '' : String(v.dueno_al_frente)} onChange={e => set({ dueno_al_frente: e.target.value === '' ? null : e.target.value === 'true' })}><option value="">No importa</option><option value="true">Sí</option><option value="false">No</option></select></Field>
    <Field label="Rubros incluidos (coma)"><input className={inp} value={v.rubros_incluidos.join(', ')} onChange={e => set({ rubros_incluidos: csv(e.target.value) })} /></Field>
    <Field label="Rubros excluidos (coma)"><input className={inp} value={v.rubros_excluidos.join(', ')} onChange={e => set({ rubros_excluidos: csv(e.target.value) })} /></Field>
    <Field label="Etapas (coma)" hint={ETAPAS.join(' · ')}><input className={inp} value={v.etapas.join(', ')} onChange={e => set({ etapas: csv(e.target.value).filter((x): x is (typeof ETAPAS)[number] => (ETAPAS as readonly string[]).includes(x)) })} /></Field>
  </div>;
}

const EMPTY_PUERTAS: Puertas = { empleados: null, antiguedad_min: null, paises: [], etapas: [], dueno_al_frente: null, it_max: null, rubros_excluidos: [], rubros_incluidos: [] };

function NewFromClient({ base, onSaved, onCancel }: { base: Listed | null; onSaved: () => void; onCancel: () => void }) {
  const [codigo, setCodigo] = useState(base?.codigo ?? 'P-');
  const [nombre, setNombre] = useState(base?.nombre ?? '');
  const [sitio, setSitio] = useState(''); const [texto, setTexto] = useState('');
  const [porQue, setPorQue] = useState(''); const [obj, setObj] = useState(''); const [nombres, setNombres] = useState('');
  const [origen, setOrigen] = useState<Ejemplar['origen']>('frío'); const [estado, setEstado] = useState<Ejemplar['estado']>('en negociación');
  const [consent, setConsent] = useState(false);
  const [puertas, setPuertas] = useState<Puertas>(base?.puertas ?? EMPTY_PUERTAS);
  const [preview, setPreview] = useState<{ pegado: string; notas: string } | null>(null);
  const [an, setAn] = useState<Analysis | null>(null); const [perfil, setPerfil] = useState<Profile | null>(base?.perfil ?? null);
  const [reason, setReason] = useState(base ? '' : 'Alta desde un cliente modelo');
  const [busy, setBusy] = useState<'' | 'preview' | 'analyze' | 'save'>(''); const [err, setErr] = useState<string | null>(null);
  const owner = { nombre: nombre || codigo, sitio, texto, por_que_compro: porQue, objeciones: obj, nombres_a_redactar: csv(nombres) };

  const doPreview = async () => { setBusy('preview'); setErr(null); const r = await call<{ pegado: string; notas: string }>('POST', '/api/persona', { action: 'preview', ...owner }); setBusy(''); if (r.ok) setPreview(r.data); else setErr(r.message); };
  const analyze = async () => { setBusy('analyze'); setErr(null); const r = await call<Analysis>('POST', '/api/persona', { action: 'analyze', consentimiento: true, ...owner }); setBusy(''); if (r.ok) { setAn(r.data); setPerfil(r.data.perfil); } else setErr(r.message); };
  const save = async () => {
    if (!perfil) return;
    setBusy('save'); setErr(null);
    const nuevo: Ejemplar | null = an ? { rubro: perfil.empresa.rubro?.valor ?? null, etapa: (ETAPAS as readonly string[]).includes(perfil.empresa.etapa?.valor ?? '') ? perfil.empresa.etapa!.valor as Ejemplar['etapa'] : null, tamano: /^\d+-\d+$/.test(perfil.empresa.tamano?.valor ?? '') ? perfil.empresa.tamano!.valor.split('-').map(Number) as [number, number] : null, rol: perfil.decisor.abre?.valor ?? null, pais: puertas.paises[0] ?? null, origen, estado } : null;
    const persona = { codigo, nombre: nombre || codigo, puertas, perfil, ejemplares: [...(base?.ejemplares ?? []), ...(nuevo ? [nuevo] : [])] };
    const r = await call<{ version: number }>('POST', '/api/persona', { action: 'save', persona, change_reason: reason || 'Ajuste del dueño', report: an?.report });
    setBusy(''); if (r.ok) onSaved(); else setErr(r.message);
  };

  return <Card>
    <div className="flex items-center justify-between gap-2"><h3 className="text-[18px] font-bold">{base ? `Nueva versión de ${base.codigo}` : 'Nuevo desde un cliente'}</h3><Btn v="ghost" onClick={onCancel}>Cancelar</Btn></div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Field label="Código" hint="Ej.: P-PYME, P-FOUNDER-IA"><input className={inp} value={codigo} disabled={!!base} onChange={e => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} /></Field>
      <Field label="Nombre"><input className={inp} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Pyme consolidada con IT mínimo" /></Field>
      <Field label="Sitio de la empresa del cliente" hint="RepMe lo lee con su propio lector (hasta 5 páginas). Nunca redes ni agregadores."><input className={inp} value={sitio} onChange={e => setSitio(e.target.value)} placeholder="empresa.com.ar" /></Field>
      <Field label="Nombres a ocultar (coma)" hint="El cliente, la empresa, terceros: se reemplazan por [NOMBRE] antes de enviar."><input className={inp} value={nombres} onChange={e => setNombres(e.target.value)} /></Field>
    </div>
    <Field label="Lo que sepas del cliente"><textarea className={`${inp} min-h-40 py-2`} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Pegá notas de la venta, un email, la propuesta, o el texto del LinkedIn de la persona (RepMe no entra a LinkedIn: lo pegás vos)." /></Field>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Field label="Cómo llegó"><select className={inp} value={origen} onChange={e => setOrigen(e.target.value as Ejemplar['origen'])}>{ORIGENES.map(o => <option key={o}>{o}</option>)}</select></Field>
      <Field label="Estado"><select className={inp} value={estado} onChange={e => setEstado(e.target.value as Ejemplar['estado'])}>{ESTADOS_EJEMPLAR.map(o => <option key={o}>{o}</option>)}</select></Field>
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
      <Footprint h={an.huella} />
      <p className="mt-2">Fuentes: {an.fuentes.map(f => f.url ?? f.etiqueta ?? f.id).join(' · ') || 'ninguna'}</p>
      {an.tecnologia.length > 0 && <p>Tecnología visible: {an.tecnologia.join(', ')}</p>}
      {(an.sitio_descartadas.length > 0 || an.report.fuentes_descartadas.length > 0) && <p className="text-ink2">Descartado por la regla de redes y agregadores: {[...an.sitio_descartadas.map(d => `${d.url} (${d.motivo})`), ...an.report.fuentes_descartadas.map(d => `${d.id} (${d.motivo})`)].join(' · ')}</p>}
      {an.report.descartados.length > 0 && <details className="mt-1"><summary className="cursor-pointer">{an.report.descartados.length} afirmaciones descartadas por no tener base</summary><ul className="mt-1 list-disc pl-5">{an.report.descartados.map((d, i) => <li key={i}>{d.campo}: {d.valor} ({d.motivo})</li>)}</ul></details>}
    </div>}
    {perfil && <>
      <ProfileView p={perfil} editable onChange={setPerfil} />
      <h4 className="mt-5 text-[13px] font-bold uppercase tracking-wide text-ink3">Puertas para etiquetar leads</h4>
      <p className="mb-2 text-[12px] text-ink2">Las aplica el código. Si falta un dato o encajan dos personas, el lead queda «dudoso» y decidís vos.</p>
      <PuertasEditor v={puertas} onChange={setPuertas} />
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div className="min-w-60 flex-1"><Field label="Motivo de esta versión"><input className={inp} value={reason} onChange={e => setReason(e.target.value)} /></Field></div>
        <Btn v="primary" onClick={save} disabled={!!busy || !/^P-[A-Z0-9-]{2,30}$/.test(codigo) || !reason.trim()}>{busy === 'save' ? <Spinner /> : null} Guardar versión</Btn>
      </div>
    </>}
  </Card>;
}

function LabelTester() {
  const [f, setF] = useState({ empleados: '', fundada: '', pais: '', dueno: '', it: '', rubro: '' });
  const [res, setRes] = useState<string | null>(null);
  const run = async () => {
    const lead = { empleados: numOrNull(f.empleados), fundada: numOrNull(f.fundada), pais: f.pais.trim().toUpperCase().slice(0, 2) || null, dueno_al_frente: f.dueno === '' ? null : f.dueno === 'true', it_personas: numOrNull(f.it), rubro: f.rubro.trim() || null };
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
      <Field label="Dueño al frente"><select className={inp} value={f.dueno} onChange={s('dueno')}><option value="">No sé</option><option value="true">Sí</option><option value="false">No</option></select></Field>
      <Field label="Personas en IT"><input className={inp} inputMode="numeric" value={f.it} onChange={s('it')} /></Field>
      <Field label="Rubro"><input className={inp} value={f.rubro} onChange={s('rubro')} /></Field>
    </div>
    <div className="mt-3 flex items-center gap-3"><Btn onClick={run}>Etiquetar</Btn>{res && <span className="text-[14px] font-semibold">{res}</span>}</div>
  </Card>;
}

export function ModelClients() {
  const [list, setList] = useState<Listed[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<Listed | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await call<{ personas: Listed[] }>('GET', '/api/persona'); if (r.ok) { setList(r.data.personas); setErr(null); } else { setErr(r.message); setList([]); } }, []);
  useEffect(() => { load(); }, [load]);
  const del = async (p: Listed) => { if (!window.confirm(`¿Borrar ${p.codigo} y todas sus versiones? No se puede deshacer.`)) return; const r = await call('DELETE', `/api/persona?id=${p.id}`); if (r.ok) load(); else setErr(r.message); };
  const copy = async (p: Listed) => { try { await navigator.clipboard.writeText(p.spec_text); setCopied(p.id); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ } };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-[22px] font-bold">Clientes modelo <Chip tone="mint">beta</Chip></h2><p className="text-[14px] text-ink2">Buyer personas armados con clientes que ya compraron o están por comprar. Solo los ves vos.</p></div>
      {!editing && <Btn v="primary" onClick={() => setEditing('new')}><Plus size={16} /> Nuevo desde un cliente</Btn>}
    </div>
    {err && <p role="alert" className="rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
    {editing && <NewFromClient base={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    {list === null ? <Card><Spinner /></Card> : list.length === 0 && !editing ? <Card><p className="text-[14px] text-ink2">Todavía no hay clientes modelo. Empezá con uno que haya comprado o esté en negociación.</p></Card> : null}
    {list?.map(p => <Card key={p.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h3 className="text-[17px] font-bold">{p.codigo} · {p.nombre}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5"><Chip tone={p.nivel === 'patrón' ? 'green' : 'amber'}>{p.nivel}</Chip><Chip>v{p.version}</Chip><Chip>{p.ejemplares.length} ejemplar{p.ejemplares.length === 1 ? '' : 'es'}</Chip></div></div>
        <div className="flex gap-1"><Btn v="ghost" onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? 'Cerrar' : 'Ver ficha'}</Btn><Btn v="ghost" onClick={() => setEditing(p)}>Nueva versión</Btn><button onClick={() => del(p)} aria-label={`Borrar ${p.codigo}`} className="flex h-11 w-11 items-center justify-center text-err"><Trash2 size={16} /></button></div>
      </div>
      <div className="mt-3 max-w-md"><Footprint h={p.huella} /></div>
      {open === p.id && <>
        <ProfileView p={p.perfil} />
        <div className="mt-4 rounded-xl bg-neutral p-3"><div className="flex items-center justify-between"><h4 className="text-[13px] font-bold">Ficha de búsqueda</h4><Btn v="ghost" onClick={() => copy(p)}><Copy size={14} /> {copied === p.id ? 'Copiada' : 'Copiar'}</Btn></div><pre className="mt-1 whitespace-pre-wrap font-sans text-[13px]">{p.spec_text}</pre></div>
      </>}
    </Card>)}
    {list && list.length > 0 && <LabelTester />}
  </div>;
}
