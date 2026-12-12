/* Offline replay (no OpenAI, no paid API): re-applies the content gates to the opportunities already saved and reports what would change.
 * Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/replay-saved.ts [runs=14]. Reads Supabase with the service key from .env.local; prints initials only. */
import { readFileSync } from 'node:fs';
import { cityEvidenceOk, identityOk, isRunDate } from '../src/lib/semantic-gates';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
const U = process.env.NEXT_PUBLIC_SUPABASE_URL!; const K = process.env.SUPABASE_SECRET_KEY!;
const get = async (p: string) => (await fetch(`${U}/rest/v1/${p}`, { headers: { apikey: K, Authorization: `Bearer ${K}` } })).json() as Promise<any[]>;
const ini = (n: string) => n.split(/\s+/).slice(0, 3).map(w => w[0]?.toUpperCase()).join('.');
(async () => {
  const n = Number(process.argv[2] ?? 14);
  const runs = await get(`repme_runs?select=id,started_at&status=eq.completed&order=started_at.desc&limit=${n}`);
  let sel = 0, selFail = 0, all = 0, allFail = 0, dated = 0, today = 0;
  for (const r of runs) {
    const day = String(r.started_at).slice(0, 10);
    const rows = await get(`repme_opportunities?select=full_name,organization,decision,place,evidence&run_id=eq.${r.id}`);
    for (const o of rows) {
      const ev = (o.evidence ?? []).map((e: any) => ({ kind: e.kind, claim: e.claim ?? '', url: e.source?.url ?? null, title: e.source?.title ?? null }));
      const city = ev.length ? cityEvidenceOk(ev, 'Rosario', 'ar', ['argentina', 'santa fe']) : true;
      const near = !!o.place; // towns near the city are judged by the nearby-town rule, not by this one
      const id = identityOk(ev.filter((e: any) => e.kind === 'identity' || true), o.full_name, o.organization);
      const fails = [!near && !city ? 'ciudad' : '', !id ? 'identidad' : ''].filter(Boolean);
      for (const e of o.evidence ?? []) if (e.date) { dated++; if (isRunDate(e.date, day)) today++; }
      all++; if (fails.length) allFail++;
      if (process.env.ALL && o.decision !== 'selected' && fails.length) console.log(`${r.id.slice(0, 6)} ${ini(o.full_name)} (${o.decision}) cae por: ${fails.join(', ')}`);
      if (o.decision === 'selected') { sel++; if (fails.length) { selFail++; console.log(`${r.id.slice(0, 6)} ${ini(o.full_name)} ${o.place ?? 'Rosario'} → cae por: ${fails.join(', ')}`); if (process.env.DEBUG) for (const e of ev.filter((x: any) => x.kind === 'identity')) console.log('   identidad:', String(e.claim).split(o.full_name).join('<N>').slice(0, 100), '|', String(e.url).split(/[?#]/)[0].slice(0, 70), '| org==nombre:', String(o.organization).toLowerCase() === o.full_name.toLowerCase()); } }
    }
  }
  console.log(`seleccionadas ${sel}: ${selFail} caerían (${Math.round(100 * selFail / Math.max(sel, 1))} %). Todas las filas ${all}: ${allFail}. Fechas iguales al día de la corrida: ${today}/${dated}.`);
})();
