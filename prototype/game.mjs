// Bugpatch: game core (THROWAWAY PROTOTYPE).
// Pure logic + pixel drawing into a Canvas. No terminal or Node APIs, so the
// same file can drive a terminal renderer or a browser <canvas> later.

// ───────────────────────────── helpers ─────────────────────────────
export const lerp = (a, b, t) => {
  const r = ((a >> 16) & 255) + ((((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = ((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = (a & 255) + (((b & 255) - (a & 255)) * t);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
};
export const scale = (c, f) => lerp(0, c, f);
export const hash = n => { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); return (n ^ (n >>> 15)) >>> 0; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const sprSize = s => [s[0].length, s.length];

// ───────────────────────────── canvas (pixels + text overlay) ─────────────────────────────
export class Canvas {
  constructor(w, h) { this.w = w; this.h = h; this.c = new Int32Array(w * h); this.a = new Array(w * h).fill(' '); this.ov = new Map(); this.ox = 0; this.oy = 0; }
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
  ring(cx, cy, r, rgb, a = 'o') { for (let t = 0; t < 6.283; t += 1 / Math.max(2, r)) this.px(cx + Math.cos(t) * r, cy + Math.sin(t) * r * 0.85, rgb, a); }
  text(x, y, s, fg, bg = null) { x = Math.round(x); y = Math.round(y); for (let i = 0; i < s.length; i++) if (x + i >= 0 && x + i < this.w && y >= 0 && y * 2 < this.h) this.ov.set(y * this.w + x + i, [s[i], fg, bg]); }
  textC(y, s, fg, bg) { this.text(Math.max(0, Math.floor((this.w - s.length) / 2)), y, s, fg, bg); }
  dim(f) { for (let i = 0; i < this.c.length; i++) this.c[i] = scale(this.c[i], f); for (const v of this.ov.values()) if (v[2] != null) v[2] = scale(v[2], f); }
  wash(rgb, f) { for (let i = 0; i < this.c.length; i++) this.c[i] = lerp(this.c[i], rgb, f); }
}

// ───────────────────────────── shared art ─────────────────────────────
export const VARIETIES = [
  { P: 0xff6b81, Y: 0xffd166, F: 0xe5534b, name: 'rose' },
  { P: 0xf0f6fc, Y: 0xffcc00, F: 0xffd33d, name: 'daisy' },
  { P: 0xa371f7, Y: 0xffe08a, F: 0x6e40c9, name: 'violet' },
  { P: 0xff9f1c, Y: 0xd35400, F: 0x58a6ff, name: 'marigold' },
];
export const BASE = {
  G: [0x2ea043, '|'], L: [0x56d364, '*'], B: [0x8a5a2b, '.'], K: [0x161b22, 'm'], R: [0xe5534b, 'm'], W: [0xf0f6fc, '\''],
  X: [0x8b949e, '`'], O: [0xff9f1c, 's'], M: [0xf5f0d0, 'C'], S: [0xffd33d, 'O'], w: [0xffffff, '~'], y: [0xfff27a, '+'],
};
export const PLANT = [
  ['..B..'],
  ['.L.L.', '..G..', '..G..'],
  ['..P..', '.GPG.', '..G..', '.LG..', '..GL.', '..G..'],
  ['.P.P.', 'PPYPP', '.P.P.', '..G..', 'LLG..', '..GLL', '..G..', '..G..'],
  ['.LLL.', 'LFLLL', 'LLLFL', 'LFLLL', '.LGL.', '..G..', '..G..', '..G..'],
];
const STUMP = ['.B.B.', 'BBBBB'];
export const SUN = ['.SSS.', 'SSSSS', 'SSSSS', 'SSSSS', '.SSS.'];
const BIGSUN = ['..SSS..', '.SSSSS.', 'SSSSSSS', 'SSSSSSS', 'SSSSSSS', '.SSSSS.', '..SSS..'];
export const MOON = ['.MMM.', 'MMM..', 'MM...', 'MMM..', '.MMM.'];
export const CLOUD = ['..www...', '.wwwwww.', 'wwwwwwww'];
export const SOIL = 0x5a3a22, SOIL_DK = 0x3d2716, GRASS = 0x2d7d32, PLANK = 0x6b4226, HUD_BG = 0x0d1117;
export const WHITE = 0xf0f6fc, MUTED = 0x8b949e, GOLD = 0xe3b341, GREEN = 0x56d364, PINK = 0xff7b9c;
export const MAX_PLANTS = 5;

export function plantPal(v, wilt = 0) {
  const V = VARIETIES[v % VARIETIES.length];
  const pal = { ...BASE, P: [V.P, '@'], Y: [V.Y, 'o'], F: [V.F, 'o'] };
  if (wilt > 0) for (const k of 'GLPYF') pal[k] = [lerp(pal[k][0], 0x8a6d3b, wilt), pal[k][1]];
  return pal;
}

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

// ───────────────────────────── scenery (sky phases, hills, fence) ─────────────────────────────
const SKY = [[0x4aa3df, 0xbfe6ff], [0x2f81f7, 0xa8dcff], [0x5b7fd1, 0xffc47a], [0x3b2a6b, 0xff8c5a], [0x1b1f4b, 0x6b4a8a], [0x0b1026, 0x1f2a4d]];
const LIGHT = [1, 1, 0.92, 0.78, 0.6, 0.45];
export const PHASE_NAMES = ['morning', 'noon', 'golden hour', 'sunset', 'dusk', 'night'];
export function phaseCols(p) {
  p = ((p % 6) + 6) % 6;
  const i = Math.floor(p), j = (i + 1) % 6, f = p - i;
  return { p, top: lerp(SKY[i][0], SKY[j][0], f), bot: lerp(SKY[i][1], SKY[j][1], f), light: LIGHT[i] + (LIGHT[j] - LIGHT[i]) * f };
}
export function drawScene(cv, p, now, gY, { fence = true } = {}) {
  const W = cv.w, ph = phaseCols(p), L = ph.light;
  for (let y = 0; y < gY; y++) cv.rect(0, y, W, 1, lerp(ph.top, ph.bot, y / gY));
  // stars
  const starA = ph.p > 3.6 ? clamp((ph.p - 3.6) / 1.2, 0, 1) * (ph.p > 5.3 ? clamp((6 - ph.p) / 0.7, 0, 1) : 1) : 0;
  if (starA > 0) for (let i = 0; i < W * gY / 45; i++) {
    const r = hash(i + 7), x = r % W, y = (r >>> 8) % Math.max(1, gY - 12);
    if (Math.floor(now / 600 + i) % 11) cv.px(x, y, lerp(ph.top, (r & 1) ? 0xe6edf3 : 0x8b949e, starA), '.');
  }
  // sun / moon
  if (ph.p < 4.3) {
    const sx = W * 0.82 - ph.p * W * 0.07, sy = 3 + Math.min(ph.p, 3.6) * 3.2;
    const col = lerp(0xffe066, 0xff6b3d, clamp((ph.p - 1.8) / 1.8, 0, 1));
    cv.sprite(BIGSUN, sx, sy, { S: [col, 'O'] });
  } else cv.sprite(MOON, W * 0.18, 4, { M: [lerp(ph.top, 0xf5f0d0, clamp((ph.p - 4.3) * 2, 0, 1)), 'C'] });
  // clouds
  for (let i = 0; i < 3 + (W > 120 ? 2 : 0); i++) {
    const span = W + 14, x = ((hash(i + 3) % span) + now / (700 + i * 260)) % span - 12;
    cv.sprite(CLOUD, x, 2 + (hash(i + 11) % Math.max(1, gY / 3)), { w: [lerp(ph.bot, 0xffffff, 0.75 * L), '~'] });
  }
  // far + near hills (slow drift = parallax)
  const far = scale(lerp(ph.bot, 0x3d6b5e, 0.6), L), near = scale(0x2f6b3a, L), nearHi = scale(0x3f8a4a, L);
  for (let x = 0; x < W; x++) {
    const d1 = x + now / 2200, h1 = Math.round(gY - 15 - (Math.sin(d1 * 0.045) * 3 + Math.sin(d1 * 0.11 + 2) * 1.5));
    for (let y = h1; y < gY; y++) cv.px(x, y, far, ' ');
    const d2 = x + now / 900, h2 = Math.round(gY - 9 - (Math.sin(d2 * 0.07 + 1) * 2.5 + Math.sin(d2 * 0.17) * 1));
    cv.px(x, h2, nearHi, ' ');
    for (let y = h2 + 1; y < gY; y++) cv.px(x, y, near, ' ');
  }
  // fence
  if (fence) {
    const fc = scale(0xe8e2d0, L), fs = scale(0xb8b2a0, L);
    cv.rect(0, gY - 5, W, 1, fs, '-'); cv.rect(0, gY - 3, W, 1, fs, '-');
    for (let x = 1; x < W; x += 6) { cv.rect(x, gY - 6, 2, 6, fc, '|'); cv.px(x, gY - 7, fc, '\''); }
  }
  // grass, flowers, soil
  cv.rect(0, gY, W, 1, scale(GRASS, L), '"');
  for (let x = 0; x < W; x++) {
    const h = hash(x * 13 + 5);
    if (h % 4 === 0) cv.px(x, gY - 1, scale(0x3fa045, L), '"');
    if (h % 29 === 0) cv.px(x, gY - 1, scale([0xff7b9c, 0xffd33d, 0xffffff, 0xa371f7][h % 4], L), '*');
  }
  cv.rect(0, gY + 1, W, 3, scale(SOIL, L), ' ');
  for (let x = 0; x < W; x += 3) cv.px(x + (hash(x) % 3), gY + 2 + (hash(x + 1) % 2), scale(SOIL_DK, L), '.');
  // fireflies at dusk/night
  if (ph.p > 4) for (let f = 0; f < Math.max(4, W / 18); f++) {
    const r = hash(f * 31 + 1), fx = (r % W) + Math.sin(now / 900 + f) * 3, fy = gY - 4 - ((r >>> 9) % Math.max(1, gY / 2)) + Math.cos(now / 1100 + f) * 2;
    if (Math.floor(now / 300 + f) % 3) cv.px(fx, fy, 0xfff27a, '+');
  }
  return ph;
}

// ───────────────────────────── characters (outlined, shaded, 2-frame) ─────────────────────────────
export const CHARS = [
  {
    id: 'dart', name: 'DART', species: 'dragonfly', ability: 'DASH', desc: 'smash through danger',
    speed: 46, lives: 3, cd: 1.4, stats: { speed: 3, power: 4, lives: 3 }, trail: 0x7fe9de,
    pal: { o: [0x0b3d3a, '='], T: [0x2bd4c4, '='], t: [0x139c8f, '='], h: [0x9ff5ea, '='], E: [0x1f6feb, 'o'], e: [0xffffff, 'o'], W: [0x8ecae6, '~'], w: [0xe3f6ff, '~'] },
    frames: [
      ['..WWWW..WWWW..', '...WwwW.WwwW...', '....WwwWwwW...', 'ottTtTtTThhEEe', '....WwwWwwW...', '...WwwW.WwwW...', '..WWWW..WWWW..'].map(r => r.padEnd(15, '.').slice(0, 15)),
      ['...............', '.WWWWWW.WWWWW..', '.WwwwwwWwwwwW..', 'ottTtTtTThhEEe.', '.WwwwwwWwwwwW..', '.WWWWWW.WWWWW..', '...............'],
    ],
  },
  {
    id: 'hum', name: 'HUM', species: 'hummingbird', ability: 'ZIP', desc: 'zip up/down, untouchable',
    speed: 58, lives: 3, cd: 0.8, stats: { speed: 5, power: 2, lives: 3 }, trail: 0x7ee787,
    pal: { g: [0x0f5323, '#'], G: [0x3fb950, '#'], L: [0x8ef0a0, '#'], R: [0xff3b5c, '#'], r: [0xb3123a, '#'], n: [0x484f58, '-'], k: [0x0d1117, 'o'], v: [0x8fd8a8, '~'], w: [0xdffbe8, '~'] },
    frames: [
      ['....vww........', '.....vww.......', '......vwgGGg...', '.....gGGGLGkg..', '...gGGGGGGRRnnn', '.ggGGLLGGRr....', 'gg..gGGGg......', 'g......g.......'],
      ['...............', '...............', '.......gGGg....', '.....gGGGLGkg..', '...gGGwwGGRRnnn', '.ggGGvwwGRr....', 'gg..gvww.......', 'g.....vw.......'],
    ],
  },
  {
    id: 'nox', name: 'NOX', species: 'bat', ability: 'SONAR', desc: 'blast nearby danger',
    speed: 38, lives: 4, cd: 3, radius: 20, stats: { speed: 2, power: 5, lives: 4 }, trail: 0xb392f0,
    pal: { o: [0x1a0b2e, 'v'], V: [0x8957e5, 'V'], v: [0x553098, 'v'], m: [0x6e40c9, 'w'], y: [0xffd33d, 'o'], f: [0xffffff, '\''] },
    frames: [
      ['o.............o', 'mo...o...o...om', 'mmo..vo.ov..omm', 'mmmoVVVVVVVommm', 'mmmmVyVVVyVmmmm', '.mmmoVVfVVommm.', '..m..oVVVo..m..', '......ovo......'],
      ['...............', '.....o...o.....', '.....vo.ov.....', '...ooVVVVVoo...', '.omVVyVVVyVVmo.', 'ommmoVVfVVommmo', 'mmm..oVVVo..mmm', 'm.m...ovo...m.m'],
    ],
  },
];

// ───────────────────────────── hazards & goodies ─────────────────────────────
const K = 0x161b22;
export const ART = {
  wasp: {
    pal: { k: [K, '#'], Y: [0xffd33d, '#'], y: [0xc99a06, '#'], r: [0xff3b3b, '#'], W: [0x9cc3e6, '~'], w: [0xeef8ff, '~'], s: [0x30363d, '>'] },
    frames: [
      ['....Www.....', '.....WwwW...', '..kkkkkkkk..', '.kYrkYYkYYk.', 'kYYYkYYkYYkk', '..kkkkkkkk.s', '...k..k..k..'],
      ['............', '............', '..kkkkkkkk..', '.kYrkYYkYYk.', 'kYYYkYYkYYkk', '..kkWwwWkk.s', '...k.WwW.k..'],
    ],
  },
  spider: {
    pal: { k: [K, 'X'], P: [0x3d2b56, 'X'], p: [0x5a3f7d, 'X'], r: [0xff3b3b, 'X'], e: [0xffffff, 'X'] },
    frames: [
      ['k..kkk..k', '.k.kPk.k.', '..kPpPk..', 'kkPereePkk', '..kPrPk..', '.k.kPk.k.', 'k..k.k..k'].map(r => r.padEnd(10, '.').slice(0, 10)),
      ['.k.kkk.k.', 'k..kPk..k', '..kPpPk..', 'kkPereePkk', '..kPrPk..', 'k..kPk..k', '.k.k.k.k.'].map(r => r.padEnd(10, '.').slice(0, 10)),
    ],
  },
  bramble: {
    pal: { B: [0x3c5a2a, 'A'], b: [0x243a19, 'A'], t: [0xe6d3a3, '^'], r: [0x8b1e3f, 'A'] },
    frames: [['...t...t...', '..tBBtbBBt.', '.tBbBBrBbBt', 'tBBbBtBbBBt', '.BbrBBBbBr.', 'tBBbBBbBBBt', '.bBBbBBbBb.', '..bbbbbbb..']],
  },
  frog: {
    pal: { k: [0x0b3d1f, '%'], G: [0x3fb950, '%'], g: [0x238636, '%'], y: [0xfff27a, '%'], e: [0x0d1117, '%'], p: [0xff7b9c, '%'] },
    frames: [
      ['..kk...kk..', '.kyek.keyk.', '.kGGGGGGGk.', 'kGGgGGGgGGk', 'kGgggpgggGk', '.kGGGGGGGk.', 'kgk.....kgk'],
      ['..kk...kk..', '.kyek.keyk.', 'kGGGGGGGGGk', 'kGgGGGGGgGk', '.kgggggggk.', 'kg.kGGGk.gk', 'g.........g'],
    ],
  },
  moth: {
    pal: { k: [0x2a2233, '*'], m: [0xb9a7c9, '*'], M: [0xe2d7ef, '*'], e: [0xff7b39, '*'] },
    frames: [['m...m', 'MmkmM', '.mem.', '..k..'], ['.....', 'MMkMM', 'mmemm', '..k..']],
  },
  pollen: { pal: { y: [0xffd33d, '+'], Y: [0xffe98a, '+'], W: [0xffffff, '+'] }, frames: [['.y.', 'yWy', '.y.'], ['y.y', '.W.', 'y.y']] },
  nectar: { pal: { p: [0xff5fa2, 'o'], P: [0xffa3c9, 'o'], W: [0xffffff, 'o'] }, frames: [['.p.', 'pPp', 'pWp', '.p.'], ['.p.', 'pWp', 'pPp', '.p.']] },
  star: { pal: { s: [0xffb700, '*'], S: [0xffe066, '*'], W: [0xffffff, '*'] }, frames: [['...s...', '..sSs..', 'sSSWSSs', '.sSSSs.', '..sSs..', '.s...s.'], ['...s...', '..sWs..', 'sSWWWSs', '.sSWSs.', '..sSs..', '.s...s.']] },
};
// power-ups (shown inside a sparkling bubble)
export const POWERS = {
  heart: { spr: ['.R.R.', 'RrRRR', 'RRRRR', '.RRR.', '..R..'], pal: { R: [0xff4d6d, '<'], r: [0xffc2cd, '<'] }, label: 'EXTRA LIFE', w: 1 },
  shield: { spr: ['.www.', 'wW..w', 'w...w', 'wwwww'], pal: { w: [0x7cc4ff, 'n'], W: [0xffffff, 'n'] }, label: 'SHIELD: blocks one hit', w: 2 },
  magnet: { spr: ['RR.BB', 'R...B', 'R...B', '.RRB.'], pal: { R: [0xff4d4d, 'U'], B: [0x58a6ff, 'U'] }, label: 'MAGNET: pulls in pollen', w: 2 },
  golden: { spr: ['..Y..', '.YyY.', 'YYWYY', '.YyY.', '..Y..'], pal: { Y: [0xffc83d, '$'], y: [0xffe7a0, '$'], W: [0xffffff, '$'] }, label: 'GOLDEN SEED: double points', w: 1.5 },
  boost: { spr: ['w.w.w', '.www.', 'ww.ww', '..G..', '..G..'], pal: { w: [0xffffff, '*'], G: [0x56d364, '|'] }, label: 'DANDELION BOOST!', w: 1.2 },
};
const HEART = ['.R.R.', 'RRRRR', '.RRR.', '..R..'];

// mid-layer scenery
export const SCENERY = {
  sunflower: { pal: { y: [0xffb700, 'O'], Y: [0xffd33d, 'O'], O: [0x6e4520, 'o'], o: [0x3d2716, 'o'], G: [0x2ea043, '|'], L: [0x56d364, '*'] }, spr: ['..yYy..', '.yYOYy.', 'yYOoOYy', '.yYOYy.', '..yYy..', '...G...', '.LLG...', '...G...', '...GLL.', '...G...', '...G...', '...G...'] },
  tree: { pal: { g: [0x1f5f2a, '&'], G: [0x2e8b3d, '&'], L: [0x56c464, '&'], R: [0xe5534b, 'o'], B: [0x6e4520, '|'], b: [0x4a2e16, '|'] }, spr: ['.....gGGGg.....', '...gGGLLGGGg...', '..gGLLGGGRGGg..', '.gGGGGGRGGGLGg.', '.gGRGGLLGGGGGg.', 'gGGGGGGGGRGGGGg', 'gGLGGRGGGGGLGGg', '.gGGGGGGRGGGGg.', '..gGGgGGGgGGg..', '....ggBBBgg....', '......BBb......', '......BBb......', '......BBb......', '.....BBBbb.....', '....BB.B.bb....'] },
  cattail: { pal: { B: [0x6e4520, '|'], G: [0x3f7a3a, '|'], L: [0x6fbf5a, '/'] }, spr: ['..B..', '.BBB.', '.BBB.', '.BBB.', '..G..', '.LG..', '..G.L', '..GL.', 'L.G..', '.LG..', '..G..', '..G..'] },
  mushroom: { pal: { c: [0x3fb6e8, 'n'], C: [0xbdf4ff, 'n'], s: [0xd8c8a0, '|'] }, spr: ['..ccc..', '.cCcCc.', 'cCcCcCc', '...s...', '..sss..', '..sss..'], glow: true },
  dandelion: { pal: { w: [0xe6edf3, '*'], W: [0xffffff, '*'], G: [0x3f8a3a, '|'], L: [0x56d364, '/'] }, spr: ['.w.w.', 'w.W.w', '.wWw.', 'w.W.w', '.w.w.', '..G..', '..G..', '.LG..', '..G..'] },
};

// ───────────────────────────── biomes ─────────────────────────────
const BIOME_LEN = 2600; // world px per biome (~325 m)
export const BIOMES = [
  { name: 'YOUR GARDEN', sky: [0x4aa3df, 0xbfe6ff], hill: 0x6fae7e, hill2: 0x3f8a4a, ground: 0x2d7d32, soil: 0x5a3a22, light: 1, prop: 'sunflower' },
  { name: 'MEADOW', sky: [0x2f81f7, 0xa8dcff], hill: 0x8cbf74, hill2: 0x5a9a48, ground: 0x4a9a3a, soil: 0x6b4a2a, light: 1, prop: 'dandelion' },
  { name: 'ORCHARD', sky: [0x5b7fd1, 0xffc47a], hill: 0x9a9a62, hill2: 0x6a7a3a, ground: 0x5a7a2a, soil: 0x6b4226, light: 0.92, prop: 'tree' },
  { name: 'LILY POND', sky: [0x3b2a6b, 0xff8c5a], hill: 0x6a5a7a, hill2: 0x2f5d50, ground: 0x2f6b5a, soil: 0x2a3a4a, light: 0.8, prop: 'cattail', water: true },
  { name: 'NIGHT GARDEN', sky: [0x0b1026, 0x1f2a4d], hill: 0x24304a, hill2: 0x16283a, ground: 0x1d4a2a, soil: 0x2a1d14, light: 0.5, prop: 'mushroom', night: true },
];
const biomeIdx = wx => Math.floor(Math.max(0, wx) / BIOME_LEN);
const biomeAt = wx => BIOMES[biomeIdx(wx) % BIOMES.length];
function skyAt(cam, forceNight) {
  if (forceNight) return { top: 0x0b1026, bot: 0x1f2a4d, L: 0.5, hill: BIOMES[4].hill, hill2: BIOMES[4].hill2 };
  const i = biomeIdx(cam), a = BIOMES[i % 5], b = BIOMES[(i + 1) % 5];
  const f = clamp(((cam % BIOME_LEN) - (BIOME_LEN - 700)) / 700, 0, 1);
  return { top: lerp(a.sky[0], b.sky[0], f), bot: lerp(a.sky[1], b.sky[1], f), L: a.light + (b.light - a.light) * f, hill: lerp(a.hill, b.hill, f), hill2: lerp(a.hill2, b.hill2, f) };
}

// draws the whole scrolling world for camera position `cam` (world px)
export function drawWorld(cv, cam, now, gY, { forceNight = false, gardenPlants = [] } = {}) {
  const W = cv.w, sk = skyAt(cam, forceNight), L = sk.L;
  for (let y = 0; y < gY; y++) cv.rect(0, y, W, 1, lerp(sk.top, sk.bot, y / gY));
  if (L < 0.85) {
    const a = clamp((0.85 - L) / 0.3, 0, 1);
    for (let i = 0; i < W * gY / 50; i++) { const r = hash(i + 7), x = ((r % (W + 40)) - cam * 0.02) % (W + 40); if (Math.floor(now / 500 + i) % 13) cv.px(x < 0 ? x + W + 40 : x, (r >>> 8) % Math.max(1, gY - 16), lerp(sk.top, (r & 1) ? 0xe6edf3 : 0x8b949e, a), '.'); }
  }
  if (L >= 0.75) cv.sprite(['..SSS..', '.SSSSS.', 'SSSSSSS', 'SSSSSSS', 'SSSSSSS', '.SSSSS.', '..SSS..'], W * 0.8, 3 + (1 - L) * 30, { S: [lerp(0xff6b3d, 0xffe066, clamp((L - 0.75) * 4, 0, 1)), 'O'] });
  else cv.sprite(MOON, W * 0.78, 4, { M: [0xf5f0d0, 'C'] });
  // clouds (very slow)
  for (let i = 0; i < 4 + (W > 120 ? 2 : 0); i++) {
    const span = W + 20; let x = ((hash(i + 3) % span) - cam * 0.06 - now / 1800) % span; if (x < -12) x += span;
    cv.sprite(CLOUD, x - 10, 2 + (hash(i + 11) % Math.max(1, gY / 3)), { w: [lerp(sk.bot, 0xffffff, 0.8 * L), '~'] });
  }
  // far + mid hills
  for (let x = 0; x < W; x++) {
    const a = x + cam * 0.1, h1 = Math.round(gY - 20 - (Math.sin(a * 0.03) * 4 + Math.sin(a * 0.071 + 1) * 2));
    for (let y = h1; y < gY; y++) cv.px(x, y, scale(lerp(sk.bot, sk.hill, 0.55), L), ' ');
    const b = x + cam * 0.25, h2 = Math.round(gY - 11 - (Math.sin(b * 0.05 + 2) * 3 + Math.sin(b * 0.13) * 1.5));
    cv.px(x, h2, scale(lerp(sk.hill2, 0xffffff, 0.15), L), ' ');
    for (let y = h2 + 1; y < gY; y++) cv.px(x, y, scale(sk.hill2, L), ' ');
  }
  // mid props (parallax 0.5): the biome's signature scenery
  const pc = cam * 0.5, T = 16;
  for (let i = Math.floor(pc / T) - 2; i <= Math.floor((pc + W) / T) + 1; i++) {
    const h = hash(i * 7 + 3); if (h % 5 > 1) continue;
    const sx = i * T - pc + (h % 9), bm = biomeAt(cam + sx), S = SCENERY[bm.prop];
    const pal = {}; for (const k in S.pal) pal[k] = [S.glow && L < 0.7 ? S.pal[k][0] : scale(lerp(S.pal[k][0], sk.hill2, 0.25), L), S.pal[k][1]];
    cv.sprite(S.spr, sx, gY - S.spr.length + 1, pal);
  }
  // ground (parallax 1)
  for (let x = 0; x < W; x++) {
    const wx = Math.floor(x + cam), bm = biomeAt(wx), h = hash(wx);
    if (bm.water) {
      const sh = Math.sin(wx * 0.4 + now / 300) > 0.6;
      cv.px(x, gY, scale(sh ? 0x9fd4ff : 0x4a8fc7, L), '~');
      for (let y = 1; y < 4; y++) cv.px(x, gY + y, scale(lerp(0x2f6fa7, 0x163a5a, y / 4), L), y === 1 && h % 7 === 0 ? '~' : ' ');
      if (h % 37 < 4) cv.px(x, gY, scale(0x3fa045, L), 'o'); // lily pads
    } else {
      cv.px(x, gY, scale(bm.ground, L), '"');
      if (h % 4 === 0) cv.px(x, gY - 1, scale(lerp(bm.ground, 0xffffff, 0.12), L), '"');
      if (h % 31 === 0) cv.px(x, gY - 1, scale([0xff7b9c, 0xffd33d, 0xffffff, 0xa371f7][h % 4], L), '*');
      for (let y = 1; y < 4; y++) cv.px(x, gY + y, scale(lerp(bm.soil, 0x000000, y * 0.12), L), ' ');
      if (h % 9 === 0) cv.px(x, gY + 2, scale(lerp(bm.soil, 0xffffff, 0.15), L), '.');
      // garden: fence + your real plants
      if (bm.name === 'YOUR GARDEN') {
        if (wx % 7 < 2) { for (let y = gY - 6; y < gY; y++) cv.px(x, y, scale(0xe8e2d0, L), '|'); cv.px(x, gY - 7, scale(0xffffff, L), '\''); }
        else { cv.px(x, gY - 5, scale(0xc8c2b0, L), '-'); cv.px(x, gY - 3, scale(0xc8c2b0, L), '-'); }
      }
    }
  }
  if (gardenPlants.length) for (let i = Math.floor(cam / 16) - 1; i <= Math.floor((cam + W) / 16) + 1; i++) {
    const sx = i * 16 - cam + 9; if (biomeAt(i * 16).name !== 'YOUR GARDEN' || i < 0) continue;
    const p = gardenPlants[((i % gardenPlants.length) + gardenPlants.length) % gardenPlants.length], st = clamp(Math.floor(p.g), 1, 4);
    const pal = plantPal(p.v); for (const k in pal) pal[k] = [scale(pal[k][0], L), pal[k][1]];
    cv.sprite(PLANT[st], sx, gY - PLANT[st].length, pal);
  }
  // fireflies
  if (L < 0.7) for (let f = 0; f < W / 14; f++) {
    const r = hash(f * 31 + 1); let fx = ((r % (W + 20)) - cam * 0.7 + Math.sin(now / 900 + f) * 4) % (W + 20); if (fx < 0) fx += W + 20;
    if (Math.floor(now / 300 + f) % 3) cv.px(fx, gY - 4 - ((r >>> 9) % Math.max(1, gY / 2)) + Math.cos(now / 1100 + f) * 2, 0xfff27a, '+');
  }
  return sk;
}

// ───────────────────────────── game state ─────────────────────────────
const TOP = 6; // HUD pixels
const PX = 8;  // world px per metre
export function newGame(ci, realPlants, bedName, best) {
  const ch = CHARS[ci];
  return {
    ch, ci, bedName, garden: realPlants.slice(0, MAX_PLANTS).map(r => ({ g: Math.max(2, r.g), v: r.v })),
    plants: realPlants.slice(0, MAX_PLANTS).map(r => ({ real: r, dead: false })), // for the save glue
    ents: [], parts: [], pops: [], streaks: [],
    px: 10, py: 0, vx: 0, vy: 0, placed: false, ix: 0, iy: 0, ixT: 0, iyT: 0,
    lives: ch.lives, maxLives: Math.max(ch.lives, 6), inv: 0, cd: 0, dashT: 0, pulseFx: 0, stuck: 0,
    score: 0, distPts: 0, cam: 0, speed: 24, combo: 0, comboT: 0, best: best || 0, caught: 0, nearMiss: 0, smashed: 0, bossKills: 0,
    biome: 0, nextPat: 40, nextPower: 700, fx: { shield: 0, magnet: 0, golden: 0, boost: 0 }, flash: 0, flashCol: 0xffffff, shake: 0,
    t: 0, over: false, paused: null, msg: 'fly! grab glowing pollen · dodge anything with a stinger', msgT: 4, assistCd: 0, W: 80, gY: 40, wave: 1, banner: null, bannerT: 0,
  };
}
const charSize = g => [g.ch.frames[0][0].length, g.ch.frames[0].length];
function say(g, s, t = 2.5) { g.msg = s; g.msgT = t; }
function pop(g, x, y, txt, col = 0xffffff, life = 0.9) { g.pops.push({ x, y, txt, col, life }); }
function burst(g, x, y, col, n = 8, sp = 14) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = rnd(sp * 0.4, sp); g.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7, life: rnd(0.25, 0.6), col }); } }
const isHazard = e => ['wasp', 'spider', 'bramble', 'frog', 'moth'].includes(e.type);
const isGood = e => ['pollen', 'nectar', 'star'].includes(e.type);
function entSize(e) { if (e.type === 'power') return [7, 7]; if (e.type === 'web') return [11, 9]; const f = ART[e.type].frames[0]; return [f[0].length, f.length]; }
function add(g, type, x, y, extra = {}) { const e = { type, x, y, t: rnd(0, 1), vx: 0, vy: 0, ...extra }; [e.w, e.h] = entSize(e); g.ents.push(e); return e; }

// spawn patterns: what the world throws at you next
function spawnPattern(g) {
  const W = g.W, gY = g.gY, x0 = W + 4, d = clamp(g.cam / 16000, 0, 1), bm = biomeAt(g.cam + W);
  const midY = () => rnd(TOP + 6, gY - 14);
  const pollenLine = (x, y, n, amp = rnd(0, 6), kind = 'pollen') => { const ph = rnd(0, 6); for (let i = 0; i < n; i++) add(g, kind, x + i * 6, y + Math.sin(ph + i * 0.7) * amp); };
  const roll = Math.random();
  let len = 0;
  if (roll < 0.22) { const n = 6 + (Math.random() * 5 | 0); pollenLine(x0, midY(), n); if (Math.random() < 0.3) add(g, 'nectar', x0 + n * 6 + 4, midY()); len = n * 6; }
  else if (roll < 0.40) { // wasp squad
    const n = 1 + (Math.random() * (1 + d * 3) | 0);
    for (let i = 0; i < n; i++) add(g, 'wasp', x0 + i * 14, midY(), { vx: -rnd(8, 18 + d * 20), amp: rnd(2, 6), base: 0 });
    pollenLine(x0 + 6, midY(), 5); len = n * 14;
  } else if (roll < 0.55) { // bramble with pollen arc over it
    const n = 1 + (Math.random() < d ? 1 : 0);
    for (let i = 0; i < n; i++) add(g, 'bramble', x0 + i * 11, gY - 8 + 1);
    for (let i = 0; i < 7; i++) add(g, 'pollen', x0 - 10 + i * 5, gY - 14 - Math.sin(i / 6 * Math.PI) * 10);
    len = 30;
  } else if (roll < 0.68) { // spider on a thread
    add(g, 'spider', x0, TOP, { anchor: TOP, span: rnd(10, gY - TOP - 18), sp: rnd(1.2, 2.2) });
    if (Math.random() < 0.6) add(g, 'star', x0 + 2, gY - 20);
    len = 20;
  } else if (roll < 0.78) { add(g, 'web', x0, rnd(TOP + 4, gY - 18)); pollenLine(x0 + 16, midY(), 4); len = 24; }
  else if (roll < 0.88 && bm.water) { add(g, 'frog', x0, gY - 7 + 1, { home: gY - 7 + 1 }); pollenLine(x0 - 4, gY - 22, 5, 2); len = 24; }
  else if (roll < 0.88 && bm.night) { for (let i = 0; i < 4 + d * 4; i++) add(g, 'moth', x0 + i * 6, midY(), { vx: -rnd(10, 22) }); len = 28; }
  else { // gauntlet: pollen threads the gap between a spider and a bramble
    add(g, 'bramble', x0, gY - 8 + 1); add(g, 'spider', x0 + 22, TOP, { anchor: TOP, span: gY * 0.35, sp: 1.6 });
    pollenLine(x0 - 6, (TOP + gY) / 2, 8, 3); len = 50;
  }
  g.nextPat = len + lerpN(52, 26, d) + rnd(0, 24);
}
const lerpN = (a, b, t) => a + (b - a) * t;
function spawnPower(g, kind) {
  const pool = Object.entries(POWERS).filter(([k]) => !(k === 'heart' && g.lives >= g.maxLives));
  if (!kind) { let r = Math.random() * pool.reduce((a, [, p]) => a + p.w, 0); for (const [k, p] of pool) { r -= p.w; if (r <= 0) { kind = k; break; } } }
  add(g, 'power', g.W + 6, rnd(TOP + 6, g.gY - 16), { kind: kind || 'shield' });
}
function addScore(g, base, x, y, col) {
  const mult = Math.min(5, 1 + Math.floor(g.combo / 5)) * (g.fx.golden > 0 ? 2 : 1);
  g.score += base * mult;
  pop(g, x, y, `+${base * mult}`, col || (mult > 1 ? 0xffd33d : 0xffffff));
}
function hurt(g, why) {
  if (g.inv > 0 || g.dashT > 0 || g.fx.boost > 0) return;
  const [cw, ch] = charSize(g);
  if (g.fx.shield > 0) { g.fx.shield = 0; g.inv = 1; burst(g, g.px + cw / 2, g.py + ch / 2, 0x7cc4ff, 14, 16); say(g, 'shield blocked it!'); return; }
  g.lives--; g.inv = 1.6; g.shake = 0.4; g.flash = 0.25; g.flashCol = 0xff2d2d; g.combo = 0;
  pop(g, g.px + cw / 2, g.py - 2, 'OUCH!', 0xff4d6d, 1.1);
  burst(g, g.px + cw / 2, g.py + ch / 2, 0xff4d6d, 14, 16);
  say(g, g.lives > 0 ? `${why}! ${g.lives} ${g.lives === 1 ? 'heart' : 'hearts'} left` : why);
  if (g.lives <= 0) g.over = true;
}
function smash(g, e, label = 'SMASH') {
  e.dead = true; g.smashed++;
  burst(g, e.x + e.w / 2, e.y + e.h / 2, 0xffffff, 12, 18);
  addScore(g, 50, e.x, e.y - 2, 0x79c0ff); pop(g, e.x, e.y - 5, label, 0x79c0ff, 0.8);
}
function collect(g, e) {
  e.dead = true; g.caught++;
  g.combo = g.comboT > 0 ? g.combo + 1 : 1; g.comboT = 1.6;
  if (g.combo % 5 === 0 && g.combo <= 20) pop(g, e.x, e.y - 6, `STREAK x${Math.min(5, 1 + g.combo / 5)}`, 0xff7b9c, 1.2);
  const base = e.type === 'pollen' ? 10 : e.type === 'nectar' ? 25 : 100;
  burst(g, e.x + 1, e.y + 1, ART[e.type].pal[Object.keys(ART[e.type].pal)[0]][0], e.type === 'star' ? 16 : 5, 10);
  addScore(g, base, e.x, e.y - 2);
}
function applyPower(g, k) {
  say(g, POWERS[k].label);
  if (k === 'heart') g.lives = Math.min(g.maxLives, g.lives + 1);
  else if (k === 'shield') g.fx.shield = 15;
  else if (k === 'magnet') g.fx.magnet = 10;
  else if (k === 'golden') g.fx.golden = 12;
  else if (k === 'boost') { g.fx.boost = 3.5; g.flash = 0.2; g.flashCol = 0xffffff; }
}

// ───────────────────────────── input ─────────────────────────────
export function steer(g, dx, dy) {
  if (dx) { g.ix = dx; g.ixT = g.t + 0.2; }
  if (dy) { g.iy = dy; g.iyT = g.t + 0.2; }
}
export function ability(g) {
  if (g.cd > 0 || g.over) return;
  const ch = g.ch, [cw, chh] = charSize(g); g.cd = ch.cd;
  if (ch.ability === 'DASH') { g.dashT = 0.45; g.vx = 70; burst(g, g.px, g.py + chh / 2, ch.trail, 10, 10); }
  else if (ch.ability === 'ZIP') {
    const dir = (g.t < g.iyT ? g.iy : 0) || -1;
    for (let i = 0; i < 6; i++) g.parts.push({ x: g.px + cw / 2, y: g.py + chh / 2 + dir * -i * 2, vx: -10, vy: 0, life: 0.3, col: ch.trail });
    g.py = clamp(g.py + dir * 16, TOP, g.gY - chh); g.inv = Math.max(g.inv, 0.35);
  } else {
    g.pulseFx = 0.35; g.fx.magnet = Math.max(g.fx.magnet, 2);
    const cx = g.px + cw / 2, cy = g.py + chh / 2;
    for (const e of g.ents) if ((isHazard(e) || e.type === 'web') && e.type !== 'bramble' && Math.hypot(e.x + e.w / 2 - cx, (e.y + e.h / 2 - cy) * 1.2) < ch.radius) smash(g, e, 'POP');
  }
}
export function agentAssist(g, e) {
  if (g.over) return;
  const who = e.agent || 'agent';
  if (e.kind === 'edit' && g.assistCd <= 0) { g.assistCd = 12; for (let i = 0; i < 10; i++) add(g, 'pollen', g.W + 4 + i * 5, (TOP + g.gY) / 2 + Math.sin(i * 0.6) * 8); say(g, `${who} edited a file → pollen trail!`, 3); }
  else if (e.kind === 'test_pass') { spawnPower(g, 'boost'); say(g, `${who}'s tests passed → DANDELION BOOST incoming!`, 3); }
  else if (e.kind === 'commit') { spawnPower(g, 'golden'); g.score += 250; pop(g, g.W / 2, TOP + 8, '+250 SHIPPED!', 0xffd33d, 2); say(g, `${who} committed → SHIPPED! +250`, 3); }
}

// ───────────────────────────── simulation ─────────────────────────────
export function stepGame(g, W, H2, dt) {
  const gY = H2 - 6; g.W = W; g.gY = gY; g.t += dt;
  const ch = g.ch, [cw, chh] = charSize(g);
  if (!g.placed) { g.px = Math.round(W * 0.15); g.py = (TOP + gY) / 2 - chh / 2; g.placed = true; }
  for (const k of ['inv', 'cd', 'dashT', 'pulseFx', 'flash', 'shake', 'assistCd', 'stuck', 'bannerT']) g[k] = Math.max(0, g[k] - dt);
  for (const k in g.fx) g.fx[k] = Math.max(0, g.fx[k] - dt);
  g.comboT -= dt; if (g.comboT <= 0) g.combo = 0;
  g.msgT -= dt;
  const fade = () => { for (const q of g.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; } g.parts = g.parts.filter(q => q.life > 0); for (const q of g.pops) { q.y -= 7 * dt; q.life -= dt; } g.pops = g.pops.filter(q => q.life > 0); };
  if (g.over) return fade();

  // world speed: ramps up over the run, like any good endless runner
  g.speed = (34 + 58 * (1 - Math.exp(-g.t / 110))) * (g.fx.boost > 0 ? 2.2 : 1) * (g.dashT > 0 ? 1.4 : 1);
  const scroll = g.speed * dt;
  g.cam += scroll;
  g.distPts += scroll / PX; while (g.distPts >= 1) { g.distPts -= 1; g.score += g.fx.golden > 0 ? 2 : 1; }
  // biome milestones
  const bi = biomeIdx(g.cam + g.px);
  if (bi !== g.biome) { g.biome = bi; g.wave = bi + 1; g.banner = BIOMES[bi % 5].name; g.bannerT = 2.6; g.score += 200; say(g, `entering ${BIOMES[bi % 5].name.toLowerCase()} · +200`, 2.6); if (bi % 5 === 0) say(g, `lap ${Math.floor(bi / 5) + 1}: faster! · +200`, 2.6); }

  // player
  const ix = g.t < g.ixT ? g.ix : 0, iy = g.t < g.iyT ? g.iy : 0, sp = ch.speed * (g.stuck > 0 ? 0.3 : 1), k = Math.min(1, dt * 10);
  if (g.dashT > 0) { g.vx = 55; g.vy += (iy * sp - g.vy) * k; g.parts.push({ x: g.px, y: g.py + chh / 2, vx: -30, vy: 0, life: 0.3, col: ch.trail }); }
  else { g.vx += (ix * sp - g.vx) * k; g.vy += (iy * sp * 0.9 - g.vy) * k; }
  g.px = clamp(g.px + g.vx * dt, 2, W * 0.55); g.py = clamp(g.py + g.vy * dt, TOP, gY - chh);
  if (g.dashT <= 0 && ix === 0 && g.px > W * 0.15) g.px -= 6 * dt; // drift back to home position
  if (g.fx.boost > 0 && Math.random() < 0.6) g.streaks.push({ x: W, y: rnd(TOP, gY), len: rnd(4, 12), life: 0.5 });

  // spawning
  g.nextPat -= scroll; if (g.nextPat <= 0) spawnPattern(g);
  g.nextPower -= scroll; if (g.nextPower <= 0) { spawnPower(g); g.nextPower = rnd(900, 1500); }

  // entities
  const hit = { x: g.px + 2, y: g.py + 1, w: cw - 4, h: chh - 2 };
  const pcx = g.px + cw / 2, pcy = g.py + chh / 2;
  for (const e of g.ents) {
    e.t += dt; e.x -= scroll; e.x += e.vx * dt;
    if (e.type === 'wasp') { e.base += dt; e.y += Math.cos(e.base * 3) * e.amp * dt * 3; if (e.x < W * 0.7 && e.x > g.px) e.y += Math.sign(pcy - (e.y + e.h / 2)) * 6 * dt; }
    else if (e.type === 'spider') e.y = e.anchor + (Math.sin(e.t * e.sp) * 0.5 + 0.5) * e.span;
    else if (e.type === 'frog') { if (!e.jump && e.x - g.px < 28 && e.x > g.px) { e.jump = true; e.vy = -46; } if (e.jump) { e.vy += 70 * dt; e.y += e.vy * dt; if (e.y >= e.home) { e.y = e.home; e.vy = 0; } } }
    else if (e.type === 'moth') { e.y += Math.sin(e.t * 9) * 0.8; }
    else if (isGood(e) && g.fx.magnet > 0) { const dx = pcx - e.x, dy = pcy - e.y, n = Math.hypot(dx, dy); if (n < 40) { e.x += dx / n * 60 * dt; e.y += dy / n * 60 * dt; } }
    const ov = e.x < hit.x + hit.w && e.x + e.w > hit.x && e.y < hit.y + hit.h && e.y + e.h > hit.y;
    if (isGood(e)) { if (ov) collect(g, e); }
    else if (e.type === 'power') { if (ov) { e.dead = true; applyPower(g, e.kind); burst(g, e.x + 3, e.y + 3, 0xffffff, 12, 14); } }
    else if (e.type === 'web') { if (ov && !e.used) { e.used = true; if (g.dashT > 0 || g.fx.boost > 0) smash(g, e, 'RIP'); else { g.stuck = 1.2; g.combo = 0; say(g, 'stuck in a web! wiggle free'); pop(g, e.x, e.y - 2, 'STUCK', 0xc9d1d9); } } }
    else if (isHazard(e)) {
      if (ov) { if (g.dashT > 0 || g.fx.boost > 0) smash(g, e); else if (!e.hitDone) { e.hitDone = true; hurt(g, { wasp: 'stung by a wasp', spider: 'bitten by a spider', bramble: 'scratched by thorns', frog: 'caught by a frog', moth: 'swarmed by moths' }[e.type]); } }
      else if (!e.hitDone && !e.passed) { // near-miss bonus
        const xo = e.x < hit.x + hit.w + 2 && e.x + e.w > hit.x - 2;
        if (xo) { const gap = Math.max(e.y - (hit.y + hit.h), hit.y - (e.y + e.h)); e.minGap = Math.min(e.minGap ?? 99, gap); }
        if (e.x + e.w < hit.x - 2) { e.passed = true; if ((e.minGap ?? 99) <= 3 && g.inv <= 0) { g.nearMiss++; addScore(g, 15, e.x + e.w, e.y - 2, 0x79c0ff); pop(g, e.x + e.w, e.y - 6, 'CLOSE!', 0x79c0ff, 0.7); } }
      }
    }
    if (e.x + e.w < -20) e.dead = true;
  }
  g.ents = g.ents.filter(e => !e.dead);
  for (const s of g.streaks) { s.x -= g.speed * 3 * dt; s.life -= dt; }
  g.streaks = g.streaks.filter(s => s.life > 0 && s.x + s.len > 0);
  fade();
}

// ───────────────────────────── drawing ─────────────────────────────
export function drawGame(cv, g, now, { forceNight = false } = {}) {
  const W = cv.w, H = cv.h >> 1, gY = cv.h - 6, ch = g.ch, [cw, chh] = charSize(g);
  cv.ox = g.shake > 0 ? Math.round(rnd(-1.5, 1.5)) : 0;
  const sk = drawWorld(cv, g.cam, now, gY, { forceNight, gardenPlants: g.garden });
  for (const s of g.streaks) cv.rect(s.x, s.y, s.len, 1, lerp(sk.bot, 0xffffff, 0.6), '-');
  const fr = Math.floor(now / 140) % 2;
  for (const e of g.ents) {
    if (e.type === 'web') {
      const cx = e.x + 5, cy = e.y + 4, col = lerp(sk.bot, 0xf0f6fc, 0.85);
      for (let a = 0; a < 8; a++) for (let r = 1; r <= 5; r++) cv.px(cx + Math.cos(a * 0.785) * r, cy + Math.sin(a * 0.785) * r * 0.8, col, '#');
      for (const r of [2.5, 4.5]) cv.ring(cx, cy, r, col, '#');
      for (let y = TOP; y < e.y; y++) if (y % 2) cv.px(cx, y, scale(col, 0.7), '|');
      continue;
    }
    if (e.type === 'power') {
      const P = POWERS[e.kind], [pw, ph] = [P.spr[0].length, P.spr.length];
      cv.ring(e.x + 3, e.y + 3, 4.6, Math.floor(now / 150) % 2 ? 0xffffff : 0x9fd4ff, 'o');
      cv.sprite(P.spr, e.x + 3 - pw / 2 + 0.5, e.y + 3 - ph / 2 + 0.5, P.pal);
      continue;
    }
    if (e.type === 'spider') for (let y = e.anchor; y < e.y; y++) cv.px(e.x + 4, y, lerp(sk.bot, 0xffffff, 0.6), '|');
    const A = ART[e.type];
    if (isGood(e) && Math.floor(now / 200 + e.x) % 5 === 0) cv.px(e.x - 1, e.y - 1, 0xffffff, '\''); // sparkle
    cv.sprite(A.frames[(fr + (e.t * 3 | 0)) % A.frames.length], e.x, e.y, A.pal);
  }
  for (const q of g.parts) cv.px(q.x, q.y, q.col, '*');
  if (g.pulseFx > 0) { const r = ch.radius * (1 - g.pulseFx / 0.35) + 2; cv.ring(g.px + cw / 2, g.py + chh / 2, r, 0xd2b8ff); cv.ring(g.px + cw / 2, g.py + chh / 2, r * 0.75, ch.trail); }
  const blink = g.inv > 0 && g.dashT <= 0 && Math.floor(now / 80) % 2;
  if (!blink || g.over) {
    let pal = ch.pal;
    if (g.fx.boost > 0 && Math.floor(now / 70) % 2) { pal = {}; for (const k in ch.pal) pal[k] = [lerp(ch.pal[k][0], 0xffffff, 0.5), ch.pal[k][1]]; }
    if (g.stuck > 0) { pal = {}; for (const k in ch.pal) pal[k] = [lerp(ch.pal[k][0], 0xc9d1d9, 0.5), ch.pal[k][1]]; }
    cv.sprite(ch.frames[Math.floor(now / (g.stuck > 0 ? 300 : 80)) % 2], g.px, g.py, pal);
  }
  if (g.fx.shield > 0 && (g.fx.shield > 2.5 || Math.floor(now / 120) % 2)) cv.ring(g.px + cw / 2, g.py + chh / 2, Math.max(cw, chh) / 2 + 2, 0x7cc4ff, 'o');
  if (g.fx.magnet > 0 && Math.floor(now / 200) % 2) cv.ring(g.px + cw / 2, g.py + chh / 2, Math.max(cw, chh) / 2 + 5, scale(0xff7b7b, 0.8), '.');
  cv.ox = 0;
  if (g.flash > 0) cv.wash(g.flashCol, g.flash / 0.25 * 0.45);
  for (const q of g.pops) if (q.y / 2 >= 3) cv.text(q.x - q.txt.length / 2, q.y / 2, q.txt, q.col);
  if (g.bannerT > 0 && g.banner && !g.over) drawBig(cv, g.banner.replace('YOUR ', ''), W / 2, Math.max(TOP + 4, gY / 2 - 12), BIOMES[g.biome % 5].night ? 0xbdf4ff : 0xffe066, W >= 90 ? 2 : 1);
  drawHud(cv, g);
}

function drawHud(cv, g) {
  const W = cv.w, H = cv.h >> 1;
  cv.rect(0, 0, W, TOP, HUD_BG);
  const mult = Math.min(5, 1 + Math.floor(g.combo / 5)) * (g.fx.golden > 0 ? 2 : 1);
  const left = ` SCORE ${String(g.score).padStart(6, '0')}   ${String(Math.floor(g.cam / PX)).padStart(5, ' ')} m   BEST ${String(Math.max(g.best, g.score)).padStart(6, '0')}`;
  cv.text(0, 0, left.slice(0, W - 1), WHITE, HUD_BG);
  const right = (g.combo > 1 ? `STREAK ${g.combo} x${mult}  ` : '') + `${g.ch.name} ${g.ch.ability} ${g.cd > 0 ? '…' : 'READY'} `;
  if (W - right.length > left.length + 1) cv.text(W - right.length, 0, right, g.combo > 1 ? 0xffd33d : MUTED, HUD_BG);
  const hn = Math.max(g.lives, g.ch.lives);
  for (let i = 0; i < hn; i++) cv.sprite(HEART, 1 + i * 6, 2, { R: [i < g.lives ? 0xff4d6d : 0x30363d, i < g.lives ? '<' : '.'] });
  const fx = [];
  if (g.fx.shield > 0) fx.push(`SHIELD ${Math.ceil(g.fx.shield)}`);
  if (g.fx.magnet > 0) fx.push(`MAGNET ${Math.ceil(g.fx.magnet)}`);
  if (g.fx.golden > 0) fx.push(`x2 ${Math.ceil(g.fx.golden)}`);
  if (g.fx.boost > 0) fx.push('BOOST');
  const fxs = fx.join('  '), info = ` ${BIOMES[g.biome % 5].name.toLowerCase()} · ${Math.round(g.speed / PX * 3.6)} km/h `;
  cv.text(6 * hn + 2, 1, info.slice(0, Math.max(0, W - 6 * hn - 4 - fxs.length)), MUTED, HUD_BG);
  if (fxs) cv.text(W - fxs.length - 1, 1, fxs, 0x79c0ff, HUD_BG);
  if (g.msgT > 0 && g.msg) cv.textC(3, ` ${g.msg} `, 0x0d1117, GOLD);
  cv.rect(0, cv.h - 2, W, 2, HUD_BG);
  cv.text(0, H - 1, ` arrows / wasd / hjkl fly · space ${g.ch.ability} · p pause · q quit `.slice(0, W - 1), MUTED, HUD_BG);
}

export function drawGameOver(cv, g, now, info) {
  g.msgT = 0;
  drawGame(cv, g, now);
  cv.dim(0.35);
  const W = cv.w, H = cv.h >> 1, y0 = Math.max(4, Math.floor(H / 2) - 7);
  drawBig(cv, 'GAME OVER', W / 2, y0 * 2, 0xff7b9c, W >= 70 ? 2 : 1);
  const lines = [
    [`score ${g.score}`, WHITE],
    [`${Math.floor(g.cam / PX)} m flown · reached ${BIOMES[g.biome % 5].name.toLowerCase()}`, MUTED],
    [`pollen ${g.caught} · close calls ${g.nearMiss} · smashed ${g.smashed}`, MUTED],
    [`+${info.nectar} nectar for your garden`, GREEN],
  ];
  lines.unshift(info.newBest && Math.floor(now / 400) % 2 ? [`★ NEW BEST for ${g.ch.name}! ★`, 0xffd33d] : [' ', 0]);
  lines.forEach(([s, c], i) => cv.textC(y0 + 7 + i, ` ${s} `, c, 0x161b22));
  cv.textC(y0 + 8 + lines.length, ' enter play again · c change character · q quit ', 0x0d1117, GOLD);
}

export function drawSelect(cv, sel, now, bests, bedName) {
  const W = cv.w, H = cv.h >> 1, gY = cv.h - 6;
  drawWorld(cv, now / 30, now, gY, {}); // the world scrolls behind the menu
  const tk = W >= 100 && H >= 40 ? 3 : 2;
  drawBig(cv, 'BUGPATCH', W / 2, 2, 0x7ee787, tk);
  const tY = (2 + 5 * tk + 2 + 1) >> 1;
  cv.textC(tY, ` an endless flight over the garden ${bedName} grew `, 0x0d1117, GOLD);
  const n = CHARS.length, cardW = Math.min(36, Math.floor((W - 4) / n) - 2), one = cardW < 22;
  const cards = one ? [sel] : CHARS.map((_, i) => i), cw = one ? Math.min(W - 4, 36) : cardW;
  const sh = Math.max(...CHARS.map(q => q.frames[0].length)), sw = Math.max(...CHARS.map(q => q.frames[0][0].length));
  const cy = tY + 2, kk = cw >= sw * 2 + 2 && H - cy >= sh + 10 ? 2 : 1, chh = Math.min(Math.ceil(sh * kk / 2) + 9, H - cy - 2);
  const total = cards.length * cw + (cards.length - 1) * 2, x0 = Math.floor((W - total) / 2);
  cards.forEach((ci, k) => {
    const c = CHARS[ci], x = x0 + k * (cw + 2), on = ci === sel;
    cv.rect(x, cy * 2, cw, chh * 2, on ? 0x1c2333 : 0x0d1117);
    if (on) { cv.rect(x, cy * 2, cw, 1, GOLD); cv.rect(x, (cy + chh) * 2 - 1, cw, 1, GOLD); cv.rect(x, cy * 2, 1, chh * 2, GOLD); cv.rect(x + cw - 1, cy * 2, 1, chh * 2, GOLD); }
    const [w0, h0] = [c.frames[0][0].length, c.frames[0].length], bob = on ? Math.round(Math.sin(now / 200) * 1.5) : 0;
    cv.sprite(c.frames[Math.floor(now / (on ? 90 : 300)) % 2], x + cw / 2 - w0 * kk / 2, cy * 2 + 2 + (sh - h0) * kk + bob, c.pal, false, kk);
    const ty = cy + 1 + Math.ceil(sh * kk / 2) + 1;
    cv.text(x + 2, ty, c.name, on ? 0xffe066 : WHITE, null);
    cv.text(x + 2 + c.name.length + 1, ty, c.species, MUTED, null);
    cv.text(x + cw - c.ability.length - 2, ty, c.ability, 0x79c0ff, null);
    cv.text(x + 2, ty + 1, c.desc.slice(0, cw - 3), MUTED, null);
    [['SPEED', c.stats.speed], ['POWER', c.stats.power], ['LIVES', c.stats.lives]].forEach(([lab, v], j) => {
      const yy = ty + 2 + j; if (yy >= cy + chh - 1) return;
      cv.text(x + 2, yy, lab, MUTED, null);
      for (let s = 0; s < 5; s++) cv.rect(x + 9 + s * 3, yy * 2, 2, 2, s < v ? (on ? 0x56d364 : 0x2ea043) : 0x30363d);
    });
    if (cy + chh - 1 > ty + 5) cv.text(x + 2, cy + chh - 1, `best ${bests[c.id] || 0}`, on ? GOLD : MUTED, null);
  });
  cv.rect(0, cv.h - 2, W, 2, HUD_BG);
  cv.text(0, H - 1, ' ← → choose · enter fly · q back '.slice(0, W - 1), MUTED, HUD_BG);
}
