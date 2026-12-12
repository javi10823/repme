/* One-off (OpenAI, ≈0.003 USD per draft): rewrites in Spanish the open drafts written in English for people who look Spanish-speaking (searches in English-speaking cities, e.g. Miami).
 * Skips anything edited, approved, sent or skipped. Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/regen-latino.ts. Prints counts and initials only. */
import { readFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { admin } = await import('../src/lib/supabase-server'); const { draftForOpportunity } = await import('../src/lib/draft'); const { looksHispanic } = await import('../src/lib/hispanic');
  const db = admin();
  const { data: rows } = await db.from('repme_opportunities').select('*').eq('decision', 'selected').eq('status', 'candidate').eq('skipped', false).is('sent_at', null).is('approved_version', null).order('created_at', { ascending: false }).limit(200);
  const english = (b: string) => /^\s*(Hi|Hello|Hey|Dear)\b/.test(b) || /\b(would you|I saw|video call)\b/i.test(b);
  const todo = (rows ?? []).filter(r => r.body && (r.draft_version ?? 1) <= 1 && r.city === 'Miami' && (english(String(r.body)) || /Rosario/.test(String(r.body))) && looksHispanic({ name: r.full_name, role: r.role, organization: r.organization }));
  console.log(`a regenerar: ${todo.length}`); let ok = 0, fail = 0;
  for (const r of todo) {
    const { data: prof } = await db.from('repme_profiles').select('*').eq('user_id', r.user_id).maybeSingle(); if (!prof) { fail++; continue; }
    const p = { ...(prof as Record<string, any>), user_id: r.user_id };
    const d = await draftForOpportunity(p as never, r, r.recommended_channel).catch(() => null);
    const ini = String(r.full_name).split(/\s+/).map((w: string) => w[0]).join('');
    if (!d) { fail++; console.log(`  ${ini}: sin borrador (se deja el anterior)`); continue; }
    const { error } = await db.from('repme_opportunities').update({ subject: d.subject, body: d.body, draft_version: 1, review_status: 'needs_review', draft_trace_valid: true }).eq('id', r.id).eq('user_id', r.user_id);
    if (error) fail++; else { ok++; console.log(`  ${ini}: ${/^\s*Hola/i.test(d.body) ? 'español' : 'revisar'}`); }
  }
  console.log(`regenerados ${ok}, fallidos ${fail}`);
})();
