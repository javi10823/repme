/* One-off, free (no OpenAI): reads the person's OWN public pages (the ones already saved with the recommendation) and stores the photo link when their site publishes one.
 * Same reader and rules as the search (robots, own site only, no social networks). Prints counts only. Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/backfill-photos.ts */
import { readFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { admin } = await import('../src/lib/supabase-server'); const { readPages } = await import('../src/lib/page-reader');
  const { createFetcher } = await import('../src/lib/safe-fetch'); const { safePhotoUrl } = await import('../src/lib/page-extract');
  const db = admin();
  const { data } = await db.from('repme_opportunities').select('id,user_id,full_name,profile_url,contact_channels,photo_url').in('decision', ['selected', 'reserve']).in('status', ['candidate', 'approved']).eq('skipped', false).is('photo_url', null).limit(200);
  const rows = data ?? []; console.log(`sin foto: ${rows.length}`);
  const targets = rows.map(r => ({ key: r.id as string, name: String(r.full_name), profileUrl: (r.profile_url as string | null) ?? null,
    urls: [r.profile_url, ...((r.contact_channels ?? []) as any[]).flatMap(c => [c.url, c.source_url])].filter((u): u is string => typeof u === 'string' && !!u) }))
    .filter(t => t.urls.length);
  console.log(`con páginas para leer: ${targets.length}`);
  const { photos, stats } = await readPages(targets, createFetcher(), { budgetMs: 90_000, maxPages: 80 });
  let n = 0;
  for (const r of rows) { const u = safePhotoUrl(photos.get(r.id as string)); if (!u) continue; const { error } = await db.from('repme_opportunities').update({ photo_url: u }).eq('id', r.id).eq('user_id', r.user_id); if (!error) n++; }
  console.log(`páginas leídas ${stats.pages} (ok ${stats.ok}, bloqueadas ${stats.blocked}, fallidas ${stats.failed}); fotos guardadas: ${n}`);
})();
