/**
 * Buyer persona shape (docs/PLAN-LEADS-BUYER-PERSONA.md §3, §13.6, §16). Two layers (empresa, decisor) plus what is learned.
 * Every statement is a Claim with a level; the levels are enforced in code (validate-claims.ts), never by the model.
 * Nothing here is tied to one user's case: a persona is data any user can define (owner's vision, §16).
 */
import { z } from 'zod';

export const CLAIM_TIPOS = ['dato', 'dueño', 'inferencia'] as const;
export type ClaimTipo = (typeof CLAIM_TIPOS)[number];
export const ETAPAS = ['idea', 'recién iniciada', 'early revenue', 'crecimiento', 'consolidada'] as const;
export type Etapa = (typeof ETAPAS)[number];
export const ORIGENES = ['frío', 'referido', 'red', 'aviso'] as const;
export type Origen = (typeof ORIGENES)[number];
export const ESTADOS_EJEMPLAR = ['convertido', 'en negociación', 'perdido'] as const;
export type EstadoEjemplar = (typeof ESTADOS_EJEMPLAR)[number];

export const ClaimSchema = z.object({
  valor: z.string().trim().min(1).max(400),
  tipo: z.enum(CLAIM_TIPOS),
  fuente_ids: z.array(z.string().max(40)).max(6).default([]),
  cita: z.string().max(800).nullish(),
  confianza: z.enum(['alta', 'media', 'baja']).default('media'),
  sello: z.string().max(64).nullish(),   // set by the server on a `dato` the validator confirmed (seal.ts); never trusted from the client
});
export type Claim = z.infer<typeof ClaimSchema>;

const one = ClaimSchema.nullable().default(null);
const many = z.array(ClaimSchema).max(12).default([]);

export const ProfileSchema = z.object({
  empresa: z.object({
    rubro: one, pais: one, modelo: one,
    nombre: one,    // how the owner calls the client company; owner-written, only for display (never searched, never a verified fact)
    etapa: one,     // valor ∈ ETAPAS
    tamano: one,    // valor "min-max" (personas)
    financiacion: many, eventos: many, busquedas: many,
  }),
  decisor: z.object({ abre: one, evalua: one, firma: one }),
  dolores: many, disparadores: many, senales: many, objeciones: many,
  por_que_compro: many, vocabulario: many, anti_patrones: many, angulo: many,
});
export type Profile = z.infer<typeof ProfileSchema>;

/** Field paths, used by the validator to apply the maximum level per aspect (§13.6). */
export const SINGLE_FIELDS = ['empresa.rubro', 'empresa.pais', 'empresa.modelo', 'empresa.etapa', 'empresa.tamano', 'decisor.abre', 'decisor.evalua', 'decisor.firma'] as const;
export const LIST_FIELDS = ['empresa.financiacion', 'empresa.eventos', 'empresa.busquedas', 'dolores', 'disparadores', 'senales', 'objeciones', 'por_que_compro', 'vocabulario', 'anti_patrones', 'angulo'] as const;
export type FieldPath = (typeof SINGLE_FIELDS)[number] | (typeof LIST_FIELDS)[number];

/** Aspects that may reach `dato` (cited from a page RepMe read). Everything else tops out at `dueño` (owner material) or `inferencia`. */
export const DATO_OK = new Set<FieldPath>(['empresa.rubro', 'empresa.pais', 'empresa.etapa', 'empresa.tamano', 'empresa.financiacion', 'empresa.eventos', 'empresa.busquedas', 'decisor.abre', 'decisor.evalua', 'decisor.firma']);
/** Always editable hypotheses unless the owner wrote them: never `dato`. */
export const HYPOTHESIS_ONLY = new Set<FieldPath>(['dolores', 'objeciones', 'anti_patrones', 'angulo']);

/**
 * An exemplar (model client). Its only free text about the company is `nombre`: how the owner calls it, written by the owner, for
 * display only. It is never searched, never sent to the model and never part of the search spec (to-search.ts reads no exemplar).
 */
export const EjemplarSchema = z.object({
  nombre: z.string().trim().max(120).nullable().default(null),
  rubro: z.string().max(120).nullable().default(null),
  etapa: z.enum(ETAPAS).nullable().default(null),
  tamano: z.tuple([z.number().int().min(1), z.number().int().min(1)]).nullable().default(null),
  rol: z.string().max(120).nullable().default(null),
  pais: z.string().max(2).nullable().default(null),
  origen: z.enum(ORIGENES),
  estado: z.enum(ESTADOS_EJEMPLAR),
});
export type Ejemplar = z.infer<typeof EjemplarSchema>;

/**
 * Verifiable gates the owner sets for a persona. Labeling (label.ts) checks them in code; the model only weighs in on doubtful
 * cases. Geography is a filter here, never a persona of its own (§16).
 */
export const PuertasSchema = z.object({
  empleados: z.object({ min: z.number().int().min(0), max: z.number().int().min(1) }).nullable().default(null),
  antiguedad_min: z.number().int().min(0).max(200).nullable().default(null),
  paises: z.array(z.string().length(2)).max(30).default([]),
  etapas: z.array(z.enum(ETAPAS)).default([]),
  dueno_al_frente: z.boolean().nullable().default(null),
  it_max: z.number().int().min(0).nullable().default(null),
  rubros_excluidos: z.array(z.string().max(60)).max(40).default([]),
  rubros_incluidos: z.array(z.string().max(60)).max(40).default([]),
});
export type Puertas = z.infer<typeof PuertasSchema>;

export const PersonaSchema = z.object({
  codigo: z.string().regex(/^P-[A-Z0-9-]{2,30}$/),
  nombre: z.string().trim().min(1).max(120),
  puertas: PuertasSchema,
  perfil: ProfileSchema,
  ejemplares: z.array(EjemplarSchema).max(50).default([]),
});
export type Persona = z.infer<typeof PersonaSchema>;

export const emptyProfile = (): Profile => ProfileSchema.parse({ empresa: {}, decisor: {} });

/** Sectors blocked in code until the legal review (§13.7). Matched on the persona's rubro or a lead's. */
const SENSITIVE = /\b(salud|clinic|clínic|medic|médic|hospital|fertilidad|reproductiv|psicolog|psiquiatr|odontolog|laboratorio cl|farmac|health|fertility|therapy|terapia)/i;
export const isSensitiveSector = (text: string | null | undefined) => !!text && SENSITIVE.test(text);
