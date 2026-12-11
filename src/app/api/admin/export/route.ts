import { admin, handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { requireAdmin } from '@/lib/admin-usage';
import { log } from '@/lib/log';
import { parseWindow, toCsv } from '@/lib/obs-pure';
import type { ExportFormat, ExportType } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_ROWS = 10_000;
const PAGE = 1000;
const COLUMNS: Record<ExportType, string[]> = {
  logs: ['id', 'created_at', 'level', 'source', 'route', 'user_id', 'run_id', 'code', 'message', 'context', 'request_id'],
  usage: ['id', 'created_at', 'user_id', 'run_id', 'kind', 'pass_label', 'model', 'input_tokens', 'cached_tokens', 'output_tokens', 'reasoning_tokens',
    'web_search_calls', 'duration_ms', 'status', 'error_code', 'cost_usd', 'context'],
};
const TABLE: Record<ExportType, string> = { logs: 'repme_logs', usage: 'repme_usage_log' };

/**
 * Owner only. ?type=logs|usage&format=csv|json&from&to (both required, window <= 90 days). Newest first, max 10 000 rows.
 * CSV cells are escaped against formula injection. Every export writes an audit row (source security, code ADMIN_EXPORT).
 */
export const GET = handle(async (req: Request) => {
  const user = await requireAdmin(req);
  const sp = new URL(req.url).searchParams;
  const type = sp.get('type') as ExportType; const format = (sp.get('format') ?? 'csv') as ExportFormat;
  if (type !== 'logs' && type !== 'usage') throw new ApiError(422, 'INVALID_INPUT', 'type must be logs or usage');
  if (format !== 'csv' && format !== 'json') throw new ApiError(422, 'INVALID_INPUT', 'format must be csv or json');
  const w = parseWindow(sp.get('from'), sp.get('to'), { maxDays: 90, required: true });
  if (!w.ok) throw new ApiError(422, 'INVALID_INPUT', w.error);

  const rows: Record<string, unknown>[] = [];
  let truncated = false;
  for (let off = 0; off < MAX_ROWS + 1; off += PAGE) {
    const { data, error } = await admin().from(TABLE[type]).select(COLUMNS[type].join(','))
      .gte('created_at', w.from.toISOString()).lt('created_at', w.to.toISOString())
      .order('created_at', { ascending: false }).order('id', { ascending: false }).range(off, Math.min(off + PAGE, MAX_ROWS + 1) - 1);
    if (error) throw new ApiError(503, 'DB_ERROR', 'Could not export');
    rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    if (!data || data.length < PAGE) break;
  }
  if (rows.length > MAX_ROWS) { rows.length = MAX_ROWS; truncated = true; }

  log('info', 'security', 'ADMIN_EXPORT', `Owner exported ${type}`, { user_id: user.id, type, format, rows: rows.length, truncated, from: w.from.toISOString(), to: w.to.toISOString() });
  const stamp = `${w.from.toISOString().slice(0, 10)}_${w.to.toISOString().slice(0, 10)}`;
  const headers: Record<string, string> = { 'cache-control': 'no-store', 'x-export-truncated': String(truncated), 'content-disposition': `attachment; filename="repme-${type}-${stamp}.${format}"` };
  if (format === 'json') {
    return new Response(JSON.stringify({ type, from: w.from.toISOString(), to: w.to.toISOString(), truncated, rows }), { headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });
  }
  return new Response('﻿' + toCsv(COLUMNS[type], rows), { headers: { ...headers, 'content-type': 'text/csv; charset=utf-8' } });
});
