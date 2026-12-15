'use client';
/** Form to create a perfil from a model client, or to start from an existing one (new version). */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Sparkles } from 'lucide-react';
import type { Ejemplar, Profile, Puertas } from '@/lib/persona/schema';
import { ESTADOS_EJEMPLAR, ETAPAS, ORIGENES } from '@/lib/persona/schema';
import { Btn, Card, Spinner } from '../ui';
import { cleanPasted } from '@/lib/persona/clean-paste';
import { mergeProfiles } from '@/lib/persona/merge';
import { evidenceFootprint } from '@/lib/persona/validate-claims';
import { Analysis, call, CODIGO_OK, codigoDesdeNombre, COUNTRY, csv, EMPTY_PUERTAS, Field, guardarPersona, inp, Listed, Select } from './shared';
import { errorDePuertas } from '@/lib/persona/clientes';
import { armarOwner, contador, MAX_ANTES, PASOS, pideNombreYCodigo, puedeAnalizar, puedeSeguirSinAnalizar, type Paso } from '@/lib/persona/alta';
import { MAX_NOTES } from '@/lib/persona/extract';
import { ResultadoAnalisis } from './ResultadoAnalisis';
import { ProfileView } from './ProfileView';
import { PuertasEditor } from './PuertasEditor';

/** Gates suggested from the profile, only where the owner left them empty: country, stage and size come straight from the claims. */
function suggestGates(p: Profile, g: Puertas): Puertas {
  const out = { ...g };
  const pais = (p.empresa.pais?.valor ?? '').toLowerCase();
  if (!out.paises.length) { const cc = Object.entries(COUNTRY).filter(([k]) => pais.includes(k)).map(([, v]) => v); if (cc.length) out.paises = [...new Set(cc)]; }
  const et = p.empresa.etapa?.valor; if (!out.etapas.length && et && (ETAPAS as readonly string[]).includes(et)) out.etapas = [et as Puertas['etapas'][number]];
  const m = /^(\d+)\s*-\s*(\d+)$/.exec(p.empresa.tamano?.valor ?? ''); if (!out.empleados && m) out.empleados = { min: Number(m[1]), max: Number(m[2]) };
  return out;
}

/** nuevo: perfil desde cero · agregar: suma un cliente modelo a un perfil · reanalizar: relee el sitio del mismo cliente (no suma cliente). */
export type FormModo = 'nuevo' | 'agregar' | 'reanalizar';
const MOTIVO_AUTO: Record<FormModo, string> = { nuevo: 'Alta desde un cliente modelo', agregar: 'Se sumó un cliente modelo', reanalizar: 'Nuevo análisis' };

/** One guided question: its own box, a hint, and the «N / 1.500» counter once it passes 1.200 characters. */
function Pregunta({ label, hint, value, max, onChange }: { label: string; hint?: string; value: string; max: number; onChange: (v: string) => void }) {
  const n = contador(value.length, max);
  return <div className="mt-3"><Field label={label} hint={hint}><textarea className={`${inp} min-h-20 py-2`} value={value} maxLength={max} onChange={e => onChange(e.target.value)} /></Field>{n && <p className="mt-0.5 text-right text-[12px] text-ink2" aria-live="polite">{n}</p>}</div>;
}

/** «1 El cliente · 2 Revisá · 3 Reglas y guardar», the current one highlighted. */
function Pasos({ paso }: { paso: Paso }) {
  return <ol aria-label="Pasos del alta" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
    {PASOS.map(p => <li key={p.n} aria-current={p.n === paso ? 'step' : undefined} className={p.n === paso ? 'font-bold text-primary' : 'text-ink2'}><span className={`mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-[12px] ${p.n === paso ? 'bg-primary text-onprimary' : 'bg-neutral text-ink3'}`}>{p.n}</span>{p.titulo}</li>)}
  </ol>;
}

export function NewFromClient({ modo, base, existentes, onSaved, onCancel }: { modo: FormModo; base: Listed | null; existentes: string[]; onSaved: () => void; onCancel: () => void }) {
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
  const [busy, setBusy] = useState<'' | 'analyze' | 'save'>(''); const [err, setErr] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(false); const [prevBusy, setPrevBusy] = useState(false); const prevAsked = useRef(false);
  const owner = armarOwner({ nombre: nombre || codigo, sitio, texto, antes, porQue, obj, nombres: csv(nombres), empresa });

  const ownerRef = useRef(owner); ownerRef.current = owner;
  // The preview is free and local: only while the panel is open, re-asked 600 ms after the owner stops changing what goes out.
  useEffect(() => {
    if (!prevOpen || paso !== 1) { prevAsked.current = false; return; }
    let on = true;
    const t = setTimeout(async () => {
      prevAsked.current = true; setPrevBusy(true);
      const r = await call<{ pegado: string; notas: string }>('POST', '/api/persona', { action: 'preview', ...ownerRef.current });
      if (!on) return; setPrevBusy(false); if (r.ok) { setPreview(r.data); setErr(null); } else setErr(r.message);
    }, prevAsked.current ? 600 : 0);
    return () => { on = false; clearTimeout(t); };
  }, [prevOpen, paso, texto, antes, porQue, obj, nombres, empresa, nombre]);
  const urls = Object.fromEntries((an?.fuentes ?? []).filter(f => f.url).map(f => [f.id, f.url as string]));
  const nuevoPerfil = pideNombreYCodigo(base);
  const dup = !base && existentes.includes(codigo); const codigoMal = !CODIGO_OK.test(codigo);
  const msgCodigo = dup ? 'Ya hay un perfil con este código: elegí otro o abrí ese perfil y usá «Agregar cliente».' : codigoMal && (!!perfil || codigo !== 'P-') ? 'El código va como P- y de 2 a 30 letras, números o guiones.' : null;
  const ir = (p: Paso) => { setErr(null); setPaso(p); };
  // A new analysis, also when started from step 1 after going back, lands on step 2.
  const analyze = async () => { setBusy('analyze'); setErr(null); const r = await call<Analysis>('POST', '/api/persona', { action: 'analyze', consentimiento: true, ...owner }); setBusy(''); if (r.ok) { const merged = base ? mergeProfiles(base.perfil, r.data.perfil) : r.data.perfil; setAn(r.data); setPerfil(merged); setPuertas(p => suggestGates(merged, p)); setPaso(2); } else setErr(r.message); };
  const save = async () => {
    if (!perfil) return;
    setBusy('save'); setErr(null);
    // The company name is the client's own label (A06): written by the owner, display only, never searched.
    const nuevo: Ejemplar | null = sumaCliente ? { nombre: empresa.trim().slice(0, 120) || null, rubro: perfil.empresa.rubro?.valor ?? null, etapa: (ETAPAS as readonly string[]).includes(perfil.empresa.etapa?.valor ?? '') ? perfil.empresa.etapa!.valor as Ejemplar['etapa'] : null, tamano: /^\d+-\d+$/.test(perfil.empresa.tamano?.valor ?? '') ? perfil.empresa.tamano!.valor.split('-').map(Number) as [number, number] : null, rol: perfil.decisor.abre?.valor ?? null, pais: puertas.paises[0] ?? null, origen, estado } : null;
    const persona = { codigo, nombre: nombre || codigo, puertas, perfil, ejemplares: [...(base?.ejemplares ?? []), ...(nuevo ? [nuevo] : [])] };
    const r = await guardarPersona(persona, reason.trim() || MOTIVO_AUTO[modo], an?.report ?? null, base?.version ?? 0);
    setBusy(''); if (r.ok) onSaved(); else setErr(r.message);
  };
  const error = err && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>;

  return <Card>
    <div className="flex items-center justify-between gap-2"><h3 className="text-[18px] font-bold">{modo === 'agregar' && base ? `Agregar un cliente al perfil ${base.codigo}` : modo === 'reanalizar' && base ? `Volver a analizar ${base.codigo}` : 'Nuevo perfil desde un cliente'}</h3><Btn v="ghost" onClick={onCancel}>Cancelar</Btn></div>
    <Pasos paso={paso} />

    {paso === 1 && <section aria-label="Paso 1: El cliente">
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Empresa del cliente" hint={sumaCliente ? 'Solo para reconocerlo en la lista de clientes. No se usa para buscar leads.' : 'Se usa para ocultar su nombre en lo que pegás. No se guarda.'}><input className={inp} value={empresa} onChange={e => setEmpresa(e.target.value)} placeholder="Grupo Ejemplo S.A." /></Field>
        <Field label="Sitio de la empresa del cliente" hint="RepMe lee hasta 5 páginas del sitio. Nunca redes sociales."><input className={inp} value={sitio} onChange={e => setSitio(e.target.value)} placeholder="empresa.com.ar" /></Field>
      </div>
      <Pregunta label="¿Qué le pasó a la empresa justo antes de comprarte?" hint="Una mudanza, un aviso de empleo, una auditoría, que se fue alguien… Es lo que más ayuda a encontrar empresas parecidas." value={antes} max={MAX_ANTES} onChange={setAntes} />
      <Pregunta label="¿Por qué te eligió a vos?" value={porQue} max={MAX_NOTES} onChange={setPorQue} />
      <Pregunta label="¿Qué dudas u objeciones tuvo?" value={obj} max={MAX_NOTES} onChange={setObj} />
      <div className="mt-3"><Field label="Pegá lo que tengas (opcional)" hint={(base ? 'Se suma a lo anterior: lo que escribiste o confirmaste se conserva. ' : '') + (texto.trim() ? (() => { const n = cleanPasted(texto).length; return `Pegaste ${texto.length.toLocaleString('es-AR')} caracteres; sin enlaces ni ruido quedan ${n.toLocaleString('es-AR')}. Se leen hasta 24.000${n > 24000 ? ` (se corta el final: pegá primero lo más importante, o una persona por vez)` : ''}.`; })() : 'Notas de la venta, un email, la propuesta o el perfil que copies vos (RepMe no entra a LinkedIn).')}><textarea className={`${inp} min-h-40 py-2`} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Pegá acá" /></Field></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Personas a ocultar (coma)" hint={texto.trim() && !nombres.trim() ? 'Ojo: el texto pegado puede traer nombres de personas y no se acuerda de la vez anterior. Escribilos acá o viajan tal cual al modelo.' : 'Nombres que no querés que lleguen al modelo: se reemplazan por [NOMBRE].'}><input className={inp} value={nombres} onChange={e => setNombres(e.target.value)} /></Field>
        {sumaCliente && <Field label="Cómo llegó"><Select value={origen} onChange={e => setOrigen(e.target.value as Ejemplar['origen'])}>{ORIGENES.map(o => <option key={o}>{o}</option>)}</Select></Field>}
        {sumaCliente && <Field label="Estado"><Select value={estado} onChange={e => setEstado(e.target.value as Ejemplar['estado'])}>{ESTADOS_EJEMPLAR.map(o => <option key={o}>{o}</option>)}</Select></Field>}
      </div>
      <details className="mt-3 rounded-xl bg-neutral p-3 text-[13px]" open={prevOpen} onToggle={e => setPrevOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer font-semibold">Ver qué se envía al modelo (con nombres, emails y teléfonos ocultos)</summary>
        {prevBusy && !preview ? <p className="mt-1"><Spinner /></p> : <pre className="mt-1 whitespace-pre-wrap break-words font-sans">{preview ? [preview.pegado, preview.notas].filter(Boolean).join('\n\n') || '(vacío)' : ''}</pre>}
      </details>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> Tengo derecho a usar esta información</label>
        <Btn v="primary" title="Lectura del sitio y búsqueda web + un análisis de IA. Medido: ~0,06 USD por análisis." onClick={analyze} disabled={!puedeAnalizar({ consent, ocupado: !!busy, sitio, texto, antes, porQue, obj })}>{busy === 'analyze' ? <Spinner /> : <Sparkles size={16} />} Analizar (≈ 0,06 USD)</Btn>
        {puedeSeguirSinAnalizar(base) && <Btn v="ghost" onClick={() => ir(2)} disabled={!!busy}>Seguir sin analizar</Btn>}
      </div>
      {error}
    </section>}

    {paso === 2 && perfil && <section aria-label="Paso 2: Revisá">
      {an && <ResultadoAnalisis an={an} h={evidenceFootprint(perfil)} />}
      <ProfileView p={perfil} editable onChange={setPerfil} urls={urls} />
      {error}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Btn onClick={() => ir(1)}><ArrowLeft size={16} /> Volver</Btn>
        <Btn v="primary" onClick={() => ir(3)}>Seguir</Btn>
      </div>
    </section>}

    {paso === 3 && perfil && <section aria-label="Paso 3: Reglas y guardar">
      {nuevoPerfil && <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Nombre"><input className={inp} value={nombre} onChange={e => { setNombre(e.target.value); if (!codigoTocado) setCodigo(codigoDesdeNombre(e.target.value)); }} placeholder="Pyme consolidada con IT mínimo" /></Field>
        <div><Field label="Código" hint={msgCodigo ? undefined : 'Se arma con el nombre; podés cambiarlo.'}><input className={inp} value={codigo} aria-invalid={!!msgCodigo} onChange={e => { setCodigoTocado(true); setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')); }} /></Field>{msgCodigo && <p role="alert" className="mt-0.5 text-[12px] text-err">{msgCodigo}</p>}</div>
      </div>}
      <h4 className="mt-5 text-[13px] font-bold uppercase tracking-wide text-ink3">Reglas</h4>
      <p className="mb-2 text-[12px] text-ink2">Las aplica el código al etiquetar un lead. Si falta un dato o encajan dos perfiles, queda «dudoso» y decidís vos.</p>
      <PuertasEditor key={an ? 'sug' : 'base'} v={puertas} onChange={setPuertas} />
      <div className="mt-4"><Field label="Motivo de esta versión" hint="Opcional: se completa solo."><input className={inp} value={reason} onChange={e => setReason(e.target.value)} /></Field></div>
      {error}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Btn onClick={() => ir(2)} disabled={!!busy}><ArrowLeft size={16} /> Volver</Btn>
        <Btn v="primary" onClick={save} disabled={!!busy || codigoMal || dup || !!errorDePuertas(puertas)}>{busy === 'save' ? <Spinner /> : null} Guardar versión</Btn>
      </div>
    </section>}
  </Card>;
}
