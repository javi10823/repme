/**
 * Model clients (ejemplares) and version history, pure and free: where the client company's name lives (A06), how the level is
 * explained (A05) and what changed between two versions (A19). Nothing here reads a name to search: to-search.ts never touches
 * `ejemplares`, and a test keeps it that way.
 */
import type { Ejemplar, Persona, Profile } from './schema';
import { ProfileSchema } from './schema';
import { allClaims } from './validate-claims';

type WithClients = Pick<Persona, 'perfil' | 'ejemplares'>;

/**
 * The company name used to live in `perfil.empresa.nombre` (a Claim). It belongs to a model client: when there is at least one
 * client without a name, the old value moves to the first one and the profile's field is cleared. With no clients it stays where
 * it is. Previous versions are never rewritten, so the move can be undone by reading them.
 */
export function moverNombreEmpresa<T extends WithClients>(persona: T): T {
  const nombre = persona.perfil.empresa.nombre?.valor?.trim();
  if (!nombre || !persona.ejemplares.length) return persona;
  if (persona.ejemplares.every(e => e.nombre?.trim())) return persona; // every client already has its own name: nothing to give it to
  // First client WITHOUT a name takes it (index 0 when it has none: the old name was always the first client's).
  const idx = persona.ejemplares.findIndex(e => !e.nombre?.trim());
  const ejemplares: Ejemplar[] = persona.ejemplares.map((e, i) => (i === idx ? { ...e, nombre: nombre.slice(0, 120) } : e));
  return { ...persona, ejemplares, perfil: { ...persona.perfil, empresa: { ...persona.perfil.empresa, nombre: null } } };
}

/** What to show for a client: its own name, else the profile's old name for the first one, else «Cliente N». */
export function nombreDeCliente(p: WithClients, i: number): string {
  return p.ejemplares[i]?.nombre?.trim() || (i === 0 ? p.perfil.empresa.nombre?.valor?.trim() : null) || `Cliente ${i + 1}`;
}

/** Clients that count toward «patrón»: reached RepMe cold or by an ad, and not lost (same rule as personaLevel). */
export const clientesElegibles = (ejemplares: Ejemplar[]) => ejemplares.filter(e => (e.origen === 'frío' || e.origen === 'aviso') && e.estado !== 'perdido').length;

export function explicarNivel(nivel: string, ejemplares: Ejemplar[]): string {
  return nivel === 'patrón'
    ? 'Patrón: 3 o más clientes parecidos.'
    : `Hipótesis: hacen falta 3 clientes parecidos que hayan llegado sin relación previa (frío o aviso) y no perdidos. Hoy: ${clientesElegibles(ejemplares)}.`;
}

const key = (campo: string, valor: string) => `${campo}|${valor.trim().toLowerCase()}`;
function claimMap(p: Profile): Map<string, string> { const m = new Map<string, string>(); for (const { campo, claim } of allClaims(p)) m.set(key(campo, claim.valor), claim.tipo); return m; }

export type Cambios = { mas: number; menos: number; confirmadas: number; clientes: number };

/** Claims added / removed (an edited line counts as one of each), suspicions that became confirmed, and the change in model clients. */
export function cambiosEntre(prev: WithClients, cur: WithClients): Cambios {
  const a = claimMap(prev.perfil), b = claimMap(cur.perfil);
  let mas = 0, menos = 0, confirmadas = 0;
  for (const [k, t] of b) { const before = a.get(k); if (before === undefined) mas++; else if (before === 'inferencia' && t !== 'inferencia') confirmadas++; }
  for (const k of a.keys()) if (!b.has(k)) menos++;
  return { mas, menos, confirmadas, clientes: cur.ejemplares.length - prev.ejemplares.length };
}

/** «+N afirmaciones, −N, N suposiciones confirmadas, +N clientes modelo»: only what is not 0. Rules are not versioned, so they are not here. */
export function textoCambios(prev: WithClients | null, cur: WithClients): string {
  if (!prev) return 'Primera versión';
  const c = cambiosEntre(prev, cur); const out: string[] = [];
  if (c.mas) out.push(`+${c.mas} ${c.mas === 1 ? 'afirmación' : 'afirmaciones'}`);
  if (c.menos) out.push(`−${c.menos}${c.mas ? '' : c.menos === 1 ? ' afirmación' : ' afirmaciones'}`);
  if (c.confirmadas) out.push(`${c.confirmadas} ${c.confirmadas === 1 ? 'suposición confirmada' : 'suposiciones confirmadas'}`);
  if (c.clientes) out.push(`${c.clientes > 0 ? '+' : '−'}${Math.abs(c.clientes)} ${Math.abs(c.clientes) === 1 ? 'cliente modelo' : 'clientes modelo'}`);
  return out.join(', ') || 'Sin cambios en el perfil';
}

/** A stored version's profile, validated (null if it does not parse), so the history never breaks on an old row. */
export function perfilDeVersion(raw: unknown): Profile | null { const r = ProfileSchema.safeParse(raw); return r.success ? r.data : null; }

type Editable = Pick<Persona, 'perfil' | 'ejemplares' | 'puertas'>;
export const hayCambios = (a: Editable, b: Editable) => JSON.stringify([a.perfil, a.puertas, a.ejemplares]) !== JSON.stringify([b.perfil, b.puertas, b.ejemplares]);

/** Automatic reason for «Guardar cambios», from what the owner did: «Confirmaste 2 suposiciones · cambiaste las reglas · 1 cliente pasó a convertido». */
export function resumenEdicion(prev: Editable, cur: Editable): string {
  const c = cambiosEntre(prev, cur); const out: string[] = [];
  if (c.confirmadas) out.push(`confirmaste ${c.confirmadas} ${c.confirmadas === 1 ? 'suposición' : 'suposiciones'}`);
  if (c.mas) out.push(`agregaste o editaste ${c.mas} ${c.mas === 1 ? 'línea' : 'líneas'}`);
  if (c.menos) out.push(`quitaste ${c.menos} ${c.menos === 1 ? 'línea' : 'líneas'}`);
  if (JSON.stringify(prev.puertas) !== JSON.stringify(cur.puertas)) out.push('cambiaste las reglas');
  const estados = new Map<string, number>(); let origen = 0, nombres = 0;
  cur.ejemplares.forEach((e, i) => { const o = prev.ejemplares[i]; if (!o) return; if (o.estado !== e.estado) estados.set(e.estado, (estados.get(e.estado) ?? 0) + 1); if (o.origen !== e.origen) origen++; if ((o.nombre ?? '') !== (e.nombre ?? '')) nombres++; });
  for (const [estado, n] of estados) out.push(`${n} ${n === 1 ? 'cliente pasó' : 'clientes pasaron'} a ${estado}`);
  if (origen) out.push(`cambiaste cómo llegó ${origen === 1 ? 'a 1 cliente' : `a ${origen} clientes`}`);
  if (nombres) out.push(`cambiaste el nombre de ${nombres === 1 ? '1 cliente' : `${nombres} clientes`}`);
  const s = out.join(' · ');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}
