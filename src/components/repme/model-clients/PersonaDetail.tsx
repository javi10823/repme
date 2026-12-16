'use client';
/** Detail subpage of one perfil: summary numbers and the layers below (design: Claude Design mockup 2026-12-15). Also edits in place (no re-analysis). */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { useI18n, useT } from '@/i18n';
import { Btn, Card, Chip, Spinner } from '../ui';
import { eventosDelPerfil, fecharEvento, nucleoDelPerfil, nucleoLabel, resumenDelPerfil } from '@/lib/persona/nucleo';
import { searchSpecText } from '@/lib/persona/to-search';
import { ESTADOS_EJEMPLAR, ORIGENES, type Ejemplar, type Persona, type Profile } from '@/lib/persona/schema';
import { evidenceFootprint, personaLevel } from '@/lib/persona/validate-claims';
import { errorDePuertas, explicarNivel, hayCambios, nombreDeCliente, perfilDeVersion, resumenEdicion, snapshotDeReport, textoCambios } from '@/lib/persona/clientes';
import { call, Field, guardarPersona, inp, Listed, NIVEL, pctConf, Select, tk, valorEjemplar } from './shared';
import { ProfileView } from './ProfileView';
import { PuertasEditor, ReglasView } from './PuertasEditor';

/** A saved version with its profile and model clients (the rules and the name are in report.snapshot from 15/12/2026 on). */
type Ver = { version: number; change_reason: string; report: { dato?: number; dueno?: number; inferencia?: number; snapshot?: unknown } | null; created_at: string; profile: unknown; ejemplares: Ejemplar[] };
type Draft = Pick<Persona, 'codigo' | 'nombre' | 'puertas' | 'perfil' | 'ejemplares'>;
const toDraft = (p: Listed): Draft => structuredClone({ codigo: p.codigo, nombre: p.nombre, puertas: p.puertas, perfil: p.perfil, ejemplares: p.ejemplares });

function VersionRow({ v, prev, open, onToggle }: { v: Ver; prev: Ver | null; open: boolean; onToggle: () => void }) {
  const { t, locale } = useI18n(); const lang = locale === 'en' ? 'en' : 'es';
  const perfil = perfilDeVersion(v.profile); const pPrev = prev ? perfilDeVersion(prev.profile) : null;
  const h = perfil ? evidenceFootprint(perfil) : null;
  const pc = h ? pctConf(h.dato, h.dueno, h.total) : 0;
  const hPrev = pPrev ? evidenceFootprint(pPrev) : null;
  const pcPrev = hPrev ? pctConf(hPrev.dato, hPrev.dueno, hPrev.total) : null;
  const nuevasSup = h && hPrev ? h.inferencia - hPrev.inferencia : 0;
  const baja = h && pcPrev != null && pc < pcPrev && nuevasSup > 0 ? t('persona.d.ver.dropped', { prev: pcPrev, n: nuevasSup }) : null;
  const cambio0 = !perfil ? t('persona.d.ver.noReadable') : prev && !pPrev ? t('persona.d.ver.noPrev') : textoCambios(prev && pPrev ? { perfil: pPrev, ejemplares: prev.ejemplares, snapshot: snapshotDeReport(prev.report) } : null, { perfil, ejemplares: v.ejemplares, snapshot: snapshotDeReport(v.report) }, lang);
  const cambio = baja ? `${cambio0} · ${baja}` : cambio0;
  return <li>
    <button onClick={onToggle} aria-expanded={open} aria-label={t('persona.d.ver.aria', { v: v.version })} className="block w-full text-left">
      <div className="flex justify-between gap-2 text-[13px]"><span className="min-w-0 truncate"><b>v{v.version}</b> · {v.change_reason}</span><span className="shrink-0 text-ink2">{h ? t('persona.d.ver.pct', { pct: pc }) : t('persona.d.ver.noData')}</span></div>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-neutral"><span className="block h-full rounded-full bg-ok" style={{ width: `${pc}%` }} /></div>
      <p className="mt-1 text-[12px] text-ink2">{cambio}</p>
    </button>
    {open && perfil && <div className="mt-2 rounded-xl border border-line p-3"><p className="text-[12px] text-ink2">{t('persona.d.ver.readOnly', { v: v.version, clients: t('persona.clients', { count: v.ejemplares.length }) })}</p><ProfileView p={perfil} /></div>}
  </li>;
}

/** The model clients of a perfil: name, industry, size, role, how it arrived and its state; editable in edit mode. */
function ClientesCard({ c, nivel, onChange }: { c: Pick<Persona, 'perfil' | 'ejemplares'>; nivel: string; onChange?: (es: Ejemplar[]) => void }) {
  const { t, locale } = useI18n();
  const set = (i: number, k: Partial<Ejemplar>) => onChange?.(c.ejemplares.map((e, j) => (j === i ? { ...e, ...k } : e)));
  return <Card><div className="flex items-baseline justify-between"><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">{t('persona.title')}</h4><span className="text-[13px] font-semibold text-ink2">{c.ejemplares.length}</span></div>
    <p className="mt-1 text-[12px] text-ink2">{explicarNivel(nivel, c.ejemplares, locale === 'en' ? 'en' : 'es')}</p>
    {c.ejemplares.length === 0 ? <p className="mt-3 text-[13px] text-ink3">{t('persona.d.clients.empty')}</p> : <ul className="mt-3 divide-y divide-line">{c.ejemplares.map((e, i) => {
      const nom = nombreDeCliente(c, i);
      const datos = [e.rubro, e.tamano ? t('persona.d.clients.size', { min: e.tamano[0], max: e.tamano[1] }) : null, e.rol].filter(Boolean).join(' · ');
      return <li key={i} className="py-2">
        {onChange
          ? <div className="grid gap-2 sm:grid-cols-3">
              <Field label={t('persona.d.clients.name')}><input className={inp} value={e.nombre ?? ''} maxLength={120} placeholder={nom} aria-label={t('persona.d.clients.name.aria', { n: i + 1 })} onChange={ev => set(i, { nombre: ev.target.value || null })} /></Field>
              <Field label={t('persona.d.clients.origin')}><Select value={e.origen} aria-label={t('persona.d.clients.origin.aria', { nom })} onChange={ev => set(i, { origen: ev.target.value as Ejemplar['origen'] })}>{ORIGENES.map(o => <option key={o} value={o}>{valorEjemplar(t, 'origen', o)}</option>)}</Select></Field>
              <Field label={t('persona.d.clients.state')}><Select value={e.estado} aria-label={t('persona.d.clients.state.aria', { nom })} onChange={ev => set(i, { estado: ev.target.value as Ejemplar['estado'] })}>{ESTADOS_EJEMPLAR.map(o => <option key={o} value={o}>{valorEjemplar(t, 'estado', o)}</option>)}</Select></Field>
            </div>
          : <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 text-[14px] font-semibold">{nom}</span><Chip>{valorEjemplar(t, 'origen', e.origen)}</Chip><Chip tone={e.estado === 'convertido' ? 'green' : e.estado === 'perdido' ? 'red' : 'amber'}>{valorEjemplar(t, 'estado', e.estado)}</Chip></div>}
        <p className="mt-0.5 text-[12px] text-ink2">{datos || t('persona.d.clients.noData')}</p>
      </li>;
    })}</ul>}
    <p className="mt-2 text-[11px] text-ink3">{t('persona.d.clients.note')}</p></Card>;
}

export function PersonaDetail({ p, onBack, onAdd, onReanalyze, onDel, onCopy, onSaved, copied }: { p: Listed; onBack: () => void; onAdd: () => void; onReanalyze: () => void; onDel: () => void; onCopy: () => void; onSaved: () => void | Promise<void>; copied: boolean }) {
  const { t, locale } = useI18n(); const lang = locale === 'en' ? 'en' : 'es';
  const [vers, setVers] = useState<Ver[] | null>(null);
  const [openV, setOpenV] = useState<number | null>(null);
  const [tab, setTab] = useState<'resumen' | 'perfil' | 'reglas' | 'historial'>('resumen');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [motivo, setMotivo] = useState<string | null>(null); // typed by the owner; null = the automatic summary
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [conflicto, setConflicto] = useState(false);
  useEffect(() => { let on = true; call<{ versions: Ver[] }>(t, 'GET', `/api/persona?id=${p.id}&versions=1`).then(r => { if (on) setVers(r.ok ? r.data.versions : []); }); return () => { on = false; }; }, [p.id, p.version, t]);
  const editing = draft !== null;
  const base = useMemo(() => toDraft(p), [p]);
  const cur: Draft = draft ?? base;
  const cambios = editing && hayCambios(base, cur);
  const auto = editing ? resumenEdicion(base, cur, lang) || (cambios ? t('persona.d.ownerAdjust') : '') : '';
  const h = editing ? evidenceFootprint(cur.perfil) : p.huella, g = cur.puertas;
  const nivel = editing ? personaLevel(cur.ejemplares) : p.nivel;
  const nucleo = nucleoDelPerfil(cur.perfil, g, new Date(), lang), eventos = eventosDelPerfil(cur.perfil), res = resumenDelPerfil(cur.perfil, lang);
  const listo = nucleo.filter(n => n.ok).length;
  const pct = pctConf(h.dato, h.dueno, h.total);
  const stat = (label: string, big: ReactNode, sub: string) => <div className="rounded-2xl border border-line bg-surface p-4"><p className="text-[12px] font-bold uppercase tracking-wide text-ink3">{label}</p><p className="mt-1 text-[34px] font-bold leading-none">{big}</p><p className="mt-2 text-[12px] text-ink2">{sub}</p></div>;
  const errorReglas = editing ? errorDePuertas(cur.puertas, lang) : null;
  // The title is always the perfil's name; the client company's name lives in the model clients list.
  const e0 = cur.perfil.empresa; const conf = (c: typeof e0.rubro) => (c && c.tipo !== 'inferencia' ? c.valor : undefined);   // an inference is not shown as a fact in the header
  const rubro = conf(e0.rubro), pais = conf(e0.pais), tam = conf(e0.tamano);
  const hayDudas = [e0.rubro, e0.pais, e0.tamano].some(c => c && c.tipo === 'inferencia');
  const sub = [rubro, pais, tam ? t('persona.d.sizePeople', { n: tam }) : null].filter(Boolean).join(' · ') + (hayDudas ? `${rubro || pais || tam ? ' · ' : ''}${t('persona.d.subGuess')}` : '');
  const esEmpresa = p.ejemplares.some((_, i) => nombreDeCliente(p, i).trim().toLowerCase() === p.nombre.trim().toLowerCase());
  const TABS: typeof tab[] = ['resumen', 'perfil', 'reglas', 'historial'];
  const setPerfil = (perfil: Profile) => setDraft(d => (d ? { ...d, perfil } : d));
  const descartar = () => { if (cambios && !window.confirm(t('persona.d.discard.confirm'))) return; setDraft(null); setMotivo(null); setErr(null); };
  const volver = () => { if (cambios && !window.confirm(t('persona.d.leave.confirm'))) return; onBack(); };
  const guardar = async () => {
    if (!draft || !cambios || errorReglas || !draft.nombre.trim()) return;
    setBusy(true); setErr(null); setConflicto(false);
    const r = await guardarPersona(t, draft, (motivo ?? auto).trim() || auto || t('persona.d.ownerAdjust'), null, p.version);
    if (r.ok) await onSaved(); // wait for the refreshed list so the screen never shows the previous version
    setBusy(false);
    if (r.ok) { setDraft(null); setMotivo(null); } else { setErr(r.message); setConflicto(r.message === t('errors.PERSONA_CONFLICT')); }
  };
  const orden = vers ? [...vers].sort((a, b) => b.version - a.version) : null;
  return <div className="space-y-4">
    <button onClick={volver} className="min-h-11 text-[14px] font-semibold text-ink2">{t('persona.d.back')}</button>
    <div className="rounded-2xl border border-line bg-surface px-5 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-80">
          <div className="flex flex-wrap gap-1.5"><Chip tone={nivel === 'patrón' ? 'green' : 'amber'}>{NIVEL(t, nivel)}</Chip><Chip>{p.codigo} · v{p.version}</Chip><Chip>{t('persona.clients', { count: cur.ejemplares.length })}</Chip>{editing && <Chip tone="mint">{t('persona.d.editingChip')}</Chip>}</div>
          {editing
            ? <div className="mt-2 max-w-md"><Field label={t('persona.d.nameLabel')} hint={t('persona.d.nameHint')}><input className={inp} value={cur.nombre} maxLength={120} onChange={e => setDraft(d => (d ? { ...d, nombre: e.target.value } : d))} /></Field></div>
            : <h2 className="mt-2 text-[26px] font-bold leading-tight">{p.nombre}</h2>}
          {!editing && esEmpresa && <p className="mt-1 text-[12px] text-ink3">{t('persona.d.nameIsCompany')}</p>}
          {sub && <p className="mt-1 text-[14px] text-ink2">{sub}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Btn v="primary" onClick={onCopy}><Copy size={14} /> {copied ? t('persona.d.copied') : t('persona.d.copy')}</Btn>
          <Btn v="secondary" onClick={() => { setDraft(toDraft(p)); setMotivo(null); }} disabled={editing}>{t('persona.d.edit')}</Btn>
          <Btn v="ghost" onClick={onAdd} disabled={editing}>{t('persona.d.addClient')}</Btn>
          <details className="relative"><summary className="flex h-11 cursor-pointer list-none items-center px-2 text-[14px] font-semibold text-ink2" aria-label={t('persona.d.more.aria')}>{t('persona.d.more')}</summary>
            <div className="absolute right-0 z-10 mt-1 w-52 rounded-xl border border-line bg-surface p-1 shadow-lg">
              <button onClick={onReanalyze} disabled={editing} className="block min-h-11 w-full rounded-lg px-3 text-left text-[14px] hover:bg-neutral disabled:opacity-40">{t('persona.d.reanalyze')}</button>
              <button onClick={onDel} aria-label={t('persona.delete.aria', { codigo: p.codigo })} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-[14px] text-err hover:bg-neutral"><Trash2 size={14} aria-hidden /> {t('persona.d.deleteProfile')}</button>
            </div></details>
        </div>
      </div>
      <div role="tablist" className="-mx-1 mt-3 flex flex-wrap border-t border-line">{TABS.map(k => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 border-b-[3px] px-3 text-[14px] font-semibold ${tab === k ? 'border-ok text-ok' : 'border-transparent text-ink2'}`}>{t(`persona.d.tab.${k}` as const)}</button>)}</div>
    </div>
    {editing && <p className="rounded-xl bg-neutral p-3 text-[13px] text-ink2">{t('persona.d.editBanner')}</p>}
    {tab === 'resumen' && <>
    <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">{t('persona.d.about')}</h4>
      <div className="mt-2 grid gap-4 md:grid-cols-2">
        <div><p className="text-[12px] font-semibold text-ink3">{t('persona.d.company')}</p><p className="mt-1 text-[15px]">{res.empresa ?? t('persona.d.noCompany')}</p></div>
        <div><p className="text-[12px] font-semibold text-ink3">{t('persona.d.decider')}</p><p className="mt-1 text-[15px]">{res.decisor ?? t('persona.d.noDecider')}</p></div>
      </div>
      <p className="mt-3 text-[12px] text-ink3">{t('persona.d.onlyConfirmed')}</p></Card>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {stat(t('persona.d.stat.confirmed'), <span className="text-ok">{pct} %</span>, t('persona.d.stat.confirmedSub', { dato: h.dato, pct: h.pct_dato, dueno: h.dueno }))}
      {stat(t('persona.d.stat.pending'), h.inferencia, h.inferencia ? t('persona.d.stat.assumptions') : t('persona.d.stat.nothingPending'))}
      {stat(t('persona.title'), cur.ejemplares.length, nivel === 'patrón' ? t('persona.d.stat.isPattern') : t('persona.d.stat.patternWith3'))}
      {stat(t('persona.d.ready.title'), <>{listo} <span className="text-[16px] font-semibold text-ink2">{t('persona.of7.suffix')}</span></>, t('persona.d.stat.readySub'))}
    </div>
    <ClientesCard c={cur} nivel={nivel} onChange={editing ? es => setDraft(d => (d ? { ...d, ejemplares: es } : d)) : undefined} />
    <Card><div className="flex items-baseline justify-between"><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">{t('persona.d.ready.title')}</h4><span className="text-[13px] font-semibold text-ink2">{t('persona.of7', { n: listo })}</span></div>
      <p className="mt-1 text-[12px] text-ink2">{t('persona.d.ready.help')}</p>
      <ul className="mt-3 divide-y divide-line">{nucleo.map(n => <li key={n.key} className="flex items-center gap-2 py-1.5 text-[14px]"><span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${n.ok ? 'bg-ok' : 'bg-neutral'}`} /><span className="flex-1">{nucleoLabel(n.key, lang)}</span><span className={`max-w-[55%] truncate text-[13px] ${n.ok ? 'text-ink' : 'text-ink3'}`}>{n.ok ? n.detalle : t('persona.d.ready.missing')}</span></li>)}</ul></Card>
    </>}
    {tab === 'perfil' && <div className="space-y-3">
      <Card><ProfileView p={cur.perfil} editable={editing} onChange={setPerfil} /></Card>
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">{t('persona.d.events.title')}</h4>
        <p className="mt-1 text-[12px] text-ink2">{t('persona.d.events.help')}</p>
        {eventos.length === 0 ? <p className="mt-3 text-[13px] text-ink3">{t('persona.d.events.none')}</p> : <ul className="mt-3 divide-y divide-line">{eventos.slice(0, 8).map(e => <li key={`${e.tipo}:${e.texto}`} className="flex items-start gap-2 py-1.5 text-[13px]">{e.fecha || !editing ? <Chip tone={e.vigente ? 'green' : undefined}>{e.fecha ? e.fecha.slice(0, e.precision === 'año' ? 4 : 7) : t('persona.d.events.noDate')}</Chip> : <input type="month" value="" aria-label={t('persona.d.events.setDate.aria', { texto: e.texto })} title={t('persona.d.events.setDate')} className="h-11 w-40 shrink-0 rounded-xl border border-line bg-surface px-2 text-[13px]" onChange={ev => setPerfil(fecharEvento(cur.perfil, e.tipo, e.texto, ev.target.value))} />}<span className="min-w-0 flex-1">{e.texto}</span><span className="shrink-0 text-ink3">{e.tipo === 'empleo' ? t('persona.d.events.job') : e.tipo === 'senal' ? t('persona.d.events.signal') : t('persona.d.events.event')}</span></li>)}</ul>}</Card>
    </div>}
    {tab === 'reglas' && <div className="space-y-3">
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">{t('persona.rules.title')}</h4>
        {editing
          ? <><p className="mb-2 mt-1 text-[12px] text-ink2">{t('persona.d.rules.editHelp')}</p><PuertasEditor v={cur.puertas} onChange={puertas => setDraft(d => (d ? { ...d, puertas } : d))} /></>
          : <ReglasView g={g} />}</Card>
      <Card><h4 className="text-[13px] font-bold">{t('persona.d.spec.title')}</h4><p className="mt-0.5 text-[12px] text-ink2">{t('persona.d.spec.help')}{editing && t('persona.d.spec.helpEditing')}</p><pre className="mt-2 whitespace-pre-wrap font-sans text-[13px]">{searchSpecText(p.spec, lang)}</pre></Card>
    </div>}
    {tab === 'historial' && <div className="grid gap-3 md:grid-cols-2">
      <Card><h4 className="text-[12px] font-bold uppercase tracking-wide text-ink3">{t('persona.d.hist.title')}</h4>
        <p className="mt-1 text-[12px] text-ink2">{t('persona.d.hist.help')}{orden?.some(v => !snapshotDeReport(v.report)) && t('persona.d.hist.rulesSince')}</p>
        {orden === null ? <Spinner /> : orden.length === 0 ? <p className="mt-3 text-[13px] text-ink3">{t('persona.d.hist.none')}</p> : <ul className="mt-3 space-y-3">{orden.map((v, i) => <VersionRow key={v.version} v={v} prev={orden[i + 1] ?? null} open={openV === v.version} onToggle={() => setOpenV(openV === v.version ? null : v.version)} />)}</ul>}</Card>
    </div>}
    {editing && <div className="sticky bottom-0 z-10 rounded-2xl border border-line bg-surface p-3 shadow-lg">
      {(err || errorReglas) && <div role="alert" className="mb-2 rounded-xl bg-errbg p-3 text-[14px] text-err">{err ?? t('persona.d.rulesError', { error: errorReglas ?? '' })}{conflicto && <div className="mt-2"><Btn v="ghost" onClick={() => { setDraft(null); setMotivo(null); setErr(null); setConflicto(false); onSaved(); }}>{t('persona.form.conflict.reload')}</Btn></div>}</div>}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-60 flex-1"><Field label={t('persona.d.reason.label')} hint={cambios ? t('persona.d.reason.hintChanged') : t('persona.d.reason.hintNone')}><input className={inp} value={motivo ?? auto} onChange={e => setMotivo(e.target.value)} disabled={!cambios} /></Field></div>
        <Btn v="ghost" onClick={descartar} disabled={busy}>{t('persona.d.discard')}</Btn>
        <Btn v="primary" onClick={guardar} disabled={busy || conflicto || !cambios || !!errorReglas || !cur.nombre.trim()}>{busy ? <Spinner /> : null} {t('persona.d.save')}</Btn>
      </div>
    </div>}
  </div>;
}
