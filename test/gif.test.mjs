import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeGif, quantize } from '../scripts/gif.mjs';

// minimal GIF decoder (first image only) to round-trip the encoder
function decodeFirst(buf) {
  let p = 6; const w = buf.readUInt16LE(p), h = buf.readUInt16LE(p + 2), flags = buf[p + 4]; p += 7;
  const gct = flags & 0x80 ? 3 * (2 << (flags & 7)) : 0; p += gct;
  while (buf[p] === 0x21) { p += 2; while (buf[p]) p += buf[p] + 1; p++; }
  assert.equal(buf[p], 0x2c); p += 10;
  const min = buf[p++]; let data = [];
  while (buf[p]) { data.push(...buf.subarray(p + 1, p + 1 + buf[p])); p += buf[p] + 1; }
  const clear = 1 << min, eoi = clear + 1, out = [];
  let size = min + 1, dict, bits = 0, acc = 0, prev = null, i = 0;
  const reset = () => { dict = Array.from({ length: clear + 2 }, (_, k) => [k]); size = min + 1; prev = null; };
  reset();
  for (;;) {
    while (bits < size) { acc |= data[i++] << bits; bits += 8; }
    const code = acc & ((1 << size) - 1); acc >>>= size; bits -= size;
    if (code === clear) { reset(); continue; }
    if (code === eoi) break;
    const entry = code < dict.length ? dict[code] : [...prev, prev[0]];
    out.push(...entry);
    if (prev) dict.push([...prev, entry[0]]);
    prev = entry;
    if (dict.length === 1 << size && size < 12) size++;
  }
  return { w, h, px: out };
}

test('gif: header, size and pixels round-trip', () => {
  const w = 37, h = 11, frames = [0, 1].map(f => Uint8Array.from({ length: w * h }, (_, i) => (i * 7 + f * 3) % 200));
  const pal = Array.from({ length: 256 }, (_, i) => i * 0x010101);
  const buf = encodeGif(w, h, pal, frames, 8);
  assert.equal(buf.subarray(0, 6).toString(), 'GIF89a');
  assert.equal(buf.at(-1), 0x3b);
  const d = decodeFirst(buf);
  assert.deepEqual([d.w, d.h], [w, h]); assert.deepEqual(d.px, [...frames[0]]);
});
test('gif: a long image fills the 12-bit table and still round-trips', () => {
  const w = 300, h = 200, f = Uint8Array.from({ length: w * h }, (_, i) => ((i * 2654435761) >>> 24));
  const d = decodeFirst(encodeGif(w, h, Array.from({ length: 256 }, () => 0), [f], 10));
  assert.deepEqual(d.px, [...f]);
});
test('quantize maps colours into a 256-entry palette', () => {
  const { pal, index } = quantize();
  assert.equal(pal.length, 256);
  assert.equal(pal[index(0xffffff)], 0xffffff); assert.equal(pal[index(0x000000)], 0x000000);
});
test('quantize with colour counts keeps the most used colours exactly', () => {
  const counts = new Map([[0x4aa3df, 900], [0xbfe6ff, 800], [0x123456, 1]]);
  const { pal, index } = quantize(counts);
  assert.equal(pal[index(0x4aa3df)], 0x4aa3df); assert.equal(pal[index(0x123456)], 0x123456);
  const big = new Map(Array.from({ length: 1000 }, (_, i) => [i * 4099, 1000 - i]));
  const q = quantize(big); assert.equal(q.pal.length, 256); assert.equal(q.pal[q.index(0)], 0);
});
