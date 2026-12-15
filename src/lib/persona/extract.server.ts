import 'server-only';
/**
 * Runs the buyer persona analysis (docs/PLAN-LEADS-BUYER-PERSONA.md §3, §13, §17): read the company site with RepMe's own reader,
 * redact, ONE callAI without web search, then the claim validator decides every level. Nothing raw is stored: the pasted text,
 * the pages and the model output live only in this request. In dev-fixture mode the recorded answer is used (cost 0); with no key
 * and no fixtures callAI fails loudly, never a simulated success.
 */
import { randomBytes } from 'node:crypto';
import { zodTextFormat } from 'openai/helpers/zod';
import { AI } from '../ai';
import { callAI } from '../usage';
import { createFetcher } from '../safe-fetch';
import { ApiError } from '../env.server';
import { buildExtractRequest, INSTRUCTIONS, ModelProfile, type OwnerInput } from './extract';
import { readCompanySite } from './research';
import { evidenceFootprint, validateProfile } from './validate-claims';
import { isSensitiveSector } from './schema';

export const EXTRACT_MAX_OUTPUT = 4000;

export async function analyzePersona(userId: string, owner: OwnerInput & { sitio?: string | null; rubro_declarado?: string | null }) {
  const site = owner.sitio?.trim() ? await readCompanySite(owner.sitio, createFetcher({ timeoutMs: 6_000 }), { signal: AbortSignal.timeout(20_000) }) : null;
  const pages = site?.fuentes ?? [];
  const req = buildExtractRequest(owner, pages, randomBytes(9).toString('base64url'));
  if (!req.catalog.length) throw new ApiError(422, 'PERSONA_NO_SOURCES', site?.error ? `No pude leer el sitio (${site.error}) y no hay texto pegado ni notas.` : 'Pegá algo o escribí el sitio de la empresa.');
  if (owner.rubro_declarado && isSensitiveSector(owner.rubro_declarado)) throw new ApiError(422, 'PERSONA_SENSITIVE', 'El rubro salud está bloqueado hasta la revisión legal.');
  let resp;
  try {
    resp = await callAI({ kind: 'other', userId, label: 'persona:extract' }, {
      model: AI.model, instructions: INSTRUCTIONS, reasoning: { effort: 'low' }, store: false, max_output_tokens: EXTRACT_MAX_OUTPUT,
      input: req.input, text: { format: zodTextFormat(ModelProfile, 'perfil') },
    }, { parse: true, signal: AbortSignal.timeout(60_000) });
  } catch (e) {
    if ((e as { code?: string })?.code === 'dev_fixture_missing') throw e;
    throw new ApiError(502, 'PERSONA_FAILED', 'No se pudo analizar. Probá de nuevo.');
  }
  if (!resp.output_parsed) throw new ApiError(502, 'PERSONA_INVALID', 'La respuesta del análisis vino incompleta. Probá de nuevo.');
  const { profile, report } = validateProfile(resp.output_parsed, req.catalog);
  if (isSensitiveSector(profile.empresa.rubro?.valor)) throw new ApiError(422, 'PERSONA_SENSITIVE', 'El rubro salud está bloqueado hasta la revisión legal.');
  return {
    perfil: profile, report, huella: evidenceFootprint(profile),
    tecnologia: site?.tecnologia ?? [],
    fuentes: req.catalog.map(f => ({ id: f.id, tipo: f.tipo, url: f.url ?? null, etiqueta: f.etiqueta ?? null })),
    sitio_descartadas: site?.descartadas ?? [], sitio_error: site?.error ?? null,
    redaccion: req.counts,
  };
}
