import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { requireAdmin, settingsView } from '@/lib/admin-usage';
import { clearBudgetCache } from '@/lib/access';
import { clearPriceCache } from '@/lib/usage';
import { log } from '@/lib/log';
import type { AdminSettings } from '@/types/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const usd = z.number().finite().min(0).max(1000);
const Body = z.object({
  model: z.string().trim().regex(/^[a-z0-9][a-z0-9._-]{1,60}$/i),
  in_per_1m: usd, cached_per_1m: usd, out_per_1m: usd, web_search_per_1k: usd,
  source_url: z.string().trim().url().startsWith('https://').max(300).nullable().optional(),
}).strict();

/**
 * Owner only. Body PricingInput → inserts a new price row effective now with confirmed=true (history is kept) → AdminSettings.
 * Only calls made from now on use it; past rows keep the cost computed when they were recorded.
 */
export const POST = handle(async (req: Request) => {
  const user = await requireAdmin(req);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', 'model and the four prices (USD, 0-1000) are required');
  const d = parsed.data;
  const { error } = await admin().from('repme_pricing').insert({
    model: d.model, effective_from: new Date().toISOString(), in_per_1m: d.in_per_1m, cached_per_1m: d.cached_per_1m, out_per_1m: d.out_per_1m,
    web_search_per_1k: d.web_search_per_1k, source_url: d.source_url ?? null, confirmed: true,
  });
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not save the prices');
  clearPriceCache(); clearBudgetCache();
  log('info', 'admin', 'PRICING_CHANGED', `Prices updated for ${d.model}`, { user_id: user.id, model: d.model });
  const body: AdminSettings = await settingsView();
  return NextResponse.json(body);
});
