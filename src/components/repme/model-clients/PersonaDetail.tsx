'use client';
/** Detail subpage of one perfil: summary numbers and the layers below (design: Claude Design mockup 2026-12-15). */
import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { Btn, Card, Chip, Spinner } from '../ui';
import { eventosDelPerfil, NUCLEO_LABEL, nucleoDelPerfil, resumenDelPerfil } from '@/lib/persona/nucleo';
import { call, Listed, NIVEL, pctConf } from './shared';
import { ProfileView } from './ProfileView';

type Ver = { version: number; change_reason: string; report: { dato?: number; dueno?: number; inferencia?: number } | null; created_at: string };
const pctOf = (r: Ver['report']) => { const d = r?.dato ?? 0, o = r?.dueno ?? 0; return pctConf(d, o, d + o + (r?.inferencia ?? 0)); };

export function PersonaDetail({ p, onBack, onNew, onDel, onCopy, copied }: { p: Listed; onBack: () => void; onNew: () => void; onDel: () => void; onCopy: () => void; copied: boolean }) {
  const [vers, setVers] = useState<Ver[] | null>(null);
  const [tab, setTab] = useState<'resumen' | 'perfil' | 'reglas' | 'historial'>('resumen');
  useEffect(() => { let on = true; call<{ versions: Ver[] }>('GET', `/api/persona?id=${p.id}&versions=1`).then(r => { if (on) setVers(r.ok ? r.data.versions : []); }); return () => { on = false; }; }, [p.id, p.version]);
  const h = p.huella, g = p.puertas;
  const nucleo = nucleoDelPerfil(p.perfil, g), eventos = eventosDelPerfil(p.perfil), res = resumenDelPerfil(p.perfil);
  const listo = nucleo.filter(n => n.ok).length;
  const pct = pctConf(h.dato, h.dueno, h.total);
  const stat = (label: string, big: ReactNode, sub: string) => <div className="rounded-2xl border border-line bg-surface p-4"><p className="text-[12px] font-bold uppercase tracking-wide text-ink3">{label}</p><p className="mt-1 text-[34px] font-bold leading-none">{big}</p><p className="mt-2 text-[12px] text-ink2">{sub}</p></div>;
  const chips = (xs: string[], tone: 'green' | 'red') => xs.length ? xs.map(x => <Chip key={x} tone={tone}>{x}</Chip>) : <span className="text-[13px] text-ink3">sin definir</span>;
  const gates = [g.empleados ? `${g.empleados.min} a ${g.empleados.max} empleados` : null, g.antiguedad_min != null ? `${g.antiguedad_min}+ años` : null, g.paises.length ? g.paises.join(', ') : null, g.etapas.length ? g.etapas.join(', ') : null, g.dueno_al_frente != null ? (g.dueno_al_frente ? 'dueño al frente' : 'sin dueño al frente') : null, g.it_max != null ? `IT hasta ${g.it_max}` : null].filter((x): x is string => !!x);
  const empresaNombre = p.perfil.empresa.nombre?.valor ?? null;
  const rubro = p.perfil.empresa.rubro?.valor, pais = p.perfil.empresa.pais?.valor, tam = p.perfil.empresa.tamano?.valor;
  const sub = [rubro, pais, tam ? `${tam} personas` : null].filter(Boolean).join(' · ');
  const TABS: [typeof tab, string][] = [['resumen', 'Resumen'], ['perfil', 'Perfil'], ['reglas', 'Reglas'], ['historial', 'Historial']];
  return <div className="space-y-4">
    <button onClick={onBack} className="min-h-11 text-[14px] font-semibold text-ink2">← Clientes modelo</button>
    <div className="rounded-2xl border border-line bg-surface px-5 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-80">
          <div className="flex flex-wrap gap-1.5"><Chip tone={p.nivel === 'patrón' ? 'green' : 'amber'}>{NIVEL(p.nivel)}</Chip><Chip>{p.codigo} · v{p.version}</Chip><Chip>{p.ejemplares.length === 1 ? '1 cliente modelo' : `${p.ejemplares.length} clientes modelo`}</Chip></div>
          <h2 className="mt-2 text-[26px] font-bold leading-tight">{empresaNombre ?? p.nombre}</h2>
          {empresaNombre && <p className="text-[16px] font-semibold text-ink2">{p.nombre}</p>}
          {sub && <p className="mt-1 text-[14px] text-ink2">{sub}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1"><Btn v="primary" onClick={onCopy}><Copy size={14} /> {copied ? 'Copiada' : 'Copiar ficha de búsqueda'}</Btn><Btn v="ghost" onClick={onNew}>Nueva versión</Btn><button onClick={onDel} aria-label={`Borrar ${p.codigo}`} className="flex h-11 w-11 items-center justify-center text-err"><Trash2 size={16} /></button></div>
      </div>
      <div role="tablist" className="-mx-1 mt-3 flex flex-wrap border-t border-line">{TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 border-b-[3px] px-3 text-[14px] font-semibold ${tab === k ? 'border-ok text-ok' : 'border-transparent text-ink2'}`}>{label}</button>)}</div>
    </div>
    {tab === 'resumen' && <>
    <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Acerca de</h4>
      <div className="mt-2 grid gap-4 md:grid-cols-2">
        <div><p className="text-[12px] font-semibold text-ink3">La empresa</p><p className="mt-1 text-[15px]">{res.empresa ?? 'Todavía no hay datos confirmados de la empresa.'}</p></div>
        <div><p className="text-[12px] font-semibold text-ink3">La persona que decide</p><p className="mt-1 text-[15px]">{res.decisor ?? 'Todavía no hay datos confirmados del decisor.'}</p></div>
      </div>
      <p className="mt-3 text-[12px] text-ink3">Armado solo con lo confirmado.</p></Card>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {stat('Confirmado', <span className="text-ok">{pct} %</span>, `${h.dato} con cita (${h.pct_dato} %) · ${h.dueno} lo sabés vos`)}
      {stat('Por confirmar', h.inferencia, h.inferencia ? 'suposiciones' : 'nada pendiente')}
      {stat('Clientes modelo', p.ejemplares.length, p.nivel === 'patrón' ? 'ya es un patrón' : 'es patrón con 3 clientes parecidos')}
      {stat('Listo para buscar', <>{listo} <span className="text-[16px] font-semibold text-ink2">de 7</span></>, 'datos mínimos para buscar parecidas')}
    </div>
    <Card><div className="flex items-baseline justify-between"><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Listo para buscar</h4><span className="text-[13px] font-semibold text-ink2">{listo} de 7</span></div>
      <p className="mt-1 text-[12px] text-ink2">Lo mínimo para buscar empresas parecidas. Lo que falta se completa con las reglas o la ficha.</p>
      <ul className="mt-3 divide-y divide-line">{nucleo.map(n => <li key={n.key} className="flex items-center gap-2 py-1.5 text-[14px]"><span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${n.ok ? 'bg-ok' : 'bg-neutral'}`} /><span className="flex-1">{NUCLEO_LABEL[n.key]}</span><span className={`max-w-[55%] truncate text-[13px] ${n.ok ? 'text-ink' : 'text-ink3'}`}>{n.ok ? n.detalle : 'falta'}</span></li>)}</ul></Card>
    </>}
    {tab === 'perfil' && <div className="space-y-3">
      <Card><ProfileView p={p.perfil} /></Card>
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Eventos fechados</h4>
        <p className="mt-1 text-[12px] text-ink2">Avisos de empleo (vigentes 90 días), eventos y señales (12 meses). Sin fecha, no cuenta como reciente.</p>
        {eventos.length === 0 ? <p className="mt-3 text-[13px] text-ink3">Ninguno todavía. Se completan al leer el sitio y al agregar «Eventos fechados» o «Señales públicas» en la ficha.</p> : <ul className="mt-3 divide-y divide-line">{eventos.slice(0, 8).map((e, i) => <li key={i} className="flex items-start gap-2 py-1.5 text-[13px]"><Chip tone={e.vigente ? 'green' : undefined}>{e.fecha ? e.fecha.slice(0, e.precision === 'año' ? 4 : 7) : 'sin fecha'}</Chip><span className="min-w-0 flex-1">{e.texto}</span><span className="shrink-0 text-ink3">{e.tipo === 'empleo' ? 'empleo' : e.tipo === 'senal' ? 'señal' : 'evento'}</span></li>)}</ul>}</Card>
    </div>}
    {tab === 'reglas' && <div className="space-y-3">
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Reglas</h4>
        <p className="mt-3 text-[12px] font-semibold text-ink3">Rubros incluidos</p><div className="mt-1 flex flex-wrap gap-1.5">{chips(g.rubros_incluidos, 'green')}</div>
        <p className="mt-3 text-[12px] font-semibold text-ink3">Rubros excluidos</p><div className="mt-1 flex flex-wrap gap-1.5">{chips(g.rubros_excluidos, 'red')}</div>
        <p className="mt-3 text-[12px] font-semibold text-ink3">Otras reglas</p><div className="mt-1 flex flex-wrap gap-1.5">{gates.length ? gates.map(x => <Chip key={x}>{x}</Chip>) : <span className="text-[13px] text-ink3">sin definir</span>}</div></Card>
      <Card><h4 className="text-[13px] font-bold">Ficha de búsqueda</h4><p className="mt-0.5 text-[12px] text-ink2">RepMe todavía no busca con esta ficha: copiala y usala en tu buscador.</p><pre className="mt-2 whitespace-pre-wrap font-sans text-[13px]">{p.spec_text}</pre></Card>
    </div>}
    {tab === 'historial' && <div className="grid gap-3 md:grid-cols-2">
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Evolución por versión</h4>
        {vers === null ? <Spinner /> : vers.length === 0 ? <p className="mt-3 text-[13px] text-ink3">Sin historial.</p> : <ul className="mt-3 space-y-3">{[...vers].reverse().map(v => { const pc = pctOf(v.report); return <li key={v.version}>
          <div className="flex justify-between gap-2 text-[13px]"><span className="min-w-0 truncate"><b>v{v.version}</b> · {v.change_reason}</span><span className="shrink-0 text-ink2">{pc} % confirmado</span></div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-neutral"><span className="block h-full rounded-full bg-ok" style={{ width: `${pc}%` }} /></div></li>; })}</ul>}</Card>
    </div>}
  </div>;
}
