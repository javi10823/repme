/* One-off (uses OpenAI, ≈0.001-0.003 USD per draft; run only with the owner's permission): rewrites in Spanish the open drafts that were written in English for Spanish-speaking recipients
 * (defect fixed in src/lib/style.ts). Skips anything edited, approved, sent, skipped or not a candidate. Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/regen-drafts.ts [limit]
 * Prints only counts and initials. */
import { readFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { admin } = await import('../src/lib/supabase-server');
  const { draftForOpportunity } = await import('../src/lib/draft');
  const db = admin(); const limit = Number(process.argv[2] ?? 1000);
  const { data: rows } = await db.from('repme_opportunities').select('*').eq('decision', 'selected').eq('status', 'candidate').eq('skipped', false).is('sent_at', null).is('approved_version', null).order('created_at', { ascending: false }).limit(500);
  const subjectsMode = process.argv[3] === 'subjects'; // rewrite email drafts whose subject is not in the new "¿Un café sobre … en …?" form
  const english = (b: string) => /^\s*(Hi|Hello|Hey|Dear)\b/.test(b) || /\b(would you|I saw|coffee in)\b/i.test(b);
  const badSubject = (r: any) => r.recommended_channel === 'email' && !/^[¿¡]?\p{Lu}/u.test(String(r.subject ?? '').trim());
  const todo = (rows ?? []).filter(r => r.body && (r.draft_version ?? 1) <= 1 && (subjectsMode ? badSubject(r) : english(String(r.body)))).slice(0, limit);
  console.log(`a regenerar: ${todo.length}`);
  let ok = 0, fail = 0, es = 0;
  for (const r of todo) {
    const { data: prof } = await db.from('repme_profiles').select('*').eq('user_id', r.user_id).maybeSingle();
    if (!prof) { fail++; continue; }
    const d = await draftForOpportunity({ ...(prof as Record<string, any>), user_id: r.user_id } as never, r, r.recommended_channel).catch(() => null);
    const ini = String(r.full_name).split(/\s+/).map((w: string) => w[0]).join('');
    if (!d) { fail++; console.log(`  ${ini}: sin borrador (se deja el anterior)`); continue; }
    const isEs = /^\s*(Hola|Buen|Estimad)/i.test(d.body) || !english(d.body);
    const { error } = await db.from('repme_opportunities').update({ subject: d.subject, body: d.body, draft_version: 1, review_status: 'needs_review', draft_trace_valid: true }).eq('id', r.id).eq('user_id', r.user_id);
    if (error) { fail++; continue; } ok++; if (isEs) es++;
  }
  console.log(`regenerados ${ok} (en español ${es}), fallidos ${fail}`);
})();
