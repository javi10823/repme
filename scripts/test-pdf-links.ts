// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-pdf-links.ts
// Bounded link extraction from PDFs: synthetic PDFs built in memory, including a deflate "zip bomb". No network, no OpenAI.
import assert from 'node:assert/strict';
import { constants, deflateRawSync, deflateSync, inflateSync } from 'node:zlib';
import { pdfLinks, PDF_LIMITS } from '../src/lib/pdf-links';

let passed = 0; const failed: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

const pdf = (...streams: Buffer[]) => Buffer.concat([
  Buffer.from('%PDF-1.7\n1 0 obj << /Type /Annot /A << /URI (https://plain.example/a) >> >> endobj\n', 'latin1'),
  ...streams.flatMap((s, i) => [Buffer.from(`${i + 2} 0 obj << /Filter /FlateDecode /Length ${s.length} >>\nstream\n`, 'latin1'), s, Buffer.from('\nendstream\nendobj\n', 'latin1')]),
  Buffer.from('%%EOF\n', 'latin1'),
]);
const linkStream = (u: string) => deflateSync(Buffer.from(`<< /S /URI /URI (${u}) >>`, 'latin1'));
/**
 * A zlib stream that inflates to `size` zero bytes, built without ever holding `size` bytes: one 16 MB chunk deflated with a
 * full flush (non-final blocks) is repeated, then a final empty block and the Adler-32 of the zeros (a = 1, b = size mod 65521).
 */
function zeroBomb(size: number): Buffer {
  const CH = 16 * 1024 * 1024; const chunk = Buffer.alloc(CH);
  const block = deflateRawSync(chunk, { level: 9, finishFlush: constants.Z_FULL_FLUSH });
  const parts: Buffer[] = [Buffer.from([0x78, 0xda])];
  let left = size;
  for (; left >= CH; left -= CH) parts.push(block);
  if (left) parts.push(deflateRawSync(chunk.subarray(0, left), { level: 9, finishFlush: constants.Z_FULL_FLUSH }));
  parts.push(deflateRawSync(Buffer.alloc(0))); // final empty block
  const adler = Buffer.alloc(4); adler.writeUInt32BE((((size % 65521) << 16) >>> 0) + 1); parts.push(adler);
  return Buffer.concat(parts);
}
// 1 GB of zeros in ~1 MB: 128x the per-stream cap (a real 5 MB upload could hold ~5 GB).
const BOMB_OUT = 1024 * 1024 * 1024;

test('the bomb builder is a valid zlib stream (small size, checksum included)', () => {
  assert.equal(inflateSync(zeroBomb(100_000)).length, 100_000);
});

test('reads /URI from raw bytes and from Flate streams', () => {
  const r = pdfLinks(pdf(linkStream('https://flate.example/b'), linkStream('http://insecure.example/')));
  assert.deepEqual(r.links.sort(), ['https://flate.example/b', 'https://plain.example/a']);
  assert.equal(r.streams, 2); assert.equal(r.truncated, false);
});

test('zip bomb (1 GB of zeros in ~1 MB) is rejected fast and without allocating the output', () => {
  const b = zeroBomb(BOMB_OUT);
  assert.ok(b.length < PDF_LIMITS.maxCompressedStream, `bomb must fit the compressed cap (${b.length})`);
  const before = process.memoryUsage().rss; const t0 = Date.now();
  const r = pdfLinks(pdf(b, linkStream('https://after-bomb.example/c')));
  const ms = Date.now() - t0; const grew = process.memoryUsage().rss - before;
  assert.ok(ms < 2000, `took ${ms} ms`);
  assert.ok(grew < 64 * 1024 * 1024, `rss grew ${Math.round(grew / 1e6)} MB`);
  assert.ok(r.skipped >= 1, 'the bomb stream is skipped');
  assert.ok(r.inflated <= PDF_LIMITS.maxTotalOutput);
  assert.ok(r.links.includes('https://after-bomb.example/c'), 'a later normal stream is still read');
});

test('many medium streams stop at the total cap', () => {
  const nine = zeroBomb(9 * 1024 * 1024); // each one over the per-stream cap -> counts its full room
  const r = pdfLinks(pdf(...Array.from({ length: 10 }, () => nine)));
  assert.ok(r.truncated); assert.ok(r.streams <= 4, `streams ${r.streams}`); // 32 MB / 8 MB
});

test('stream count cap', () => {
  const s = linkStream('https://x.example/');
  const r = pdfLinks(pdf(...Array.from({ length: PDF_LIMITS.maxStreams + 50 }, () => s)));
  assert.equal(r.streams, PDF_LIMITS.maxStreams); assert.ok(r.truncated);
});

test('garbage and non-Flate streams never throw', () => {
  const r = pdfLinks(pdf(Buffer.from('not deflate at all'), Buffer.from([0x78, 0x9c, 0xff, 0xff])));
  assert.deepEqual(r.links, ['https://plain.example/a']);
  assert.doesNotThrow(() => pdfLinks(Buffer.from('%PDF stream\n')));
});

test('caps links at 20', () => {
  const r = pdfLinks(pdf(...Array.from({ length: 30 }, (_, i) => linkStream(`https://l${i}.example/`))));
  assert.equal(r.links.length, PDF_LIMITS.maxLinks);
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
