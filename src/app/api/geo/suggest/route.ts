import { NextResponse } from 'next/server';
import { handle, requireUser } from '@/lib/supabase-server';
import { suggestCities } from '@/lib/geo';

export const runtime = 'nodejs';

/** Autocomplete for the search city (GeoNames, free, cached). Signed-in users only. */
export const GET = handle(async (req: Request) => {
  await requireUser(req);
  const q = new URL(req.url).searchParams.get('q') ?? '';
  return NextResponse.json({ suggestions: await suggestCities(q) });
});
