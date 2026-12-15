import 'server-only';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { ApiError } from './env.server';
import { admin } from './supabase-server';
import { isMissingColumn } from './contact-refresh';
import { getOrCreateProfile } from './profile';
import { isRemoteRow } from './draft';
import { retargetBookingLines } from './booking-link';
import { toVideoCall } from './style';
import { detectLang } from './followups';
import { inPersonUrlOf, schedulingUrlOf } from './geo-steps';

type Row = Record<string, any>;
export type PolicyResult = { online_only: boolean; cleaned: number; back_to_review: number; skipped: number };

export async function getBookingPolicy(user: User): Promise<{ online_only: boolean }> {
  const p = (await getOrCreateProfile(user)) as Row;
  return { online_only: !!p.scheduling_online_only };
}

/**
 * Guarda la opción "solo reuniones online" (nunca se ofrece café presencial). Al ACTIVARLA se reescriben los borradores que todavía no se enviaron
 * (primer contacto sin enviar y respuestas sin contestar) de las personas con las que iba a ser café: el café pasa a videollamada y el link de agenda
 * pasa a ser el de la videollamada. Lo que cambia vuelve a revisión (nunca se manda un texto que el dueño no vio). Lo ya enviado no se toca.
 */
export async function setBookingPolicy(user: User, on: boolean): Promise<PolicyResult> {
  const db = admin();
  const { error } = await db.from('repme_profiles').update({ scheduling_online_only: on }).eq('user_id', user.id);
  if (error) throw isMissingColumn(error) ? new ApiError(503, 'MIGRATION_PENDING', 'Apply migration 029 (supabase/migrations/029_scheduling_online_only.sql)') : new ApiError(503, 'DB_ERROR', 'Could not save the setting');
  const res: PolicyResult = { online_only: on, cleaned: 0, back_to_review: 0, skipped: 0 };
  if (!on) return res;
  const profile = { ...((await getOrCreateProfile(user)) as Row), scheduling_online_only: true };
  // The setting is already saved; a problem rewriting old drafts must not make the switch look broken (they are rewritten again on every Gmail review).
  try { await retargetOpps(db, user.id, profile, res); } catch { res.skipped++; }
  try { await cleanReplyDrafts(db, user.id, profile, res); } catch { res.skipped++; }
  return res;
}

type Fix = (subject: string | null, body: string) => { subject: string | null; body: string; changed: boolean };
const fixerFor = (profile: Row): Fix | null => {
  if (!profile.scheduling_online_only) return null;
  const cafe = inPersonUrlOf(profile as never); const video = schedulingUrlOf(profile as never); const userCity = String(profile.city ?? '');
  return (subject, body) => {
    const lang = detectLang(body, '');
    const r = retargetBookingLines(body, cafe && cafe !== video ? cafe : null, video);
    const v = toVideoCall(subject, r.body, lang, userCity);
    return { subject: v.subject, body: v.body, changed: v.body !== body || (subject ?? null) !== (v.subject ?? null) };
  };
};

/** Primer contacto sin enviar de personas con las que iba a ser café: pasa a videollamada con el link online. Idempotente. */
export async function retargetOpps(db: ReturnType<typeof admin>, userId: string, base: Row, res: PolicyResult = { online_only: true, cleaned: 0, back_to_review: 0, skipped: 0 }): Promise<PolicyResult> {
  const fix = fixerFor(base); if (!fix) return res;
  const classify = { ...base, scheduling_online_only: false }; // ¿era café antes de la opción?
  const { data: opps } = await db.from('repme_opportunities').select('*').eq('user_id', userId).is('sent_at', null).in('status', ['candidate', 'approved']).not('body', 'is', null).limit(500);
  const todo = ((opps ?? []) as Row[]).filter(o => !isRemoteRow(classify, o)).map(o => ({ o, r: fix(o.recommended_channel === 'email' ? (o.subject ?? null) : null, String(o.body)) })).filter(x => x.r.changed);
  // 8 at a time: the switch answers fast even with many drafts.
  for (let i = 0; i < todo.length; i += 8) {
    await Promise.all(todo.slice(i, i + 8).map(async ({ o, r }) => {
      const wasApproved = o.approved_version != null;
      const { data: upd } = await db.from('repme_opportunities').update({ body: r.body, ...(o.recommended_channel === 'email' ? { subject: r.subject } : {}), draft_version: o.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate' }).eq('id', o.id).eq('user_id', userId).eq('draft_version', o.draft_version).select('id');
      if (upd?.length) { res.cleaned++; if (wasApproved) res.back_to_review++; } else res.skipped++;
    }));
  }

  return res;
}

/** Respuestas sin contestar de personas presenciales: lo mismo (café -> videollamada y link online). Idempotente; se llama también en cada revisión de Gmail. */
export async function cleanReplyDrafts(db: ReturnType<typeof admin>, userId: string, base: Row, res: PolicyResult = { online_only: true, cleaned: 0, back_to_review: 0, skipped: 0 }): Promise<PolicyResult> {
  const fix = fixerFor(base); if (!fix) return res;
  const classify = { ...base, scheduling_online_only: false };
  const { data: fus, error: fe } = await db.from('repme_followups').select('*').eq('user_id', userId).eq('kind', 'reply').is('answered_at', null).not('reply_body', 'is', null);
  if (!fe && fus?.length) {
    const { data: fo } = await db.from('repme_opportunities').select('*').eq('user_id', userId).in('id', (fus as Row[]).map(f => f.opportunity_id));
    const byId = new Map(((fo ?? []) as Row[]).map(o => [o.id as string, o]));
    for (const f of fus as Row[]) {
      const o = byId.get(f.opportunity_id); if (!o || isRemoteRow(classify, o)) continue;
      const r = fix(null, String(f.reply_body));
      if (!r.changed) continue;
      const { data: upd } = await db.from('repme_followups').update({ reply_body: r.body, draft_version: (f.draft_version ?? 0) + 1 }).eq('id', f.id).eq('user_id', userId).eq('draft_version', f.draft_version ?? 0).select('id');
      if (upd?.length) res.cleaned++; else res.skipped++;
    }
  }
  return res;
}
