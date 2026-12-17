// Run: npx tsx scripts/test-draft-city.ts
// Regression (2026-12-14): a person in Mendoza got "¿Te copa un café de media hora en Rosario?" because the user lives in Rosario.
import assert from 'node:assert/strict';
import { affirmativeSubject, inPersonOk, toVideoCall, polishDraft, checkDraft, type MeetCtx } from '../src/lib/style';

const m = (personCity: string | null, o: Partial<MeetCtx> = {}): MeetCtx => ({ userCity: 'Rosario, Santa Fe', personCity, searchCity: 'Rosario', km: null, ...o });
// who may get an in-person coffee
assert.equal(inPersonOk(m('Rosario')), true);
assert.equal(inPersonOk(m('rosario, Santa Fe')), true);
assert.equal(inPersonOk(m('Mendoza', { searchCity: 'Mendoza' })), false);
assert.equal(inPersonOk(m('Mendoza')), false); // found in a Rosario search but located in Mendoza: still no coffee
assert.equal(inPersonOk(m('Miami', { searchCity: 'Miami' })), false);
assert.equal(inPersonOk(m(null)), false); // unknown city: never assume
assert.equal(inPersonOk(m('Funes', { km: 12 })), true); // a town inside the user's own search, <= 15 km
assert.equal(inPersonOk(m('Funes', { km: 40 })), false);
assert.equal(inPersonOk(m('Funes', { km: 12, searchCity: 'Mendoza' })), false);
assert.equal(inPersonOk({ userCity: 'Córdoba', personCity: 'cordoba', searchCity: 'Córdoba', km: null }), true);

const subj = '¿Un café sobre AI agents en Rosario?';
const body = 'Hola Gabriel,\n\nLeí en tu CV que tenés experiencia en AI Agents. Yo trabajo como AI engineer.\n\n¿Te copa un café de media hora en Rosario para charlar sobre cómo están resolviendo agentes? Si te queda incómodo, también puede ser una llamada corta.';
const sig = 'Javier Olivieri\nAI Engineer';

// Rosario / Mendoza: repaired
const mend = polishDraft(subj, body, { channel: 'email', lang: 'es', signature: sig, keep: ['Rosario'], meet: m('Mendoza') });
assert.equal(mend.subject, 'Videollamada sobre AI agents');
assert.ok(!/caf[eé]|Rosario/.test(mend.body.split('Saludos')[0]), mend.body);
assert.ok(/una videollamada de media hora/.test(mend.body), mend.body);
assert.deepEqual(checkDraft(mend.subject ?? '', mend.body, 'email', 'es', m('Mendoza')).filter(i => i === 'wrongCity'), []);
// Rosario / Miami and unknown city: same repair
for (const c of [m('Miami', { searchCity: 'Miami' }), m(null)]) {
  const r = polishDraft(subj, body, { channel: 'email', lang: 'es', signature: sig, meet: c });
  assert.ok(!/caf[eé]/i.test(`${r.subject}\n${r.body}`), r.body);
}
// Rosario / Rosario: untouched
const home = polishDraft(subj, body, { channel: 'email', lang: 'es', signature: sig, keep: ['Rosario'], meet: m('Rosario') });
assert.equal(home.subject, 'Café sobre AI agents en Rosario');
assert.ok(/un café de media hora en Rosario/.test(home.body));
// No context: same as before (never rewrites)
assert.ok(/un café/.test(polishDraft(subj, body, { channel: 'email', lang: 'es', signature: sig }).body));
// English
const en = toVideoCall('Coffee about agents in Rosario?', 'Hi Sam,\n\nUp for a quick coffee in Rosario to compare notes?', 'en', 'Rosario');
assert.equal(en.subject, 'Video call about agents');
assert.ok(/a quick video call/.test(en.body) && !/coffee|Rosario/i.test(en.body), en.body);
// Subject that names the city without the standard form
assert.equal(toVideoCall('Charla en Rosario', 'x', 'es', 'Rosario').subject, 'Videollamada corta');

// Checklist flags an old saved draft that violates the rule; never flags a legit one
assert.ok(checkDraft(subj, body, 'email', 'es', m('Mendoza')).includes('wrongCity'));
assert.ok(checkDraft(subj, body, 'email', 'es', m(null)).includes('wrongCity'));
assert.ok(!checkDraft(subj, body, 'email', 'es', m('Rosario')).includes('wrongCity'));
assert.ok(!checkDraft(subj, body, 'email', 'es').includes('wrongCity'));
// Owner's rule (2026-12-17): first-contact subjects are affirmative statements, never questions.
assert.equal(affirmativeSubject('¿Una videollamada sobre IA industrial?'), 'Videollamada sobre IA industrial');
assert.equal(affirmativeSubject('¿Un café sobre agentes de IA?'), 'Café sobre agentes de IA');
assert.equal(affirmativeSubject('Video call about AI agents?'), 'Video call about AI agents');
assert.equal(affirmativeSubject('¿Qué tal si hablamos de IA?'), 'Qué tal si hablamos de IA');
assert.equal(affirmativeSubject('Automatización segura en planta'), 'Automatización segura en planta'); // already affirmative: untouched
assert.equal(affirmativeSubject('¿?'), '');
for (const sub of ['¿Una videollamada sobre logística?', 'Coffee about agents?']) assert.ok(!/[¿?]/.test(polishDraft(sub, 'Hola A,\n\nTexto.\n\nSaludos', { channel: 'email', lang: sub.startsWith('Coffee') ? 'en' : 'es', signature: '', keep: [] } as never).subject ?? ''));
console.log('test-draft-city: ok');
