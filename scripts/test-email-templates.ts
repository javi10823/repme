// Offline checks for supabase/email-templates/*.html (and that they match the generator, so nobody edits only one).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TEMPLATES, render } from './build-email-templates';

const dir = resolve(__dirname, '..', 'supabase', 'email-templates');
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('FAIL', m); } };
for (const t of TEMPLATES) {
  const h = readFileSync(join(dir, t.file), 'utf8');
  ok(h === render(t), `${t.file}: out of sync with the generator (run npx tsx scripts/build-email-templates.ts)`);
  ok(h.includes('{{ .ConfirmationURL }}'), `${t.file}: missing {{ .ConfirmationURL }}`);
  ok(!/supabase/i.test(h), `${t.file}: mentions Supabase`);
  ok(!/supabase/i.test(t.subject), `${t.file}: subject mentions Supabase`);
  ok(h.length < 12_000, `${t.file}: too large (${h.length})`);
  ok(h.includes('style="'), `${t.file}: no inline styles`);
  ok(!/<img\b/i.test(h) && !/src\s*=\s*["']https?:/i.test(h), `${t.file}: remote/unknown images`);
  ok(!/<script\b/i.test(h), `${t.file}: has script`);
  ok(/width="600"/.test(h), `${t.file}: not 600 wide`);
  ok(/prefers-color-scheme: dark/.test(h), `${t.file}: no dark mode`);
  ok(/<html lang="es"/.test(h), `${t.file}: no lang`);
  ok(/ignora este correo|ignora este/.test(h), `${t.file}: missing "if you didn't ask" notice`);
  const vars = [...h.matchAll(/\{\{\s*(\.\w+)\s*\}\}/g)].map(m => m[1]);
  const allowed = ['.ConfirmationURL', '.Email', '.NewEmail', '.SiteURL'];
  ok(vars.every(v => allowed.includes(v)), `${t.file}: unknown variable`);
  ok(t.file !== 'email-change.html' || h.includes('{{ .NewEmail }}'), 'email-change must show NewEmail');
}
// Hrefs must be only the Supabase link variable.
for (const t of TEMPLATES) for (const m of readFileSync(join(dir, t.file), 'utf8').matchAll(/href="([^"]*)"/g)) ok(m[1] === '{{ .ConfirmationURL }}', `${t.file}: unexpected href ${m[1]}`);
if (fails) { console.error(`${fails} failure(s)`); process.exit(1); }
console.log(`email templates ok (${TEMPLATES.length} files)`);
