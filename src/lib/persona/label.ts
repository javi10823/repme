/**
 * Who labels a lead (owner decision, 2026-12-15; docs/PLAN-LEADS-BUYER-PERSONA.md §16): first deterministic rules over the persona's
 * verifiable gates, in code and free. A lead that passes every gate of exactly one persona gets that label. When a fact is missing
 * or two personas fit, the result is `dudoso`: the model may propose (marked inferencia) and the owner confirms or corrects.
 * Sensitive sectors are blocked before any rule.
 */
import { normText } from './validate-claims';
import { isSensitiveSector, type Etapa, type Persona, type Puertas } from './schema';

export const SIN_PERSONA = 'sin persona';
export type LeadFacts = {
  empleados?: number | null; fundada?: number | null; pais?: string | null; etapa?: Etapa | null;
  dueno_al_frente?: boolean | null; it_personas?: number | null; rubro?: string | null;
};
type Gate = 'pasa' | 'falla' | '?';
export type GateCheck = { puerta: keyof Puertas; resultado: Gate; detalle: string };
export type LabelResult = {
  etiqueta: string; via: 'regla' | 'dudoso' | 'ninguno' | 'bloqueado';
  candidatos: { codigo: string; faltan: string[] }[];
  chequeos: Record<string, GateCheck[]>;
};

const has = (rubro: string, kws: string[]) => { const r = normText(rubro); return kws.some(k => k.trim() && r.includes(normText(k))); };

export function checkGates(p: Puertas, lead: LeadFacts, year: number): GateCheck[] {
  const out: GateCheck[] = [];
  const push = (puerta: keyof Puertas, resultado: Gate, detalle: string) => out.push({ puerta, resultado, detalle });
  if (p.empleados) push('empleados', lead.empleados == null ? '?' : lead.empleados >= p.empleados.min && lead.empleados <= p.empleados.max ? 'pasa' : 'falla', `${p.empleados.min}–${p.empleados.max}`);
  if (p.antiguedad_min != null) push('antiguedad_min', lead.fundada == null ? '?' : year - lead.fundada >= p.antiguedad_min ? 'pasa' : 'falla', `≥ ${p.antiguedad_min} años`);
  if (p.paises.length) push('paises', !lead.pais ? '?' : p.paises.includes(lead.pais.toUpperCase()) ? 'pasa' : 'falla', p.paises.join(', '));
  if (p.etapas.length) push('etapas', !lead.etapa ? '?' : p.etapas.includes(lead.etapa) ? 'pasa' : 'falla', p.etapas.join(', '));
  if (p.dueno_al_frente != null) push('dueno_al_frente', lead.dueno_al_frente == null ? '?' : lead.dueno_al_frente === p.dueno_al_frente ? 'pasa' : 'falla', p.dueno_al_frente ? 'dueño al frente' : 'sin dueño al frente');
  if (p.it_max != null) push('it_max', lead.it_personas == null ? '?' : lead.it_personas <= p.it_max ? 'pasa' : 'falla', `IT ≤ ${p.it_max}`);
  if (p.rubros_excluidos.length) push('rubros_excluidos', !lead.rubro ? '?' : has(lead.rubro, p.rubros_excluidos) ? 'falla' : 'pasa', 'rubro no excluido');
  if (p.rubros_incluidos.length) push('rubros_incluidos', !lead.rubro ? '?' : has(lead.rubro, p.rubros_incluidos) ? 'pasa' : 'falla', p.rubros_incluidos.join(', '));
  return out;
}

/** Deterministic label. `year` is injected so the result never depends on the clock. */
export function labelLead(lead: LeadFacts, personas: Pick<Persona, 'codigo' | 'puertas'>[], year: number): LabelResult {
  const chequeos: Record<string, GateCheck[]> = {};
  if (isSensitiveSector(lead.rubro)) return { etiqueta: SIN_PERSONA, via: 'bloqueado', candidatos: [], chequeos };
  const full: string[] = []; const doubtful: { codigo: string; faltan: string[] }[] = [];
  for (const p of personas) {
    const cs = checkGates(p.puertas, lead, year); chequeos[p.codigo] = cs;
    if (cs.some(c => c.resultado === 'falla')) continue;
    const faltan = cs.filter(c => c.resultado === '?').map(c => c.puerta);
    if (faltan.length) doubtful.push({ codigo: p.codigo, faltan }); else full.push(p.codigo);
  }
  if (full.length === 1 && !doubtful.length) return { etiqueta: full[0], via: 'regla', candidatos: [{ codigo: full[0], faltan: [] }], chequeos };
  const candidatos = [...full.map(codigo => ({ codigo, faltan: [] as string[] })), ...doubtful.sort((a, b) => a.faltan.length - b.faltan.length || a.codigo.localeCompare(b.codigo))];
  if (candidatos.length) return { etiqueta: candidatos[0].codigo, via: 'dudoso', candidatos, chequeos };
  return { etiqueta: SIN_PERSONA, via: 'ninguno', candidatos: [], chequeos };
}
