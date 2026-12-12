import assert from 'node:assert/strict';
import { SOURCE_UNIT_USD } from '../src/lib/source-control';
import { SOURCES } from '../src/lib/sources/catalog';
// Every source the engine can gate must exist in the catalog, and priced sources must be paid ones.
const ids = new Set(SOURCES.map(s => s.id));
for (const id of ['github', 'openalex', 'news_local', 'brave', 'overpass']) assert.ok(ids.has(id), id);
for (const id of Object.keys(SOURCE_UNIT_USD)) assert.ok(SOURCES.find(s => s.id === id)?.paid, `${id} priced but not paid`);
console.log('test-source-control: ok');
import { tallyOutcomes } from '../src/lib/source-control';
const by = new Map([['ana', ['github']], ['luis', ['brave', 'news_local']], ['eva', ['brave']]]);
const t = tallyOutcomes([{ name: 'Ana', decision: 'selected' }, { name: 'Luis', decision: 'reserve' }, { name: 'Eva', decision: 'rejected' }, { name: 'Otro', decision: 'selected' }], by, s => s.toLowerCase());
assert.deepEqual(t.get('github'), { viable: 1, selected: 1 });
assert.deepEqual(t.get('brave'), { viable: 1, selected: 0 });
assert.equal(t.get('news_local')?.viable, 1);
assert.equal(t.size, 3);
console.log('tally: ok');
