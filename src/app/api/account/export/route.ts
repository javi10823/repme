import { admin, handle, requireUser } from '@/lib/supabase-server';
import { exportPersonas } from '@/lib/persona/store.server';

export const runtime = 'nodejs';

/** Everything RepMe stores about the user, as a JSON download. Never includes Google tokens. */
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const db = admin();
  const [profile, runs, opportunities, events, access, buyer_personas] = await Promise.all([
    db.from('repme_profiles').select('*').eq('user_id', user.id),
    db.from('repme_runs').select('*').eq('user_id', user.id),
    db.from('repme_opportunities').select('*').eq('user_id', user.id),
    db.from('repme_events').select('*').eq('user_id', user.id),
    db.from('repme_access').select('plan,granted_at,created_at').eq('user_id', user.id),
    exportPersonas(user.id).catch(() => []),
  ]);
  const body = { exported_at: new Date().toISOString(), account: { id: user.id, email: user.email }, profile: profile.data, access: access.data, runs: runs.data, opportunities: opportunities.data, events: events.data, buyer_personas };
  return new Response(JSON.stringify(body, null, 2), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="repme-data.json"', 'cache-control': 'no-store' } });
});
