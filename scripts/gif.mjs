// A small GIF89a encoder (global palette, LZW, looping). Used by scripts/demo.mjs. No dependencies.

// Palette: the 256 most used colours when `counts` (Map rgb -> n) is given, else a fixed colour cube.
// Every other colour maps to its nearest palette entry.
export function quantize(counts = null) {
  let pal;
  if (counts) pal = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 256).map(e => e[0]);
  else {
    pal = []; const R = [0, 51, 102, 153, 204, 255], G = [0, 43, 85, 128, 170, 213, 255];
    for (const r of R) for (const g of G) for (const b of R) pal.push((r << 16) | (g << 8) | b);
    while (pal.length < 256) { const v = Math.round((pal.length - 252) * 255 / 3); pal.push(v * 0x010101); }
  }
  while (pal.length < 256) pal.push(0);
  const cache = new Map(pal.map((c, i) => [c, i]).reverse());
  const index = rgb => {
    let i = cache.get(rgb); if (i !== undefined) return i;
    const r = rgb >> 16 & 255, g = rgb >> 8 & 255, b = rgb & 255;
    let best = 1e9; i = 0;
    for (let j = 0; j < pal.length; j++) { const c = pal[j], dr = (c >> 16 & 255) - r, dg = (c >> 8 & 255) - g, db = (c & 255) - b, d = 2 * dr * dr + 4 * dg * dg + 3 * db * db; if (d < best) { best = d; i = j; } }
    cache.set(rgb, i); return i;
  };
  return { pal, index };
}

function lzw(px, min = 8) {
  const clear = 1 << min, eoi = clear + 1, out = [];
  let size = min + 1, next = eoi + 1, acc = 0, bits = 0, dict = new Map();
  const emit = c => { acc |= c << bits; bits += size; while (bits >= 8) { out.push(acc & 255); acc >>>= 8; bits -= 8; } };
  emit(clear);
  let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i], key = cur * 256 + k, hit = dict.get(key);
    if (hit !== undefined) { cur = hit; continue; }
    emit(cur);
    if (next < 4096) { dict.set(key, next++); if (next - 1 === 1 << size && size < 12) size++; }
    else { emit(clear); dict = new Map(); size = min + 1; next = eoi + 1; }
    cur = k;
  }
  emit(cur); emit(eoi);
  if (bits) out.push(acc & 255);
  return out;
}

export function encodeGif(w, h, pal, frames, delayCs = 8) {
  const b = [];
  const u16 = v => b.push(v & 255, v >> 8);
  b.push(...Buffer.from('GIF89a')); u16(w); u16(h); b.push(0xf7, 0, 0);
  for (let i = 0; i < 256; i++) { const c = pal[i] || 0; b.push(c >> 16 & 255, c >> 8 & 255, c & 255); }
  b.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0); // loop forever
  for (const f of frames) {
    b.push(0x21, 0xf9, 4, 0, delayCs & 255, delayCs >> 8, 0, 0);
    b.push(0x2c); u16(0); u16(0); u16(w); u16(h); b.push(0, 8);
    const data = lzw(f);
    for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); b.push(n); for (let j = 0; j < n; j++) b.push(data[i + j]); }
    b.push(0);
  }
  b.push(0x3b);
  return Buffer.from(b);
}
