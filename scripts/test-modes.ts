// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-modes.ts
// Mode registry (docs/PLAN-LEADS.md, E1): Networking resolves to EXACTLY today's functions (same references), a mode that is not built fails loudly, and nothing is silently re-routed.
import assert from 'node:assert/strict';
import { modeSpec } from '../src/lib/modes';
import { decide, rank } from '../src/lib/opportunity-score';
import { evalPromptFor, messageStylePrompt, researchPrompt, researchPromptWide } from '../src/lib/prompts';

const n = modeSpec('networking');
assert.equal(n.id, 'networking');
assert.equal(n.prompts.research, researchPrompt); assert.equal(n.prompts.researchWide, researchPromptWide); assert.equal(n.prompts.evaluate, evalPromptFor); assert.equal(n.prompts.messageStyle, messageStylePrompt);
assert.equal(n.scoring.decide, decide); assert.equal(n.scoring.rank, rank);
for (const k of ['email', 'whatsapp', 'linkedin', 'website', 'contact_form', 'phone', 'github']) assert.equal(n.allowsChannel(k), true, k);
assert.equal(modeSpec(null), n); assert.equal(modeSpec(undefined), n);                   // a profile with no mode is Networking (legacy rows)
assert.throws(() => modeSpec('business'), /MODE_NOT_AVAILABLE: business/);                 // not built yet: never falls back to Networking
console.log('test-modes ok');
