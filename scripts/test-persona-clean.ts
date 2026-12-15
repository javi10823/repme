import assert from 'node:assert/strict';
import { cleanPasted } from '../src/lib/persona/clean-paste';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };

const PERFIL = `Ana Pérez
· 1st
Gerente de Operaciones
Rosario, Santa Fe, Argentina
·
[Contact info](https://www.linkedin.com/in/ana/overlay/contact-info/)
[500+ connections](https://www.linkedin.com/search/results/people/?x=[%22A%22]&y=1)
* 
Highlights
Add note
[Message](https://www.linkedin.com/messaging/compose/?a=1)
Experience
[Gerente de Operaciones](https://www.linkedin.com/company/1/)
[Dec 2020 - Present · 6 yrs](https://www.linkedin.com/company/1/)
Lidero la planta y el sistema de gestión propio.… more
Show translation
139
[38](https://www.linkedin.com/feed/update/urn:li:activity:1/)
Endorse
Endorse
Lidero la planta y el sistema de gestión propio.… more
https://lnkd.in/abc123`;

test('keeps the words, drops link targets, URLs and interface lines', () => {
  const t = cleanPasted(PERFIL);
  assert.ok(t.includes('Gerente de Operaciones')); assert.ok(t.includes('Dec 2020 - Present · 6 yrs')); assert.ok(t.includes('Lidero la planta y el sistema de gestión propio.'));
  for (const bad of ['http', 'linkedin.com', 'Endorse', 'Show translation', 'Add note', 'Highlights', 'connections', 'lnkd']) assert.ok(!t.includes(bad), bad);
});
test('repeated long lines are kept once; a short paste is unchanged', () => {
  const t = cleanPasted(PERFIL);
  assert.equal(t.split('Lidero la planta y el sistema de gestión propio.').length - 1, 1);
  assert.equal(cleanPasted('El cliente compró porque se fue el programador.'), 'El cliente compró porque se fue el programador.');
  assert.equal(cleanPasted(''), '');
});
test('a long copied profile shrinks a lot but keeps the role and the experience', () => {
  const posts = Array.from({ length: 40 }, (_, i) => `[Publicación número ${i} sobre la planta y el equipo de trabajo](https://www.linkedin.com/feed/update/urn:li:activity:${i}/)\n[${i}](https://www.linkedin.com/feed/update/urn:li:activity:${i}/)\nShow translation`).join('\n');
  const raw = PERFIL + '\n' + posts;
  const t = cleanPasted(raw);
  assert.ok(t.length < raw.length * 0.6); assert.ok(t.includes('Gerente de Operaciones'));
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
