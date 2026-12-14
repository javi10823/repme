// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-draft-variety.ts
// Pure helpers of src/lib/draft-variety.ts ("Rewrite with AI" must change the message). No network, no OpenAI.
import assert from 'node:assert/strict';
import { ANGLES, angleFor, containment, pickOpening, SAME_THRESHOLD } from '../src/lib/draft-variety';

const old = 'Hola Fernando, Leí que tu trabajo destaca LangGraph, multi-agent systems y RAG, con foco en autonomous delivery y enterprise knowledge. Yo soy Javier, AI engineer y technical lead. ¿Te parece una videollamada de 30 minutos para hablar de cómo pasar de prototipo agentic a entrega enterprise confiable?';
let n = 0; const t = (name: string, f: () => void) => { try { f(); n++; } catch (e) { console.error(`FAIL ${name}: ${(e as Error).message}`); process.exit(1); } };

t('identical text is fully contained', () => assert.equal(containment(old, old), 1));
t('same text with trivial edits still counts as the same', () => assert.ok(containment(old.replace('Hola', 'Buenas'), old) >= SAME_THRESHOLD));
t('a genuinely different message is not the same', () => {
  const fresh = 'Fernando, me llamó la atención cómo conectás grafos de agentes con conocimiento empresarial. Estoy armando algo parecido y me gustaría escuchar qué te funcionó en producción. ¿Hablamos 30 minutos?';
  assert.ok(containment(fresh, old) < SAME_THRESHOLD);
});
t('empty new text counts as the same (never shown as new)', () => assert.equal(containment('', old), 1));
t('angles rotate with the version and never throw', () => {
  assert.notEqual(angleFor(1), angleFor(2)); assert.equal(angleFor(1), angleFor(1 + ANGLES.length));
  for (const v of [0, -3, NaN, 2.7]) assert.ok(typeof angleFor(v) === 'string');
});
t('opening fact: prefers one the old draft did not use', () => {
  const ev = [{ id: 'a', claim: 'LangGraph multi-agent systems y RAG con foco en autonomous delivery' }, { id: 'b', claim: 'Dio una charla sobre observabilidad de pipelines de datos en 2025' }];
  assert.equal(pickOpening(ev, 'a', old)?.id, 'b');
  assert.equal(pickOpening(ev, 'a', undefined)?.id, 'a'); // first draft: strategy's own pick
  assert.equal(pickOpening([ev[0]], 'a', old)?.id, 'a'); // only one fact: keep it
  assert.equal(pickOpening([], 'a', old), undefined);
});
console.log(`draft-variety: ${n} tests ok`);
