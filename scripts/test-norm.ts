// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-norm.ts
// normName: the person-name key shared by dashboard, contacts and run-agent. Fictional names only.
import assert from 'node:assert/strict';
import { normName } from '../src/lib/norm';

let passed = 0; const failed: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

test('Latin: accents, case, punctuation, outer spaces', () => {
  assert.equal(normName('  María José Pérez-Núñez '), 'maria jose pereznunez');
  assert.equal(normName("O'Connor, Ana."), 'oconnor ana');
  assert.equal(normName('ÇAĞLAR Ömer'), 'caglar omer');
});
test('same person written two ways -> same key', () => {
  assert.equal(normName('Jose Perez'), normName('JOSÉ PÉREZ'));
});
test('non-Latin names are kept (the old [^a-z ] erased them)', () => {
  assert.equal(normName('Дмитрий Петров'), 'дмитрии петров'); // й = и + U+0306 (breve) under NFD: stripped like Latin accents, still a stable key
  assert.equal(normName('王伟'), '王伟');
  assert.equal(normName('محمد علي'), 'محمد علي');
  assert.notEqual(normName('Дмитрий Петров'), normName('王伟'));
  assert.notEqual(normName('王伟'), '');
});
test('Devanagari keeps vowel signs (combining marks outside U+0300-036F)', () => {
  assert.equal(normName('अनिल कुमार'), 'अनिल कुमार'.normalize('NFD'));
});
test('digits kept, emoji/symbols dropped', () => {
  assert.equal(normName('Ana 2 🚀'), 'ana 2');
});
test('null/undefined/non-string are safe', () => {
  assert.equal(normName(null), ''); assert.equal(normName(undefined), ''); assert.equal(normName(42), '42');
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);

// cleanName: merged names from two sources keep the fullest one
{
  const { cleanName } = require('../src/lib/norm');
  const eq = (a: string, b: string) => { if (a !== b) { console.error(`FAIL cleanName: "${a}" != "${b}"`); process.exit(1); } };
  eq(cleanName('Alejandro D. / Alejandro De Castro'), 'Alejandro De Castro');
  eq(cleanName('Ana Pérez'), 'Ana Pérez');
  eq(cleanName('María López | M. López'), 'María López');
  console.log('OK cleanName');
}
