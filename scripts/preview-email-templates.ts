// Run: npx tsx scripts/preview-email-templates.ts  → writes .email-preview/*.html (gitignored) with sample data; open in a browser.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TEMPLATES } from './build-email-templates';

const sample: Record<string, string> = { '.ConfirmationURL': 'https://repme-seven.vercel.app/#preview-link', '.Email': 'ana@ejemplo.com', '.NewEmail': 'ana.nueva@ejemplo.com', '.SiteURL': 'https://repme-seven.vercel.app' };
export function fill(html: string): string { return html.replace(/\{\{\s*(\.\w+)\s*\}\}/g, (_, k) => sample[k] ?? ''); }

if (require.main === module) {
  const src = resolve(__dirname, '..', 'supabase', 'email-templates');
  const out = resolve(__dirname, '..', '.email-preview');
  mkdirSync(out, { recursive: true });
  for (const t of TEMPLATES) writeFileSync(join(out, t.file), fill(readFileSync(join(src, t.file), 'utf8')));
  writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset=utf-8><title>Vista previa</title><ul>${TEMPLATES.map(t => `<li><a href="${t.file}">${t.file}</a> — ${t.subject}</li>`).join('')}</ul>`);
  console.log(`preview in ${out}/index.html`);
}
