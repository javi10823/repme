/** Profile view: every claim with its level badge; editable mode lets the owner confirm, edit, delete or add lines. */
import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import type { Claim, Profile } from '@/lib/persona/schema';
import { Chip } from '../ui';
import { BADGE, get, inp, LISTS, setPath, SINGLES } from './shared';

/** Hostname without www. of the first cited source whose URL is known; null when none is (the saved detail keeps no URLs). */
function citedHost(c: Claim, urls?: Record<string, string>): string | null {
  for (const id of c.fuente_ids) { const u = urls?.[id]; if (!u) continue; try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, ''); } catch { /* not a URL */ } }
  return null;
}

function ClaimRow({ c, urls, onConfirm, onDelete, onEdit }: { c: Claim; urls?: Record<string, string>; onConfirm?: () => void; onDelete?: () => void; onEdit?: (valor: string) => void }) {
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
    <span className={`min-w-0 flex-1 ${c.tipo === 'inferencia' ? 'text-ink2' : ''}`}>{c.valor}{c.cita && <span className="mt-0.5 block text-[12px] text-ink3">“{c.cita}”{host && ` — ${host}`}</span>}</span>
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

export const ownerClaim = (valor: string): Claim => ({ valor: valor.slice(0, 400), tipo: 'dueño', fuente_ids: ['dueño'], cita: null, confianza: 'alta' });

export function ProfileView({ p, editable, onChange, urls }: { p: Profile; editable?: boolean; onChange?: (p: Profile) => void; urls?: Record<string, string> }) {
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
  const row = (c: Claim, path: string, idx: number | null) => <ClaimRow key={`${path}:${idx}:${c.valor}`} c={c} urls={urls}
    onConfirm={editable ? () => edit(path, idx, 'confirm') : undefined} onDelete={editable ? () => edit(path, idx, 'delete') : undefined} onEdit={editable ? v => edit(path, idx, { valor: v }) : undefined} />;
  const sec = (title: string, rows: ReactNode[]) => <div className="mt-4"><h4 className="text-[13px] font-bold uppercase tracking-wide text-ink3">{title}</h4><ul className="divide-y divide-line">{rows}</ul></div>;
  const singles = SINGLES.map(([path, label]) => { const c = get(p, path) as Claim | null; return <li key={path} className="py-1.5"><span className="text-[12px] font-semibold text-ink3">{label}</span><ul>{c ? row(c, path, null) : editable ? <AddLine label={label} onAdd={v => add(path, v, true)} /> : <li className="text-[13px] text-ink3">sin dato</li>}</ul></li>; });
  return <div>
    {editable && <p className="mt-3 text-[12px] text-ink2">Lo que agregás o editás vos queda como «Lo sabés vos». «Con cita» solo sale de una cita literal de una página que leyó RepMe.</p>}
    {sec('Empresa y decisor', singles)}
    {LISTS.map(([path, label]) => { const cs = (get(p, path) as Claim[]) ?? []; return cs.length || editable ? <div key={path}>{sec(label, [...cs.map((c, i) => row(c, path, i)), ...(editable && cs.length < 12 ? [<AddLine key="add" label={label} onAdd={v => add(path, v, false)} />] : [])])}</div> : null; })}
  </div>;
}
