/**
 * Buyer personas / "Clientes modelo" (docs/PLAN-LEADS-BUYER-PERSONA.md §17). Owner only.
 * GET: the user's personas with their search spec, evidence footprint and level. GET ?id=…&versions=1: version history.
 * POST { action: 'preview' }: redacted preview of what would go to the model (free, nothing stored).
 * POST { action: 'analyze' }: reads the company site + ONE OpenAI call; returns the validated profile, nothing stored.
 * POST { action: 'save' }: new immutable version. POST { action: 'label' }: deterministic label of a lead against the personas.
 * DELETE ?id=…: deletes a persona and its versions.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle, requireOwner, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { buildExtractRequest, MAX_NOTES, MAX_PASTED } from '@/lib/persona/extract';
import { analyzePersona } from '@/lib/persona/extract.server';
import { deletePersona, listPersonas, personaVersions, savePersona, summary } from '@/lib/persona/store.server';
import { personaToSearchSpec, searchSpecText } from '@/lib/persona/to-search';
import { labelLead } from '@/lib/persona/label';
import { ETAPAS } from '@/lib/persona/schema';

// The persona reader visits client sites, many in Latin America that geolocate the visitor: read them from São Paulo so they
// answer in their own language (a US server gets the English copy). Owner-only route, the extra latency to the database is fine.
export const preferredRegion = 'gru1';

export const runtime = 'nodejs';
export const maxDuration = 90;

const Owner = z.object({
  nombre: z.string().trim().min(1).max(120),
  sitio: z.string().trim().max(300).nullish(),
  texto: z.string().max(MAX_PASTED * 5).nullish(),
  por_que_compro: z.string().max(MAX_NOTES).nullish(), objeciones: z.string().max(MAX_NOTES).nullish(), otras_notas: z.string().max(MAX_NOTES).nullish(),
  empresa: z.string().trim().max(120).nullish(),
  nombres_a_redactar: z.array(z.string().max(120)).max(20).default([]),
});
const Body = z.discriminatedUnion('action', [
  Owner.extend({ action: z.literal('preview') }),
  Owner.extend({ action: z.literal('analyze'), consentimiento: z.literal(true) }),
  z.object({ action: z.literal('save'), persona: z.unknown(), change_reason: z.string().trim().min(1).max(400), report: z.unknown().optional(), version_esperada: z.number().int().min(0).optional() }),
  z.object({ action: z.literal('label'), lead: z.object({
    empleados: z.number().int().nullish(), fundada: z.number().int().nullish(), pais: z.string().max(2).nullish(), etapa: z.enum(ETAPAS).nullish(),
    dueno_al_frente: z.boolean().nullish(), it_personas: z.number().int().nullish(), rubro: z.string().max(200).nullish(),
  }) }),
]);

async function owner(req: Request) { const { user } = await requireUser(req); requireOwner(user); return user; }

export const GET = handle(async (req: Request) => {
  const user = await owner(req);
  const url = new URL(req.url); const id = url.searchParams.get('id');
  if (id && url.searchParams.get('versions')) return NextResponse.json({ versions: await personaVersions(user.id, id) });
  const ps = await listPersonas(user.id);
  return NextResponse.json({ personas: ps.map(p => { const spec = personaToSearchSpec(p); return { ...p, ...summary(p), spec, spec_text: searchSpecText(spec) }; }) });
});

export const POST = handle(async (req: Request) => {
  const user = await owner(req);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', 'Datos inválidos');
  const b = parsed.data;
  if (b.action === 'preview') {
    const r = buildExtractRequest(b, [], 'preview');
    return NextResponse.json({ pegado: r.redacted.pegado, notas: r.redacted.notas, redaccion: r.counts });
  }
  if (b.action === 'analyze') return NextResponse.json(await analyzePersona(user.id, b));
  if (b.action === 'save') {
    try { return NextResponse.json(await savePersona(user.id, b.persona, b.change_reason, (b.report as never) ?? null, b.version_esperada)); }
    catch (e) { if (e instanceof z.ZodError) throw new ApiError(422, 'INVALID_INPUT', 'El perfil tiene datos inválidos'); throw e; }
  }
  const ps = await listPersonas(user.id);
  return NextResponse.json(labelLead(b.lead, ps, new Date().getUTCFullYear()));
});

export const DELETE = handle(async (req: Request) => {
  const user = await owner(req);
  const id = new URL(req.url).searchParams.get('id');
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(422, 'INVALID_INPUT', 'Falta el id');
  await deletePersona(user.id, id);
  return NextResponse.json({ ok: true });
});
