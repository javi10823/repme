import { NextResponse } from 'next/server';
import { handle, requireUser } from '@/lib/supabase-server';
import { planOf } from '@/lib/access';
import { SOURCES, statusOf, type DiscoveryMode } from '@/lib/sources/catalog';

export const runtime = 'nodejs';

/** Every data source with its effective status. Anyone signed in sees what the engine uses; only the owner sees env names and term notes. Key VALUES are never returned. */
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const owner = (await planOf(user)) === 'owner';
  const m = String(process.env.REPME_DISCOVERY ?? 'shadow');
  const mode: DiscoveryMode = m === 'off' || m === 'on' ? m : 'shadow';
  return NextResponse.json({
    mode: owner ? mode : undefined,
    sources: SOURCES.map(s => ({ id: s.id, kind: s.kind, paid: s.paid, status: statusOf(s, { mode, hasKey: !!(s.env && process.env[s.env]) }), ...(owner ? { env: s.env ?? null, has_key: s.env ? !!process.env[s.env] : null, terms: s.terms ?? null } : {}) })),
  });
});
