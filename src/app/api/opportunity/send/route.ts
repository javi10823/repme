import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireOwner, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { accessTokenFor, buildRaw, fromHeader } from '@/lib/google';

export const runtime = 'nodejs';
const Body = z.object({ id: z.string().uuid(), expected_version: z.number().int().min(1) });
const PLACEHOLDER = /\[[^\]]{1,40}\]|\{\{.*?\}\}|<[A-Za-z ]{2,30}>|\bXXX\b|lorem ipsum/i;
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const strip = ({ user_id: _u, ...o }: Record<string, any>) => ({ ...o, strategy: o.strategy && Object.keys(o.strategy).length ? o.strategy : null });

/**
 * Send ONE approved email through the user's connected Gmail. Only on an explicit user click; the body is read from the DB
 * (never from the client); the recipient is a sourced channel of the opportunity (never from the client); once per draft version.
 */
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  requireOwner(user); // while the Google app is in testing mode
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', 'id (uuid) and expected_version required');
  const { id, expected_version } = parsed.data;
  const db = admin();
  const { data: o } = await db.from('repme_opportunities').select('*').eq('id', id).eq('user_id', user.id).maybeSingle();
  if (!o) throw new ApiError(404, 'NOT_FOUND', 'Opportunity not found');
  if (o.sent_at) throw new ApiError(409, 'ALREADY_SENT', 'This message was already sent');
  if (o.draft_version !== expected_version) throw new ApiError(409, 'VERSION_CONFLICT', 'This draft changed elsewhere. Reload to see the latest version.');

  // Channels are stored in recommendation order: the first sourced email is the recommended one. Old rows have no `sendable` flag.
  const channels = (o.contact_channels ?? []) as { kind: string; value: string; source_url: string | null; sendable?: boolean }[];
  const ch = channels.find(c => c.kind === 'email' && c.source_url && c.sendable !== false);
  const gatesOk = (o.gates as { passed: boolean; key: string }[]).filter(g => g.key !== 'direct_channel').every(g => g.passed);
  const sendable = o.decision === 'selected' && o.contact_status === 'available' && o.recommended_channel === 'email' && !!ch && gatesOk && !o.skipped
    && o.approved_version === o.draft_version && o.review_status === 'ready' && o.status === 'approved'
    && !!o.body?.trim() && !!o.subject?.trim() && !PLACEHOLDER.test(o.body) && !PLACEHOLDER.test(o.subject) && EMAIL.test(ch.value);
  if (!sendable) throw new ApiError(409, 'NOT_SENDABLE', 'This opportunity cannot be sent');

  // daily limit (events of kind 'sent' in the last 24 h)
  const { data: prof } = await db.from('repme_profiles').select('daily_contact_limit,display_name').eq('user_id', user.id).maybeSingle();
  const limit = Number(prof?.daily_contact_limit) || 10;
  const { count } = await db.from('repme_events').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('kind', 'sent').gte('created_at', new Date(Date.now() - 24 * 3600_000).toISOString());
  if ((count ?? 0) >= limit) throw new ApiError(429, 'DAILY_LIMIT', 'Daily sending limit reached');

  const { token, email: from } = await accessTokenFor(user.id);

  // idempotency lock: one 'sent' event per opportunity + draft version (unique request_key). Released only if Gmail did not send.
  const lockKey = `send:${o.id}:${o.draft_version}`;
  const lock = await db.from('repme_events').insert({ user_id: user.id, opportunity_id: o.id, request_key: lockKey, scenario: 'live', kind: 'sent', payload: { state: 'sending', to: ch!.value } });
  if (lock.error) throw new ApiError(409, 'ALREADY_SENT', 'This message was already sent or is being sent');

  let msg: { id?: string; threadId?: string } = {};
  try {
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ raw: buildRaw(fromHeader(prof?.display_name as string | undefined, from), ch!.value, o.subject, o.body) }), signal: AbortSignal.timeout(15000),
    });
    msg = await r.json().catch(() => ({}));
    if (!r.ok || !msg.id) {
      await db.from('repme_events').delete().eq('user_id', user.id).eq('request_key', lockKey);
      if (r.status === 401 || r.status === 403) { await db.from('repme_google_accounts').update({ needs_reconnect: true, last_error: `gmail_${r.status}` }).eq('user_id', user.id); throw Object.assign(new ApiError(409, 'GOOGLE_REAUTH', 'Gmail needs to be reconnected'), { logCtx: { status: r.status } }); }
      throw Object.assign(new ApiError(502, 'SEND_FAILED', 'Gmail did not accept the message'), { logCtx: { status: r.status } });
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    await db.from('repme_events').delete().eq('user_id', user.id).eq('request_key', lockKey);
    throw Object.assign(new ApiError(502, 'SEND_FAILED', 'Could not send the message'), { logCtx: { reason: e instanceof Error ? e.name : 'error' } });
  }

  const sentAt = new Date().toISOString();
  await db.from('repme_events').update({ payload: { state: 'sent', to: ch!.value, gmail_message_id: msg.id, gmail_thread_id: msg.threadId ?? null } }).eq('user_id', user.id).eq('request_key', lockKey);
  const { data: upd } = await db.from('repme_opportunities').update({ status: 'contacted', contacted_at: sentAt, next_action: 'Follow up if there is no reply', next_action_at: new Date(Date.now() + 7 * 86400_000).toISOString(), sent_at: sentAt, sent_to: ch!.value, gmail_message_id: msg.id, gmail_thread_id: msg.threadId ?? null })
    .eq('id', o.id).eq('user_id', user.id).select('*');
  return NextResponse.json(strip(upd?.[0] ?? { ...o, status: 'contacted', sent_at: sentAt, sent_to: ch!.value }));
});
