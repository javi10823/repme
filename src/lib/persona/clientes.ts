/**
 * Model clients (ejemplares) and version history, pure and free: where the client company's name lives (A06), how the level is
 * explained (A05) and what changed between two versions (A19). Nothing here reads a name to search: to-search.ts never touches
 * `ejemplares`, and a test keeps it that way.
 */
import type { Ejemplar, Persona, Profile, Puertas } from './schema';
import { ProfileSchema, PuertasSchema } from './schema';
import { allClaims } from './validate-claims';
import type { Lang } from './nucleo';

/** What a version saved next to its profile (report.snapshot, since 15/12/2026): the perfil's name and its rules. Older versions have none. */
export type Snapshot = { nombre: string; puertas: Puertas };
type WithClients = Pick<Persona, 'perfil' | 'ejemplares'> & { snapshot?: Snapshot | null };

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

export function explicarNivel(nivel: string, ejemplares: Ejemplar[], lang: Lang = 'es'): string {
  if (lang === 'en') return nivel === 'patrón' ? 'Pattern: 3 or more similar clients.' : `Hypothesis: 3 similar clients are needed that came in with no prior relationship (cold or ad) and were not lost. Today: ${clientesElegibles(ejemplares)}.`;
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

const REGLAS: [keyof Puertas, string][] = [['empleados', 'empleados'], ['antiguedad_min', 'antigüedad mínima'], ['paises', 'países'], ['etapas', 'etapas'], ['dueno_al_frente', 'dueño al frente'], ['it_max', 'área de IT'], ['rubros_incluidos', 'rubros incluidos'], ['rubros_excluidos', 'rubros excluidos']];
/** Labels of the rules that differ between two sets of rules, in a fixed order. */
const REGLAS_EN: Record<string, string> = { empleados: 'employees', antiguedad_min: 'minimum age', paises: 'countries', etapas: 'stages', dueno_al_frente: 'owner-led', it_max: 'IT team', rubros_incluidos: 'included industries', rubros_excluidos: 'excluded industries' };
export function reglasCambiadas(a: Puertas, b: Puertas, lang: Lang = 'es'): string[] { return REGLAS.filter(([k]) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(([k, l]) => (lang === 'en' ? REGLAS_EN[k] : l)); }

/** A version's saved snapshot, validated (null when absent or unreadable, as in versions saved before 15/12/2026). */
export function snapshotDeReport(report: unknown): Snapshot | null {
  const s = (report as { snapshot?: { nombre?: unknown; puertas?: unknown } } | null | undefined)?.snapshot;
  if (!s || typeof s.nombre !== 'string') return null;
  const r = PuertasSchema.safeParse(s.puertas);
  return r.success ? { nombre: s.nombre, puertas: r.data } : null;
}

/**
 * «+N afirmaciones, −N, N suposiciones confirmadas, +N clientes modelo · cambiaste las reglas: países, rubros incluidos · cambiaste el nombre»:
 * only what is not 0. The rules and the name are compared only when both versions saved a snapshot.
 */
export function textoCambios(prev: WithClients | null, cur: WithClients, lang: Lang = 'es'): string {
  const en = lang === 'en';
  if (!prev) return en ? 'First version' : 'Primera versión';
  const c = cambiosEntre(prev, cur); const out: string[] = [];
  const pl = (n: number, es1: string, esN: string, en1: string, enN: string) => (en ? (n === 1 ? en1 : enN) : (n === 1 ? es1 : esN));
  if (c.mas) out.push(`+${c.mas} ${pl(c.mas, 'afirmación', 'afirmaciones', 'claim', 'claims')}`);
  if (c.menos) out.push(`−${c.menos}${c.mas ? '' : ' ' + pl(c.menos, 'afirmación', 'afirmaciones', 'claim', 'claims')}`);
  if (c.confirmadas) out.push(`${c.confirmadas} ${pl(c.confirmadas, 'suposición confirmada', 'suposiciones confirmadas', 'assumption confirmed', 'assumptions confirmed')}`);
  if (c.clientes) out.push(`${c.clientes > 0 ? '+' : '−'}${Math.abs(c.clientes)} ${pl(Math.abs(c.clientes), 'cliente modelo', 'clientes modelo', 'model client', 'model clients')}`);
  let s = out.join(', ');
  const extra: string[] = [];
  if (prev.snapshot && cur.snapshot) {
    const r = reglasCambiadas(prev.snapshot.puertas, cur.snapshot.puertas, lang);
    if (r.length) extra.push(`${en ? 'you changed the rules' : 'cambiaste las reglas'}: ${r.join(', ')}`);
    if (prev.snapshot.nombre !== cur.snapshot.nombre) extra.push(en ? 'you changed the name' : 'cambiaste el nombre');
  }
  if (extra.length) s = [s, ...extra].filter(Boolean).join(' · ');
  return s ? (extra.length && !out.length ? s[0].toUpperCase() + s.slice(1) : s) : (en ? 'No changes to the profile claims' : 'Sin cambios en las afirmaciones del perfil');
}

/** Why the rules cannot be saved, or null: a minimum above the maximum, or a maximum of 0 (the schema asks for at least 1). */
export function errorDePuertas(g: Puertas, lang: Lang = 'es'): string | null {
  const en = lang === 'en';
  if (!g.empleados) return null;
  if (g.empleados.max < 1) return en ? 'The maximum number of employees must be at least 1' : 'El máximo de empleados tiene que ser al menos 1';
  return g.empleados.min > g.empleados.max ? (en ? 'The minimum is above the maximum' : 'El mínimo es mayor que el máximo') : null;
}

/** Plain-language result of an analysis: what was read and how the claims came out. `nota` is set when the web search did not run. */
export function fraseAnalisis(a: { fuentes: { id: string; etiqueta: string | null }[]; webApagada: boolean; sitioError: string | null }, h: { dato: number; dueno: number; inferencia: number }, lang: Lang = 'es'): { frase: string; nota: string | null } {
  const en = lang === 'en';
  const leidas = a.fuentes.filter(f => /^s\d/.test(f.id));
  const n = leidas.filter(f => f.etiqueta !== 'web').length, m = leidas.length - n;
  const pag = (k: number, resto: string, restoEn: string) => (en ? `${k} ${k === 1 ? 'page' : 'pages'} ${restoEn}` : `${k} ${k === 1 ? 'página' : 'páginas'} ${resto}`);
  const partes = [n ? pag(n, 'del sitio', 'from the website') : null, m ? (en ? pag(m, '', 'of public information about the company') : pag(m, m === 1 ? 'pública sobre la empresa' : 'públicas sobre la empresa', '')) : null].filter(Boolean);
  const leido = partes.length ? (en ? `I read ${partes.join(' and ')}.` : `Leí ${partes.join(' y ')}.`) : (en ? `I did not read any pages from the website${a.sitioError ? `: ${a.sitioError}` : ': the company website is needed'}.` : `No leí páginas del sitio${a.sitioError ? `: ${a.sitioError}` : ': hace falta el sitio de la empresa'}.`);
  const cita = en ? (h.dato === 1 ? '1 item has a citation' : `${h.dato} items have a citation`) : (h.dato === 1 ? '1 cosa tiene cita' : `${h.dato} cosas tienen cita`);
  const vos = en ? `${h.dueno} you know yourself` : (h.dueno === 1 ? '1 la sabés vos' : `${h.dueno} las sabés vos`);
  const sup = en ? (h.inferencia === 1 ? '1 is an assumption to confirm' : `${h.inferencia} are assumptions to confirm`) : (h.inferencia === 1 ? '1 es una suposición para confirmar' : `${h.inferencia} son suposiciones para confirmar`);
  const nota = a.webApagada && leidas.length ? (en ? 'I did not search for public information on the web: it is turned off in Admin → Sources.' : 'No busqué información pública en la web: está apagada en Admin → Fuentes.') : null;
  return { frase: en ? `${leido} ${cita}, ${vos} and ${sup}.` : `${leido} ${cita}, ${vos} y ${sup}.`, nota };
}

/** A stored version's profile, validated (null if it does not parse), so the history never breaks on an old row. */
export function perfilDeVersion(raw: unknown): Profile | null { const r = ProfileSchema.safeParse(raw); return r.success ? r.data : null; }

type Editable = Pick<Persona, 'perfil' | 'ejemplares' | 'puertas'> & { nombre?: string };
export const hayCambios = (a: Editable, b: Editable) => JSON.stringify([a.perfil, a.puertas, a.ejemplares, a.nombre ?? '']) !== JSON.stringify([b.perfil, b.puertas, b.ejemplares, b.nombre ?? '']);

/** Automatic reason for «Guardar cambios», from what the owner did: «Confirmaste 2 suposiciones · cambiaste las reglas · 1 cliente pasó a convertido». */
export function resumenEdicion(prev: Editable, cur: Editable, lang: Lang = 'es'): string {
  const en = lang === 'en';
  const c = cambiosEntre(prev, cur); const out: string[] = [];
  const pl = (n: number, es1: string, esN: string, en1: string, enN: string) => (en ? (n === 1 ? en1 : enN) : (n === 1 ? es1 : esN));
  if (c.confirmadas) out.push(en ? `you confirmed ${c.confirmadas} ${pl(c.confirmadas, '', '', 'assumption', 'assumptions')}` : `confirmaste ${c.confirmadas} ${pl(c.confirmadas, 'suposición', 'suposiciones', '', '')}`);
  if (c.mas) out.push(en ? `you added or edited ${c.mas} ${pl(c.mas, '', '', 'line', 'lines')}` : `agregaste o editaste ${c.mas} ${pl(c.mas, 'línea', 'líneas', '', '')}`);
  if (c.menos) out.push(en ? `you removed ${c.menos} ${pl(c.menos, '', '', 'line', 'lines')}` : `quitaste ${c.menos} ${pl(c.menos, 'línea', 'líneas', '', '')}`);
  if (JSON.stringify(prev.puertas) !== JSON.stringify(cur.puertas)) out.push(en ? 'you changed the rules' : 'cambiaste las reglas');
  if ((prev.nombre ?? '') !== (cur.nombre ?? '')) out.push(en ? 'you changed the profile name' : 'cambiaste el nombre del perfil');
  const estados = new Map<string, number>(); let origen = 0, nombres = 0;
  cur.ejemplares.forEach((e, i) => { const o = prev.ejemplares[i]; if (!o) return; if (o.estado !== e.estado) estados.set(e.estado, (estados.get(e.estado) ?? 0) + 1); if (o.origen !== e.origen) origen++; if ((o.nombre ?? '') !== (e.nombre ?? '')) nombres++; });
  for (const [estado, n] of estados) out.push(en ? `${n} ${n === 1 ? 'client moved' : 'clients moved'} to ${ESTADO_EN[estado] ?? estado}` : `${n} ${n === 1 ? 'cliente pasó' : 'clientes pasaron'} a ${estado}`);
  if (origen) out.push(en ? `you changed how ${origen === 1 ? '1 client' : `${origen} clients`} came in` : `cambiaste cómo llegó ${origen === 1 ? 'a 1 cliente' : `a ${origen} clientes`}`);
  if (nombres) out.push(en ? `you changed the name of ${nombres === 1 ? '1 client' : `${nombres} clients`}` : `cambiaste el nombre de ${nombres === 1 ? '1 cliente' : `${nombres} clientes`}`);
  const s = out.join(' · ');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}
const ESTADO_EN: Record<string, string> = { convertido: 'converted', 'en negociación': 'in negotiation', perdido: 'lost' };
