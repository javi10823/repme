/** Editor of the owner's rules (gates). */
import { useState } from 'react';
import type { Puertas } from '@/lib/persona/schema';
import { ETAPAS } from '@/lib/persona/schema';
import { csv, Field, inp, numOrNull, Select } from './shared';

/** Comma-separated list input: shows what the owner types (commas and spaces included) and reports the parsed list on each change. */
export function ListInput({ value, parse, onChange }: { value: string[]; parse: (raw: string) => string[]; onChange: (v: string[]) => void }) {
  const [raw, setRaw] = useState(value.join(', '));
  return <input className={inp} value={raw} onChange={e => { setRaw(e.target.value); onChange(parse(e.target.value)); }} onBlur={() => setRaw(parse(raw).join(', '))} />;
}

export function PuertasEditor({ v, onChange }: { v: Puertas; onChange: (v: Puertas) => void }) {
  const set = (k: Partial<Puertas>) => onChange({ ...v, ...k });
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field label="Empleados mínimo"><input className={inp} inputMode="numeric" value={v.empleados?.min ?? ''} onChange={e => { const n = numOrNull(e.target.value); set({ empleados: n === null && !v.empleados?.max ? null : { min: n ?? 0, max: v.empleados?.max ?? 100000 } }); }} /></Field>
    <Field label="Empleados máximo"><input className={inp} inputMode="numeric" value={v.empleados?.max ?? ''} onChange={e => { const n = numOrNull(e.target.value); set({ empleados: n === null && !v.empleados?.min ? null : { min: v.empleados?.min ?? 0, max: n ?? 100000 } }); }} /></Field>
    <Field label="Antigüedad mínima (años)"><input className={inp} inputMode="numeric" value={v.antiguedad_min ?? ''} onChange={e => set({ antiguedad_min: numOrNull(e.target.value) })} /></Field>
    <Field label="Área de IT máxima (personas)"><input className={inp} inputMode="numeric" value={v.it_max ?? ''} onChange={e => set({ it_max: numOrNull(e.target.value) })} /></Field>
    <Field label="Países (códigos, separados por coma)"><ListInput value={v.paises} parse={r => csv(r).map(x => x.toUpperCase()).filter(x => /^[A-Z]{2}$/.test(x))} onChange={paises => set({ paises })} /></Field>
    <Field label="Dueño al frente"><Select value={v.dueno_al_frente === null ? '' : String(v.dueno_al_frente)} onChange={e => set({ dueno_al_frente: e.target.value === '' ? null : e.target.value === 'true' })}><option value="">No importa</option><option value="true">Sí</option><option value="false">No</option></Select></Field>
    <Field label="Rubros incluidos (coma)"><ListInput value={v.rubros_incluidos} parse={csv} onChange={rubros_incluidos => set({ rubros_incluidos })} /></Field>
    <Field label="Rubros excluidos (coma)"><ListInput value={v.rubros_excluidos} parse={csv} onChange={rubros_excluidos => set({ rubros_excluidos })} /></Field>
    <Field label="Etapas (coma)" hint={ETAPAS.join(' · ')}><ListInput value={v.etapas} parse={r => csv(r).map(x => x.toLowerCase()).filter(x => (ETAPAS as readonly string[]).includes(x))} onChange={etapas => set({ etapas: etapas as Puertas['etapas'] })} /></Field>
  </div>;
}
