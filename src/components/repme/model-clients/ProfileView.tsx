/** Profile view: every claim with its level badge; editable mode lets the owner confirm, edit, delete or add lines. */
import { useState } from 'react';

import type { Claim, Profile } from '@/lib/persona/schema';
import { Chip } from '../ui';
import { BADGE, esSingular, ETIQUETA, get, GRUPOS, inp, MAX_LINEAS, Select, setPath } from './shared';

/** Hostname without www. of the first cited source whose URL is known; null when none is (the saved detail keeps no URLs). */
function citedHost(c: Claim, urls?: Record<string, string>): string | null {
  for (const id of c.fuente_ids) { const u = urls?.[id]; if (!u) continue; try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, ''); } catch { /* not a URL */ } }
  return null;
}

function ClaimRow({ c, urls, etiqueta, onConfirm, onDelete, onEdit }: { c: Claim; urls?: Record<string, string>; etiqueta?: string; onConfirm?: () => void; onDelete?: () => void; onEdit?: (valor: string) => void }) {
  const b = BADGE[c.tipo]; const host = citedHost(c, urls);
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(c.valor);
  if (editing && onEdit) return <li className="flex flex-wrap items-center gap-2 py-1.5">
    <input className={`${inp} mt-0 min-w-0 flex-1`} value={val} autoFocus onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && val.trim()) { onEdit(val.trim()); setEditing(false); } if (e.key === 'Escape') setEditing(false); }} aria-label="Texto de la línea" />
    <button onClick={() => { if (val.trim()) { onEdit(val.trim()); setEditing(false); } }} className="text-[12px] font-semibold text-primary">Listo</button>
    <button onClick={() => { setVal(c.valor); setEditing(false); }} className="text-[12px] font-semibold text-ink2">Cancelar</button>
  </li>;
  return <li className="flex flex-wrap items-start gap-2 py-1.5 text-[14px]">
    <Chip tone={b.tone} className="shrink-0">{b.t}</Chip>
    <span className={`min-w-0 flex-1 ${c.tipo === 'inferencia' ? 'text-ink2' : ''}`}>{etiqueta && <span className="block text-[11px] font-semibold text-ink3">{etiqueta}</span>}{c.valor}{c.cita && <span className="mt-0.5 block text-[12px] text-ink3">“{c.cita}”{host && ` — ${host}`}</span>}</span>
    {onConfirm && c.tipo === 'inferencia' && <button onClick={onConfirm} aria-label={`Confirmar: ${c.valor}`} className="text-[12px] font-semibold text-primary">Confirmar</button>}
    {onEdit && <button onClick={() => { setVal(c.valor); setEditing(true); }} aria-label={`Editar: ${c.valor}`} className="text-[12px] font-semibold text-ink2">Editar</button>}
    {onDelete && <button onClick={onDelete} aria-label={`Borrar: ${c.valor}`} className="text-[12px] font-semibold text-err">Borrar</button>}
  </li>;
}

export const ownerClaim = (valor: string): Claim => ({ valor: valor.slice(0, 400), tipo: 'dueño', fuente_ids: ['dueño'], cita: null, confianza: 'alta' });

type Linea = { path: string; idx: number | null; c: Claim };
/** Every claim of the profile, in the order of the groups, with where it lives. */
function lineasDe(p: Profile, path: string): Linea[] {
  const v = get(p, path);
  if (esSingular(path)) return v ? [{ path, idx: null, c: v as Claim }] : [];
  return ((v as Claim[]) ?? []).map((c, idx) => ({ path, idx, c }));
}

/** One control to add a line to any section (what the owner writes is «Lo sabés vos»); empty singular fields appear only while they are empty. */
function AgregarLinea({ p, onAdd }: { p: Profile; onAdd: (path: string, valor: string) => void }) {
  const [sel, setSel] = useState(''); const [val, setVal] = useState('');
  const opciones = GRUPOS.map(g => ({ titulo: g.titulo, campos: (g.campos as readonly string[]).filter(f => !esSingular(f) || !get(p, f)) })).filter(g => g.campos.length);
  const todas = opciones.flatMap(o => o.campos);
  if (!todas.length) return null;
  const path = todas.includes(sel) ? sel : todas[0];
  const label = ETIQUETA[path as keyof typeof ETIQUETA];
  const llena = !esSingular(path) && ((get(p, path) as Claim[]) ?? []).length >= MAX_LINEAS;
  const done = () => { if (!val.trim() || llena) return; onAdd(path, val.trim()); setVal(''); };
  return <div className="mt-5 rounded-xl bg-neutral p-3">
    <h4 className="text-[13px] font-bold uppercase tracking-wide text-ink3">Agregar línea</h4>
    <div className="mt-2 flex flex-wrap items-start gap-2">
      <div className="w-56 shrink-0"><Select value={path} aria-label="Sección" onChange={e => setSel(e.target.value)}>{opciones.map(o => <optgroup key={o.titulo} label={o.titulo}>{o.campos.map(f => <option key={f} value={f}>{ETIQUETA[f as keyof typeof ETIQUETA]}</option>)}</optgroup>)}</Select></div>
      <input className={`${inp} mt-1 min-w-0 flex-1 basis-56`} value={val} placeholder={`Nueva línea en ${label.toLowerCase()}`} aria-label={`Nueva línea en ${label}`} disabled={llena} onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') done(); }} />
      <button onClick={done} disabled={llena || !val.trim()} aria-label={`Agregar en ${label}`} className="mt-1 min-h-11 px-2 text-[13px] font-semibold text-primary disabled:opacity-40">Agregar</button>
    </div>
    {llena && <p role="alert" className="mt-1 text-[12px] text-err">Esta sección ya tiene {MAX_LINEAS} líneas</p>}
  </div>;
}

export function ProfileView({ p, editable, onChange, urls }: { p: Profile; editable?: boolean; onChange?: (p: Profile) => void; urls?: Record<string, string> }) {
  // Confirm turns an inference into an owner claim; edit rewrites the text (the cited quote no longer backs it, so it becomes Lo sabés vos too).
  const edit = (path: string, idx: number | null, op: 'confirm' | 'delete' | { valor: string }) => {
    if (!onChange) return;
    const cur = get(p, path);
    const next = (c: Claim): Claim | null => op === 'delete' ? null : op === 'confirm' ? { ...c, tipo: 'dueño' } : { ...ownerClaim(op.valor), confianza: c.confianza };
    if (idx === null) onChange(setPath(p, path, next(cur as Claim)));
    else { const arr = [...(cur as Claim[])]; const n = next(arr[idx]); if (n) arr[idx] = n; else arr.splice(idx, 1); onChange(setPath(p, path, arr)); }
  };
  const add = (path: string, valor: string) => {
    if (!onChange) return;
    const cur = (get(p, path) as Claim[]) ?? [];
    if (esSingular(path)) onChange(setPath(p, path, ownerClaim(valor)));
    else if (cur.length < MAX_LINEAS) onChange(setPath(p, path, [...cur, ownerClaim(valor)]));
  };
  const row = (l: Linea, etiqueta?: string) => <ClaimRow key={`${l.path}:${l.idx}:${l.c.valor}`} c={l.c} urls={urls} etiqueta={etiqueta}
    onConfirm={editable ? () => edit(l.path, l.idx, 'confirm') : undefined} onDelete={editable ? () => edit(l.path, l.idx, 'delete') : undefined} onEdit={editable ? v => edit(l.path, l.idx, { valor: v }) : undefined} />;
  const todas = GRUPOS.flatMap(g => g.campos.flatMap(f => lineasDe(p, f)));
  const pendientes = todas.filter(l => l.c.tipo === 'inferencia');
  // Editing leads with what is missing: the suppositions come first and the groups below show only what is confirmed. Read-only shows everything.
  const visibles = (l: Linea) => !editable || l.c.tipo !== 'inferencia';
  const grupos = GRUPOS.map(g => ({ g, campos: g.campos.map(f => ({ f, ls: lineasDe(p, f).filter(visibles) })).filter(x => x.ls.length) })).filter(x => x.campos.length);
  return <div>
    {editable && <p className="mt-3 text-[12px] text-ink2">Lo que agregás o editás vos queda como «Lo sabés vos». «Con cita» solo sale de una cita literal de una página que leyó RepMe.</p>}
    {editable && <div className="mt-4"><h4 className="text-[13px] font-bold uppercase tracking-wide text-ink3">Para confirmar</h4>
      {pendientes.length ? <ul className="divide-y divide-line">{pendientes.map(l => row(l, ETIQUETA[l.path as keyof typeof ETIQUETA]))}</ul> : <p className="mt-1 text-[13px] text-ink3">Nada por confirmar</p>}</div>}
    {grupos.map(({ g, campos }) => <div key={g.titulo} className="mt-4"><h4 className="text-[13px] font-bold uppercase tracking-wide text-ink3">{g.titulo}</h4>
      {campos.map(({ f, ls }) => <div key={f} className="mt-1"><span className="text-[12px] font-semibold text-ink3">{ETIQUETA[f as keyof typeof ETIQUETA]}</span><ul className="divide-y divide-line">{ls.map(l => row(l))}</ul></div>)}</div>)}
    {!editable && grupos.length === 0 && <p className="mt-3 text-[13px] text-ink3">Todavía no hay datos en este perfil.</p>}
    {editable && <AgregarLinea p={p} onAdd={add} />}
  </div>;
}
