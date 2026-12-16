/** Editor and read-only view of the owner's rules, split by where they apply: the search tool filters some, each lead is checked for the others. */
import { useId, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useI18n, useT } from '@/i18n';
import type { Puertas } from '@/lib/persona/schema';
import { ETAPAS } from '@/lib/persona/schema';
import { errorDePuertas } from '@/lib/persona/clientes';
import { Chip } from '../ui';
import { csv, Field, inp, leerPaises, nombrePais, numMiles, numOrNull, RUBROS_SUGERIDOS, Select } from './shared';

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
  const t = useT();
  const [raw, setRaw] = useState(value.join(', '));
  const [mal, setMal] = useState<string[]>([]);
  return <>
    <input className={inp} value={raw} placeholder={t('persona.rules.countries.placeholder')} onChange={e => { setRaw(e.target.value); const r = leerPaises(e.target.value); setMal(r.desconocidos); onChange(r.codigos); }} />
    {value.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1.5">{value.map(cc => <Chip key={cc} tone="green">{nombrePais(t, cc)}</Chip>)}</span>}
    {mal.length > 0 && <span role="alert" className="mt-1 block text-[12px] font-normal text-err">{t('persona.rules.countries.unknown', { list: mal.join(', ') })}</span>}
  </>;
}

/** Industries as chips, with suggestions from the fixed table (the rules match against those words); the owner can still type another. */
function RubrosInput({ value, onChange, tone, label }: { value: string[]; onChange: (v: string[]) => void; tone: 'green' | 'red'; label: string }) {
  const t = useT();
  const [raw, setRaw] = useState(''); const lid = useId();
  const add = (txt: string) => { const nuevos = csv(txt).filter(x => !value.some(v => v.toLowerCase() === x.toLowerCase())); if (nuevos.length) onChange([...value, ...nuevos].slice(0, 40)); setRaw(''); };
  return <>
    <input className={inp} list={lid} value={raw} aria-label={label} placeholder={t('persona.rules.industries.placeholder')}
      onChange={e => { const t = e.target.value; if (RUBROS_SUGERIDOS.includes(t)) add(t); else setRaw(t); }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(raw); } }} onBlur={() => { if (raw.trim()) add(raw); }} />
    <datalist id={lid}>{RUBROS_SUGERIDOS.map(r => <option key={r} value={r} />)}</datalist>
    {value.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1.5">{value.map(r => <Chip key={r} tone={tone}>{r}<button type="button" aria-label={t('persona.rules.remove.aria', { x: r })} onClick={() => onChange(value.filter(x => x !== r))} className="ml-1 inline-flex align-middle"><X size={12} aria-hidden /></button></Chip>)}</span>}
  </>;
}

const Seccion = ({ titulo, children }: { titulo: string; children: ReactNode }) => <div><h5 className="text-[13px] font-bold">{titulo}</h5><div className="mt-2 grid gap-3 sm:grid-cols-2">{children}</div></div>;

export function PuertasEditor({ v, onChange }: { v: Puertas; onChange: (v: Puertas) => void }) {
  const t = useT();
  const set = (k: Partial<Puertas>) => onChange({ ...v, ...k });
  const { locale } = useI18n();
  const error = errorDePuertas(v, locale === 'en' ? 'en' : 'es');
  return <div className="space-y-4">
    <p className="text-[12px] text-ink2">{t('persona.rules.help')}</p>
    <Seccion titulo={t('persona.rules.groupSearch')}>
      <Field label={t('persona.rules.countries.label')}><PaisesInput value={v.paises} onChange={paises => set({ paises })} /></Field>
      <Field label={t('persona.rules.stages.label')} hint={ETAPAS.join(' · ')}><ListInput value={v.etapas} parse={r => csv(r).map(x => x.toLowerCase()).filter(x => (ETAPAS as readonly string[]).includes(x))} onChange={etapas => set({ etapas: etapas as Puertas['etapas'] })} /></Field>
      <Field label={t('persona.rules.empMin')}><NumInput value={v.empleados?.min ?? null} onChange={n => set({ empleados: n === null && !v.empleados?.max ? null : { min: n ?? 0, max: v.empleados?.max ?? 100000 } })} /></Field>
      <Field label={t('persona.rules.empMax')}><NumInput value={v.empleados?.max ?? null} onChange={n => set({ empleados: n === null && !v.empleados?.min ? null : { min: v.empleados?.min ?? 0, max: n ?? 100000 } })} /></Field>
      {error && <p role="alert" className="text-[12px] font-semibold text-err sm:col-span-2">{error}</p>}
      <Field label={t('persona.rules.included')}><RubrosInput value={v.rubros_incluidos} tone="green" label={t('persona.rules.included')} onChange={rubros_incluidos => set({ rubros_incluidos })} /></Field>
      <Field label={t('persona.rules.excluded')}><RubrosInput value={v.rubros_excluidos} tone="red" label={t('persona.rules.excluded')} onChange={rubros_excluidos => set({ rubros_excluidos })} /></Field>
    </Seccion>
    <Seccion titulo={t('persona.rules.groupLead')}>
      <Field label={t('persona.rules.age.label')}><input className={inp} inputMode="numeric" value={v.antiguedad_min ?? ''} onChange={e => set({ antiguedad_min: numOrNull(e.target.value) })} /></Field>
      <Field label={t('persona.rules.it.label')}><input className={inp} inputMode="numeric" value={v.it_max ?? ''} onChange={e => set({ it_max: numOrNull(e.target.value) })} /></Field>
      <Field label={t('persona.rules.owner.label')}><Select value={v.dueno_al_frente === null ? '' : String(v.dueno_al_frente)} onChange={e => set({ dueno_al_frente: e.target.value === '' ? null : e.target.value === 'true' })}><option value="">{t('persona.rules.owner.any')}</option><option value="true">{t('persona.rules.owner.yes')}</option><option value="false">{t('persona.rules.owner.no')}</option></Select></Field>
    </Seccion>
  </div>;
}

/** Read-only rules, in the same two groups. */
export function ReglasView({ g }: { g: Puertas }) {
  const t = useT();
  const sinDefinir = () => <span className="text-[13px] text-ink3">{t('persona.rules.view.undefined')}</span>;
  const chips = (xs: string[], tone?: 'green' | 'red') => xs.length ? xs.map(x => <Chip key={x} tone={tone}>{x}</Chip>) : sinDefinir();
  const fila = (label: string, body: ReactNode) => <div className="mt-3"><p className="text-[12px] font-semibold text-ink3">{label}</p><div className="mt-1 flex flex-wrap gap-1.5">{body}</div></div>;
  const uno = (x: string | null) => x ? <Chip>{x}</Chip> : sinDefinir();
  return <div>
    <p className="mt-1 text-[12px] text-ink2">{t('persona.rules.help')}</p>
    <h5 className="mt-3 text-[13px] font-bold">{t('persona.rules.groupSearch')}</h5>
    {fila(t('persona.rules.view.countries'), chips(g.paises.map(cc => nombrePais(t, cc))))}
    {fila(t('persona.rules.view.employees'), uno(g.empleados ? t('persona.rules.view.employeesValue', { min: g.empleados.min, max: g.empleados.max }) : null))}
    {fila(t('persona.rules.view.stages'), chips(g.etapas))}
    {fila(t('persona.rules.included'), chips(g.rubros_incluidos, 'green'))}
    {fila(t('persona.rules.excluded'), chips(g.rubros_excluidos, 'red'))}
    <h5 className="mt-5 text-[13px] font-bold">{t('persona.rules.groupLead')}</h5>
    {fila(t('persona.rules.view.age'), uno(g.antiguedad_min != null ? t('persona.rules.view.ageValue', { n: g.antiguedad_min }) : null))}
    {fila(t('persona.rules.view.it'), uno(g.it_max != null ? t('persona.rules.view.itValue', { n: g.it_max }) : null))}
    {fila(t('persona.rules.owner.label'), uno(g.dueno_al_frente != null ? t(g.dueno_al_frente ? 'persona.rules.view.ownerYes' : 'persona.rules.view.ownerNo') : null))}
  </div>;
}
