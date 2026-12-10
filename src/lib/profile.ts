import 'server-only';
import { admin } from './supabase-server';
import { ApiError } from './env.server';

export const SEED_PROFILE = {
  display_name: 'Javier Olivieri',
  bio: 'Ingeniero de software enfocado en agentes de IA y automatización. Me interesa intercambiar experiencias y explorar colaboraciones profesionales.',
  city: 'Rosario, Santa Fe, Argentina',
  goal: 'Conocer profesionales de agentes de IA o automatización en Rosario y proponer un café para intercambiar experiencias.',
  website: 'https://javierolivieri.com/es/', contact_url: null, mode: 'networking', batch_size: 2, daily_contact_limit: 2, frequency: 'manual',
};

export async function getOrSeedProfile(userId: string) {
  const db = admin();
  const { data, error } = await db.from('repme_profiles').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not read profile (is the SQL applied?)');
  if (data) return data;
  const { data: ins, error: e2 } = await db.from('repme_profiles').insert({ user_id: userId, ...SEED_PROFILE }).select('*').single();
  if (e2) throw new ApiError(503, 'DB_ERROR', 'Could not create profile');
  return ins;
}

export async function signedAvatar(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await admin().storage.from('avatars').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
