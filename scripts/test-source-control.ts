import assert from 'node:assert/strict';
import { SOURCE_UNIT_USD } from '../src/lib/source-control';
import { SOURCES } from '../src/lib/sources/catalog';
// Every source the engine can gate must exist in the catalog, and priced sources must be paid ones.
const ids = new Set(SOURCES.map(s => s.id));
for (const id of ['github', 'openalex', 'news_local', 'brave', 'overpass']) assert.ok(ids.has(id), id);
for (const id of Object.keys(SOURCE_UNIT_USD)) assert.ok(SOURCES.find(s => s.id === id)?.paid, `${id} priced but not paid`);
console.log('test-source-control: ok');
