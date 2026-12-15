'use client';
/** Form to create a perfil from a model client, or to start from an existing one (new version). */
import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Ejemplar, Profile, Puertas } from '@/lib/persona/schema';
import { ESTADOS_EJEMPLAR, ETAPAS, ORIGENES } from '@/lib/persona/schema';
import { Btn, Card, Spinner } from '../ui';
import { cleanPasted } from '@/lib/persona/clean-paste';
import { mergeProfiles } from '@/lib/persona/merge';
import { evidenceFootprint } from '@/lib/persona/validate-claims';
import { Analysis, call, CODIGO_OK, codigoDesdeNombre, csv, EMPTY_PUERTAS, Field, Footprint, guardarPersona, inp, Listed, Select } from './shared';
import { ProfileView } from './ProfileView';
import { PuertasEditor } from './PuertasEditor';

const COUNTRY: Record<string, string> = { argentina: 'AR', uruguay: 'UY', chile: 'CL', paraguay: 'PY', bolivia: 'BO', peru: 'PE', 'perú': 'PE', colombia: 'CO', mexico: 'MX', 'méxico': 'MX', brasil: 'BR', brazil: 'BR', 'españa': 'ES', spain: 'ES', 'estados unidos': 'US', 'ee. uu.': 'US', 'ee.uu.': 'US', eeuu: 'US', usa: 'US', 'united states': 'US', canada: 'CA', 'canadá': 'CA' };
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

export function NewFromClient({ modo, base, existentes, onSaved, onCancel }: { modo: FormModo; base: Listed | null; existentes: string[]; onSaved: () => void; onCancel: () => void }) {
  const [codigo, setCodigo] = useState(base?.codigo ?? 'P-');
  const [codigoTocado, setCodigoTocado] = useState(false);
  const [nombre, setNombre] = useState(base?.nombre ?? '');
  const [sitio, setSitio] = useState(''); const [texto, setTexto] = useState('');
  const [porQue, setPorQue] = useState(''); const [obj, setObj] = useState(''); const [nombres, setNombres] = useState(''); const [empresa, setEmpresa] = useState(modo === 'reanalizar' && base ? (base.ejemplares[0]?.nombre ?? base.perfil.empresa.nombre?.valor ?? '') : '');
  const [origen, setOrigen] = useState<Ejemplar['origen']>('frío'); const [estado, setEstado] = useState<Ejemplar['estado']>('en negociación');
  const [consent, setConsent] = useState(false);
  const [puertas, setPuertas] = useState<Puertas>(base?.puertas ?? EMPTY_PUERTAS);
  const [preview, setPreview] = useState<{ pegado: string; notas: string } | null>(null);
  const [an, setAn] = useState<Analysis | null>(null); const [perfil, setPerfil] = useState<Profile | null>(base?.perfil ?? null);
  const [reason, setReason] = useState(MOTIVO_AUTO[modo]);
  const sumaCliente = modo !== 'reanalizar'; // re-reading the same client's site must not count it twice
  const [busy, setBusy] = useState<'' | 'analyze' | 'save'>(''); const [err, setErr] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(false); const [prevBusy, setPrevBusy] = useState(false); const prevAsked = useRef(false);
  const owner = { nombre: nombre || codigo, sitio, texto, por_que_compro: porQue, objeciones: obj, nombres_a_redactar: csv(nombres), empresa: empresa.trim() || null };

  const ownerRef = useRef(owner); ownerRef.current = owner;
  // The preview is free and local: only while the panel is open, re-asked 600 ms after the owner stops changing what goes out.
  useEffect(() => {
    if (!prevOpen) { prevAsked.current = false; return; }
    let on = true;
    const t = setTimeout(async () => {
      prevAsked.current = true; setPrevBusy(true);
      const r = await call<{ pegado: string; notas: string }>('POST', '/api/persona', { action: 'preview', ...ownerRef.current });
      if (!on) return; setPrevBusy(false); if (r.ok) { setPreview(r.data); setErr(null); } else setErr(r.message);
    }, prevAsked.current ? 600 : 0);
    return () => { on = false; clearTimeout(t); };
  }, [prevOpen, texto, porQue, obj, nombres, empresa, nombre]);
  const urls = Object.fromEntries((an?.fuentes ?? []).filter(f => f.url).map(f => [f.id, f.url as string]));
  const dup = !base && existentes.includes(codigo); const codigoMal = !CODIGO_OK.test(codigo);
  const msgCodigo = dup ? 'Ya hay un perfil con este código: elegí otro o abrí ese perfil y usá «Agregar cliente».' : codigoMal && (!!perfil || codigo !== 'P-') ? 'El código va como P- y de 2 a 30 letras, números o guiones.' : null;
  const analyze = async () => { setBusy('analyze'); setErr(null); const r = await call<Analysis>('POST', '/api/persona', { action: 'analyze', consentimiento: true, ...owner }); setBusy(''); if (r.ok) { const merged = base ? mergeProfiles(base.perfil, r.data.perfil) : r.data.perfil; setAn(r.data); setPerfil(merged); setPuertas(p => suggestGates(merged, p)); } else setErr(r.message); };
  const save = async () => {
    if (!perfil) return;
    setBusy('save'); setErr(null);
    // The company name is the client's own label (A06): written by the owner, display only, never searched.
    const nuevo: Ejemplar | null = sumaCliente ? { nombre: empresa.trim().slice(0, 120) || null, rubro: perfil.empresa.rubro?.valor ?? null, etapa: (ETAPAS as readonly string[]).includes(perfil.empresa.etapa?.valor ?? '') ? perfil.empresa.etapa!.valor as Ejemplar['etapa'] : null, tamano: /^\d+-\d+$/.test(perfil.empresa.tamano?.valor ?? '') ? perfil.empresa.tamano!.valor.split('-').map(Number) as [number, number] : null, rol: perfil.decisor.abre?.valor ?? null, pais: puertas.paises[0] ?? null, origen, estado } : null;
    const persona = { codigo, nombre: nombre || codigo, puertas, perfil, ejemplares: [...(base?.ejemplares ?? []), ...(nuevo ? [nuevo] : [])] };
    const r = await guardarPersona(persona, reason.trim() || MOTIVO_AUTO[modo], an?.report ?? null, base?.version ?? 0);
    setBusy(''); if (r.ok) onSaved(); else setErr(r.message);
  };

  return <Card>
    <div className="flex items-center justify-between gap-2"><h3 className="text-[18px] font-bold">{modo === 'agregar' && base ? `Agregar un cliente al perfil ${base.codigo}` : modo === 'reanalizar' && base ? `Volver a analizar ${base.codigo}` : 'Nuevo perfil desde un cliente'}</h3><Btn v="ghost" onClick={onCancel}>Cancelar</Btn></div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Field label="Nombre"><input className={inp} value={nombre} onChange={e => { setNombre(e.target.value); if (!base && !codigoTocado) setCodigo(codigoDesdeNombre(e.target.value)); }} placeholder="Pyme consolidada con IT mínimo" /></Field>
      <div><Field label="Código" hint={msgCodigo ? undefined : base ? undefined : 'Se arma con el nombre; podés cambiarlo.'}><input className={inp} value={codigo} disabled={!!base} aria-invalid={!!msgCodigo} onChange={e => { setCodigoTocado(true); setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')); }} /></Field>{msgCodigo && <p role="alert" className="mt-0.5 text-[12px] text-err">{msgCodigo}</p>}</div>
      <Field label="Sitio de la empresa del cliente" hint="RepMe lee hasta 5 páginas del sitio. Nunca redes sociales."><input className={inp} value={sitio} onChange={e => setSitio(e.target.value)} placeholder="empresa.com.ar" /></Field>
      <Field label="Empresa del cliente" hint={sumaCliente ? 'Solo para reconocerlo en la lista de clientes. No se usa para buscar leads.' : 'Se usa para ocultar su nombre en lo que pegás. No se guarda.'}><input className={inp} value={empresa} onChange={e => setEmpresa(e.target.value)} placeholder="Grupo Ejemplo S.A." /></Field>
      <Field label="Personas a ocultar (coma)" hint={texto.trim() && !nombres.trim() ? 'Ojo: el texto pegado puede traer nombres de personas y no se acuerda de la vez anterior. Escribilos acá o viajan tal cual al modelo.' : 'Nombres que no querés que lleguen al modelo: se reemplazan por [NOMBRE].'}><input className={inp} value={nombres} onChange={e => setNombres(e.target.value)} /></Field>
    </div>
    <Field label="Lo que sepas del cliente" hint={(base ? 'Se suma a lo anterior: lo que escribiste o confirmaste se conserva. ' : '') + (texto.trim() ? (() => { const n = cleanPasted(texto).length; return `Pegaste ${texto.length.toLocaleString('es-AR')} caracteres; sin enlaces ni ruido quedan ${n.toLocaleString('es-AR')}. Se leen hasta 24.000${n > 24000 ? ` (se corta el final: pegá primero lo más importante, o una persona por vez)` : ''}.`; })() : 'Notas de la venta, un email, la propuesta o el perfil que copies vos (RepMe no entra a LinkedIn).')}><textarea className={`${inp} min-h-40 py-2`} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Pegá acá" /></Field>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {sumaCliente && <Field label="Cómo llegó"><Select value={origen} onChange={e => setOrigen(e.target.value as Ejemplar['origen'])}>{ORIGENES.map(o => <option key={o}>{o}</option>)}</Select></Field>}
      {sumaCliente && <Field label="Estado"><Select value={estado} onChange={e => setEstado(e.target.value as Ejemplar['estado'])}>{ESTADOS_EJEMPLAR.map(o => <option key={o}>{o}</option>)}</Select></Field>}
      <Field label="Por qué compró"><textarea className={`${inp} min-h-20 py-2`} value={porQue} onChange={e => setPorQue(e.target.value)} /></Field>
      <Field label="Objeciones"><textarea className={`${inp} min-h-20 py-2`} value={obj} onChange={e => setObj(e.target.value)} /></Field>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> Tengo derecho a usar esta información</label>
      <Btn v="primary" title="Lectura del sitio y búsqueda web + un análisis de IA. Medido: ~0,06 USD por análisis." onClick={analyze} disabled={!!busy || !consent || (!sitio.trim() && !texto.trim() && !porQue.trim() && !obj.trim())}>{busy === 'analyze' ? <Spinner /> : <Sparkles size={16} />} Analizar (≈ 0,06 USD)</Btn>
    </div>
    <details className="mt-3 rounded-xl bg-neutral p-3 text-[13px]" open={prevOpen} onToggle={e => setPrevOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer font-semibold">Ver qué se envía al modelo (con nombres, emails y teléfonos ocultos)</summary>
      {prevBusy && !preview ? <p className="mt-1"><Spinner /></p> : <pre className="mt-1 whitespace-pre-wrap font-sans">{preview ? [preview.pegado, preview.notas].filter(Boolean).join('\n\n') || '(vacío)' : ''}</pre>}
    </details>
    {err && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
    {an && <div className="mt-4 rounded-xl border border-line p-3 text-[13px]">
      <Footprint h={evidenceFootprint(perfil ?? an.perfil)} />
      <p className="mt-2">Fuentes: {an.fuentes.map(f => f.etiqueta === 'web' ? `${f.url} (web)` : f.url ?? f.etiqueta ?? f.id).join(' · ') || 'ninguna'}</p>
      {an.web === null && <p className="text-ink2">{an.fuentes.some(f => /^s\d/.test(f.id)) ? 'Sin búsqueda web: está apagada en Admin → Fuentes.' : `Sin búsqueda web: necesita el sitio de la empresa${an.sitio_error ? ` (${an.sitio_error})` : ''}.`}</p>}
      {an.tecnologia.length > 0 && <p>Tecnología visible: {an.tecnologia.join(', ')}</p>}
      {(an.sitio_descartadas.length > 0 || an.report.fuentes_descartadas.length > 0) && <p className="text-ink2">Descartado por la regla de redes y agregadores: {[...an.sitio_descartadas.map(d => `${d.url} (${d.motivo})`), ...an.report.fuentes_descartadas.map(d => `${d.id} (${d.motivo})`)].join(' · ')}</p>}
      {an.report.descartados.length > 0 && <details className="mt-1"><summary className="cursor-pointer">{an.report.descartados.length} afirmaciones descartadas por no tener base</summary><ul className="mt-1 list-disc pl-5">{an.report.descartados.map((d, i) => <li key={i}>{d.campo}: {d.valor} ({d.motivo})</li>)}</ul></details>}
    </div>}
    {perfil && <>
      <ProfileView p={perfil} editable onChange={setPerfil} urls={urls} />
      <h4 className="mt-5 text-[13px] font-bold uppercase tracking-wide text-ink3">Reglas</h4>
      <p className="mb-2 text-[12px] text-ink2">Las aplica el código al etiquetar un lead. Si falta un dato o encajan dos perfiles, queda «dudoso» y decidís vos.</p>
      <PuertasEditor key={an ? 'sug' : 'base'} v={puertas} onChange={setPuertas} />
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div className="min-w-60 flex-1"><Field label="Motivo de esta versión" hint="Opcional: se completa solo."><input className={inp} value={reason} onChange={e => setReason(e.target.value)} /></Field></div>
        <Btn v="primary" onClick={save} disabled={!!busy || codigoMal || dup}>{busy === 'save' ? <Spinner /> : null} Guardar versión</Btn>
      </div>
    </>}
  </Card>;
}
