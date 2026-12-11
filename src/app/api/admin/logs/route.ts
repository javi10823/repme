import { NextResponse } from 'next/server';
import { admin, handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { requireAdmin } from '@/lib/admin-usage';
import { encodeCursor, num, parseLogsQuery } from '@/lib/obs-pure';
import type { LogRow, LogsPage } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COLS = 'id,created_at,level,source,route,user_id,run_id,code,message,context,request_id';

/**
 * Owner only. ?level=warn,error&source=run&code=RUN_FAILED&user=<uuid>&from&to&q=<text in message>&cursor&limit (1..100, default 50).
 * Newest first, keyset pagination over (created_at, id) → LogsPage.
 */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req);
  const p = parseLogsQuery(new URL(req.url).searchParams);
  if (!p.ok) throw new ApiError(422, 'INVALID_INPUT', p.error);
  const f = p.value;
  let q = admin().from('repme_logs').select(COLS);
  if (f.levels.length) q = q.in('level', f.levels);
  if (f.sources.length) q = q.in('source', f.sources);
  if (f.code) q = q.eq('code', f.code);
  if (f.user) q = q.eq('user_id', f.user);
  if (f.from) q = q.gte('created_at', f.from.toISOString());
  if (f.to) q = q.lt('created_at', f.to.toISOString());
  if (f.q) q = q.ilike('message', `%${f.q}%`);
  // cursor values are validated by decodeCursor (strict timestamp + integer), so they are safe inside the filter string
  if (f.cursor) q = q.or(`created_at.lt."${f.cursor.created_at}",and(created_at.eq."${f.cursor.created_at}",id.lt.${f.cursor.id})`);
  const { data, error } = await q.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(f.limit + 1);
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not read logs');
  const rows = (data ?? []) as Record<string, unknown>[];
  const items: LogRow[] = rows.slice(0, f.limit).map(r => ({
    id: num(r.id), created_at: String(r.created_at), level: r.level as LogRow['level'], source: r.source as LogRow['source'],
    route: (r.route as string | null) ?? null, user_id: (r.user_id as string | null) ?? null, run_id: (r.run_id as string | null) ?? null,
    code: String(r.code), message: String(r.message ?? ''), context: (r.context as Record<string, unknown> | null) ?? null, request_id: (r.request_id as string | null) ?? null,
  }));
  const last = items[items.length - 1];
  const body: LogsPage = { items, next_cursor: rows.length > f.limit && last ? encodeCursor(last.created_at, last.id) : null };
  return NextResponse.json(body);
});
