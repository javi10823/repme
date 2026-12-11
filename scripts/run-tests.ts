// Run: npm test   (or: npx tsx scripts/run-tests.ts [filter])
// Runs every scripts/test-*.ts in its own process with NODE_OPTIONS=--conditions=react-server (so `server-only` imports resolve),
// prints a summary and exits 1 if any file fails. Tests are offline: no network, no Supabase, no OpenAI.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(__dirname);
const filter = process.argv[2];
const files = readdirSync(dir).filter(f => /^test-.*\.ts$/.test(f) && (!filter || f.includes(filter))).sort();
if (!files.length) { console.error('No scripts/test-*.ts matched'); process.exit(1); }

const tsx = join(dir, '..', 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
const nodeOptions = [process.env.NODE_OPTIONS, '--conditions=react-server'].filter(Boolean).join(' ');
const results: { file: string; ok: boolean; ms: number; line: string }[] = [];

for (const f of files) {
  const t0 = Date.now();
  const r = spawnSync(tsx, [join(dir, f)], { env: { ...process.env, NODE_OPTIONS: nodeOptions }, encoding: 'utf8', timeout: 180_000 });
  const ms = Date.now() - t0;
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  const ok = r.status === 0;
  const last = out.split('\n').filter(Boolean).pop() ?? (r.error ? r.error.message : `exit ${r.status ?? r.signal}`);
  results.push({ file: f, ok, ms, line: last });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${f.padEnd(28)} ${String(ms).padStart(6)} ms  ${ok ? last : ''}`);
  if (!ok) console.log(out.split('\n').map(l => `      ${l}`).join('\n'));
}

const bad = results.filter(r => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} test files passed${bad.length ? `; failed: ${bad.map(b => b.file).join(', ')}` : ''}`);
process.exit(bad.length ? 1 : 0);
