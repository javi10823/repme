import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { getOrCreateProfile } from '@/lib/profile';
import { planOf } from '@/lib/access';
import { draftForOpportunity } from '@/lib/draft';
import { recommendedOf } from '@/lib/contact-points';

export const runtime = 'nodejs';
const Body = z.object({
  id: z.string().uuid(),
  action: z.enum(['edit', 'approve', 'skip', 'undo_skip', 'add_contact', 'prepare_copy', 'set_status', 'set_note', 'do_not_contact', 'promote']),
  status: z.enum(['contacted', 'replied', 'meeting_confirmed', 'closed']).optional(), note: z.string().max(1000).optional(),
  expected_version: z.number().int().min(1),
  subject: z.string().max(120).nullable().optional(), body: z.string().max(2000).optional(),
});
const PLACEHOLDER = /\[[^\]]{1,40}\]|\{\{.*?\}\}|<[A-Za-z ]{2,30}>|\bXXX\b|lorem ipsum/i;
const strip = ({ user_id: _u, ...o }: Record<string, any>) => ({ ...o, strategy: o.strategy && Object.keys(o.strategy).length ? o.strategy : null });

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
  if (b.action === 'set_note') {
    const { data: upd } = await db.from('repme_opportunities').update({ note: (b.note ?? '').trim() || null }).eq('id', b.id).eq('user_id', user.id).select('*');
    return NextResponse.json(strip(upd![0]));
  }
  if (b.action === 'promote') {
    // "I do want to contact this person": reserve (over the 2-per-search cap) or pending-contact people with at least one valid channel become recommendations, with a draft written from the facts already saved.
    if (o.status === 'do_not_contact') throw new ApiError(409, 'DO_NOT_CONTACT', 'This person is on your do-not-contact list');
    if (o.decision === 'selected') return NextResponse.json(strip(o));
    if (o.decision !== 'reserve' && o.decision !== 'pending_contact') throw new ApiError(409, 'NOT_PROMOTABLE', 'Only people in reserve can be promoted');
    const points = ((o.contact_channels ?? []) as any[]).filter(c => c && c.kind);
    if (!points.length) throw new ApiError(409, 'NO_CHANNEL', 'No published contact channel for this person');
    if ((await planOf(user)) === 'waitlist') throw new ApiError(403, 'NOT_ENTITLED', 'Not available on your plan');
    const profile = await getOrCreateProfile(user);
    const rec = (o.recommended_channel as string | null) ?? recommendedOf(points as never);
    const draft = await draftForOpportunity({ ...(profile as Record<string, any>), user_id: user.id }, o, rec).catch(() => null);
    if (!draft) throw new ApiError(502, 'DRAFT_FAILED', 'Could not write the draft. Try again.');
    const { data: upd } = await db.from('repme_opportunities').update({
      decision: 'selected', reason_code: 'user_selected', reason_params: {}, skipped: false, status: 'candidate', contact_status: 'available', recommended_channel: rec,
      subject: draft.subject, body: draft.body, draft_version: 1, approved_version: null, review_status: 'needs_review', draft_trace_valid: true,
      next_action: 'Review and approve the outreach',
    }).eq('id', b.id).eq('user_id', user.id).select('*');
    return NextResponse.json(strip(upd![0]));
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
      if (b.status === 'meeting_confirmed') Object.assign(patch, { meeting_confirmed_at: now.toISOString(), next_action: null, next_action_at: null });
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
