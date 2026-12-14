import { NextResponse } from 'next/server';
import { searchCityOf, searchPlaceOf } from '@/lib/geo-steps';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { getOrCreateProfile } from '@/lib/profile';
import { guardSpend, pageReadQuota, planOf, regenDraftQuota } from '@/lib/access';
import { draftForOpportunity, meetCtxOf, schedulingForRow } from '@/lib/draft';
import { hasDirect, recommendedOf, type ContactPoint } from '@/lib/contact-points';
import { isMissingColumn, rereadContacts, withChannelGate } from '@/lib/contact-refresh';
import { safePhotoUrl } from '@/lib/page-extract';
import { createFetcher } from '@/lib/safe-fetch';
import { log } from '@/lib/log';
import { personStyle, msgChannelOf, polishDraft, signatureFor } from '@/lib/style';
import type { User } from '@supabase/supabase-js';

export const runtime = 'nodejs';
const Body = z.object({
  id: z.string().uuid(),
  action: z.enum(['edit', 'approve', 'skip', 'undo_skip', 'add_contact', 'prepare_copy', 'set_status', 'set_note', 'do_not_contact', 'promote', 'refresh_contacts', 'feedback', 'set_outcome', 'bounced', 'regenerate_draft']),
  outcome: z.enum(['collab', 'keep_in_touch', 'no_match']).optional(),
  reason: z.enum(['not_my_field', 'wrong_city', 'not_relevant', 'bad_data', 'other']).optional(),
  status: z.enum(['contacted', 'replied', 'meeting_confirmed', 'closed']).optional(), note: z.string().max(1000).optional(),
  /** regenerate_draft: write the message for THIS channel (it becomes the draft's channel); default = the current one. */
  channel: z.string().max(20).optional(),
  expected_version: z.number().int().min(1),
  subject: z.string().max(120).nullable().optional(), body: z.string().max(2000).optional(),
});
const PLACEHOLDER = /\[[^\]]{1,40}\]|\{\{.*?\}\}|<[A-Za-z ]{2,30}>|\bXXX\b|lorem ipsum/i;
const strip = ({ user_id: _u, ...o }: Record<string, any>) => ({ ...o, strategy: o.strategy && Object.keys(o.strategy).length ? o.strategy : null, photo_url: safePhotoUrl(o.photo_url) });
const LOCKED = new Set(['contacted', 'replied', 'meeting_proposed', 'meeting_confirmed', 'closed', 'do_not_contact']);

/**
 * Re-reads the person's public pages (page reader, no OpenAI) and saves the merged channels. Returns the updated row, or null when
 * nothing was read (quota, nothing new). Existing channels are kept. `strict`: quota problems are errors (explicit button) instead of
 * a silent skip (promote). Logs only counts, never URLs or values.
 */
async function refreshChannels(user: User, o: Record<string, any>, strict: boolean): Promise<{ row: Record<string, any>; added: number } | null> {
  const q = await pageReadQuota(user);
  if (q !== 'ok') {
    log('warn', 'api', q === 'limit' ? 'PAGE_READ_LIMIT' : 'PAGE_READ_QUOTA_ERROR', 'On-demand page read not done', { user_id: user.id, reason: q });
    if (!strict) return null;
    if (q === 'limit') throw new ApiError(429, 'PAGE_READ_LIMIT', 'You reached today\'s limit of contact searches');
    throw new ApiError(503, 'PAGE_READ_UNAVAILABLE', 'Contact search is not available right now');
  }
  const r = await rereadContacts(o as never, createFetcher(), { budgetMs: 8_000 });
  log('info', 'api', 'PAGE_READER', 'On-demand page read finished', { user_id: user.id, count: r.stats.pages, ok: r.stats.ok, failed: r.stats.failed + r.stats.blocked, rows: r.added.length, duration_ms: r.stats.ms });
  if (!r.added.length && !r.photo.changed) return null;
  const patch: Record<string, unknown> = {};
  if (r.added.length) {
    const email = r.channels.find(c => c.kind === 'email');
    Object.assign(patch, {
      contact_channels: r.channels, contact_status: 'available', gates: withChannelGate(o.gates, r.channels),
      email: email?.value ?? o.email ?? null, email_status: email ? 'published' : (o.email_status ?? 'unavailable'),
    });
    if (o.decision !== 'selected') patch.recommended_channel = r.recommended;
  }
  // Photo link from the person's own page (revalidated in nextPhoto; an existing one is kept when the new read finds none).
  if (r.photo.changed) patch.photo_url = r.photo.photo_url;
  let { data: upd, error } = await admin().from('repme_opportunities').update(patch).eq('id', o.id).eq('user_id', user.id).select('*');
  if (error && 'photo_url' in patch && isMissingColumn(error)) {
    // Migration 012 not applied yet: save the channels without the photo instead of losing them.
    delete patch.photo_url;
    if (!Object.keys(patch).length) return null;
    ({ data: upd } = await admin().from('repme_opportunities').update(patch).eq('id', o.id).eq('user_id', user.id).select('*'));
  }
  return upd?.[0] ? { row: upd[0], added: r.added.length } : null;
}

export const PATCH = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '));
  const b = parsed.data;
  const db = admin();
  const { data: o } = await db.from('repme_opportunities').select('*').eq('id', b.id).eq('user_id', user.id).maybeSingle();
  if (!o) throw new ApiError(404, 'NOT_FOUND', 'Opportunity not found');
  if (b.action === 'add_contact') throw new ApiError(409, 'FEATURE_NOT_ENABLED', 'Manual contact is not enabled in V1');
  const FOLLOW_UP_DAYS = 7;
  const isPipeline = o.status === 'contacted' || o.status === 'replied' || o.status === 'meeting_confirmed';
  if (b.action === 'bounced') {
    // The user says the email bounced: that address is never offered again, the person goes back to "to contact" with the next best channel (if any).
    if (o.status !== 'contacted') throw new ApiError(409, 'INVALID_TRANSITION', 'Only a sent email can be marked as bounced');
    const sentTo = String(o.sent_to ?? '').toLowerCase();
    const chans = ((o.contact_channels ?? []) as ContactPoint[]).map(c => c.kind === 'email' && (!sentTo || String(c.value).toLowerCase() === sentTo) ? { ...c, sendable: false, confidence: 'low', bounced: true } : c);
    const usable = chans.filter(c => c.kind && (c.kind !== 'email' || (c as { sendable?: boolean }).sendable !== false));
    const rec = recommendedOf(usable as ContactPoint[]);
    const { data: upd } = await db.from('repme_opportunities').update({ contact_channels: chans, recommended_channel: rec, status: 'candidate', contacted_at: null, sent_at: null, sent_to: null, approved_version: null, review_status: 'needs_review', draft_version: o.draft_version + 1, next_action: null, next_action_at: null, email_status: 'unavailable' }).eq('id', b.id).eq('user_id', user.id).select('*');
    await db.from('repme_events').insert({ user_id: user.id, opportunity_id: o.id, request_key: `bounced:${o.id}:${Date.now()}`, scenario: 'live', kind: 'bounced', payload: {} });
    return NextResponse.json(strip(upd![0]));
  }
  if (b.action === 'set_outcome') {
    // How the meeting went (marked by the user; nothing is inferred). Only after a confirmed meeting.
    if (!b.outcome) throw new ApiError(422, 'INVALID_INPUT', 'outcome required');
    if (o.status !== 'meeting_confirmed' && !(o.status === 'closed' && o.meeting_confirmed_at)) throw new ApiError(409, 'INVALID_TRANSITION', 'Mark the meeting first');
    const { data: upd } = await db.from('repme_opportunities').update({ outcome: b.outcome }).eq('id', b.id).eq('user_id', user.id).select('*');
    await db.from('repme_events').insert({ user_id: user.id, opportunity_id: o.id, request_key: `outcome:${o.id}:${Date.now()}`, scenario: 'live', kind: 'outcome', payload: { outcome: b.outcome } });
    return NextResponse.json(strip(upd![0]));
  }
  if (b.action === 'set_note') {
    const { data: upd } = await db.from('repme_opportunities').update({ note: (b.note ?? '').trim() || null }).eq('id', b.id).eq('user_id', user.id).select('*');
    return NextResponse.json(strip(upd![0]));
  }
  if (b.action === 'promote') {
    // "I do want to contact this person": reserve (over the 2-per-search cap) or pending-contact people with at least one valid channel become recommendations, with a draft written from the facts already saved.
    if (o.status === 'do_not_contact') throw new ApiError(409, 'DO_NOT_CONTACT', 'This person is on your do-not-contact list');
    if (o.decision === 'selected' && (o.body ?? '').trim()) return NextResponse.json(strip(o)); // selected without a draft falls through: the model sometimes returns no message, so this writes it
    if (o.decision !== 'reserve' && o.decision !== 'pending_contact' && o.decision !== 'selected') throw new ApiError(409, 'NOT_PROMOTABLE', 'Only people in reserve can be promoted');
    if ((await planOf(user)) === 'waitlist') throw new ApiError(403, 'NOT_ENTITLED', 'Not available on your plan');
    let cur: Record<string, any> = o;
    // No channel, or no email/WhatsApp yet: read the person's own public pages first (their published channel may be there).
    if (!hasDirect(((o.contact_channels ?? []) as ContactPoint[]).filter(c => c && c.kind))) {
      const fresh = await refreshChannels(user, o, false).catch(() => null);
      if (fresh) cur = fresh.row;
    }
    const points = ((cur.contact_channels ?? []) as any[]).filter(c => c && c.kind);
    if (!points.length) throw new ApiError(409, 'NO_CHANNEL', 'No published contact channel for this person');
    await guardSpend(user); // writing the draft calls OpenAI: respect the pause switch and the monthly budget (no search quota used)
    const profile = await getOrCreateProfile(user);
    const rec = (cur.recommended_channel as string | null) ?? recommendedOf(points as never);
    const draft = await draftForOpportunity({ ...(profile as Record<string, any>), user_id: user.id }, cur, rec).catch(() => null);
    if (!draft) throw new ApiError(502, 'DRAFT_FAILED', 'Could not write the draft. Try again.');
    const { data: upd } = await db.from('repme_opportunities').update({
      decision: 'selected', reason_code: 'user_selected', reason_params: {}, skipped: false, status: 'candidate', contact_status: 'available', recommended_channel: rec,
      subject: draft.subject, body: draft.body, draft_version: 1, approved_version: null, review_status: 'needs_review', draft_trace_valid: true,
      next_action: 'Review and approve the outreach',
    }).eq('id', b.id).eq('user_id', user.id).select('*');
    return NextResponse.json(strip(upd![0]));
  }
  if (b.action === 'regenerate_draft') {
    // "Rewrite with AI": a NEW, more specific version of the message, written from the facts already saved (nothing new is researched).
    // The previous text comes from the database, never from the client. Paid call: spend guard + 10/day per user. Approval is invalidated.
    if (LOCKED.has(o.status)) throw new ApiError(409, 'NOT_EDITABLE', 'This person was already contacted or is on your do-not-contact list');
    if (o.decision !== 'selected' || o.skipped || !(o.body ?? '').trim()) throw new ApiError(409, 'NOT_EDITABLE', 'Only recommended people with a draft can be rewritten');
    if (o.draft_version !== b.expected_version) throw new ApiError(409, 'VERSION_CONFLICT', 'This draft changed elsewhere. Reload to see the latest version.');
    if ((await planOf(user)) === 'waitlist') throw new ApiError(403, 'NOT_ENTITLED', 'Not available on your plan');
    await guardSpend(user);
    const quota = await regenDraftQuota(user);
    const kinds = ((o.contact_channels ?? []) as { kind?: string }[]).map(c => c?.kind);
    const rec = (b.channel ?? o.recommended_channel) as string | null; // only a channel this person really has: never invented
    if (b.channel && !kinds.includes(b.channel)) throw new ApiError(422, 'INVALID_INPUT', 'channel not available for this person');
    const profile = await getOrCreateProfile(user);
    const draft = await draftForOpportunity({ ...(profile as Record<string, any>), user_id: user.id }, o, rec, { label: 'regenerate_draft', previous: { subject: o.subject, body: o.body }, version: o.draft_version }).catch(() => null);
    if (draft?.unchanged) { await quota.refund().catch(() => {}); throw new ApiError(409, 'DRAFT_UNCHANGED', 'The AI could not write a clearly different version from the saved facts'); }
    if (!draft) { await quota.refund().catch(() => {}); throw new ApiError(502, 'DRAFT_FAILED', 'Could not write the draft. Try again.'); }
    const { data: upd } = await db.from('repme_opportunities').update({
      subject: draft.subject, body: draft.body, recommended_channel: rec, draft_version: o.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate', draft_trace_valid: true,
    }).eq('id', b.id).eq('user_id', user.id).eq('draft_version', b.expected_version).select('*');
    if (!upd?.length) { await quota.refund().catch(() => {}); throw new ApiError(409, 'VERSION_CONFLICT', 'This draft changed elsewhere. Reload to see the latest version.'); }
    return NextResponse.json(strip(upd[0]));
  }
  if (b.action === 'refresh_contacts') {
    // "Search for contact again": re-read the person's public pages (no OpenAI). Never for sent/closed/do-not-contact rows.
    if (LOCKED.has(o.status)) throw new ApiError(409, 'NOT_REFRESHABLE', 'This person was already contacted or is on your do-not-contact list');
    if (o.decision === 'rejected') throw new ApiError(409, 'NOT_REFRESHABLE', 'Only people in your list can be refreshed');
    if ((await planOf(user)) === 'waitlist') throw new ApiError(403, 'NOT_ENTITLED', 'Not available on your plan');
    const fresh = await refreshChannels(user, o, true);
    if (!fresh) return NextResponse.json(strip(o));
    let row = fresh.row;
    // A recommended person whose draft is not sent yet: switch to the better channel and re-shape the SAME draft for it (no LLM).
    // An email draft without a subject stays incomplete until the user writes one (approval requires it).
    const better = recommendedOf(row.contact_channels as never);
    if (row.decision === 'selected' && better && better !== row.recommended_channel && (row.status === 'candidate' || row.status === 'approved') && row.body) {
      const profile = await getOrCreateProfile(user) as Record<string, any>;
      const st = personStyle(searchPlaceOf(profile as never), (profile.run_language === 'en' ? 'en' : 'es'), { name: row.full_name, role: row.role, organization: row.organization });
      const p = polishDraft(better === 'email' ? row.subject : null, row.body, { channel: msgChannelOf(better), lang: st.lang, signature: signatureFor(profile as never), keep: [row.full_name, row.organization ?? '', row.place ?? '', String(profile.city ?? ''), searchCityOf(profile as never)], scheduling: schedulingForRow(profile, row), meet: meetCtxOf(profile, row) });
      const { data: upd } = await db.from('repme_opportunities').update({
        recommended_channel: better, subject: better === 'email' ? p.subject : null, body: p.body,
        draft_version: row.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate',
      }).eq('id', b.id).eq('user_id', user.id).eq('draft_version', row.draft_version).select('*');
      if (upd?.[0]) row = upd[0];
    }
    return NextResponse.json(strip(row));
  }
  if (b.action === 'feedback') {
    // "Not a good recommendation": a coded reason (no free text) saved on the row plus a quality event. Also skips the person unless already contacted/advanced.
    if (!b.reason) throw new ApiError(422, 'INVALID_INPUT', 'reason required');
    if (o.decision !== 'selected') throw new ApiError(409, 'NOT_RECOMMENDED', 'Only recommended people can be rated');
    if (o.feedback_reason) return NextResponse.json(strip(o));
    if (o.draft_version !== b.expected_version) throw new ApiError(409, 'VERSION_CONFLICT', 'This draft changed elsewhere. Reload to see the latest version.');
    const patch: Record<string, unknown> = { feedback_reason: b.reason };
    if ((o.status === 'candidate' || o.status === 'approved') && !o.skipped) Object.assign(patch, { skipped: true, draft_version: o.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate' });
    const { data: upd } = await db.from('repme_opportunities').update(patch).eq('id', b.id).eq('user_id', user.id).eq('draft_version', b.expected_version).is('feedback_reason', null).select('*');
    if (!upd?.length) throw new ApiError(409, 'VERSION_CONFLICT', 'This draft changed elsewhere. Reload to see the latest version.');
    await db.from('repme_events').insert({ user_id: user.id, opportunity_id: o.id, request_key: `feedback:${o.id}:${Date.now()}`, scenario: 'live', kind: 'bad_recommendation', payload: { reason: b.reason } });
    return NextResponse.json(strip(upd[0]));
  }
  if (b.action === 'do_not_contact') {
    // Permanent: the search engine reads this (identity_key) and never proposes the person again; copy/send/approve are blocked.
    const { data: upd } = await db.from('repme_opportunities').update({ status: 'do_not_contact', next_action_at: null, next_action: null, approved_version: null, review_status: 'needs_review' }).eq('id', b.id).eq('user_id', user.id).select('*');
    await db.from('repme_events').insert({ user_id: user.id, opportunity_id: o.id, request_key: `dnc:${o.id}`, scenario: 'live', kind: 'do_not_contact', payload: {} });
    return NextResponse.json(strip(upd![0]));
  }
  if (b.action === 'set_status') {
    if (!b.status) throw new ApiError(422, 'INVALID_INPUT', 'status required');
    if (o.status === 'do_not_contact') throw new ApiError(409, 'DO_NOT_CONTACT', 'This person is on your do-not-contact list');
    const now = new Date();
    const patch: Record<string, unknown> = { status: b.status };
    if (b.status === 'contacted') {
      // "I sent it" (after copying or sending by hand). Only an approved, current draft can be marked as sent.
      if (!(o.status === 'approved' && o.approved_version === o.draft_version) && o.status !== 'contacted') throw new ApiError(409, 'NOT_APPROVED', 'Approve the current version before marking it as sent');
      Object.assign(patch, { contacted_at: o.contacted_at ?? now.toISOString(), next_action: 'Follow up if there is no reply', next_action_at: new Date(now.getTime() + FOLLOW_UP_DAYS * 86400_000).toISOString() });
    } else {
      if (!isPipeline) throw new ApiError(409, 'INVALID_TRANSITION', 'Mark it as sent first');
      if (b.status === 'replied') Object.assign(patch, { replied_at: now.toISOString(), next_action: null, next_action_at: null });
      if (b.status === 'meeting_confirmed') Object.assign(patch, { meeting_confirmed_at: now.toISOString(), replied_at: o.replied_at ?? now.toISOString(), next_action: null, next_action_at: null });
      if (b.status === 'closed') Object.assign(patch, { next_action: null, next_action_at: null });
    }
    const { data: upd } = await db.from('repme_opportunities').update(patch).eq('id', b.id).eq('user_id', user.id).select('*');
    const kind = b.status === 'replied' ? 'reply' : b.status;
    await db.from('repme_events').insert({ user_id: user.id, opportunity_id: o.id, request_key: `status:${o.id}:${b.status}:${now.getTime()}`, scenario: 'live', kind, payload: {} });
    return NextResponse.json(strip(upd![0]));
  }
  if (o.status === 'do_not_contact') throw new ApiError(409, 'DO_NOT_CONTACT', 'This person is on your do-not-contact list');
  if (o.draft_version !== b.expected_version) throw new ApiError(409, 'VERSION_CONFLICT', 'This draft changed elsewhere. Reload to see the latest version.');

  const channels = (o.contact_channels ?? []) as { kind: string; source_url: string | null }[];
  const channelOk = o.decision === 'selected' && o.contact_status === 'available' && channels.some(c => c.kind === o.recommended_channel && c.source_url);
  const gatesOk = (o.gates as { passed: boolean; key: string }[]).filter(g => g.key !== 'direct_channel').every(g => g.passed);
  const textOk = (subject: string | null, body: string | null) => {
    if (!body?.trim() || PLACEHOLDER.test(body) || (subject && PLACEHOLDER.test(subject))) return false;
    return o.recommended_channel === 'email' ? !!subject?.trim() : !subject;
  };

  if (b.action === 'prepare_copy') {
    if (o.approved_version !== o.draft_version || o.review_status !== 'ready') throw new ApiError(409, 'NOT_APPROVED', 'Approve the current version before copying');
    if (o.skipped || !channelOk || !gatesOk) throw new ApiError(409, 'NOT_COPYABLE', 'This opportunity can no longer be copied');
    await getOrCreateProfile(user);
    return NextResponse.json(strip(o));
  }

  const patch: Record<string, unknown> = {};
  if (b.action === 'edit') {
    if (o.decision !== 'selected') throw new ApiError(409, 'NOT_EDITABLE', 'Only selected opportunities have a draft');
    if (b.body === undefined) throw new ApiError(422, 'INVALID_INPUT', 'body required');
    Object.assign(patch, { body: b.body, subject: o.recommended_channel === 'email' ? (b.subject ?? o.subject) : null,
      draft_version: o.draft_version + 1, review_status: 'needs_review', approved_version: null, status: 'candidate', draft_trace_valid: false });
  } else if (b.action === 'approve') {
    if (!channelOk || !gatesOk || o.skipped) throw new ApiError(409, 'NOT_APPROVABLE', 'Gates, channel or skip state block approval');
    if (!textOk(o.subject, o.body)) throw new ApiError(422, 'INVALID_DRAFT', 'Draft is empty, has placeholders, or has a wrong subject for its channel');
    Object.assign(patch, { approved_version: o.draft_version, review_status: 'ready', status: 'approved' });
  } else {
    Object.assign(patch, { skipped: b.action === 'skip', draft_version: o.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate' });
  }
  const { data: upd } = await db.from('repme_opportunities').update(patch).eq('id', b.id).eq('user_id', user.id).eq('draft_version', b.expected_version).select('*');
  if (!upd?.length) throw new ApiError(409, 'VERSION_CONFLICT', 'This draft changed elsewhere. Reload to see the latest version.');
  return NextResponse.json(strip(upd[0]));
});

/** Remove a person from the user's list (privacy). Not allowed for do-not-contact rows: those are kept so the person is never proposed again. */
export const DELETE = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(422, 'INVALID_INPUT', 'id required');
  const db = admin();
  const { data: o } = await db.from('repme_opportunities').select('id,status').eq('id', id).eq('user_id', user.id).maybeSingle();
  if (!o) throw new ApiError(404, 'NOT_FOUND', 'Opportunity not found');
  if (o.status === 'do_not_contact') throw new ApiError(409, 'KEEP_BLOCK', 'Kept so this person is never proposed again');
  await db.from('repme_opportunities').delete().eq('id', id).eq('user_id', user.id);
  return NextResponse.json({ ok: true });
});
