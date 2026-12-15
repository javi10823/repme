/** Editor and read-only view of the owner's rules, split by where they apply: the search tool filters some, each lead is checked for the others. */
import { useId, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Puertas } from '@/lib/persona/schema';
import { ETAPAS } from '@/lib/persona/schema';
import { errorDePuertas } from '@/lib/persona/clientes';
import { Chip } from '../ui';
import { csv, Field, inp, leerPaises, nombrePais, numMiles, numOrNull, RUBROS_SUGERIDOS, Select } from './shared';

export const AYUDA_REGLAS = 'Un buscador como Apollo aplica las primeras; las segundas se revisan empresa por empresa.';

/** Comma-separated list input: shows what the owner types (commas and spaces included) and reports the parsed list on each change. */
export function ListInput({ value, parse, onChange }: { value: string[]; parse: (raw: string) => string[]; onChange: (v: string[]) => void }) {
  const [raw, setRaw] = useState(value.join(', '));
  return <input className={inp} value={raw} onChange={e => { setRaw(e.target.value); onChange(parse(e.target.value)); }} onBlur={() => setRaw(parse(raw).join(', '))} />;
}

/** Whole-number input that keeps what the owner types («1.000» is 1000) and reports the number, or null when empty or not a number. */
function NumInput({ value, onChange, label }: { value: number | null; onChange: (n: number | null) => void; label?: string }) {
  const [raw, setRaw] = useState(value === null ? '' : String(value));
  return <input className={inp} inputMode="numeric" aria-label={label} value={raw} onChange={e => { setRaw(e.target.value); onChange(numMiles(e.target.value)); }} onBlur={() => setRaw(value === null ? '' : String(value))} />;
}

/** Countries by name or code («Argentina, UY»): chips with the name below, and what is not recognized is said, never dropped silently. */
function PaisesInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [raw, setRaw] = useState(value.join(', '));
  const [mal, setMal] = useState<string[]>([]);
  return <>
    <input className={inp} value={raw} placeholder="Argentina, UY" onChange={e => { setRaw(e.target.value); const r = leerPaises(e.target.value); setMal(r.desconocidos); onChange(r.codigos); }} />
    {value.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1.5">{value.map(cc => <Chip key={cc} tone="green">{nombrePais(cc)}</Chip>)}</span>}
    {mal.length > 0 && <span role="alert" className="mt-1 block text-[12px] font-normal text-err">No reconozco: {mal.join(', ')}</span>}
  </>;
}

/** Industries as chips, with suggestions from the fixed table (the rules match against those words); the owner can still type another. */
function RubrosInput({ value, onChange, tone, label }: { value: string[]; onChange: (v: string[]) => void; tone: 'green' | 'red'; label: string }) {
  const [raw, setRaw] = useState(''); const lid = useId();
  const add = (txt: string) => { const nuevos = csv(txt).filter(x => !value.some(v => v.toLowerCase() === x.toLowerCase())); if (nuevos.length) onChange([...value, ...nuevos].slice(0, 40)); setRaw(''); };
  return <>
    <input className={inp} list={lid} value={raw} aria-label={label} placeholder="Escribí o elegí y tocá Enter"
      onChange={e => { const t = e.target.value; if (RUBROS_SUGERIDOS.includes(t)) add(t); else setRaw(t); }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(raw); } }} onBlur={() => { if (raw.trim()) add(raw); }} />
    <datalist id={lid}>{RUBROS_SUGERIDOS.map(r => <option key={r} value={r} />)}</datalist>
    {value.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1.5">{value.map(r => <Chip key={r} tone={tone}>{r}<button type="button" aria-label={`Quitar ${r}`} onClick={() => onChange(value.filter(x => x !== r))} className="ml-1 inline-flex align-middle"><X size={12} aria-hidden /></button></Chip>)}</span>}
  </>;
}

const Seccion = ({ titulo, children }: { titulo: string; children: ReactNode }) => <div><h5 className="text-[13px] font-bold">{titulo}</h5><div className="mt-2 grid gap-3 sm:grid-cols-2">{children}</div></div>;

export function PuertasEditor({ v, onChange }: { v: Puertas; onChange: (v: Puertas) => void }) {
  const set = (k: Partial<Puertas>) => onChange({ ...v, ...k });
  const error = errorDePuertas(v);
  return <div className="space-y-4">
    <p className="text-[12px] text-ink2">{AYUDA_REGLAS}</p>
    <Seccion titulo="Se filtran en el buscador">
      <Field label="Países (nombres o códigos, separados por coma)"><PaisesInput value={v.paises} onChange={paises => set({ paises })} /></Field>
      <Field label="Etapas (coma)" hint={ETAPAS.join(' · ')}><ListInput value={v.etapas} parse={r => csv(r).map(x => x.toLowerCase()).filter(x => (ETAPAS as readonly string[]).includes(x))} onChange={etapas => set({ etapas: etapas as Puertas['etapas'] })} /></Field>
      <Field label="Empleados mínimo"><NumInput value={v.empleados?.min ?? null} onChange={n => set({ empleados: n === null && !v.empleados?.max ? null : { min: n ?? 0, max: v.empleados?.max ?? 100000 } })} /></Field>
      <Field label="Empleados máximo"><NumInput value={v.empleados?.max ?? null} onChange={n => set({ empleados: n === null && !v.empleados?.min ? null : { min: v.empleados?.min ?? 0, max: n ?? 100000 } })} /></Field>
      {error && <p role="alert" className="text-[12px] font-semibold text-err sm:col-span-2">{error}</p>}
      <Field label="Rubros incluidos"><RubrosInput value={v.rubros_incluidos} tone="green" label="Rubros incluidos" onChange={rubros_incluidos => set({ rubros_incluidos })} /></Field>
      <Field label="Rubros excluidos"><RubrosInput value={v.rubros_excluidos} tone="red" label="Rubros excluidos" onChange={rubros_excluidos => set({ rubros_excluidos })} /></Field>
    </Seccion>
    <Seccion titulo="Se verifican en cada lead">
      <Field label="Antigüedad mínima (años)"><input className={inp} inputMode="numeric" value={v.antiguedad_min ?? ''} onChange={e => set({ antiguedad_min: numOrNull(e.target.value) })} /></Field>
      <Field label="Área de IT máxima (personas)"><input className={inp} inputMode="numeric" value={v.it_max ?? ''} onChange={e => set({ it_max: numOrNull(e.target.value) })} /></Field>
      <Field label="Dueño al frente"><Select value={v.dueno_al_frente === null ? '' : String(v.dueno_al_frente)} onChange={e => set({ dueno_al_frente: e.target.value === '' ? null : e.target.value === 'true' })}><option value="">No importa</option><option value="true">Sí</option><option value="false">No</option></Select></Field>
    </Seccion>
  </div>;
}

/** Read-only rules, in the same two groups. */
export function ReglasView({ g }: { g: Puertas }) {
  const chips = (xs: string[], tone?: 'green' | 'red') => xs.length ? xs.map(x => <Chip key={x} tone={tone}>{x}</Chip>) : <span className="text-[13px] text-ink3">sin definir</span>;
  const fila = (label: string, body: ReactNode) => <div className="mt-3"><p className="text-[12px] font-semibold text-ink3">{label}</p><div className="mt-1 flex flex-wrap gap-1.5">{body}</div></div>;
  const uno = (x: string | null) => x ? <Chip>{x}</Chip> : <span className="text-[13px] text-ink3">sin definir</span>;
  return <div>
    <p className="mt-1 text-[12px] text-ink2">{AYUDA_REGLAS}</p>
    <h5 className="mt-3 text-[13px] font-bold">Se filtran en el buscador</h5>
    {fila('Países', chips(g.paises.map(nombrePais)))}
    {fila('Empleados', uno(g.empleados ? `${g.empleados.min} a ${g.empleados.max} empleados` : null))}
    {fila('Etapas', chips(g.etapas))}
    {fila('Rubros incluidos', chips(g.rubros_incluidos, 'green'))}
    {fila('Rubros excluidos', chips(g.rubros_excluidos, 'red'))}
    <h5 className="mt-5 text-[13px] font-bold">Se verifican en cada lead</h5>
    {fila('Antigüedad mínima', uno(g.antiguedad_min != null ? `${g.antiguedad_min}+ años` : null))}
    {fila('Área de IT máxima', uno(g.it_max != null ? `IT hasta ${g.it_max}` : null))}
    {fila('Dueño al frente', uno(g.dueno_al_frente != null ? (g.dueno_al_frente ? 'dueño al frente' : 'sin dueño al frente') : null))}
  </div>;
}
