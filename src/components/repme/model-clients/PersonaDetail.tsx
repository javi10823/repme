'use client';
/** Detail subpage of one perfil: summary numbers and the layers below (design: Claude Design mockup 2026-12-15). Also edits in place (no re-analysis). */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { Btn, Card, Chip, Spinner } from '../ui';
import { eventosDelPerfil, NUCLEO_LABEL, nucleoDelPerfil, resumenDelPerfil } from '@/lib/persona/nucleo';
import { ESTADOS_EJEMPLAR, ORIGENES, type Ejemplar, type Persona, type Profile } from '@/lib/persona/schema';
import { evidenceFootprint, personaLevel } from '@/lib/persona/validate-claims';
import { explicarNivel, hayCambios, nombreDeCliente, perfilDeVersion, resumenEdicion, textoCambios } from '@/lib/persona/clientes';
import { call, Field, guardarPersona, inp, Listed, NIVEL, pctConf, Select } from './shared';
import { ProfileView } from './ProfileView';
import { PuertasEditor } from './PuertasEditor';

/** A saved version with its profile and model clients (the rules live in another table and are not versioned). */
type Ver = { version: number; change_reason: string; report: { dato?: number; dueno?: number; inferencia?: number } | null; created_at: string; profile: unknown; ejemplares: Ejemplar[] };
type Draft = Pick<Persona, 'codigo' | 'nombre' | 'puertas' | 'perfil' | 'ejemplares'>;
const toDraft = (p: Listed): Draft => structuredClone({ codigo: p.codigo, nombre: p.nombre, puertas: p.puertas, perfil: p.perfil, ejemplares: p.ejemplares });

function VersionRow({ v, prev, open, onToggle }: { v: Ver; prev: Ver | null; open: boolean; onToggle: () => void }) {
  const perfil = perfilDeVersion(v.profile); const pPrev = prev ? perfilDeVersion(prev.profile) : null;
  const h = perfil ? evidenceFootprint(perfil) : null;
  const pc = h ? pctConf(h.dato, h.dueno, h.total) : 0;
  const cambio = !perfil ? 'Sin datos legibles' : prev && !pPrev ? 'Sin datos de la versión anterior' : textoCambios(prev && pPrev ? { perfil: pPrev, ejemplares: prev.ejemplares } : null, { perfil, ejemplares: v.ejemplares });
  return <li>
    <button onClick={onToggle} aria-expanded={open} aria-label={`Ver la versión ${v.version}`} className="block w-full text-left">
      <div className="flex justify-between gap-2 text-[13px]"><span className="min-w-0 truncate"><b>v{v.version}</b> · {v.change_reason}</span><span className="shrink-0 text-ink2">{h ? `${pc} % confirmado` : 'sin datos'}</span></div>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-neutral"><span className="block h-full rounded-full bg-ok" style={{ width: `${pc}%` }} /></div>
      <p className="mt-1 text-[12px] text-ink2">{cambio}</p>
    </button>
    {open && perfil && <div className="mt-2 rounded-xl border border-line p-3"><p className="text-[12px] text-ink2">Versión {v.version}, solo lectura · {v.ejemplares.length === 1 ? '1 cliente modelo' : `${v.ejemplares.length} clientes modelo`}</p><ProfileView p={perfil} /></div>}
  </li>;
}

/** The model clients of a perfil: name, industry, size, role, how it arrived and its state; editable in edit mode. */
function ClientesCard({ c, nivel, onChange }: { c: Pick<Persona, 'perfil' | 'ejemplares'>; nivel: string; onChange?: (es: Ejemplar[]) => void }) {
  const set = (i: number, k: Partial<Ejemplar>) => onChange?.(c.ejemplares.map((e, j) => (j === i ? { ...e, ...k } : e)));
  return <Card><div className="flex items-baseline justify-between"><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Clientes modelo</h4><span className="text-[13px] font-semibold text-ink2">{c.ejemplares.length}</span></div>
    <p className="mt-1 text-[12px] text-ink2">{explicarNivel(nivel, c.ejemplares)}</p>
    {c.ejemplares.length === 0 ? <p className="mt-3 text-[13px] text-ink3">Todavía no hay clientes modelo. Usá «Agregar cliente».</p> : <ul className="mt-3 divide-y divide-line">{c.ejemplares.map((e, i) => {
      const nom = nombreDeCliente(c, i);
      const datos = [e.rubro, e.tamano ? `${e.tamano[0]}-${e.tamano[1]} personas` : null, e.rol].filter(Boolean).join(' · ');
      return <li key={i} className="py-2">
        {onChange
          ? <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Nombre"><input className={inp} value={e.nombre ?? ''} maxLength={120} placeholder={nom} aria-label={`Nombre del cliente ${i + 1}`} onChange={ev => set(i, { nombre: ev.target.value || null })} /></Field>
              <Field label="Cómo llegó"><Select value={e.origen} aria-label={`Cómo llegó: ${nom}`} onChange={ev => set(i, { origen: ev.target.value as Ejemplar['origen'] })}>{ORIGENES.map(o => <option key={o}>{o}</option>)}</Select></Field>
              <Field label="Estado"><Select value={e.estado} aria-label={`Estado: ${nom}`} onChange={ev => set(i, { estado: ev.target.value as Ejemplar['estado'] })}>{ESTADOS_EJEMPLAR.map(o => <option key={o}>{o}</option>)}</Select></Field>
            </div>
          : <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 text-[14px] font-semibold">{nom}</span><Chip>{e.origen}</Chip><Chip tone={e.estado === 'convertido' ? 'green' : e.estado === 'perdido' ? 'red' : 'amber'}>{e.estado}</Chip></div>}
        <p className="mt-0.5 text-[12px] text-ink2">{datos || 'sin rubro, tamaño ni rol'}</p>
      </li>;
    })}</ul>}
    <p className="mt-2 text-[11px] text-ink3">El nombre lo escribís vos, solo para reconocerlo: nunca se busca ni entra en la ficha.</p></Card>;
}

export function PersonaDetail({ p, onBack, onAdd, onReanalyze, onDel, onCopy, onSaved, copied }: { p: Listed; onBack: () => void; onAdd: () => void; onReanalyze: () => void; onDel: () => void; onCopy: () => void; onSaved: () => void; copied: boolean }) {
  const [vers, setVers] = useState<Ver[] | null>(null);
  const [openV, setOpenV] = useState<number | null>(null);
  const [tab, setTab] = useState<'resumen' | 'perfil' | 'reglas' | 'historial'>('resumen');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [motivo, setMotivo] = useState<string | null>(null); // typed by the owner; null = the automatic summary
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { let on = true; call<{ versions: Ver[] }>('GET', `/api/persona?id=${p.id}&versions=1`).then(r => { if (on) setVers(r.ok ? r.data.versions : []); }); return () => { on = false; }; }, [p.id, p.version]);
  const editing = draft !== null;
  const base = useMemo(() => toDraft(p), [p]);
  const cur: Draft = draft ?? base;
  const cambios = editing && hayCambios(base, cur);
  const auto = editing ? resumenEdicion(base, cur) || (cambios ? 'Ajuste del dueño' : '') : '';
  const h = editing ? evidenceFootprint(cur.perfil) : p.huella, g = cur.puertas;
  const nivel = editing ? personaLevel(cur.ejemplares) : p.nivel;
  const nucleo = nucleoDelPerfil(cur.perfil, g), eventos = eventosDelPerfil(cur.perfil), res = resumenDelPerfil(cur.perfil);
  const listo = nucleo.filter(n => n.ok).length;
  const pct = pctConf(h.dato, h.dueno, h.total);
  const stat = (label: string, big: ReactNode, sub: string) => <div className="rounded-2xl border border-line bg-surface p-4"><p className="text-[12px] font-bold uppercase tracking-wide text-ink3">{label}</p><p className="mt-1 text-[34px] font-bold leading-none">{big}</p><p className="mt-2 text-[12px] text-ink2">{sub}</p></div>;
  const chips = (xs: string[], tone: 'green' | 'red') => xs.length ? xs.map(x => <Chip key={x} tone={tone}>{x}</Chip>) : <span className="text-[13px] text-ink3">sin definir</span>;
  const gates = [g.empleados ? `${g.empleados.min} a ${g.empleados.max} empleados` : null, g.antiguedad_min != null ? `${g.antiguedad_min}+ años` : null, g.paises.length ? g.paises.join(', ') : null, g.etapas.length ? g.etapas.join(', ') : null, g.dueno_al_frente != null ? (g.dueno_al_frente ? 'dueño al frente' : 'sin dueño al frente') : null, g.it_max != null ? `IT hasta ${g.it_max}` : null].filter((x): x is string => !!x);
  // The title is always the perfil's name; the client company's name lives in the model clients list.
  const rubro = cur.perfil.empresa.rubro?.valor, pais = cur.perfil.empresa.pais?.valor, tam = cur.perfil.empresa.tamano?.valor;
  const sub = [rubro, pais, tam ? `${tam} personas` : null].filter(Boolean).join(' · ');
  const TABS: [typeof tab, string][] = [['resumen', 'Resumen'], ['perfil', 'Perfil'], ['reglas', 'Reglas'], ['historial', 'Historial']];
  const setPerfil = (perfil: Profile) => setDraft(d => (d ? { ...d, perfil } : d));
  const descartar = () => { if (cambios && !window.confirm('¿Descartar los cambios sin guardar?')) return; setDraft(null); setMotivo(null); setErr(null); };
  const volver = () => { if (cambios && !window.confirm('Tenés cambios sin guardar. ¿Salir igual?')) return; onBack(); };
  const guardar = async () => {
    if (!draft || !cambios) return;
    setBusy(true); setErr(null);
    const r = await guardarPersona(draft, (motivo ?? auto).trim() || auto || 'Ajuste del dueño', null, p.version);
    setBusy(false);
    if (r.ok) { setDraft(null); setMotivo(null); onSaved(); } else setErr(r.message);
  };
  const orden = vers ? [...vers].sort((a, b) => b.version - a.version) : null;
  return <div className="space-y-4">
    <button onClick={volver} className="min-h-11 text-[14px] font-semibold text-ink2">← Clientes modelo</button>
    <div className="rounded-2xl border border-line bg-surface px-5 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-80">
          <div className="flex flex-wrap gap-1.5"><Chip tone={nivel === 'patrón' ? 'green' : 'amber'}>{NIVEL(nivel)}</Chip><Chip>{p.codigo} · v{p.version}</Chip><Chip>{cur.ejemplares.length === 1 ? '1 cliente modelo' : `${cur.ejemplares.length} clientes modelo`}</Chip>{editing && <Chip tone="mint">editando</Chip>}</div>
          <h2 className="mt-2 text-[26px] font-bold leading-tight">{p.nombre}</h2>
          {sub && <p className="mt-1 text-[14px] text-ink2">{sub}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Btn v="primary" onClick={onCopy}><Copy size={14} /> {copied ? 'Copiada' : 'Copiar ficha de búsqueda'}</Btn>
          <Btn v="secondary" onClick={() => { setDraft(toDraft(p)); setMotivo(null); }} disabled={editing}>Editar</Btn>
          <Btn v="ghost" onClick={onAdd} disabled={editing}>Agregar cliente</Btn>
          <details className="relative"><summary className="flex h-11 cursor-pointer list-none items-center px-2 text-[14px] font-semibold text-ink2" aria-label="Más acciones">Más ▾</summary>
            <div className="absolute right-0 z-10 mt-1 w-52 rounded-xl border border-line bg-surface p-1 shadow-lg">
              <button onClick={onReanalyze} disabled={editing} className="block min-h-11 w-full rounded-lg px-3 text-left text-[14px] hover:bg-neutral disabled:opacity-40">Volver a analizar</button>
              <button onClick={onDel} aria-label={`Borrar ${p.codigo}`} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-[14px] text-err hover:bg-neutral"><Trash2 size={14} aria-hidden /> Borrar perfil</button>
            </div></details>
        </div>
      </div>
      <div role="tablist" className="-mx-1 mt-3 flex flex-wrap border-t border-line">{TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 border-b-[3px] px-3 text-[14px] font-semibold ${tab === k ? 'border-ok text-ok' : 'border-transparent text-ink2'}`}>{label}</button>)}</div>
    </div>
    {editing && <p className="rounded-xl bg-neutral p-3 text-[13px] text-ink2">Estás editando sin volver a analizar. Confirmá o editá afirmaciones en «Perfil», cambiá «Reglas» y el estado de cada cliente en «Resumen». Lo que escribís o confirmás vos queda como «Lo sabés vos».</p>}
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
      {stat('Clientes modelo', cur.ejemplares.length, nivel === 'patrón' ? 'ya es un patrón' : 'es patrón con 3 clientes parecidos')}
      {stat('Listo para buscar', <>{listo} <span className="text-[16px] font-semibold text-ink2">de 7</span></>, 'datos mínimos para buscar parecidas')}
    </div>
    <ClientesCard c={cur} nivel={nivel} onChange={editing ? es => setDraft(d => (d ? { ...d, ejemplares: es } : d)) : undefined} />
    <Card><div className="flex items-baseline justify-between"><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Listo para buscar</h4><span className="text-[13px] font-semibold text-ink2">{listo} de 7</span></div>
      <p className="mt-1 text-[12px] text-ink2">Lo mínimo para buscar empresas parecidas. Lo que falta se completa con las reglas o la ficha.</p>
      <ul className="mt-3 divide-y divide-line">{nucleo.map(n => <li key={n.key} className="flex items-center gap-2 py-1.5 text-[14px]"><span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${n.ok ? 'bg-ok' : 'bg-neutral'}`} /><span className="flex-1">{NUCLEO_LABEL[n.key]}</span><span className={`max-w-[55%] truncate text-[13px] ${n.ok ? 'text-ink' : 'text-ink3'}`}>{n.ok ? n.detalle : 'falta'}</span></li>)}</ul></Card>
    </>}
    {tab === 'perfil' && <div className="space-y-3">
      <Card><ProfileView p={cur.perfil} editable={editing} onChange={setPerfil} /></Card>
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Eventos fechados</h4>
        <p className="mt-1 text-[12px] text-ink2">Avisos de empleo (vigentes 90 días), eventos y señales (12 meses). Sin fecha, no cuenta como reciente.</p>
        {eventos.length === 0 ? <p className="mt-3 text-[13px] text-ink3">Ninguno todavía. Se completan al leer el sitio y al agregar «Eventos fechados» o «Señales públicas» en la ficha.</p> : <ul className="mt-3 divide-y divide-line">{eventos.slice(0, 8).map((e, i) => <li key={i} className="flex items-start gap-2 py-1.5 text-[13px]"><Chip tone={e.vigente ? 'green' : undefined}>{e.fecha ? e.fecha.slice(0, e.precision === 'año' ? 4 : 7) : 'sin fecha'}</Chip><span className="min-w-0 flex-1">{e.texto}</span><span className="shrink-0 text-ink3">{e.tipo === 'empleo' ? 'empleo' : e.tipo === 'senal' ? 'señal' : 'evento'}</span></li>)}</ul>}</Card>
    </div>}
    {tab === 'reglas' && <div className="space-y-3">
      {editing
        ? <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Reglas</h4><p className="mb-2 mt-1 text-[12px] text-ink2">Las aplica el código al etiquetar un lead. Si falta un dato o encajan dos perfiles, queda «dudoso» y decidís vos.</p><PuertasEditor v={cur.puertas} onChange={puertas => setDraft(d => (d ? { ...d, puertas } : d))} /></Card>
        : <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Reglas</h4>
          <p className="mt-3 text-[12px] font-semibold text-ink3">Rubros incluidos</p><div className="mt-1 flex flex-wrap gap-1.5">{chips(g.rubros_incluidos, 'green')}</div>
          <p className="mt-3 text-[12px] font-semibold text-ink3">Rubros excluidos</p><div className="mt-1 flex flex-wrap gap-1.5">{chips(g.rubros_excluidos, 'red')}</div>
          <p className="mt-3 text-[12px] font-semibold text-ink3">Otras reglas</p><div className="mt-1 flex flex-wrap gap-1.5">{gates.length ? gates.map(x => <Chip key={x}>{x}</Chip>) : <span className="text-[13px] text-ink3">sin definir</span>}</div></Card>}
      <Card><h4 className="text-[13px] font-bold">Ficha de búsqueda</h4><p className="mt-0.5 text-[12px] text-ink2">RepMe todavía no busca con esta ficha: copiala y usala en tu buscador.{editing && ' La ficha se actualiza cuando guardás los cambios.'}</p><pre className="mt-2 whitespace-pre-wrap font-sans text-[13px]">{p.spec_text}</pre></Card>
    </div>}
    {tab === 'historial' && <div className="grid gap-3 md:grid-cols-2">
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">Evolución por versión</h4>
        <p className="mt-1 text-[12px] text-ink2">Tocá una versión para leer su perfil. Las reglas no se versionan: no figuran acá.</p>
        {orden === null ? <Spinner /> : orden.length === 0 ? <p className="mt-3 text-[13px] text-ink3">Sin historial.</p> : <ul className="mt-3 space-y-3">{orden.map((v, i) => <VersionRow key={v.version} v={v} prev={orden[i + 1] ?? null} open={openV === v.version} onToggle={() => setOpenV(openV === v.version ? null : v.version)} />)}</ul>}</Card>
    </div>}
    {editing && <div className="sticky bottom-0 z-10 rounded-2xl border border-line bg-surface p-3 shadow-lg">
      {err && <p role="alert" className="mb-2 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-60 flex-1"><Field label="Motivo" hint={cambios ? 'Opcional: se completa solo con lo que hiciste.' : 'Todavía no cambiaste nada.'}><input className={inp} value={motivo ?? auto} onChange={e => setMotivo(e.target.value)} disabled={!cambios} /></Field></div>
        <Btn v="ghost" onClick={descartar} disabled={busy}>Descartar</Btn>
        <Btn v="primary" onClick={guardar} disabled={busy || !cambios}>{busy ? <Spinner /> : null} Guardar cambios</Btn>
      </div>
    </div>}
  </div>;
}
