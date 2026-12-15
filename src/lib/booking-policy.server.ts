import 'server-only';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { ApiError } from './env.server';
import { admin } from './supabase-server';
import { isMissingColumn } from './contact-refresh';
import { getOrCreateProfile } from './profile';
import { isRemoteRow } from './draft';
import { stripBookingLines } from './booking-link';
import { inPersonUrlOf, schedulingUrlOf } from './geo-steps';

type Row = Record<string, any>;
export type PolicyResult = { online_only: boolean; cleaned: number; back_to_review: number; skipped: number };

export async function getBookingPolicy(user: User): Promise<{ online_only: boolean }> {
  const p = (await getOrCreateProfile(user)) as Row;
  return { online_only: !!p.scheduling_online_only };
}

/**
 * Guarda la opción "link de agenda solo en videollamadas". Al ACTIVARLA se limpian los borradores que todavía no se enviaron
 * (primer contacto sin enviar y respuestas sin contestar) de las personas presenciales: solo las líneas de agenda que RepMe misma agregó.
 * Lo que cambia vuelve a revisión (nunca se manda un texto que el dueño no vio). Lo ya enviado no se toca. Al desactivar no se re-inserta nada.
 */
export async function setBookingPolicy(user: User, on: boolean): Promise<PolicyResult> {
  const db = admin();
  const { error } = await db.from('repme_profiles').update({ scheduling_online_only: on }).eq('user_id', user.id);
  if (error) throw isMissingColumn(error) ? new ApiError(503, 'MIGRATION_PENDING', 'Apply migration 029 (supabase/migrations/029_scheduling_online_only.sql)') : new ApiError(503, 'DB_ERROR', 'Could not save the setting');
  const res: PolicyResult = { online_only: on, cleaned: 0, back_to_review: 0, skipped: 0 };
  if (!on) return res;
  const profile = { ...((await getOrCreateProfile(user)) as Row), scheduling_online_only: true };
  const urls = [schedulingUrlOf(profile as never), inPersonUrlOf(profile as never)];
  if (!urls.some(Boolean)) return res;

  const { data: opps } = await db.from('repme_opportunities').select('*').eq('user_id', user.id).is('sent_at', null).in('status', ['candidate', 'approved']).not('body', 'is', null).limit(500);
  for (const o of (opps ?? []) as Row[]) {
    if (isRemoteRow(profile, o)) continue;
    const r = stripBookingLines(String(o.body), urls);
    if (!r.removed) continue;
    const wasApproved = o.approved_version != null;
    const { data: upd } = await db.from('repme_opportunities').update({ body: r.body, draft_version: o.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate' }).eq('id', o.id).eq('user_id', user.id).eq('draft_version', o.draft_version).select('id');
    if (upd?.length) { res.cleaned++; if (wasApproved) res.back_to_review++; } else res.skipped++;
  }

  const replies = await cleanReplyDrafts(db, user.id, profile);
  res.cleaned += replies.cleaned; res.skipped += replies.skipped;
  return res;
}

/**
 * Respuestas sin contestar (Seguimientos) a personas presenciales: con la opción "link solo online" activa se les quitan las líneas de agenda que RepMe misma agregó.
 * Idempotente y sin IA. Corre al activar la opción y al final de cada revisión de Gmail (así los borradores viejos también quedan limpios).
 */
export async function cleanReplyDrafts(db: SupabaseClient, userId: string, profile: Row): Promise<{ cleaned: number; skipped: number }> {
  const out = { cleaned: 0, skipped: 0 };
  if (!profile.scheduling_online_only) return out;
  const urls = [schedulingUrlOf(profile as never), inPersonUrlOf(profile as never)];
  if (!urls.some(Boolean)) return out;
  const { data: fus, error: fe } = await db.from('repme_followups').select('*').eq('user_id', userId).eq('kind', 'reply').is('answered_at', null).not('reply_body', 'is', null);
  if (fe || !fus?.length) return out;
  const { data: fo } = await db.from('repme_opportunities').select('*').eq('user_id', userId).in('id', (fus as Row[]).map(f => f.opportunity_id));
  const byId = new Map(((fo ?? []) as Row[]).map(o => [o.id as string, o]));
  for (const f of fus as Row[]) {
    const o = byId.get(f.opportunity_id); if (!o || isRemoteRow(profile, o)) continue;
    const r = stripBookingLines(String(f.reply_body), urls);
    if (!r.removed) continue;
    const { data: upd } = await db.from('repme_followups').update({ reply_body: r.body, draft_version: (f.draft_version ?? 0) + 1 }).eq('id', f.id).eq('user_id', userId).eq('draft_version', f.draft_version ?? 0).select('id');
    if (upd?.length) out.cleaned++; else out.skipped++;
  }
  return out;
}
