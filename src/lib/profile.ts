import 'server-only';
import type { User } from '@supabase/supabase-js';
import { admin } from './supabase-server';
import { ApiError } from './env.server';

/** Demo/fixture profile for the offline mock only. Never written to the database for a real user. */
export const SEED_PROFILE = {
  display_name: 'Javier Olivieri',
  bio: 'Software engineer focused on AI agents and automation. I like to exchange experiences and explore professional collaborations.',
  city: 'Rosario, Santa Fe, Argentina',
  goal: 'Meet AI agent and automation professionals in Rosario and suggest a coffee to swap experiences.',
  website: 'https://javierolivieri.com/es/', contact_url: null, mode: 'networking', batch_size: 2, daily_contact_limit: 10, frequency: 'manual',
};

const nameFor = (u: User) => {
  const m = (u.user_metadata ?? {}) as Record<string, unknown>;
  const n = String(m.full_name ?? m.name ?? '').trim() || (u.email ?? '').split('@')[0] || 'RepMe';
  return n.slice(0, 120);
};

/** Reads the user's profile; a first-time user gets an EMPTY profile (never someone else's data) and goes through onboarding. */
export async function getOrCreateProfile(user: User) {
  const db = admin();
  const { data, error } = await db.from('repme_profiles').select('*').eq('user_id', user.id).maybeSingle();
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not read profile (is the SQL applied?)');
  if (data) return data;
  const { data: ins, error: e2 } = await db.from('repme_profiles')
    .insert({ user_id: user.id, display_name: nameFor(user), bio: '', city: '', goal: '', mode: 'networking', batch_size: 2, daily_contact_limit: 10, frequency: 'manual' })
    .select('*').single();
  if (e2) {
    const { data: again } = await db.from('repme_profiles').select('*').eq('user_id', user.id).maybeSingle(); // lost a race with a parallel request
    if (again) return again;
    throw new ApiError(503, 'DB_ERROR', 'Could not create profile');
  }
  return ins;
}

export async function signedAvatar(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await admin().storage.from('avatars').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
