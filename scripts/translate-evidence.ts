/* One-off (OpenAI, ≈0.001 USD per person; run only with the owner's permission): translates to Spanish the cited-evidence claims, their relevance notes and the dimension reasons of open
 * recommendations that were written in English (runs started with the English UI). Source titles and URLs stay as published. Counts only. Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/translate-evidence.ts [limit] */
import { readFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { z } = await import('zod'); const { zodTextFormat } = await import('openai/helpers/zod');
  const { admin } = await import('../src/lib/supabase-server'); const { callAI } = await import('../src/lib/usage'); const { AI } = await import('../src/lib/ai');
  const db = admin(); const limit = Number(process.argv[2] ?? 1000);
  const { data: rows } = await db.from('repme_opportunities').select('id,user_id,run_id,evidence,dimensions').in('decision', ['selected', 'reserve', 'pending_contact']).eq('skipped', false).not('status', 'in', '(contacted,replied,meeting_confirmed,closed,do_not_contact)').limit(400);
  const isEn = (t: string) => /\b(the|his|her|their|and|with|from|that|is|are|work|site|confirms|states)\b/i.test(t) && !/\b(el|la|los|las|de|que|con|una|para|su|es)\b/i.test(t);
  type Ref = { kind: 'ev-claim' | 'ev-rel' | 'dim'; i: number | string; text: string };
  const todo: { r: any; refs: Ref[] }[] = [];
  for (const r of rows ?? []) {
    const refs: Ref[] = [];
    ((r.evidence ?? []) as any[]).forEach((e, i) => { if (e?.claim && isEn(e.claim)) refs.push({ kind: 'ev-claim', i, text: e.claim }); if (e?.relevance && isEn(e.relevance)) refs.push({ kind: 'ev-rel', i, text: e.relevance }); });
    for (const [k, d] of Object.entries((r.dimensions ?? {}) as Record<string, any>)) if (d?.reason && isEn(d.reason)) refs.push({ kind: 'dim', i: k, text: d.reason });
    if (refs.length) todo.push({ r, refs });
  }
  const run = todo.slice(0, limit); console.log(`a traducir: ${run.length} personas`);
  const Schema = z.object({ items: z.array(z.string()) }); let ok = 0, fail = 0;
  for (const { r, refs } of run) {
    try {
      const res = await callAI({ kind: 'adapt', userId: r.user_id, runId: r.run_id ?? null, label: 'translate' }, {
        model: AI.model, instructions: 'Traducí cada texto de la lista al español neutro, fiel al sentido, sin agregar ni quitar hechos. No traduzcas nombres propios, organizaciones, cargos en inglés ni citas textuales entre comillas. Devolvé la lista en el mismo orden y con la misma cantidad de elementos.',
        input: JSON.stringify(refs.map(x => x.text)), reasoning: { effort: 'none' }, store: false, max_output_tokens: 1800, text: { format: zodTextFormat(Schema, 'tr') },
      }, { parse: true, signal: AbortSignal.timeout(30_000) });
      const out = (res.output_parsed as { items: string[] } | null)?.items; if (!out || out.length !== refs.length) { fail++; continue; }
      const ev = JSON.parse(JSON.stringify(r.evidence ?? [])); const dm = JSON.parse(JSON.stringify(r.dimensions ?? {}));
      refs.forEach((x, n) => { if (x.kind === 'ev-claim') ev[x.i as number].claim = out[n]; else if (x.kind === 'ev-rel') ev[x.i as number].relevance = out[n]; else dm[x.i as string].reason = out[n]; });
      const { error } = await db.from('repme_opportunities').update({ evidence: ev, dimensions: dm }).eq('id', r.id).eq('user_id', r.user_id);
      if (error) fail++; else ok++;
    } catch { fail++; }
  }
  console.log(`traducidas ${ok}, fallidas ${fail}`);
})();
