import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle, requireUser } from '@/lib/supabase-server';
import { getBookingPolicy, setBookingPolicy } from '@/lib/booking-policy.server';

export const runtime = 'nodejs';
const Body = z.object({ online_only: z.boolean() });

/** Opción de Ajustes: link de agenda solo en reuniones por videollamada. */
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  return NextResponse.json(await getBookingPolicy(user));
});
export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const b = Body.parse(await req.json().catch(() => ({})));
  return NextResponse.json(await setBookingPolicy(user, b.online_only));
});
