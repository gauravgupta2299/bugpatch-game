// bugpatch: pixel canvas, colours and the 3x5 pixel font. Browser-safe (no Node APIs).
import { CONTROL } from './text.mjs';

// ───────────────────────────── helpers ─────────────────────────────
export const lerp = (a, b, t) => {
  const r = ((a >> 16) & 255) + ((((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = ((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = (a & 255) + (((b & 255) - (a & 255)) * t);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
};
export const scale = (c, f) => lerp(0, c, f);
export const hash = n => { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); return (n ^ (n >>> 15)) >>> 0; };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sprSize = s => [s[0].length, s.length];

// ───────────────────────────── canvas (pixels + text overlay) ─────────────────────────────
export class Canvas {
  constructor(w, h) { this.w = w; this.h = h; this.c = new Int32Array(w * h); this.a = new Array(w * h).fill(' '); this.ov = new Map(); this.ox = 0; this.oy = 0; }
  clear() { this.c.fill(0); this.a.fill(' '); this.ov.clear(); this.ox = 0; this.oy = 0; return this; }
  px(x, y, rgb, a = ' ') { x = (x + this.ox) | 0; y = (y + this.oy) | 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = y * this.w + x; this.c[i] = rgb; this.a[i] = a; }
  get(x, y) { x |= 0; y |= 0; return (x < 0 || y < 0 || x >= this.w || y >= this.h) ? 0 : this.c[y * this.w + x]; }
  rect(x, y, w, h, rgb, a = ' ') { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, rgb, a); }
  sprite(spr, x, y, pal, flip = false, k = 1) {
    x = Math.round(x); y = Math.round(y);
    for (let j = 0; j < spr.length; j++) for (let i = 0; i < spr[j].length; i++) {
      const ch = spr[j][flip ? spr[j].length - 1 - i : i];
      if (ch === '.' || !pal[ch]) continue;
      if (k === 1) this.px(x + i, y + j, pal[ch][0], pal[ch][1]);
      else this.rect(x + i * k, y + j * k, k, k, pal[ch][0], pal[ch][1]);
    }
  }
  // a 1-pixel black/white checker outline around a sprite (readable whatever your colour vision)
  outline(spr, x, y) {
    x = Math.round(x); y = Math.round(y);
    const on = (i, j) => j >= 0 && j < spr.length && i >= 0 && i < spr[j].length && spr[j][i] !== '.';
    for (let j = -1; j <= spr.length; j++) for (let i = -1; i <= spr[0].length; i++) {
      if (on(i, j) || !(on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1))) continue;
      this.px(x + i, y + j, (x + i + y + j) & 1 ? 0xffffff : 0x000000, ':');
    }
  }
  ring(cx, cy, r, rgb, a = 'o') { for (let t = 0; t < 6.283; t += 1 / Math.max(2, r)) this.px(cx + Math.cos(t) * r, cy + Math.sin(t) * r * 0.85, rgb, a); }
  text(x, y, s, fg, bg = null) { x = Math.round(x); y = Math.round(y); s = String(s).replace(CONTROL, ''); for (let i = 0; i < s.length; i++) if (x + i >= 0 && x + i < this.w && y >= 0 && y * 2 < this.h) this.ov.set(y * this.w + x + i, [s[i], fg, bg]); }
  textC(y, s, fg, bg) { this.text(Math.max(0, Math.floor((this.w - s.length) / 2)), y, s, fg, bg); }
  dim(f) { for (let i = 0; i < this.c.length; i++) this.c[i] = scale(this.c[i], f); for (const v of this.ov.values()) if (v[2] != null) v[2] = scale(v[2], f); }
  wash(rgb, f) { for (let i = 0; i < this.c.length; i++) this.c[i] = lerp(this.c[i], rgb, f); }
}


export const SOIL = 0x5a3a22, SOIL_DK = 0x3d2716, GRASS = 0x2d7d32, PLANK = 0x6b4226, HUD_BG = 0x0d1117;
export const WHITE = 0xf0f6fc, MUTED = 0x8b949e, GOLD = 0xe3b341, GREEN = 0x56d364, PINK = 0xff7b9c;

// 3x5 pixel font
export const FONT = {
  0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '.##', '..#', '###'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '###'], ':': ['.', '#', '.', '#', '.'], '!': ['#', '#', '#', '.', '#'], '+': ['...', '.#.', '###', '.#.', '...'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'], H: ['#.#', '#.#', '###', '#.#', '#.#'], I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..#', '..#', '..#', '#.#', '.#.'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'], N: ['##.', '#.#', '#.#', '#.#', '#.#'], O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'], Q: ['.#.', '#.#', '#.#', '##.', '.##'], R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'], U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'], W: ['#.#', '#.#', '###', '###', '#.#'], X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'], Z: ['###', '..#', '.#.', '#..', '###'],
};
export function bigTextWidth(s, k = 1) { let w = 0; for (const ch of s) w += ((FONT[ch] ? FONT[ch][0].length : 2) + 1) * k; return w - k; }
export function drawBig(cv, s, cx, y, col, k = 1, shadow = 0x0d1117) {
  const draw = (ox, oy, c) => {
    let x = Math.round(cx - bigTextWidth(s, k) / 2) + ox;
    for (const ch of s) { const g = FONT[ch]; if (!g) { x += 3 * k; continue; } cv.sprite(g, x, y + oy, { '#': [c, '#'] }, false, k); x += (g[0].length + 1) * k; }
  };
  if (shadow != null) draw(k, k, shadow);
  draw(0, 0, col);
}
