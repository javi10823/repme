import { NextResponse } from 'next/server';
import { handle, requireUser } from '@/lib/supabase-server';

export const POST = handle(async (req: Request) => {
  await requireUser(req);
  return NextResponse.json({ code: 'FEATURE_NOT_ENABLED', message: 'Reply analysis is not part of V1' }, { status: 409 });
});
