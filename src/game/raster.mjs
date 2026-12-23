// Turns a bugpatch Canvas into RGB pixels, S output pixels per canvas pixel (text cells drawn with
// the built-in 3x5 font). Used by `snapshot --ppm`, scripts/screenshot.mjs and scripts/demo.mjs. Browser-safe.
import { FONT } from './canvas.mjs';

// returns { w, h, px: Int32Array of 0xRRGGBB }
export function rasterize(cv, S) {
  const w = cv.w * S, h = cv.h * S, px = new Int32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = cv.c[Math.floor(y / S) * cv.w + Math.floor(x / S)];
  const put = (x, y, rgb) => { if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = rgb; };
  for (const [k, [ch, fg, bg]] of cv.ov) {
    const cx = (k % cv.w) * S, cy = Math.floor(k / cv.w) * 2 * S;
    if (bg != null) for (let y = 0; y < 2 * S; y++) for (let x = 0; x < S; x++) put(cx + x, cy + y, bg);
    const gl = FONT[ch.toUpperCase()], k2 = Math.max(1, Math.floor(S / 3));
    if (gl) for (let j = 0; j < gl.length; j++) for (let i = 0; i < gl[j].length; i++) if (gl[j][i] !== '.') for (let a = 0; a < k2; a++) for (let b = 0; b < k2; b++) put(cx + i * k2 + a, cy + 1 + j * k2 + b, fg);
  }
  return { w, h, px };
}
