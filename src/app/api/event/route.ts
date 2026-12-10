import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';

const Body = z.object({
  id: z.string().uuid(), request_id: z.string().uuid(), kind: z.string(),
  scenario: z.enum(['live', 'demo']), payload: z.object({ draft_version: z.number().int() }),
});

export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) throw new ApiError(422, 'INVALID_INPUT', 'Invalid event');
  if (b.data.kind !== 'exported') throw new ApiError(409, 'FEATURE_NOT_ENABLED', 'Only "exported" events are enabled in V1');
  if (b.data.scenario !== 'live') throw new ApiError(422, 'INVALID_INPUT', 'Demo events are never stored');
  const db = admin();
  const { data: opp } = await db.from('repme_opportunities').select('id,approved_version,draft_version').eq('id', b.data.id).eq('user_id', user.id).maybeSingle();
  if (!opp) throw new ApiError(404, 'NOT_FOUND', 'Opportunity not found');
  if (opp.approved_version === null || opp.approved_version !== b.data.payload.draft_version) throw new ApiError(409, 'VERSION_CONFLICT', 'Only the approved version can be exported');
  const { error } = await db.from('repme_events').insert({ user_id: user.id, opportunity_id: opp.id, request_key: 'exported:' + b.data.request_id, scenario: 'live', kind: 'exported', payload: { draft_version: b.data.payload.draft_version } });
  if (error && error.code !== '23505') throw new ApiError(503, 'DB_ERROR', 'Could not record event');
  return NextResponse.json({ ok: true });
});
