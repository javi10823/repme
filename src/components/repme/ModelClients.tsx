'use client';
/**
 * "Clientes modelo" (docs/PLAN-LEADS-BUYER-PERSONA.md §11, §17): the list of perfiles. Owner only. The form, the detail and the
 * editors live in ./model-clients/. Nothing pasted is stored: only the claims, the gates and the model clients.
 */
import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Btn, Card, Chip, Spinner } from './ui';
import { nucleoDelPerfil, resumenDelPerfil } from '@/lib/persona/nucleo';
import { call, Footprint, Listed, NIVEL } from './model-clients/shared';
import { NewFromClient, type FormModo } from './model-clients/PersonaForm';
import { PersonaDetail } from './model-clients/PersonaDetail';

export { codigoDesdeNombre } from './model-clients/shared';

export function ModelClients() {
  const [list, setList] = useState<Listed[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState<{ modo: FormModo; base: Listed | null } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await call<{ personas: Listed[] }>('GET', '/api/persona'); if (r.ok) { setList(r.data.personas); setErr(null); } else { setErr(r.message); setList([]); } }, []);
  useEffect(() => { load(); }, [load]);
  const del = async (p: Listed) => { if (!window.confirm(`¿Borrar el perfil ${p.codigo} y todas sus versiones? No se puede deshacer.`)) return; const r = await call('DELETE', `/api/persona?id=${p.id}`); if (r.ok) { setDetail(null); load(); } else setErr(r.message); };
  const copy = async (p: Listed) => { try { await navigator.clipboard.writeText(p.spec_text); setCopied(p.id); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ } };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-[22px] font-bold">Clientes modelo <Chip tone="mint">beta</Chip></h2><p className="text-[14px] text-ink2">Perfiles de cliente armados con clientes que ya te compraron o están por comprar. Solo los ves vos.</p></div>
      {!form && <Btn v="primary" onClick={() => setForm({ modo: 'nuevo', base: null })}><Plus size={16} /> Nuevo perfil</Btn>}
    </div>
    {err && <p role="alert" className="rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
    {form && <NewFromClient key={`${form.modo}:${form.base?.id ?? ''}`} modo={form.modo} base={form.base} existentes={(list ?? []).map(x => x.codigo)} onCancel={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}
    {list === null ? <Card><Spinner /></Card> : list.length === 0 && !form ? <Card><h3 className="text-[18px] font-bold">Armá tu primer perfil</h3><ol className="mt-2 space-y-1 text-[14px] text-ink2"><li>1. Elegí un cliente que te compró o está por comprarte.</li><li>2. Dale el sitio de su empresa y lo que sabés de la venta; RepMe arma el perfil y marca qué tiene cita y qué es suposición.</li><li>3. Confirmá, ajustá las reglas y copiá la ficha de búsqueda para encontrar empresas parecidas.</li></ol><div className="mt-3"><Btn v="primary" onClick={() => setForm({ modo: 'nuevo', base: null })}><Plus size={16} /> Nuevo perfil</Btn></div></Card> : null}
    {detail && list?.find(x => x.id === detail) ? (() => { const p = list.find(x => x.id === detail)!; return <PersonaDetail p={p} onBack={() => setDetail(null)} onAdd={() => setForm({ modo: 'agregar', base: p })} onReanalyze={() => setForm({ modo: 'reanalizar', base: p })} onDel={() => del(p)} onCopy={() => copy(p)} onSaved={load} copied={copied === p.id} />; })() : list?.map(p => { const frase = resumenDelPerfil(p.perfil).empresa; const listo = nucleoDelPerfil(p.perfil, p.puertas).filter(n => n.ok).length; return <Card key={p.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-72"><h3 className="flex flex-wrap items-center gap-2 text-[17px] font-bold">{p.nombre}<Chip>{p.codigo}</Chip></h3>
          {frase && <p className="mt-1 truncate text-[14px] text-ink2">{frase}</p>}
          <div className="mt-1 flex flex-wrap gap-1.5"><Chip tone={p.nivel === 'patrón' ? 'green' : 'amber'}>{NIVEL(p.nivel)}</Chip><Chip>v{p.version}</Chip><Chip>{p.ejemplares.length === 1 ? '1 cliente modelo' : `${p.ejemplares.length} clientes modelo`}</Chip></div></div>
        <div className="flex gap-1"><Btn v="ghost" onClick={() => setDetail(p.id)}>Abrir</Btn><button onClick={() => del(p)} aria-label={`Borrar ${p.codigo}`} className="flex h-11 w-11 items-center justify-center text-err"><Trash2 size={16} /></button></div>
      </div>
      <div className="mt-3 max-w-md"><Footprint h={p.huella} /></div>
      <p className="mt-2 text-[13px] text-ink2">Listo para buscar {listo} de 7</p>
    </Card>; })}
  </div>;
}
