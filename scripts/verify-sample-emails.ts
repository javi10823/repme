/* One-off (uses ZeroBounce credits, 1 per address; the owner authorized it): checks a few already-selected personal emails with verifyMailbox to prove the key works end to end. Prints only initials and the status.
 * Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/verify-sample-emails.ts [n] */
import { readFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { admin } = await import('../src/lib/supabase-server'); const { verifyMailbox } = await import('../src/lib/email-verify'); const { isGenericEmail } = await import('../src/lib/contact-points');
  const n = Number(process.argv[2] ?? 4);
  const { data } = await admin().from('repme_opportunities').select('full_name,contact_channels').eq('decision', 'selected').eq('status', 'candidate').eq('skipped', false).order('created_at', { ascending: false }).limit(60);
  const seen = new Set<string>(); const todo: { ini: string; email: string }[] = [];
  for (const o of data ?? []) for (const c of (o.contact_channels ?? []) as any[]) {
    if (c.kind !== 'email' || isGenericEmail(c) || seen.has(c.value) || todo.length >= n) continue; seen.add(c.value);
    todo.push({ ini: String(o.full_name).split(/\s+/).map((w: string) => w[0]).join(''), email: c.value });
  }
  console.log(`a verificar: ${todo.length}`);
  for (const t of todo) { const r = await verifyMailbox(t.email); console.log(`  ${t.ini}: ${r.status} (modo ${r.mode}${r.cached ? ', en caché' : ''}${r.billed ? ', 1 crédito' : ''})`); }
})();
