'use client';
/** Form to create a perfil from a model client, or to start from an existing one (new version). */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Sparkles } from 'lucide-react';
import type { Ejemplar, Profile, Puertas } from '@/lib/persona/schema';
import { ESTADOS_EJEMPLAR, ETAPAS, ORIGENES } from '@/lib/persona/schema';
import { useI18n } from '@/i18n';
import { Btn, Card, Spinner } from '../ui';
import { cleanPasted } from '@/lib/persona/clean-paste';
import { mergeProfiles } from '@/lib/persona/merge';
import { evidenceFootprint } from '@/lib/persona/validate-claims';
import { Analysis, call, CODIGO_OK, codigoDesdeNombre, COUNTRY, csv, EMPTY_PUERTAS, Field, guardarPersona, inp, Listed, Select, tk, valorEjemplar } from './shared';
import { errorDePuertas } from '@/lib/persona/clientes';
import { armarOwner, contador, MAX_ANTES, PASOS, pideNombreYCodigo, puedeAnalizar, puedeSeguirSinAnalizar, type Paso } from '@/lib/persona/alta';
import { MAX_NOTES } from '@/lib/persona/extract';
import { ResultadoAnalisis } from './ResultadoAnalisis';
import { ProfileView } from './ProfileView';
import { PuertasEditor } from './PuertasEditor';

/** Gates suggested from the profile, only where the owner left them empty: country, stage and size come straight from the claims. */
function suggestGates(p: Profile, g: Puertas): Puertas {
  const out = { ...g };
  const conf = (c: { valor: string; tipo: string } | null | undefined) => (c && c.tipo !== 'inferencia' ? c.valor : '');   // a guess does not set a rule
  const pais = conf(p.empresa.pais).toLowerCase();
  if (!out.paises.length) { const cc = Object.entries(COUNTRY).filter(([k]) => pais.includes(k)).map(([, v]) => v); if (cc.length) out.paises = [...new Set(cc)]; }
  const et = conf(p.empresa.etapa); if (!out.etapas.length && et && (ETAPAS as readonly string[]).includes(et)) out.etapas = [et as Puertas['etapas'][number]];
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(conf(p.empresa.tamano)); if (!out.empleados && m) out.empleados = { min: Number(m[1]), max: Number(m[2]) };
  return out;
}

/** nuevo: perfil desde cero · agregar: suma un cliente modelo a un perfil · reanalizar: relee el sitio del mismo cliente (no suma cliente). */
export type FormModo = 'nuevo' | 'agregar' | 'reanalizar';

/** One guided question: its own box, a hint, and the «N / 1.500» counter once it passes 1.200 characters. */
function Pregunta({ label, hint, value, max, onChange }: { label: string; hint?: string; value: string; max: number; onChange: (v: string) => void }) {
  const n = contador(value.length, max);
  return <div className="mt-3"><Field label={label} hint={hint}><textarea className={`${inp} min-h-20 py-2`} value={value} maxLength={max} onChange={e => onChange(e.target.value)} /></Field>{n && <p className="mt-0.5 text-right text-[12px] text-ink2" aria-live="polite">{n}</p>}</div>;
}

/** «1 El cliente · 2 Revisá · 3 Reglas y guardar», the current one highlighted. */
function Pasos({ paso }: { paso: Paso }) {
  const { t } = useI18n();
  return <ol aria-label={t('persona.form.steps.aria')} className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
    {PASOS.map(p => <li key={p.n} aria-current={p.n === paso ? 'step' : undefined} className={p.n === paso ? 'font-bold text-primary' : 'text-ink2'}><span className={`mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-[12px] ${p.n === paso ? 'bg-primary text-onprimary' : 'bg-neutral text-ink3'}`}>{p.n}</span>{tk(t, `persona.form.paso.${p.n}`)}</li>)}
  </ol>;
}

export function NewFromClient({ modo, base, existentes, onSaved, onCancel }: { modo: FormModo; base: Listed | null; existentes: string[]; onSaved: (id?: string) => void; onCancel: () => void }) {
  const { t, locale } = useI18n();
  const num = (n: number) => n.toLocaleString(locale === 'en' ? 'en-US' : 'es-AR');
  const MOTIVO_AUTO: Record<FormModo, string> = { nuevo: t('persona.form.reason.nuevo'), agregar: t('persona.form.reason.agregar'), reanalizar: t('persona.form.reason.reanalizar') };
  // All the state lives here, in the parent of the three steps, so going back and forth loses nothing.
  const [paso, setPaso] = useState<Paso>(1);
  const [codigo, setCodigo] = useState(base?.codigo ?? 'P-');
  const [codigoTocado, setCodigoTocado] = useState(false);
  const [nombre, setNombre] = useState(base?.nombre ?? '');
  const [sitio, setSitio] = useState(''); const [texto, setTexto] = useState('');
  const [antes, setAntes] = useState(''); const [porQue, setPorQue] = useState(''); const [obj, setObj] = useState('');
  const [nombres, setNombres] = useState(''); const [empresa, setEmpresa] = useState(modo === 'reanalizar' && base ? (base.ejemplares[0]?.nombre ?? base.perfil.empresa.nombre?.valor ?? '') : '');
  const [origen, setOrigen] = useState<Ejemplar['origen']>('frío'); const [estado, setEstado] = useState<Ejemplar['estado']>('en negociación');
  const [consent, setConsent] = useState(false);
  const [puertas, setPuertas] = useState<Puertas>(base?.puertas ?? EMPTY_PUERTAS);
  const [preview, setPreview] = useState<{ pegado: string; notas: string } | null>(null);
  const [an, setAn] = useState<Analysis | null>(null); const [perfil, setPerfil] = useState<Profile | null>(base?.perfil ?? null);
  const [reason, setReason] = useState(MOTIVO_AUTO[modo]);
  const sumaCliente = modo !== 'reanalizar'; // re-reading the same client's site must not count it twice
  const [busy, setBusy] = useState<'' | 'analyze' | 'save'>(''); const [err, setErr] = useState<string | null>(null); const [conflicto, setConflicto] = useState(false);
  const [prevOpen, setPrevOpen] = useState(false); const [prevBusy, setPrevBusy] = useState(false); const prevAsked = useRef(false);
  // The label that goes to the model: the name, else the code when it is valid, else a neutral «Perfil nuevo» (never the bare «P-»).
  const owner = armarOwner({ nombre: nombre || (CODIGO_OK.test(codigo) ? codigo : 'Perfil nuevo'), sitio, texto, antes, porQue, obj, nombres: csv(nombres), empresa });

  const ownerRef = useRef(owner); ownerRef.current = owner;
  // The preview is free and local: only while the panel is open, re-asked 600 ms after the owner stops changing what goes out.
  useEffect(() => {
    if (!prevOpen || paso !== 1) { prevAsked.current = false; return; }
    let on = true;
    const timer = setTimeout(async () => {
      prevAsked.current = true; setPrevBusy(true);
      const r = await call<{ pegado: string; notas: string }>(t, 'POST', '/api/persona', { action: 'preview', ...ownerRef.current });
      if (!on) return; setPrevBusy(false); if (r.ok) { setPreview(r.data); setErr(null); } else setErr(r.message);
    }, prevAsked.current ? 600 : 0);
    return () => { on = false; clearTimeout(timer); };
  }, [prevOpen, paso, texto, antes, porQue, obj, nombres, empresa, nombre]);
  const urls = Object.fromEntries((an?.fuentes ?? []).filter(f => f.url).map(f => [f.id, f.url as string]));
  const nuevoPerfil = pideNombreYCodigo(base);
  const dup = !base && existentes.includes(codigo); const codigoMal = !CODIGO_OK.test(codigo);
  const msgCodigo = dup ? t('persona.form.code.dup') : codigoMal && (!!perfil || codigo !== 'P-') ? t('persona.form.code.bad') : null;
  const ir = (p: Paso) => { setErr(null); setPaso(p); };
  // A new analysis, also when started from step 1 after going back, lands on step 2.
  const analyze = async () => { setBusy('analyze'); setErr(null); const r = await call<Analysis>(t, 'POST', '/api/persona', { action: 'analyze', consentimiento: true, ...owner }); setBusy(''); if (r.ok) { const prev = perfil ?? base?.perfil ?? null; const merged = prev ? mergeProfiles(prev, r.data.perfil) : r.data.perfil; setAn(r.data); setPerfil(merged); setPuertas(p => suggestGates(merged, p)); setPaso(2); } else setErr(r.message); };
  const save = async () => {
    if (!perfil) return;
    setBusy('save'); setErr(null);
    // The company name is the client's own label (A06): written by the owner, display only, never searched.
    const firm = (c: { valor: string; tipo: string } | null | undefined) => (c && c.tipo !== 'inferencia' ? c.valor : null);   // a guess never becomes part of a «patrón»
    const etapaV = firm(perfil.empresa.etapa), tamV = firm(perfil.empresa.tamano);
    const nuevo: Ejemplar | null = sumaCliente ? { nombre: empresa.trim().slice(0, 120) || null, rubro: firm(perfil.empresa.rubro)?.slice(0, 120) ?? null, etapa: (ETAPAS as readonly string[]).includes(etapaV ?? '') ? etapaV as Ejemplar['etapa'] : null, tamano: /^\d+-\d+$/.test(tamV ?? '') ? tamV!.split('-').map(Number) as [number, number] : null, rol: firm(perfil.decisor.abre)?.slice(0, 120) ?? null, pais: puertas.paises[0] ?? null, origen, estado } : null;
    const persona = { codigo, nombre: nombre || codigo, puertas, perfil, ejemplares: [...(base?.ejemplares ?? []), ...(nuevo ? [nuevo] : [])] };
    const r = await guardarPersona(t, persona, reason.trim() || MOTIVO_AUTO[modo], an?.report ?? null, base?.version ?? 0);
    setBusy(''); if (r.ok) onSaved(r.data.id); else { setErr(r.message); setConflicto(r.message === t('errors.PERSONA_CONFLICT')); }
  };
  const error = err && <div role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}{conflicto && <div className="mt-2"><Btn v="ghost" onClick={() => onSaved()}>{t('persona.form.conflict.reload')}</Btn></div>}</div>;

  return <Card>
    <div className="flex items-center justify-between gap-2"><h3 className="text-[18px] font-bold">{modo === 'agregar' && base ? t('persona.form.title.agregar', { codigo: base.codigo }) : modo === 'reanalizar' && base ? t('persona.form.title.reanalizar', { codigo: base.codigo }) : t('persona.form.title.nuevo')}</h3><Btn v="ghost" onClick={onCancel}>{t('persona.form.cancel')}</Btn></div>
    <Pasos paso={paso} />

    {paso === 1 && <section aria-label={t('persona.form.section1')}>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={t('persona.form.company')} hint={sumaCliente ? t('persona.form.company.hintAdd') : t('persona.form.company.hintRe')}><input className={inp} value={empresa} onChange={e => setEmpresa(e.target.value)} placeholder={t('persona.form.company.placeholder')} /></Field>
        <Field label={t('persona.form.site')} hint={t('persona.form.site.hint')}><input className={inp} value={sitio} onChange={e => setSitio(e.target.value)} placeholder={t('persona.form.site.placeholder')} /></Field>
      </div>
      <Pregunta label={t('persona.form.q1')} hint={t('persona.form.q1.hint')} value={antes} max={MAX_ANTES} onChange={setAntes} />
      <Pregunta label={t('persona.form.q2')} value={porQue} max={MAX_NOTES} onChange={setPorQue} />
      <Pregunta label={t('persona.form.q3')} value={obj} max={MAX_NOTES} onChange={setObj} />
      <details className="mt-4 rounded-xl border border-line p-3" open={!!texto.trim() || !!nombres.trim() || undefined}>
        <summary className="cursor-pointer text-[14px] font-semibold">{t('persona.form.more')}</summary>
      <div className="mt-3"><Field label={t('persona.form.paste')} hint={(base ? t('persona.form.paste.addsUp') : '') + (texto.trim() ? (() => { const n = cleanPasted(texto).length; return t('persona.form.paste.counts', { n: num(texto.length), m: num(n), max: num(24000), cut: n > 24000 ? t('persona.form.paste.cut') : '' }); })() : t('persona.form.paste.default'))}><textarea className={`${inp} min-h-40 py-2`} value={texto} onChange={e => setTexto(e.target.value)} placeholder={t('persona.form.paste.placeholder')} /></Field></div>
      <div className="mt-3">
        <Field label={t('persona.form.hide')} hint={texto.trim() && !nombres.trim() ? t('persona.form.hide.hintWarn') : t('persona.form.hide.hint')}><input className={inp} value={nombres} onChange={e => setNombres(e.target.value)} /></Field>
      </div>
      <details className="mt-3 rounded-xl bg-neutral p-3 text-[13px]" open={prevOpen} onToggle={e => setPrevOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer font-semibold">{t('persona.form.preview')}</summary>
        {prevBusy && !preview ? <p className="mt-1"><Spinner /></p> : <pre className="mt-1 whitespace-pre-wrap break-words font-sans">{preview ? [preview.pegado, preview.notas].filter(Boolean).join('\n\n') || t('persona.form.preview.empty') : ''}</pre>}
      </details>
      </details>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> {t('persona.form.consent')}</label>
        <Btn v="primary" title={t('persona.form.analyze.title')} onClick={analyze} disabled={!puedeAnalizar({ consent, ocupado: !!busy, sitio, texto, antes, porQue, obj })}>{busy === 'analyze' ? <Spinner /> : <Sparkles size={16} />} {t('persona.form.analyze')}</Btn>
        {puedeSeguirSinAnalizar(base) && <Btn v="ghost" onClick={() => ir(2)} disabled={!!busy}>{t('persona.form.skip')}</Btn>}
      </div>
      {error}
    </section>}

    {paso === 2 && perfil && <section aria-label={t('persona.form.section2')}>
      {an && <ResultadoAnalisis an={an} h={evidenceFootprint(perfil)} />}
      <ProfileView p={perfil} editable onChange={setPerfil} urls={urls} />
      {error}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Btn onClick={() => ir(1)}><ArrowLeft size={16} /> {t('persona.form.back')}</Btn>
        <Btn v="primary" onClick={() => ir(3)}>{t('persona.form.next')}</Btn>
      </div>
    </section>}

    {paso === 3 && perfil && <section aria-label={t('persona.form.section3')}>
      {nuevoPerfil && <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={t('persona.form.name')}><input className={inp} value={nombre} onChange={e => { setNombre(e.target.value); if (!codigoTocado) setCodigo(codigoDesdeNombre(e.target.value)); }} placeholder={t('persona.form.name.placeholder')} /></Field>
        <div><Field label={t('persona.form.code')} hint={msgCodigo ? undefined : t('persona.form.code.hint')}><input className={inp} value={codigo} aria-invalid={!!msgCodigo} onChange={e => { setCodigoTocado(true); setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')); }} /></Field>{msgCodigo && <p role="alert" className="mt-0.5 text-[12px] text-err">{msgCodigo}</p>}</div>
      </div>}
      {sumaCliente && <><h4 className="mt-3 text-[13px] font-bold uppercase tracking-wide text-ink3">{t('persona.form.clientH')}</h4>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {sumaCliente && <Field label={t('persona.form.origin')}><Select value={origen} onChange={e => setOrigen(e.target.value as Ejemplar['origen'])}>{ORIGENES.map(o => <option key={o} value={o}>{valorEjemplar(t, 'origen', o)}</option>)}</Select></Field>}
        {sumaCliente && <Field label={t('persona.form.state')}><Select value={estado} onChange={e => setEstado(e.target.value as Ejemplar['estado'])}>{ESTADOS_EJEMPLAR.map(o => <option key={o} value={o}>{valorEjemplar(t, 'estado', o)}</option>)}</Select></Field>}
      </div></>}
      <h4 className="mt-5 text-[13px] font-bold uppercase tracking-wide text-ink3">{t('persona.rules.title')}</h4>
      <p className="mb-2 text-[12px] text-ink2">{t('persona.d.rules.editHelp')}</p>
      <PuertasEditor key={an ? 'sug' : 'base'} v={puertas} onChange={setPuertas} />
      <div className="mt-4"><Field label={t('persona.form.reasonField')} hint={t('persona.form.reasonField.hint')}><input className={inp} value={reason} onChange={e => setReason(e.target.value)} /></Field></div>
      {error}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Btn onClick={() => ir(2)} disabled={!!busy}><ArrowLeft size={16} /> {t('persona.form.back')}</Btn>
        <Btn v="primary" onClick={save} disabled={!!busy || conflicto || codigoMal || dup || !!errorDePuertas(puertas)}>{busy === 'save' ? <Spinner /> : null} {t('persona.form.saveVersion')}</Btn>
      </div>
    </section>}
  </Card>;
}
