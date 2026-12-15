import 'server-only';
/**
 * Buyer persona storage (migration 031; docs/PLAN-LEADS-BUYER-PERSONA.md §2). Versions are immutable: saving = a new version with a
 * reason. Without the migration every call fails with PERSONA_MIGRATION (503) and the rest of the app is unaffected.
 */
import { admin } from '../supabase-server';
import { ApiError } from '../env.server';
import { PersonaSchema, type Persona } from './schema';
import { evidenceFootprint, personaLevel, sanitizeOnSave, type ValidationReport } from './validate-claims';

export type StoredPersona = Persona & { id: string; status: string; version: number; updated_at: string };

function dbErr(error: { code?: string; message?: string } | null): never {
  if (error?.code === '42P01' || /does not exist|schema cache/i.test(error?.message ?? '')) throw new ApiError(503, 'PERSONA_MIGRATION', 'Falta aplicar supabase/migrations/031_buyer_personas.sql en Supabase.');
  throw new ApiError(503, 'DB_ERROR', 'No se pudo leer o guardar el cliente modelo.');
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

export async function savePersona(userId: string, input: unknown, changeReason: string, report: ValidationReport | null = null): Promise<{ id: string; version: number }> {
  const p = PersonaSchema.parse(input);
  const perfil = sanitizeOnSave(p.perfil);
  const reason = changeReason.trim().slice(0, 400) || 'sin motivo';
  const db = admin();
  const { data: existing, error } = await db.from('repme_buyer_personas').select('id,current_version').eq('user_id', userId).eq('codigo', p.codigo).maybeSingle();
  if (error) dbErr(error);
  let id = existing?.id as string | undefined; const version = (existing?.current_version ?? 0) + 1;
  if (!id) {
    const { data, error: e } = await db.from('repme_buyer_personas').insert({ user_id: userId, codigo: p.codigo, nombre: p.nombre, puertas: p.puertas, current_version: 0 }).select('id').single();
    if (e || !data) dbErr(e);
    id = data.id as string;
  }
  const reportSlim = report ? { dato: report.dato, dueno: report.dueno, inferencia: report.inferencia, bajados: report.bajados, descartados: report.descartados.length } : null;
  const { error: e3 } = await db.from('repme_buyer_persona_versions').insert({ persona_id: id, version, profile: perfil, ejemplares: p.ejemplares, report: reportSlim, change_reason: reason });
  if (e3) dbErr(e3);
  const { error: e4 } = await db.from('repme_buyer_personas').update({ nombre: p.nombre, puertas: p.puertas, current_version: version, status: 'active', updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId);
  if (e4) dbErr(e4);
  return { id, version };
}

export async function personaVersions(userId: string, id: string) {
  const db = admin();
  const { data: own, error } = await db.from('repme_buyer_personas').select('id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (error) dbErr(error);
  if (!own) throw new ApiError(404, 'NOT_FOUND', 'Cliente modelo no encontrado');
  const { data, error: e2 } = await db.from('repme_buyer_persona_versions').select('version,change_reason,report,created_at').eq('persona_id', id).order('version', { ascending: false });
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
