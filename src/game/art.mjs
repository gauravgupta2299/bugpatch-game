// bugpatch: all sprites and palettes. Browser-safe.
import { lerp } from './canvas.mjs';

export const VARIETIES = [
  { P: 0xff6b81, Y: 0xffd166, F: 0xe5534b, name: 'rose' },
  { P: 0xf0f6fc, Y: 0xffcc00, F: 0xffd33d, name: 'daisy' },
  { P: 0xa371f7, Y: 0xffe08a, F: 0x6e40c9, name: 'violet' },
  { P: 0xff9f1c, Y: 0xd35400, F: 0x58a6ff, name: 'marigold' },
  // Bought with nectar (src/living.mjs SHOP), in this order.
  { P: 0xff4d8d, Y: 0xfff0a0, F: 0xc9184a, name: 'tulip', shop: true },
  { P: 0x6c8cff, Y: 0xfff3b0, F: 0x3a4fcd, name: 'bluebell', shop: true },
  { P: 0xffc300, Y: 0x6b3e1f, F: 0xff8c00, name: 'sunflower', shop: true },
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
export const SUN = ['.SSS.', 'SSSSS', 'SSSSS', 'SSSSS', '.SSS.'];
export const BIGSUN = ['..SSS..', '.SSSSS.', 'SSSSSSS', 'SSSSSSS', 'SSSSSSS', '.SSSSS.', '..SSS..'];
export const MOON = ['.MMM.', 'MMM..', 'MM...', 'MMM..', '.MMM.'];
export const CLOUD = ['..www...', '.wwwwww.', 'wwwwwwww'];
export const MAX_PLANTS = 5;
export const BLOOM = 3, RIPE = 4; // growth stages: a plant blooms at 3 and bears fruit at 4

export function plantPal(v, wilt = 0) {
  const V = VARIETIES[v % VARIETIES.length];
  const pal = { ...BASE, P: [V.P, '@'], Y: [V.Y, 'o'], F: [V.F, 'o'] };
  if (wilt > 0) for (const k of 'GLPYF') pal[k] = [lerp(pal[k][0], 0x8a6d3b, wilt), pal[k][1]];
  return pal;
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
  scorpion: {
    pal: { o: [0xd9822b, 'S'], O: [0xf2b25c, 'S'], k: [0x5a2d0c, 'S'], e: [0x161b22, 'S'], t: [0xff4d4d, 'S'] },
    frames: [
      ['.....ooo..', '....o...t.', '........o.', '.oOOOOoo..', 'oeOOOOOo..', '.k.k.k.k..'],
      ['.....ooo..', '....o...t.', '........o.', '.oOOOOoo..', 'oeOOOOOo..', '..k.k.k.k.'],
    ],
  },
  hail: { pal: { c: [0x7fb8e6, 'o'], w: [0xcfe9ff, 'o'], W: [0xffffff, 'o'] }, frames: [['.ww.', 'wWWw', 'wWcw', '.ww.'], ['.ww.', 'wcWw', 'wWWw', '.ww.']] },
  pigeon: {
    pal: { g: [0x6e7681, 'v'], G: [0xa8b1bb, 'v'], p: [0x8a5a9e, 'v'], k: [0xffb347, 'v'], e: [0x161b22, 'v'] },
    frames: [
      ['...gg....', '..gGGgg..', 'kegpGGGgg', '..gGGGg..', '...k.k...'],
      ['.........', '..gGGgg..', 'kegpGGGgg', '.ggGGGgg.', 'g..k.k..g'],
    ],
  },
  pollen: { pal: { y: [0xffd33d, '+'], Y: [0xffe98a, '+'], W: [0xffffff, '+'] }, frames: [['.y.', 'yWy', '.y.'], ['y.y', '.W.', 'y.y']] },
  nectar: { pal: { p: [0xff5fa2, 'o'], P: [0xffa3c9, 'o'], W: [0xffffff, 'o'] }, frames: [['.p.', 'pPp', 'pWp', '.p.'], ['.p.', 'pWp', 'pPp', '.p.']] },
  aphid: { pal: { a: [0x9be564, '`'], A: [0x5fa83a, '`'], k: [0x161b22, '.'] }, frames: [['.a.', 'aka', 'A.A'], ['.a.', 'aka', '.A.']] }, // a pest from your garden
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
export const HEART = ['.R.R.', 'RRRRR', '.RRR.', '..R..'];

// mid-layer scenery
export const SCENERY = {
  sunflower: { pal: { y: [0xffb700, 'O'], Y: [0xffd33d, 'O'], O: [0x6e4520, 'o'], o: [0x3d2716, 'o'], G: [0x2ea043, '|'], L: [0x56d364, '*'] }, spr: ['..yYy..', '.yYOYy.', 'yYOoOYy', '.yYOYy.', '..yYy..', '...G...', '.LLG...', '...G...', '...GLL.', '...G...', '...G...', '...G...'] },
  tree: { pal: { g: [0x1f5f2a, '&'], G: [0x2e8b3d, '&'], L: [0x56c464, '&'], R: [0xe5534b, 'o'], B: [0x6e4520, '|'], b: [0x4a2e16, '|'] }, spr: ['.....gGGGg.....', '...gGGLLGGGg...', '..gGLLGGGRGGg..', '.gGGGGGRGGGLGg.', '.gGRGGLLGGGGGg.', 'gGGGGGGGGRGGGGg', 'gGLGGRGGGGGLGGg', '.gGGGGGGRGGGGg.', '..gGGgGGGgGGg..', '....ggBBBgg....', '......BBb......', '......BBb......', '......BBb......', '.....BBBbb.....', '....BB.B.bb....'] },
  cattail: { pal: { B: [0x6e4520, '|'], G: [0x3f7a3a, '|'], L: [0x6fbf5a, '/'] }, spr: ['..B..', '.BBB.', '.BBB.', '.BBB.', '..G..', '.LG..', '..G.L', '..GL.', 'L.G..', '.LG..', '..G..', '..G..'] },
  mushroom: { pal: { c: [0x3fb6e8, 'n'], C: [0xbdf4ff, 'n'], s: [0xd8c8a0, '|'] }, spr: ['..ccc..', '.cCcCc.', 'cCcCcCc', '...s...', '..sss..', '..sss..'], glow: true },
  cactus: { pal: { G: [0x3f8f3a, '|'], g: [0x2d6b2a, '|'], p: [0xff7b9c, '*'] }, spr: ['...p...', '..GGG..', 'G.GGg.G', 'G.GGg.G', 'GGGGgGG', '..GGg..', '..GGg..', '..GGg..', '..GGg..'] },
  pine: { pal: { G: [0x1f5f2a, '^'], w: [0xffffff, '^'], B: [0x6e4520, '|'] }, spr: ['....w....', '...wGw...', '..wGGGw..', '...GGG...', '..wGGGw..', '.wGGGGGw.', '..GGGGG..', '.wGGGGGGw', 'wGGGGGGGw', '....B....', '....B....'] },
  chimney: { pal: { R: [0xa4442a, '#'], r: [0x7a2f1c, '#'], s: [0xc9d1d9, '~'] }, spr: ['.s....', 's..s..', '.ss...', 'RRRR..', 'RrRR..', 'RRrR..', 'RrRR..', 'RRRR..', 'RrRR..'] },
  dandelion: { pal: { w: [0xe6edf3, '*'], W: [0xffffff, '*'], G: [0x3f8a3a, '|'], L: [0x56d364, '/'] }, spr: ['.w.w.', 'w.W.w', '.wWw.', 'w.W.w', '.w.w.', '..G..', '..G..', '.LG..', '..G..'] },
};


// ───────────────────────────── mascot ─────────────────────────────
// Patch, small: the garden's corner badge (same palette as MASCOT below).
export const MASCOT_MINI = [
  '..G.L..',
  '...s...',
  '..KKK..',
  '.RRKRR.',
  'RKRKRKR',
  '.RRKRR.',
  '.K...K.',
];
// Patch: a ladybug with a sprout. The logo, the browser favicon, and the garden's caretaker.
export const MASCOT = {
  spr: [
    '....GG......LL....',
    '...GGGG....LLLL...',
    '....gGGG..LLLl....',
    '......GGssLL......',
    '........ss........',
    '......KKKKKK......',
    '....KKKKKKKKKK....',
    '...KKKWKKKKWKKK...',
    '...KpKWKKKKWKpK...',
    '...KKKKWKKWKKKK...',
    '....KKKKWWKKKK....',
    '..RRRRRRKKRRRRRR..',
    '.RrrRRRRKKRRRRRRR.',
    'RrRRKKRRKKRRKKRRRR',
    'RRRRKKRRKKRRKKRRRR',
    'RRRRRRRRKKRRRRRRRR',
    'RRKKRRRRKKRRRRKKRR',
    '.RKKRRRRKKRRRRKKR.',
    '.dRRRRRRKKRRRRRRd.',
    '..dRRRRRKKRRRRRd..',
    '...dddddKKddddd...',
    '....K..K..K..K....',
    '...K..K....K..K...',
  ],
  pal: { R: [0xe5383b, '@'], r: [0xff8a8a, '@'], d: [0xa4161a, '@'], K: [0x1b1b22, '#'], W: [0xffffff, 'o'], k: [0x1b1b22, '.'], p: [0xff9fb2, '~'], g: [0x2d7d32, '*'], G: [0x56d364, '*'], l: [0x56d364, '*'], L: [0x8be38e, '*'], s: [0x3f8f3a, '|'] },
};
