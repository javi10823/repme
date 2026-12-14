import { parsePrefs } from '@/lib/complement';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { admin, handle, requireUser } from '@/lib/supabase-server';
import { ApiError } from '@/lib/env.server';
import { isMissingColumn } from '@/lib/contact-refresh';
import { getOrCreateProfile, signedAvatar } from '@/lib/profile';
import { cityCenter, haversineKm, resolveArea } from '@/lib/geo';

export const runtime = 'nodejs';
const CAPS = { research: true, cvImport: true, publicProfiles: false, replyAnalysis: false, business: false, learning: false, apollo: false, emailTest: false, scheduler: false };

const url = z.string().url().startsWith('https://').max(300);
const Identity = z.object({
  signature: z.string().max(300).nullable().optional(), headline: z.string().max(200).nullable(), years_experience: z.number().int().min(0).max(70).nullable(),
  specialties: z.array(z.string().max(80)).max(20), skills: z.array(z.string().max(80)).max(30),
  industries: z.array(z.string().max(80)).max(20), experience: z.array(z.string().max(300)).max(15),
  value_offer: z.string().max(600).nullable(), linkedin_url: url.nullable(), github_url: url.nullable(), portfolio_url: url.nullable(),
  other_links: z.array(z.object({ label: z.string().max(60), url })).max(10),
});
const Body = z.object({
  display_name: z.string().min(1).max(120), bio: z.string().min(1).max(4000), city: z.string().min(1).max(160),
  goal: z.string().max(1000), website: url.nullable(), contact_url: url.nullable(), scheduling_url: url.nullable().optional(), in_person_scheduling_url: url.nullable().optional(),
  device_lat: z.number().min(-90).max(90).nullable().optional(), device_lon: z.number().min(-180).max(180).nullable().optional(),
  professional_identity: Identity.optional(), avatar_id: z.number().int().min(1).max(10).nullable().optional(),
  whatsapp_number: z.string().max(30).nullable().optional(), whatsapp_confirmed: z.boolean().optional(),
  whatsapp_share_enabled: z.boolean().optional(),
  search_radius_km: z.number().int().min(0).max(200).optional(), search_city: z.string().max(160).nullable().optional(),
  affinity_prefs: z.object({ mode: z.enum(['same', 'both', 'complementary']), topics: z.array(z.string().max(40)).max(3), extra: z.string().max(60).optional() }).optional(),
  mode: z.literal('networking'), batch_size: z.number().int().min(1).max(5),
  daily_contact_limit: z.number().int().min(1).max(10).optional(), frequency: z.literal('manual').optional(),
});

async function view(p: Record<string, any>) {
  return { ...p, avatar_url: await signedAvatar(p.avatar_path ?? null) };
}

export const GET = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const p = await getOrCreateProfile(user);
  return NextResponse.json({ profile: await view(p), capabilities: CAPS });
});

export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(422, 'INVALID_INPUT', parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '));
  const current = await getOrCreateProfile(user);
  const d = parsed.data;
  if (d.whatsapp_share_enabled && !d.whatsapp_confirmed) throw new ApiError(422, 'INVALID_INPUT', 'Confirm the WhatsApp number before enabling sharing');
  // Resolve the search area once, at save time (cached 30 days). Any failure => no area => the engine searches the typed city only.
  // Optional current location (rounded to ~1 km, only when the user switches it on): the distance to the search city is measured from there instead of from the home city.
  const dev = d.device_lat !== undefined || d.device_lon !== undefined ? { lat: d.device_lat ?? null, lon: d.device_lon ?? null } : { lat: (current as any).device_lat ?? null, lon: (current as any).device_lon ?? null };
  const radius = d.search_radius_km ?? (current as any).search_radius_km ?? 0;
  const searchCity = d.search_city === undefined ? String((current as any).search_city ?? '').trim() : String(d.search_city ?? '').trim();
  const target = searchCity || d.city;
  let geo = await resolveArea(target, Math.max(radius, 1)).catch(() => null);
  // A search city somewhere else must resolve: falling back silently to the home city would search the wrong place.
  if (searchCity && !geo) throw new ApiError(422, 'INVALID_INPUT', 'search_city: could not locate that city');
  if (geo) { const hc = dev.lat != null && dev.lon != null ? { lat: dev.lat, lon: dev.lon } : await cityCenter(d.city).catch(() => null); geo = { ...geo, radius_km: radius, nearby: radius > 0 ? geo.nearby : [], ...(hc && (searchCity || dev.lat != null) ? { home_km: Math.round(haversineKm(hc.lat, hc.lon, geo.lat, geo.lon)), ...(dev.lat != null ? { from_device: true } : {}) } : {}) } as typeof geo; }
  const upd = { ...d, ...(dev.lat != null && dev.lon != null ? { device_lat: Math.round(dev.lat * 100) / 100, device_lon: Math.round(dev.lon * 100) / 100 } : { device_lat: null, device_lon: null }), search_city: searchCity || null, ...(d.affinity_prefs ? { affinity_prefs: parsePrefs(d.affinity_prefs) } : {}), search_radius_km: radius, geo: radius > 0 || searchCity ? geo : null } as Record<string, unknown>;
  let { data, error } = await admin().from('repme_profiles').update(upd).eq('user_id', user.id).select('*').single();
  if (error && isMissingColumn(error) && 'in_person_scheduling_url' in upd) {
    // Migration 026 not applied yet: save everything else; a link the user typed is not silently dropped.
    if (upd.in_person_scheduling_url) throw new ApiError(503, 'MIGRATION_PENDING', 'Apply migration 026 (supabase/migrations/026_followups.sql) to save the in-person booking link');
    delete upd.in_person_scheduling_url;
    ({ data, error } = await admin().from('repme_profiles').update(upd).eq('user_id', user.id).select('*').single());
  }
  if (error) throw new ApiError(503, 'DB_ERROR', 'Could not save profile');
  return NextResponse.json({ profile: await view(data), capabilities: CAPS });
});
