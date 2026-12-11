import { NextResponse } from 'next/server';
import { admin, handle, requireUser } from '@/lib/supabase-server';

export const runtime = 'nodejs';
const PIPELINE = ['approved', 'contacted', 'replied', 'meeting_proposed', 'meeting_confirmed', 'closed', 'do_not_contact'];
const STAGE: Record<string, number> = { meeting_confirmed: 0, replied: 1, contacted: 2, approved: 3, closed: 4, do_not_contact: 5 };
const normN = (n: string) => String(n).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();

/** "Mis contactos": every person the user has moved forward in ANY search (approved, sent, replied, meeting, closed, do-not-contact) or annotated. One row per person. */
export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const db = admin();
  const [{ data: rows }, { data: dnc }] = await Promise.all([
    db.from('repme_opportunities').select('*').eq('user_id', user.id).or(`status.in.(${PIPELINE.join(',')}),approved_version.not.is.null,note.not.is.null`).order('created_at', { ascending: false }).limit(300),
    Promise.resolve({ data: null }),
  ]);
  void dnc;
  const seen = new Map<string, Record<string, any>>();
  for (const o of rows ?? []) {
    const k = normN(o.full_name) || o.identity_key; const cur = seen.get(k);
    if (!cur || (STAGE[o.status] ?? 9) < (STAGE[cur.status] ?? 9)) seen.set(k, o);
  }
  const contacts = [...seen.values()].map(({ user_id: _u, strategy, ...o }) => ({ ...o, strategy: strategy && Object.keys(strategy).length ? strategy : null }))
    .sort((a: any, b: any) => (STAGE[a.status] ?? 9) - (STAGE[b.status] ?? 9) || String(b.contacted_at ?? b.created_at).localeCompare(String(a.contacted_at ?? a.created_at)));
  const now = Date.now();
  const dueCount = contacts.filter((o: any) => o.status === 'contacted' && o.next_action_at && new Date(o.next_action_at).getTime() <= now).length;
  return NextResponse.json({ contacts, due_count: dueCount });
});
