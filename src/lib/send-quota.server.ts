import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { effectiveLimit, isFirstContactEvent, sendCeiling, sendQuotaFrom, type SendHealth, type SendQuota } from './send-quota';

/** Send/bounce history of one user (last 30 days + the very first send), the input of the ceiling. */
export async function sendHealthOf(db: SupabaseClient, userId: string): Promise<{ health: SendHealth; sentAts: string[] }> {
  const since30 = new Date(Date.now() - 30 * 86400_000).toISOString();
  const [{ data: ev }, { data: first }] = await Promise.all([
    db.from('repme_events').select('kind,created_at,payload').eq('user_id', userId).in('kind', ['sent', 'bounced']).gte('created_at', since30).order('created_at', { ascending: true }).limit(2000),
    db.from('repme_events').select('created_at').eq('user_id', userId).eq('kind', 'sent').order('created_at', { ascending: true }).limit(1),
  ]);
  const rows = ((ev ?? []) as { kind: string; created_at: string; payload?: unknown }[]).filter(e => isFirstContactEvent(e));
  const sent = rows.filter(e => e.kind === 'sent'); const bounced = rows.filter(e => e.kind === 'bounced');
  const t = (s?: string) => (s ? Date.parse(s) : null);
  return { sentAts: sent.map(e => e.created_at), health: { firstSentAt: t(first?.[0]?.created_at as string | undefined), sent30: sent.length, bounced30: bounced.length, lastBounceAt: t(bounced[bounced.length - 1]?.created_at) } };
}

export async function sendQuotaOf(db: SupabaseClient, userId: string): Promise<SendQuota> {
  const [{ data: prof }, h] = await Promise.all([db.from('repme_profiles').select('daily_contact_limit,send_cap_admin').eq('user_id', userId).maybeSingle(), sendHealthOf(db, userId)]);
  const { ceiling, reason } = sendCeiling(prof?.send_cap_admin as number | null | undefined, h.health);
  return { ...sendQuotaFrom(h.sentAts, effectiveLimit(prof?.daily_contact_limit, ceiling)), ceiling, ceiling_reason: reason };
}
