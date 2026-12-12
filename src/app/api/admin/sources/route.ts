import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { requireAdmin } from '@/lib/admin-usage';
import { SOURCES, statusOf, type DiscoveryMode } from '@/lib/sources/catalog';
import { SOURCE_UNIT_USD, clearSourceCache } from '@/lib/source-control';
import { log } from '@/lib/log';
import type { AdminSourcesView } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10); };
const editable = new Set(SOURCES.filter(s => s.kind === 'discovery' || s.id === 'brave').filter(s => s.base === 'active').map(s => s.id));

async function view(): Promise<AdminSourcesView> {
  const db = admin();
  const [s, st, st7] = await Promise.all([
    db.from('repme_source_settings').select('source_id,mode,monthly_cap_usd'),
    db.from('repme_source_stats_daily').select('source_id,runs,requests,errors,leads,kept,viable_new,selected,cost_usd').gte('day', monthStart()),
    db.from('repme_source_stats_daily').select('source_id,runs,errors').gte('day', new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)),
  ]);
  const set = new Map(((s.data ?? []) as { source_id: string; mode: string; monthly_cap_usd: string | null }[]).map(r => [r.source_id, r]));
  const sum = (rows: Record<string, unknown>[] | null, id: string, k: string) => (rows ?? []).filter(r => r.source_id === id).reduce((a, r) => a + Number(r[k] ?? 0), 0);
  const m = String(process.env.REPME_DISCOVERY ?? 'shadow');
  const mode: DiscoveryMode = m === 'off' || m === 'on' ? m : 'shadow';
  return {
    global_mode: mode,
    sources: SOURCES.filter(d => d.base === 'active' && (d.kind === 'discovery' || d.id === 'brave')).map(d => {
      const row = set.get(d.id); const rows = (st.data ?? []) as Record<string, unknown>[]; const r7 = (st7.data ?? []) as Record<string, unknown>[];
      return {
        id: d.id, paid: d.paid, env: d.env ?? null, has_key: !!(d.env && process.env[d.env]),
        status: statusOf(d, { mode, hasKey: !!(d.env && process.env[d.env]) }),
        owner_mode: (row?.mode ?? 'shadow') as AdminSourcesView['sources'][number]['owner_mode'],
        monthly_cap_usd: row?.monthly_cap_usd == null ? null : Number(row.monthly_cap_usd),
        unit_usd: SOURCE_UNIT_USD[d.id] ?? null,
        month: { runs: sum(rows, d.id, 'runs'), requests: sum(rows, d.id, 'requests'), leads: sum(rows, d.id, 'leads'), kept: sum(rows, d.id, 'kept'), viable: sum(rows, d.id, 'viable_new'), selected: sum(rows, d.id, 'selected'), cost_usd: Math.round(sum(rows, d.id, 'cost_usd') * 1e4) / 1e4 },
        errors_7d: sum(r7, d.id, 'errors'), runs_7d: sum(r7, d.id, 'runs'),
      };
    }),
  };
}

const Body = z.object({ source_id: z.string(), mode: z.enum(['off', 'shadow', 'testing', 'on']).optional(), monthly_cap_usd: z.number().finite().min(0).max(1000).nullable().optional() }).strict()
  .refine(b => b.mode !== undefined || b.monthly_cap_usd !== undefined, 'nothing to update');

/** Owner only. Per-source switches and monthly caps, with the month's usage from repme_source_stats_daily. Key values are never returned. */
export const GET = handle(async (req: Request) => { await requireAdmin(req); return NextResponse.json(await view()); });

export const POST = handle(async (req: Request) => {
  const user = await requireAdmin(req);
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success || !editable.has(p.data.source_id)) throw new ApiError(422, 'INVALID_INPUT', 'source_id plus mode and/or monthly_cap_usd required');
  const patch: Record<string, unknown> = { source_id: p.data.source_id, updated_at: new Date().toISOString(), updated_by: user.id };
  if (p.data.mode !== undefined) patch.mode = p.data.mode;
  if (p.data.monthly_cap_usd !== undefined) patch.monthly_cap_usd = p.data.monthly_cap_usd;
  const { error } = await admin().from('repme_source_settings').upsert(patch, { onConflict: 'source_id' });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not save the source setting');
  clearSourceCache();
  log('info', 'admin', 'SOURCE_SETTING_CHANGED', `Source ${p.data.source_id} changed`, { user_id: user.id, source: p.data.source_id, mode: p.data.mode ?? null, cap_usd: p.data.monthly_cap_usd ?? null });
  return NextResponse.json(await view());
});
