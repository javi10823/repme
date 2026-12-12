import assert from 'node:assert/strict';
import { researchPrompt, evalPromptFor } from '../src/lib/prompts';
import { parsePrefs, DEFAULT_AFFINITY } from '../src/lib/complement';
const both = parsePrefs({ mode: 'both', topics: ['process_automation'] });
// 'same' (the default) leaves every prompt exactly as before
for (const r of [1, 2, 3] as const) assert.equal(researchPrompt(r, null, 'es', null), researchPrompt(r, null, 'es'));
assert.equal(evalPromptFor(null, 'es', undefined, DEFAULT_AFFINITY), evalPromptFor(null, 'es'));
// complementary pass: a different research prompt, same verification demands
const c = researchPrompt(2, null, 'es', both);
assert.match(c, /MODO COMPLEMENTARIO/); assert.match(c, /identidad pública/); assert.notEqual(c, researchPrompt(2, null, 'es'));
// evaluator learns the rubric and the strategy key
const e = evalPromptFor(null, 'es', undefined, both);
assert.match(e, /AFINIDAD COMPLEMENTARIA/); assert.match(e, /complementary_expertise/); assert.match(e, /Prohibido ofrecer servicios/);
console.log('test-affinity ok');
