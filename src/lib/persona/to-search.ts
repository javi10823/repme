/**
 * personaToSearchSpec (docs/PLAN-LEADS-BUYER-PERSONA.md §4, §13.6): the "ficha de búsqueda", pure and free, neutral about the
 * source (no Apollo parameter names). It uses ONLY `dato` and `dueño` claims plus the owner's gates; inferences are counted, not used.
 * It is something to read and copy: it never runs a search (§ Alcance).
 */
import type { Claim, Persona } from './schema';

export type SearchSpec = {
  codigo: string; nombre: string;
  filtros: {
    paises: string[]; empleados: { min: number; max: number } | null; antiguedad_min: number | null; etapas: string[];
    dueno_al_frente: boolean | null; it_max: number | null; cargos: string[]; palabras_clave: string[];
  };
  exclusiones: string[];
  consultas_senales: { consulta: string; ventana_dias: number }[];
  angulo: string[];
  vocabulario: string[];
  omitidas_por_inferencia: number;
};

const usable = (c: Claim | null | undefined): c is Claim => !!c && (c.tipo === 'dato' || c.tipo === 'dueño');
const uniq = (xs: string[]) => [...new Set(xs.map(x => x.trim()).filter(Boolean))];

export function personaToSearchSpec(p: Pick<Persona, 'codigo' | 'nombre' | 'puertas' | 'perfil'>, ventanaDias = 180): SearchSpec {
  const f = p.perfil; const g = p.puertas;
  let skipped = 0;
  const take = (cs: (Claim | null)[]) => cs.filter(c => { if (c && !usable(c)) skipped++; return usable(c); }).map(c => c!.valor);
  const rubro = take([f.empresa.rubro]);
  const cargos = take([f.decisor.abre, f.decisor.evalua]);
  const vocab = take(f.vocabulario);
  const anti = take(f.anti_patrones);
  // Only what can be SEEN from outside in OTHER companies: public signals and job posts. The model client's own dated events
  // (an award, an opening) and its purchase triggers describe that one company; they stay in the profile as reference.
  const triggers = take([...f.senales, ...f.empresa.busquedas]);
  const angulo = take(f.angulo);
  take([...f.disparadores, ...f.empresa.eventos, ...f.dolores, ...f.objeciones, ...f.por_que_compro, f.empresa.pais, f.empresa.modelo, f.empresa.etapa, f.empresa.tamano, f.decisor.firma, ...f.empresa.financiacion]);
  // Keywords find look-alike companies: the industries the owner set in the gates; the client's own industry only when there are none.
  // The vocabulary is how the buyer talks (for the message), never a search term.
  // The client's own company name is for display only (never searched): if it slipped into an industry text, it is cut out.
  const propios = [f.empresa.nombre?.valor, ...(((p as { ejemplares?: { nombre?: string | null }[] }).ejemplares ?? []).map(e => e.nombre))].filter((n): n is string => !!n && n.trim().length >= 3);
  const sinNombre = (t: string) => propios.reduce((acc, n) => acc.replace(new RegExp(n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'gi'), ' '), t).replace(/\s*[:\-–,]\s*(?=[:\-–,]|$)/g, '').replace(/^\s*[:\-–,]\s*/, '').replace(/\s+/g, ' ').trim();
  const palabras = uniq((g.rubros_incluidos.length ? g.rubros_incluidos : rubro).map(sinNombre).filter(Boolean)).slice(0, 15);
  const rubroCtx = palabras[0] && palabras[0].length <= 30 ? palabras[0] : '';
  return {
    codigo: p.codigo, nombre: p.nombre,
    filtros: {
      paises: g.paises, empleados: g.empleados, antiguedad_min: g.antiguedad_min, etapas: g.etapas,
      dueno_al_frente: g.dueno_al_frente, it_max: g.it_max, cargos: uniq(cargos), palabras_clave: palabras,
    },
    exclusiones: uniq([...g.rubros_excluidos, ...anti]),
    consultas_senales: uniq(triggers).slice(0, 8).map(t => ({ consulta: rubroCtx ? `${t} · rubro: ${rubroCtx}` : t, ventana_dias: ventanaDias })),
    angulo: uniq(angulo),
    vocabulario: uniq(vocab),
    omitidas_por_inferencia: skipped,
  };
}

/** Copyable plain text of the spec (Spanish, the owner's working language). */
export function searchSpecText(s: SearchSpec): string {
  const L: string[] = [`Ficha de búsqueda · ${s.codigo} · ${s.nombre}`, '', 'Filtros'];
  const fl = s.filtros;
  if (fl.paises.length) L.push(`- Países: ${fl.paises.join(', ')}`);
  if (fl.empleados) L.push(`- Empleados: ${fl.empleados.min}–${fl.empleados.max}`);
  if (fl.antiguedad_min != null) L.push(`- Antigüedad: ${fl.antiguedad_min} años o más`);
  if (fl.etapas.length) L.push(`- Etapa: ${fl.etapas.join(', ')}`);
  if (fl.dueno_al_frente != null) L.push(`- ${fl.dueno_al_frente ? 'Con el dueño al frente' : 'Sin el dueño al frente'}`);
  if (fl.it_max != null) L.push(`- Área de IT: ${fl.it_max} personas o menos`);
  if (fl.cargos.length) L.push(`- Cargos: ${fl.cargos.join('; ')}`);
  if (fl.palabras_clave.length) L.push(`- Palabras clave: ${fl.palabras_clave.join(', ')}`);
  if (s.exclusiones.length) L.push('', 'Excluir', ...s.exclusiones.map(x => `- ${x}`));
  L.push('', 'Señales a buscar', ...(s.consultas_senales.length ? s.consultas_senales.map(q => `- ${q.consulta} (últimos ${q.ventana_dias} días)`) : ['- Ninguna confirmada: confirmá o agregá «Señales públicas» en la ficha (lo que se ve desde afuera: avisos, prensa, lanzamientos).']));
  if (s.angulo.length) L.push('', 'Ángulo del mensaje', ...s.angulo.map(x => `- ${x}`));
  if (s.vocabulario.length) L.push('', 'Vocabulario (para el mensaje)', `- ${s.vocabulario.join(', ')}`);
  const n = s.omitidas_por_inferencia;
  if (n) L.push('', n === 1 ? '1 afirmación sin confirmar no se usó (es una suposición).' : `${n} afirmaciones sin confirmar no se usaron (son suposiciones).`);
  return L.join('\n');
}
