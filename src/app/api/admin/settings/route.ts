import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { requireAdmin, settingsView } from '@/lib/admin-usage';
import { clearBudgetCache } from '@/lib/access';
import { log } from '@/lib/log';
import type { AdminSettings } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z.object({
  runs_enabled: z.boolean().optional(),
  monthly_budget_usd: z.number().finite().min(1).max(1000).optional(),
}).strict().refine(b => b.runs_enabled !== undefined || b.monthly_budget_usd !== undefined, 'nothing to update');

/** Owner only → AdminSettings. */
export const GET = handle(async (req: Request) => {
  await requireAdmin(req);
  const body: AdminSettings = await settingsView();
  return NextResponse.json(body);
});

/** Owner only. Body SettingsUpdate → AdminSettings. Each change writes an admin log. */
export const POST = handle(async (req: Request) => {
  const user = await requireAdmin(req);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', 'runs_enabled (boolean) and/or monthly_budget_usd (1-1000) required');
  const before = await settingsView();
  const db = admin();
  const changes: [string, unknown, unknown][] = [];
  if (parsed.data.runs_enabled !== undefined) changes.push(['runs_enabled', before.runs_enabled, parsed.data.runs_enabled]);
  if (parsed.data.monthly_budget_usd !== undefined) changes.push(['monthly_budget_usd', before.monthly_budget_usd, Math.round(parsed.data.monthly_budget_usd * 100) / 100]);
  for (const [key, from, to] of changes) {
    const { error } = await db.from('repme_settings').upsert({ key, value: to }, { onConflict: 'key' });
    if (error) throw new ApiError(503, 'DB_ERROR', 'Could not save the setting');
    log('info', 'admin', 'SETTINGS_CHANGED', `Setting ${key} changed`, { user_id: user.id, key, from: from as number | boolean, to: to as number | boolean });
  }
  clearBudgetCache();
  const body: AdminSettings = await settingsView();
  return NextResponse.json(body);
});
