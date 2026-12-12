/* Read-only, free: results of real contacts (docs/PLAN-RESULTADOS.md). Counts only; groups under 10 contacted are marked "n<10: descriptivo" and nothing is decided with <30 per group.
 * Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/outcomes-report.ts. Third-party data: none printed (no names). */
import { readFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { admin } = await import('../src/lib/supabase-server'); const { ringOf } = await import('../src/lib/affinity');
  const db = admin();
  const { data } = await db.from('repme_opportunities').select('status,contacted_at,replied_at,meeting_confirmed_at,outcome,recommended_channel,strategy_key,dimensions,discovery_sources').not('contacted_at', 'is', null).limit(2000);
  const rows = data ?? [];
  type G = { n: number; replied: number; meetings: number; collab: number };
  const tab = (name: string, key: (r: any) => string[]) => {
    const g = new Map<string, G>();
    for (const r of rows) for (const k of key(r)) { const x = g.get(k) ?? { n: 0, replied: 0, meetings: 0, collab: 0 }; x.n++; if (r.replied_at || r.meeting_confirmed_at) x.replied++; if (r.meeting_confirmed_at) x.meetings++; if (r.outcome === 'collab') x.collab++; g.set(k, x); }
    console.log(`\n${name}`);
    for (const [k, x] of [...g].sort((a, b) => b[1].n - a[1].n)) console.log(`  ${k.padEnd(26)} contactados ${x.n}  respondieron ${x.replied}  reuniones ${x.meetings}  colaboración ${x.collab}${x.n < 10 ? '  (n<10: descriptivo)' : x.n < 30 ? '  (n<30: sin decisiones)' : ''}`);
  };
  console.log(`Contactados en total: ${rows.length}`);
  tab('Por canal recomendado', r => [String(r.recommended_channel ?? 'desconocido')]);
  tab('Por afinidad', r => [r.strategy_key === 'complementary_expertise' ? 'complementaria' : 'mismo campo']);
  tab('Por círculo (afinidad con el objetivo)', r => [`círculo ${ringOf(Number((r.dimensions as any)?.goal?.value ?? 0)) ?? 'fuera'}`]);
  tab('Por fuente de descubrimiento', r => (Array.isArray(r.discovery_sources) && r.discovery_sources.length ? r.discovery_sources : ['web (sin fuente abierta / desconocida)']));
  const { data: cost } = await db.from('repme_usage_log').select('cost_usd').limit(20000);
  const spent = (cost ?? []).reduce((a: number, c: any) => a + Number(c.cost_usd ?? 0), 0); const meet = rows.filter(r => r.meeting_confirmed_at).length;
  console.log(`\nGasto total registrado ${spent.toFixed(2)} USD (incluye pruebas); reuniones ${meet}${meet ? `; ≈${(spent / meet).toFixed(2)} USD por reunión (cota alta: mezcla pruebas)` : ''}`);
})();
