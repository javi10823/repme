import 'server-only';
/**
 * Buyer persona storage (migration 031; docs/PLAN-LEADS-BUYER-PERSONA.md §2). Versions are immutable: saving = a new version with a
 * reason. Without the migration every call fails with PERSONA_MIGRATION (503) and the rest of the app is unaffected.
 */
import { admin } from '../supabase-server';
import { huellasDeDatos, selloValido } from './seal';
import { ApiError, env } from '../env.server';
import { isSensitiveSector, PersonaSchema, ProfileSchema, type Persona } from './schema';
import { redact } from './redact';
import { evidenceFootprint, personaLevel, sanitizeOnSave, type ValidationReport } from './validate-claims';

export type StoredPersona = Persona & { id: string; status: string; version: number; updated_at: string };

function dbErr(error: { code?: string; message?: string } | null): never {
  if (error?.code === '42P01' || /does not exist|schema cache/i.test(error?.message ?? '')) throw new ApiError(503, 'PERSONA_MIGRATION', 'Falta aplicar supabase/migrations/031_buyer_personas.sql en Supabase.');
  throw new ApiError(503, 'DB_ERROR', 'No se pudo leer o guardar el perfil.');
}

export async function listPersonas(userId: string): Promise<StoredPersona[]> {
  const db = admin();
  const { data, error } = await db.from('repme_buyer_personas').select('id,codigo,nombre,status,puertas,current_version,updated_at').eq('user_id', userId).neq('status', 'archived').order('codigo');
  if (error) dbErr(error);
  if (!data?.length) return [];
  const { data: vs, error: e2 } = await db.from('repme_buyer_persona_versions').select('persona_id,version,profile,ejemplares').in('persona_id', data.map(d => d.id));
  if (e2) dbErr(e2);
  return data.map(d => {
    const v = (vs ?? []).find(x => x.persona_id === d.id && x.version === d.current_version);
    const parsed = PersonaSchema.safeParse({ codigo: d.codigo, nombre: d.nombre, puertas: d.puertas ?? {}, perfil: v?.profile ?? { empresa: {}, decisor: {} }, ejemplares: v?.ejemplares ?? [] });
    if (!parsed.success) return null;
    return { ...parsed.data, id: d.id, status: d.status, version: d.current_version, updated_at: d.updated_at };
  }).filter((x): x is StoredPersona => !!x);
}

/**
 * Saves a persona as its next version. `expectedVersion` is what the form was opened on: 0 = a new persona (the code must be free,
 * otherwise saving would overwrite an existing one), n = a new version on top of n (refused if someone saved in between).
 * Left undefined it keeps the old behavior (no check), so callers can adopt it one at a time.
 */
export async function savePersona(userId: string, input: unknown, changeReason: string, report: ValidationReport | null = null, expectedVersion?: number): Promise<{ id: string; version: number }> {
  const parsed = PersonaSchema.parse(input);
  // The owner-written client name is display-only but still never keeps contact data or ID numbers.
  const p = { ...parsed, ejemplares: parsed.ejemplares.map(e => ({ ...e, nombre: e.nombre ? redact(e.nombre).text.trim().slice(0, 120) || null : null })) };
  if (isSensitiveSector(p.perfil.empresa.rubro?.valor) || [...(p.puertas.rubros_incluidos ?? []), ...p.ejemplares.map(e => e.rubro ?? '')].some(r => isSensitiveSector(r))) {
    throw new ApiError(422, 'PERSONA_SENSITIVE', 'El rubro salud está bloqueado hasta la revisión legal.');
  }
  const reason = changeReason.trim().slice(0, 400) || 'sin motivo';
  const db = admin();
  const { data: existing, error } = await db.from('repme_buyer_personas').select('id,current_version').eq('user_id', userId).eq('codigo', p.codigo).maybeSingle();
  if (error) dbErr(error);
  const current = (existing?.current_version as number | undefined) ?? 0;
  if (expectedVersion !== undefined && expectedVersion !== current) {
    throw new ApiError(409, 'PERSONA_CONFLICT', expectedVersion === 0 ? `Ya existe un cliente modelo con el código ${p.codigo}. Elegí otro código o abrilo y creá una versión nueva.` : 'Hay una versión más nueva de este cliente modelo (guardada en otra pestaña). Recargá para verla antes de guardar.');
  }
  // A `dato` is kept only with the server's seal or if it is already stored for this perfil; a made-up quote becomes «dueño».
  let guardados = new Set<string>();
  if (existing?.id && current > 0) {
    const { data: v } = await db.from('repme_buyer_persona_versions').select('profile').eq('persona_id', existing.id).eq('version', current).maybeSingle();
    const prev = ProfileSchema.safeParse(v?.profile); if (prev.success) guardados = huellasDeDatos(prev.data);
  }
  const perfil = sanitizeOnSave(p.perfil, { verificar: (campo, c) => selloValido(env.secretKey, campo, c), confiables: guardados });
  let id = existing?.id as string | undefined; const version = current + 1;
  if (!id) {
    const { data, error: e } = await db.from('repme_buyer_personas').insert({ user_id: userId, codigo: p.codigo, nombre: p.nombre, puertas: p.puertas, current_version: 0 }).select('id').single();
    if (e || !data) dbErr(e);
    id = data.id as string;
  }
  // The report also keeps the rules and the name as they were in this version (the versions table has no columns for them).
  const reportSlim = { ...(report ? { dato: report.dato, dueno: report.dueno, inferencia: report.inferencia, bajados: report.bajados, descartados: report.descartados.length } : {}), snapshot: { nombre: p.nombre, puertas: p.puertas } };
  const { error: e3 } = await db.from('repme_buyer_persona_versions').insert({ persona_id: id, version, profile: perfil, ejemplares: p.ejemplares, report: reportSlim, change_reason: reason });
  if (e3) { if (e3.code === '23505') throw new ApiError(409, 'PERSONA_CONFLICT', 'Hay una versión más nueva de este cliente modelo (guardada en otra pestaña). Recargá para verla antes de guardar.'); dbErr(e3); }
  const { error: e4 } = await db.from('repme_buyer_personas').update({ nombre: p.nombre, puertas: p.puertas, current_version: version, status: 'active', updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId);
  if (e4) dbErr(e4);
  return { id, version };
}

export async function personaVersions(userId: string, id: string) {
  const db = admin();
  const { data: own, error } = await db.from('repme_buyer_personas').select('id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (error) dbErr(error);
  if (!own) throw new ApiError(404, 'NOT_FOUND', 'Perfil no encontrado');
  const { data, error: e2 } = await db.from('repme_buyer_persona_versions').select('version,change_reason,report,created_at,profile,ejemplares').eq('persona_id', id).order('version', { ascending: false });
  if (e2) dbErr(e2);
  return data ?? [];
}

export async function deletePersona(userId: string, id: string): Promise<void> {
  const { error } = await admin().from('repme_buyer_personas').delete().eq('id', id).eq('user_id', userId);
  if (error) dbErr(error);
}

/** For the account export: everything stored about the user's personas (no raw sources are ever stored). Empty if the table is missing. */
export async function exportPersonas(userId: string) {
  const db = admin();
  const { data, error } = await db.from('repme_buyer_personas').select('*').eq('user_id', userId);
  if (error || !data?.length) return [];
  const { data: vs } = await db.from('repme_buyer_persona_versions').select('*').in('persona_id', data.map(d => d.id));
  return data.map(d => ({ ...d, versions: (vs ?? []).filter(v => v.persona_id === d.id) }));
}

export const summary = (p: StoredPersona) => ({ huella: evidenceFootprint(p.perfil), nivel: personaLevel(p.ejemplares) });
