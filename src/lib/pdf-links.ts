import { inflateSync } from 'node:zlib';

/**
 * Limits for reading hyperlinks out of an uploaded PDF (max 5 MB upload). A Flate stream can expand ~1000x, so an unbounded
 * inflateSync on a crafted "zip bomb" PDF would allocate gigabytes. Every stream is capped with maxOutputLength (zlib aborts
 * with RangeError as soon as the output passes it, without allocating the rest), and the number of streams and total
 * inflated bytes per PDF are capped too. A stream over the cap is skipped (its links are not read); the CV is still sent to
 * the model, which reads the PDF itself. Real CVs: text/annotation streams are a few KB; big image streams (FlateDecode
 * bitmaps) are the only thing that hits the cap and they never contain /URI entries.
 */
export const PDF_LIMITS = {
  maxCompressedStream: 2_000_000, // skip streams whose raw bytes are larger than this
  maxStreamOutput: 8 * 1024 * 1024, // per-stream inflated cap (zlib maxOutputLength)
  maxStreams: 200, // streams actually inflated per PDF
  maxTotalOutput: 32 * 1024 * 1024, // inflated bytes per PDF; stop scanning after this
  maxLinks: 20,
} as const;

export type PdfLinksResult = { links: string[]; inflated: number; streams: number; skipped: number; truncated: boolean };

/** Hyperlinks embedded as PDF annotations are not visible text: read /URI entries from the raw bytes and Flate streams. Never throws. */
export function pdfLinks(buf: Buffer, lim: typeof PDF_LIMITS = PDF_LIMITS): PdfLinksResult {
  const out = new Set<string>();
  const scan = (b: Buffer) => { for (const m of b.toString('latin1').matchAll(/\/URI\s*\(([^)]{4,300})\)/g)) { const u = m[1].trim(); if (/^https:\/\/\S+$/.test(u)) out.add(u); } };
  let inflated = 0, streams = 0, skipped = 0, truncated = false;
  try {
    scan(buf);
    const text = buf.toString('latin1');
    for (const m of text.matchAll(/stream\r?\n/g)) {
      if (streams >= lim.maxStreams || inflated >= lim.maxTotalOutput) { truncated = true; break; }
      const start = (m.index ?? 0) + m[0].length; const end = text.indexOf('endstream', start);
      if (end < 0 || end - start > lim.maxCompressedStream) { skipped++; continue; }
      const room = Math.min(lim.maxStreamOutput, lim.maxTotalOutput - inflated);
      let data: Buffer;
      try { data = inflateSync(buf.subarray(start, end), { maxOutputLength: room }); }
      catch (e) {
        // RangeError (ERR_BUFFER_TOO_LARGE) = bomb or huge bitmap: count it as consumed budget so many of them stop the scan.
        if (e instanceof RangeError) { streams++; skipped++; inflated += room; }
        continue; // otherwise: not a Flate stream
      }
      streams++; inflated += data.length;
      scan(data);
    }
  } catch { truncated = true; }
  return { links: [...out].slice(0, lim.maxLinks), inflated, streams, skipped, truncated };
}
