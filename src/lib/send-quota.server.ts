import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendQuotaFrom, type SendQuota } from './send-quota';

export async function sendQuotaOf(db: SupabaseClient, userId: string): Promise<SendQuota> {
  const [{ data: prof }, { data: ev }] = await Promise.all([
    db.from('repme_profiles').select('daily_contact_limit').eq('user_id', userId).maybeSingle(),
    db.from('repme_events').select('created_at').eq('user_id', userId).eq('kind', 'sent').gte('created_at', new Date(Date.now() - 24 * 3600_000).toISOString()).order('created_at', { ascending: true }),
  ]);
  return sendQuotaFrom(((ev ?? []) as { created_at: string }[]).map(e => e.created_at), prof?.daily_contact_limit);
}
