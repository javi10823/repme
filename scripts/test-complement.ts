import assert from 'node:assert/strict';
import { suggestDisciplines, parsePrefs, complementOk, complementBrief, DEFAULT_AFFINITY } from '../src/lib/complement';
const ids = (t: string) => suggestDisciplines(t).map(d => d.id);
assert.ok(ids('Conocer profesionales de agentes de IA').includes('process_automation'));
assert.ok(ids('Conocer profesionales de agentes de IA').includes('custom_software'));
assert.deepEqual(ids('cocina de autor y gastronomía'), []);
// the user's own field is not suggested back
assert.ok(!ids('automatización de procesos con n8n e IA').includes('process_automation'));
// prefs
assert.deepEqual(parsePrefs(null), DEFAULT_AFFINITY);
assert.deepEqual(parsePrefs({ mode: 'both', topics: [] }), DEFAULT_AFFINITY);
assert.deepEqual(parsePrefs({ mode: 'bogus', topics: ['data'] }), DEFAULT_AFFINITY);
assert.deepEqual(parsePrefs({ mode: 'both', topics: ['data', 'nope', 'product', 'integration', 'consulting'] }), { mode: 'both', topics: ['data', 'product', 'integration'] });
// gate
const p = parsePrefs({ mode: 'both', topics: ['process_automation'] });
assert.equal(complementOk(p, ['Consultor RPA y BPM', 'Acme']), true);
assert.equal(complementOk(p, ['Ingeniero de automatización industrial PLC SCADA']), false);
assert.equal(complementOk(p, ['Chef ejecutivo']), false);
// brief
assert.equal(complementBrief(DEFAULT_AFFINITY), '');
assert.match(complementBrief(p), /Automatización de procesos/);
console.log('test-complement ok');
