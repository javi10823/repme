/**
 * Re-reading a saved person's public pages on demand ("promote" and "refresh_contacts" in src/app/api/opportunity/route.ts).
 * Pure except for the injected fetcher: builds the catalog from what the row already stores (evidence sources, identity URL,
 * channel sources), reads with the page reader, validates the observed points (validateObserved) and merges them with the
 * channels the row already had. Existing channels are never dropped.
 */
import { channelRank, urlKey, validatePoints, type ContactPoint, type StoredKind } from './contact-points';
import { readPages, type Fetcher, type ReadStats } from './page-reader';
import { safePhotoUrl } from './page-extract';
import type { Gate } from './opportunity-score';

type Src = { id: string; url: string | null };
export type StoredOpp = {
  full_name: string; profile_url?: string | null;
  evidence?: { source_id?: string; source?: { id?: string; url?: string | null } | null }[] | null;
  contact_channels?: Partial<ContactPoint>[] | null; gates?: Gate[] | null;
  photo_url?: string | null;
};

/** Source catalog of a saved row: evidence sources (their real ids), the identity URL and the channels' sources. */
export function catalogOf(o: StoredOpp): Map<string, Src> {
  const cat = new Map<string, Src>(); const keys = new Set<string>();
  const add = (id: string | null | undefined, url: string | null | undefined) => {
    if (!url || !/^https:\/\//i.test(url)) return;
    const k = urlKey(url); if (!k || keys.has(k)) return;
    keys.add(k);
    let sid = id && !cat.has(id) ? id : `r${cat.size + 1}`;
    while (cat.has(sid)) sid = `${sid}_`;
    cat.set(sid, { id: sid, url });
  };
  for (const e of o.evidence ?? []) add(e?.source?.id ?? e?.source_id, e?.source?.url);
  add('profile', o.profile_url);
  for (const c of o.contact_channels ?? []) { add(c.source_id, c.source_url); if (c.kind === 'website' || c.kind === 'contact_form' || c.kind === 'profile' || c.kind === 'other') add(null, c.url ?? null); }
  return cat;
}

const keyOf = (p: Partial<ContactPoint>) => {
  if (p.kind === 'email') return `email:${String(p.value ?? '').toLowerCase()}`;
  if (p.kind === 'whatsapp' || p.kind === 'phone') return `${p.kind}:${String(p.value ?? '').replace(/\D/g, '')}`;
  return `url:${urlKey(p.url ?? p.value) ?? p.value}`;
};
const CONF: Record<string, number> = { high: 0, medium: 1, low: 2 };
/** Existing channels + new ones (not already present), in recommendation order, without a cap (nothing the row had is lost). */
export function mergeChannels(existing: Partial<ContactPoint>[], fresh: ContactPoint[]): { channels: ContactPoint[]; added: ContactPoint[] } {
  const have = new Set(existing.filter(Boolean).map(keyOf));
  const added = fresh.filter(p => { const k = keyOf(p); if (have.has(k)) return false; have.add(k); return true; });
  const all = [...existing.filter(p => p && p.kind), ...added] as ContactPoint[];
  const channels = all.map((p, i) => ({ p, i })).sort((a, b) =>
    channelRank(a.p.kind, a.p.confidence) - channelRank(b.p.kind, b.p.confidence) || (CONF[a.p.confidence ?? 'high'] ?? 0) - (CONF[b.p.confidence ?? 'high'] ?? 0) || a.i - b.i).map(x => x.p);
  return { channels, added };
}

/** The `direct_channel` gate rewritten for the new channel list (the other gates are untouched). */
export function withChannelGate(gates: Gate[] | null | undefined, channels: ContactPoint[]): Gate[] {
  const kinds = channels.map(c => c.kind).join(' + ');
  return (gates ?? []).map(g => g.key !== 'direct_channel' || !channels.length ? g : {
    ...g, passed: true, code: channels.every(c => c.kind === 'profile') ? 'profile' : 'ok',
    params: { ...(g.params ?? {}), kinds }, reason: `Published ${kinds} with source`,
  });
}

/** PostgREST/Postgres "column does not exist" (e.g. photo_url before migration 012 is applied). */
export function isMissingColumn(e: { code?: string; message?: string } | null | undefined): boolean {
  return !!e && (e.code === '42703' || e.code === 'PGRST204' || /column .* does not exist|could not find the .* column/i.test(e.message ?? ''));
}

/**
 * Photo to store: the newly read one (revalidated) if any, else the one the row already had (revalidated too). A new read that
 * finds nothing never erases an existing photo. `changed` is true only when the stored value must be written.
 */
export function nextPhoto(existing: unknown, fresh: unknown): { photo_url: string | null; changed: boolean } {
  const cur = safePhotoUrl(existing); const nw = safePhotoUrl(fresh);
  const photo_url = nw ?? cur;
  return { photo_url, changed: photo_url !== (typeof existing === 'string' ? existing : null) };
}

/** Reads the person's pages and returns the merged channels and the photo to keep. Never throws. */
export async function rereadContacts(o: StoredOpp, fetcher: Fetcher, opts: { budgetMs?: number; signal?: AbortSignal } = {}): Promise<{ channels: ContactPoint[]; added: ContactPoint[]; recommended: StoredKind | null; photo: { photo_url: string | null; changed: boolean }; stats: ReadStats }> {
  const catalog = catalogOf(o);
  const existing = (o.contact_channels ?? []).filter(c => c && c.kind) as Partial<ContactPoint>[];
  const urls = [...catalog.values()].map(s => s.url).filter((u): u is string => !!u);
  const key = 'p';
  const { observed, photos, stats } = await readPages([{ key, name: o.full_name, profileUrl: o.profile_url ?? null, urls }], fetcher, { budgetMs: opts.budgetMs ?? 8_000, maxPages: 3, signal: opts.signal });
  const fresh = validatePoints([], catalog, { profileUrl: o.profile_url ?? null, observed: observed.get(key) ?? [] });
  const { channels, added } = mergeChannels(existing, fresh);
  return { channels, added, recommended: channels[0]?.kind ?? null, photo: nextPhoto(o.photo_url, photos.get(key)), stats };
}
