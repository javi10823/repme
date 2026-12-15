/**
 * Curated catalogue of regulatory changes (see regulacion.ts). Empty on purpose: add an entry only with its official source and date, after
 * reading the rule yourself. Example of the shape (NOT real, do not copy):
 *   { rubros: ['industria'], titulo: 'Ejemplo: nuevo régimen de facturación', fecha: '2026-01-15', vigencia: '2026-07-01', fuente_url: 'https://www.argentina.gob.ar/ejemplo' }
 */
import type { CambioRegulatorio } from './regulacion';

export const REGULACION: CambioRegulatorio[] = [];
