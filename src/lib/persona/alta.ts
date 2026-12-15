/** Pure helpers of the "Nuevo perfil / Agregar cliente / Volver a analizar" form: what goes to the API, when Analizar is on, and the steps. */
import { MAX_NOTES } from './extract';

/** The first guided question goes in `otras_notas`; this prefix makes the model place it under disparadores (buildExtractRequest adds «Notas: » before it). */
export const PREFIJO_ANTES = 'Qué pasó antes de comprar: ';
/** Room left for what the owner types so that prefix + text never exceeds the API limit (the server rejects over MAX_NOTES). */
export const MAX_ANTES = MAX_NOTES - PREFIJO_ANTES.length;
/** The counter «N / 1.500» only shows from here on. */
export const AVISO_DESDE = 1200;

export type TextosAlta = { sitio: string; texto: string; antes: string; porQue: string; obj: string };

/** `otras_notas` for the API: empty when the owner wrote nothing (the prefix alone is never sent). */
export function otrasNotas(antes: string): string {
  const t = antes.trim().slice(0, MAX_ANTES);
  return t ? PREFIJO_ANTES + t : '';
}

/** The object sent to `preview` and `analyze`. */
export function armarOwner(i: TextosAlta & { nombre: string; nombres: string[]; empresa: string }) {
  return { nombre: i.nombre, sitio: i.sitio, texto: i.texto, por_que_compro: i.porQue, objeciones: i.obj, otras_notas: otrasNotas(i.antes), nombres_a_redactar: i.nombres, empresa: i.empresa.trim() || null };
}

/** Analizar needs the consent, nothing running, and at least one source of information. */
export function puedeAnalizar(i: TextosAlta & { consent: boolean; ocupado: boolean }): boolean {
  if (i.ocupado || !i.consent) return false;
  return [i.sitio, i.texto, i.antes, i.porQue, i.obj].some(s => s.trim());
}

/** Counter text «N / 1.500» only once the box passes 1.200 characters. */
export function contador(n: number, max: number): string | null {
  return n > AVISO_DESDE ? `${n.toLocaleString('es-AR')} / ${max.toLocaleString('es-AR')}` : null;
}

export type Paso = 1 | 2 | 3;
export const PASOS: { n: Paso; titulo: string }[] = [{ n: 1, titulo: 'El cliente' }, { n: 2, titulo: 'Revisá' }, { n: 3, titulo: 'Reglas y guardar' }];
/** Name and code are asked only when the perfil is new; «Seguir sin analizar» only when there is already a perfil to review. */
export const pideNombreYCodigo = (base: unknown) => !base;
export const puedeSeguirSinAnalizar = (base: unknown) => !!base;
/** A step is reachable when it is 1, or when there is a perfil to review. */
export const pasoAlcanzable = (paso: Paso, hayPerfil: boolean) => paso === 1 || hayPerfil;
