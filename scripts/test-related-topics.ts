import assert from 'node:assert/strict';
import { relatedTopics } from '../src/lib/related-topics';
const r = relatedTopics('Meet AI agent and automation professionals in Rosario and suggest a coffee agentic systems workflow automation');
for (const w of ['LLM', 'RAG', 'agentes autónomos', 'RPA']) assert.ok(r.includes(w), w);
assert.ok(r.length <= 10);
assert.ok(!relatedTopics('conocer personas que trabajen en LLM y RAG').includes('RAG'), 'words already in the mission are not repeated');
assert.deepEqual(relatedTopics('conocer arquitectos y diseñadores de interiores'), []);
assert.ok(relatedTopics('modelos predictivos y datos').includes('machine learning'));
console.log('test-related-topics: ok');
