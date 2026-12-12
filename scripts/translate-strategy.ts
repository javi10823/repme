/* One-off (OpenAI, ≈0.0005 USD per person; run only with the owner's permission): translates to Spanish the strategy texts of open recommendations that were written in English
 * (runs started with the English UI). Prints only counts and initials. Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/translate-strategy.ts [limit] */
import { readFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { z } = await import('zod'); const { zodTextFormat } = await import('openai/helpers/zod');
  const { admin } = await import('../src/lib/supabase-server'); const { callAI } = await import('../src/lib/usage'); const { AI } = await import('../src/lib/ai');
  const db = admin(); const limit = Number(process.argv[2] ?? 1000);
  const F = ['why_this_person', 'value_we_offer', 'value_for_user', 'opening_angle', 'uncertainty', 'desired_outcome', 'next_action'] as const;
  const Schema = z.object(Object.fromEntries(F.map(k => [k, z.string()])) as any);
  const { data: rows } = await db.from('repme_opportunities').select('id,user_id,run_id,full_name,strategy').eq('decision', 'selected').eq('status', 'candidate').eq('skipped', false).limit(300);
  const isEn = (t: string) => /\b(the|your|and|with|from|work)\b/i.test(t) && !/\b(el|la|los|de|que|con|una|para)\b/i.test(t);
  const todo = (rows ?? []).filter(r => isEn(String((r.strategy as any)?.why_this_person ?? ''))).slice(0, limit);
  console.log(`a traducir: ${todo.length}`); let ok = 0, fail = 0;
  for (const r of todo) {
    const s = r.strategy as Record<string, any>; const src = Object.fromEntries(F.map(k => [k, String(s[k] ?? '')]));
    try {
      const res = await callAI({ kind: 'adapt', userId: r.user_id, runId: r.run_id ?? null, label: 'translate' }, {
        model: AI.model, instructions: 'Traducí al español neutro cada campo del JSON, fiel al sentido, sin agregar ni quitar hechos. No traduzcas nombres propios, organizaciones ni citas textuales. Devolvé los mismos campos.',
        input: JSON.stringify(src), reasoning: { effort: 'none' }, store: false, max_output_tokens: 900, text: { format: zodTextFormat(Schema, 'tr') },
      }, { parse: true, signal: AbortSignal.timeout(25_000) });
      const o = res.output_parsed as Record<string, string> | null; if (!o) { fail++; continue; }
      const { error } = await db.from('repme_opportunities').update({ strategy: { ...s, ...o } }).eq('id', r.id).eq('user_id', r.user_id);
      if (error) fail++; else ok++;
    } catch { fail++; }
  }
  console.log(`traducidas ${ok}, fallidas ${fail}`);
})();
