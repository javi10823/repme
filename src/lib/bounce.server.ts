import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { recommendedOf, type ContactPoint } from './contact-points';

/**
 * Marks a sent email as bounced: that address is never offered again and the person goes back to "to contact" with the next best channel (if any).
 * Shared by the manual "It bounced" button and by the automatic detection of Gmail delivery-failure messages. Returns the updated row (or null).
 */
export async function markBounced(db: SupabaseClient, userId: string, o: Record<string, any>, requestKey?: string): Promise<Record<string, any> | null> {
  const sentTo = String(o.sent_to ?? '').toLowerCase();
  const chans = ((o.contact_channels ?? []) as ContactPoint[]).map(c => c.kind === 'email' && (!sentTo || String(c.value).toLowerCase() === sentTo) ? { ...c, sendable: false, confidence: 'low', bounced: true } : c);
  const usable = chans.filter(c => c.kind && (c.kind !== 'email' || (c as { sendable?: boolean }).sendable !== false));
  const rec = recommendedOf(usable as ContactPoint[]);
  const { data: upd } = await db.from('repme_opportunities').update({ contact_channels: chans, recommended_channel: rec, status: 'candidate', contacted_at: null, sent_at: null, sent_to: null, approved_version: null, review_status: 'needs_review', draft_version: o.draft_version + 1, next_action: null, next_action_at: null, email_status: 'unavailable' }).eq('id', o.id).eq('user_id', userId).select('*');
  await db.from('repme_events').insert({ user_id: userId, opportunity_id: o.id, request_key: requestKey ?? `bounced:${o.id}:${Date.now()}`, scenario: 'live', kind: 'bounced', payload: {} });
  return upd?.[0] ?? null;
}
