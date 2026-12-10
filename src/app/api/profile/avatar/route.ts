import { NextResponse } from 'next/server';
import { admin, bearer, handle, requireUser, userClient } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { getOrSeedProfile, signedAvatar } from '@/lib/profile';

export const runtime = 'nodejs';
const MAX = 2 * 1024 * 1024;

function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { mime: 'image/webp', ext: 'webp' };
  return null;
}

// Storage operations run AS the user (their JWT) so the bucket RLS policies are enforced.
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const file = (await req.formData().catch(() => null))?.get('file');
  if (!(file instanceof File)) throw new ApiError(422, 'INVALID_INPUT', 'Attach an image as "file"');
  if (file.size > MAX) throw new ApiError(422, 'FILE_TOO_LARGE', 'Photo must be 2 MB or less');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) throw new ApiError(422, 'INVALID_TYPE', 'Photo must be a JPG, PNG or WebP image');
  const profile = await getOrSeedProfile(user.id);
  const sb = userClient(bearer(req));
  const path = `${user.id}/avatar-${Date.now()}.${kind.ext}`;
  const up = await sb.storage.from('avatars').upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (up.error) throw new ApiError(503, 'STORAGE_ERROR', 'Could not upload the photo');
  const { data, error } = await admin().from('repme_profiles').update({ avatar_path: path }).eq('user_id', user.id).select('*').single();
  if (error) { await sb.storage.from('avatars').remove([path]); throw new ApiError(503, 'DB_ERROR', 'Could not save avatar'); }
  if (profile.avatar_path) await sb.storage.from('avatars').remove([profile.avatar_path as string]);
  return NextResponse.json({ profile: { ...data, avatar_url: await signedAvatar(path) } });
});

export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const p = await getOrSeedProfile(user.id);
  return NextResponse.json({ avatar_path: p.avatar_path, avatar_url: await signedAvatar(p.avatar_path as string | null) });
});

export const DELETE = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const p = await getOrSeedProfile(user.id);
  if (p.avatar_path) {
    const r = await userClient(bearer(req)).storage.from('avatars').remove([p.avatar_path as string]);
    if (r.error) throw new ApiError(503, 'STORAGE_ERROR', 'Could not delete the photo');
  }
  const { data, error } = await admin().from('repme_profiles').update({ avatar_path: null }).eq('user_id', user.id).select('*').single();
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not update profile');
  return NextResponse.json({ profile: { ...data, avatar_url: null } });
});
