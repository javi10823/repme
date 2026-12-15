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
import { readCompanySite, searchCompanyWeb } from './research';
import { discoveryJson } from '../discovery/fetch';
import { bumpSourceStats, sourceAllowed } from '../source-control';
import { evidenceFootprint, validateProfile } from './validate-claims';
import { isSensitiveSector } from './schema';

export const EXTRACT_MAX_OUTPUT = 4000;

export async function analyzePersona(userId: string, owner: OwnerInput & { sitio?: string | null; rubro_declarado?: string | null }) {
  const fetcher = createFetcher({ timeoutMs: 6_000 });
  const site = owner.sitio?.trim() ? await readCompanySite(owner.sitio, fetcher, { signal: AbortSignal.timeout(20_000) }) : null;
  const pages = [...(site?.fuentes ?? [])];
  // Public pages about the company (Brave finds them, our reader reads them): 1–2 queries, ~0,01 USD, only if Brave is on in Admin → Fuentes.
  let web: Awaited<ReturnType<typeof searchCompanyWeb>> | null = null;
  if (site && !site.error && process.env.BRAVE_API_KEY && (await sourceAllowed('brave')).ok) {
    web = await searchCompanyWeb(owner.sitio!, owner.empresa, discoveryJson(), fetcher, { firstId: pages.length + 1, signal: AbortSignal.timeout(20_000) });
    pages.push(...web.fuentes);
    if (web.api_calls) void bumpSourceStats(userId, [{ id: 'brave', leads: web.fuentes.length, after_prefilter: web.fuentes.length, requests: web.api_calls, meta: { api_calls: web.api_calls } }]);
  }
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
    sitio_descartadas: [...(site?.descartadas ?? []), ...(web?.descartadas ?? [])], web: web ? { paginas: web.fuentes.length, busquedas: web.api_calls } : null, sitio_error: site?.error ?? null,
    redaccion: req.counts,
  };
}
