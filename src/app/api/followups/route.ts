import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireOwner, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { autoDraftNew, confirmMeeting, syncMeetings, postponeFollowup, prepareFollowUp, sendFollowUp, followupCounts, threadConversation, whatsappOpened, dismissFollowup, draftReply, editReply, listFollowups, readAccess, reviewFollowups, sendReply } from '@/lib/followups.server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('review') }),
  z.object({ action: z.literal('draft'), opportunity_id: z.string().uuid() }),
  z.object({ action: z.literal('edit'), opportunity_id: z.string().uuid(), subject: z.string().min(1).max(200), body: z.string().min(1).max(4000) }),
  z.object({ action: z.literal('send'), opportunity_id: z.string().uuid(), expected_version: z.number().int().min(0) }),
  z.object({ action: z.literal('dismiss'), opportunity_id: z.string().uuid(), close: z.boolean().optional(), answered_elsewhere: z.boolean().optional() }),
  z.object({ action: z.literal('followup_prepare'), opportunity_id: z.string().uuid(), kind: z.enum(['follow_up', 'close']) }),
  z.object({ action: z.literal('followup_send'), opportunity_id: z.string().uuid(), kind: z.enum(['follow_up', 'close']), subject: z.string().min(1).max(200), body: z.string().min(1).max(4000) }),
  z.object({ action: z.literal('postpone'), opportunity_id: z.string().uuid() }),
  z.object({ action: z.literal('whatsapp_opened'), opportunity_id: z.string().uuid(), number: z.string().regex(/^\d{8,15}$/) }),
  z.object({ action: z.literal('thread'), opportunity_id: z.string().uuid() }),
  z.object({ action: z.literal('confirm_meeting'), opportunity_id: z.string().uuid() }),
]);

/** The list ("Seguimientos"). Owner only (Gmail sending/reading is owner-only while the Google app is Internal). Does not call Gmail: the review is explicit (POST review). */
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  requireOwner(user);
  const db = admin();
  if (new URL(req.url).searchParams.get('counts') === '1') return NextResponse.json(await followupCounts(db, user.id));
  const [list, acc] = await Promise.all([listFollowups(db, user.id), readAccess(db, user.id)]);
  return NextResponse.json({ ...list, gmail: { connected: acc.connected, can_read: acc.canRead, can_calendar: acc.canCalendar, needs_reconnect: acc.needsReconnect } });
});

/** Actions. Nothing here sends anything except `send`, which the UI only calls from the owner's "Aprobar y enviar" click. */
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  requireOwner(user);
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) throw new ApiError(422, 'INVALID_INPUT', p.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '));
  const b = p.data;
  if (b.action === 'review') {
    const t0 = Date.now();
    const res = await reviewFollowups(admin(), user.id);
    // New replies: the agent already leaves the answer written (a few cents, capped by the daily quota); only a click on "Aprobar y enviar" sends it.
    const drafted = res.replies > 0 && Date.now() - t0 < 25_000 ? await autoDraftNew(admin(), user, 2).catch(() => 0) : 0;
    // New: meetings people booked (Calendar, read only). A Calendar problem never breaks the review.
    const calendar = await syncMeetings(admin(), user.id).catch(e => ({ calendars: [] as string[], confirmed: [] as { name: string; at: string }[], ambiguous: 0, error: e instanceof ApiError ? e.code : 'CALENDAR_FAILED' }));
    return NextResponse.json({ ...res, drafted, calendar });
  }
  if (b.action === 'followup_prepare') return NextResponse.json(await prepareFollowUp(user, b.opportunity_id, b.kind));
  if (b.action === 'followup_send') return NextResponse.json(await sendFollowUp(user, b.opportunity_id, b.kind, b.subject, b.body));
  if (b.action === 'postpone') { await postponeFollowup(user.id, b.opportunity_id); return NextResponse.json({ ok: true }); }
  if (b.action === 'whatsapp_opened') return NextResponse.json(await whatsappOpened(user.id, b.opportunity_id, b.number));
  if (b.action === 'thread') return NextResponse.json(await threadConversation(user.id, b.opportunity_id));
  if (b.action === 'draft') { await draftReply(user, b.opportunity_id); return NextResponse.json({ ok: true }); }
  if (b.action === 'edit') { await editReply(user.id, b.opportunity_id, b.subject, b.body); return NextResponse.json({ ok: true }); }
  if (b.action === 'dismiss') { await dismissFollowup(user.id, b.opportunity_id, !!b.close, !!b.answered_elsewhere); return NextResponse.json({ ok: true }); }
  if (b.action === 'confirm_meeting') { await confirmMeeting(user.id, b.opportunity_id); return NextResponse.json({ ok: true }); }
  return NextResponse.json(await sendReply(user, b.opportunity_id, b.expected_version));
});
