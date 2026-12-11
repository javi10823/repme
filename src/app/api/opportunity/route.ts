import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { getOrCreateProfile } from '@/lib/profile';

export const runtime = 'nodejs';
const Body = z.object({
  id: z.string().uuid(),
  action: z.enum(['edit', 'approve', 'skip', 'undo_skip', 'add_contact', 'prepare_copy']),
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
