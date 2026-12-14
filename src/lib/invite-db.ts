import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Takes one use of an invitation code atomically (compare-and-swap on the counter). false = unknown, used up or expired. */
export async function takeInviteUse(db: SupabaseClient, code: string): Promise<boolean> {
  const { data: inv } = await db.from('repme_invites').select('code,uses,max_uses,expires_at').eq('code', code).maybeSingle();
  if (!inv || inv.uses >= inv.max_uses || (inv.expires_at && new Date(inv.expires_at) < new Date())) return false;
  const { data: took } = await db.from('repme_invites').update({ uses: inv.uses + 1 }).eq('code', code).eq('uses', inv.uses).select('code');
  return !!took?.length;
}

/** Gives a use back (failed sign-up, abandoned account). Never goes below 0. */
export async function releaseInviteUse(db: SupabaseClient, code: string): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const { data: inv } = await db.from('repme_invites').select('uses').eq('code', code).maybeSingle();
    if (!inv || inv.uses <= 0) return;
    const { data } = await db.from('repme_invites').update({ uses: inv.uses - 1 }).eq('code', code).eq('uses', inv.uses).select('code');
    if (data?.length) return;
  }
}
