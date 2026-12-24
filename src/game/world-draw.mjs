// bugpatch: the scrolling world (sky, hills, biome props, ground). Browser-safe.
import { lerp, scale, hash, clamp } from './canvas.mjs';
import { MOON, CLOUD, PLANT, SCENERY, BIGSUN, plantPal } from './art.mjs';
import { SEASON_LOOK } from './season.mjs';

// ───────────────────────────── biomes ─────────────────────────────
export const BIOME_LEN = 2600; // world px per biome (~325 m)
// `music`: the track that plays in the area (src/game/music.mjs).
export const BIOMES = [
  { name: 'YOUR GARDEN', music: 'day', sky: [0x4aa3df, 0xbfe6ff], hill: 0x6fae7e, hill2: 0x3f8a4a, ground: 0x2d7d32, soil: 0x5a3a22, light: 1, prop: 'sunflower' },
  { name: 'MEADOW', music: 'day', sky: [0x2f81f7, 0xa8dcff], hill: 0x8cbf74, hill2: 0x5a9a48, ground: 0x4a9a3a, soil: 0x6b4a2a, light: 1, prop: 'dandelion' },
  { name: 'ORCHARD', music: 'day', sky: [0x5b7fd1, 0xffc47a], hill: 0x9a9a62, hill2: 0x6a7a3a, ground: 0x5a7a2a, soil: 0x6b4226, light: 0.92, prop: 'tree' },
  { name: 'LILY POND', music: 'dusk', sky: [0x3b2a6b, 0xff8c5a], hill: 0x6a5a7a, hill2: 0x2f5d50, ground: 0x2f6b5a, soil: 0x2a3a4a, light: 0.8, prop: 'cattail', water: true },
  { name: 'NIGHT GARDEN', music: 'night', sky: [0x0b1026, 0x1f2a4d], hill: 0x24304a, hill2: 0x16283a, ground: 0x1d4a2a, soil: 0x2a1d14, light: 0.5, prop: 'mushroom', night: true },
  { name: 'DESERT BLOOM', music: 'night', sky: [0x1a1240, 0x7a3b6b], hill: 0x7a5a6a, hill2: 0x5a3a4a, ground: 0xc9a25a, soil: 0x8a6a3a, light: 0.62, prop: 'cactus', night: true, desert: true },
  { name: 'SNOWY GARDEN', music: 'snow', sky: [0x8fb8de, 0xeaf4ff], hill: 0xdfe8f0, hill2: 0xb8c8d8, ground: 0xf0f6fc, soil: 0x8a9aaa, light: 0.95, prop: 'pine', snow: true },
  { name: 'ROOFTOPS', music: 'city', sky: [0xd9774a, 0xffd59a], hill: 0x5a5a7a, hill2: 0x3a3a5a, ground: 0x6a4a4a, soil: 0x4a3030, light: 0.88, prop: 'chimney', roof: true },
];
export const NIGHT_BIOME = BIOMES.findIndex(b => b.name === 'NIGHT GARDEN');
export const biomeIdx = wx => Math.floor(Math.max(0, wx) / BIOME_LEN);
export const biomeAt = wx => BIOMES[biomeIdx(wx) % BIOMES.length];
export function skyAt(cam, forceNight) {
  if (forceNight) return { top: 0x0b1026, bot: 0x1f2a4d, L: 0.5, hill: BIOMES[NIGHT_BIOME].hill, hill2: BIOMES[NIGHT_BIOME].hill2 };
  const n = BIOMES.length, i = biomeIdx(cam), a = BIOMES[i % n], b = BIOMES[(i + 1) % n];
  const f = clamp(((cam % BIOME_LEN) - (BIOME_LEN - 700)) / 700, 0, 1);
  return { top: lerp(a.sky[0], b.sky[0], f), bot: lerp(a.sky[1], b.sky[1], f), L: a.light + (b.light - a.light) * f, hill: lerp(a.hill, b.hill, f), hill2: lerp(a.hill2, b.hill2, f) };
}

// draws the whole scrolling world for camera position `cam` (world px)
const GARDEN = 'YOUR GARDEN'; // the first area: your bed, in today's season
// season: what the first area looks like (src/game/season.mjs); other areas keep their own weather.
export function drawWorld(cv, cam, now, gY, { forceNight = false, gardenPlants = [], season = 'summer' } = {}) {
  const W = cv.w, sk = skyAt(cam, forceNight), L = sk.L, look = SEASON_LOOK[season] || SEASON_LOOK.summer;
  for (let y = 0; y < gY; y++) cv.rect(0, y, W, 1, lerp(sk.top, sk.bot, y / gY));
  if (L < 0.85) {
    const a = clamp((0.85 - L) / 0.3, 0, 1);
    for (let i = 0; i < W * gY / 50; i++) { // stars, drifting slowly; one in 13 twinkles off each half second
      const r = hash(i + 7), span = W + 40, x = ((r % span) - cam * 0.02) % span;
      if (Math.floor(now / 500 + i) % 13) cv.px(x < 0 ? x + span : x, (r >>> 8) % Math.max(1, gY - 16), lerp(sk.top, (r & 1) ? 0xe6edf3 : 0x8b949e, a), '.');
    }
  }
  if (L >= 0.75) cv.sprite(BIGSUN, W * 0.8, 3 + (1 - L) * 30, { S: [lerp(0xff6b3d, 0xffe066, clamp((L - 0.75) * 4, 0, 1)), 'O'] });
  else cv.sprite(MOON, W * 0.78, 4, { M: [0xf5f0d0, 'C'] });
  // clouds (very slow)
  for (let i = 0; i < 4 + (W > 120 ? 2 : 0); i++) {
    const span = W + 20; let x = ((hash(i + 3) % span) - cam * 0.06 - now / 1800) % span; if (x < -12) x += span;
    cv.sprite(CLOUD, x - 10, 2 + (hash(i + 11) % Math.max(1, gY / 3)), { w: [lerp(sk.bot, 0xffffff, 0.8 * L), '~'] });
  }
  // far + mid hills
  const far = scale(lerp(sk.bot, sk.hill, 0.55), L), ridge = scale(lerp(sk.hill2, 0xffffff, 0.15), L), mid = scale(sk.hill2, L);
  for (let x = 0; x < W; x++) {
    const a = x + cam * 0.1, h1 = Math.round(gY - 20 - (Math.sin(a * 0.03) * 4 + Math.sin(a * 0.071 + 1) * 2));
    for (let y = h1; y < gY; y++) cv.px(x, y, far, ' ');
    const b = x + cam * 0.25, h2 = Math.round(gY - 11 - (Math.sin(b * 0.05 + 2) * 3 + Math.sin(b * 0.13) * 1.5));
    cv.px(x, h2, ridge, ' ');
    for (let y = h2 + 1; y < gY; y++) cv.px(x, y, mid, ' ');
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
      const ground = bm.name === GARDEN && look.grass ? look.grass : bm.ground;
      cv.px(x, gY, scale(ground, L), '"');
      if (h % 4 === 0) cv.px(x, gY - 1, scale(lerp(ground, 0xffffff, 0.12), L), '"');
      if (h % 31 === 0) cv.px(x, gY - 1, scale([0xff7b9c, 0xffd33d, 0xffffff, 0xa371f7][h % 4], L), '*');
      for (let y = 1; y < 4; y++) cv.px(x, gY + y, scale(lerp(bm.soil, 0x000000, y * 0.12), L), ' ');
      if (h % 9 === 0) cv.px(x, gY + 2, scale(lerp(bm.soil, 0xffffff, 0.15), L), '.');
      // garden: fence + your real plants
      if (bm.name === GARDEN) {
        if (wx % 7 < 2) { for (let y = gY - 6; y < gY; y++) cv.px(x, y, scale(0xe8e2d0, L), '|'); cv.px(x, gY - 7, scale(0xffffff, L), '\''); }
        else { cv.px(x, gY - 5, scale(0xc8c2b0, L), '-'); cv.px(x, gY - 3, scale(0xc8c2b0, L), '-'); }
      }
    }
  }
  if (gardenPlants.length) for (let i = Math.floor(cam / 16) - 1; i <= Math.floor((cam + W) / 16) + 1; i++) {
    const sx = i * 16 - cam + 9; if (biomeAt(i * 16).name !== GARDEN || i < 0) continue;
    const p = gardenPlants[((i % gardenPlants.length) + gardenPlants.length) % gardenPlants.length], st = clamp(Math.floor(p.g), 1, 4);
    const pal = plantPal(p.v, p.wilt ? 1 : 0); for (const k in pal) pal[k] = [scale(pal[k][0], L), pal[k][1]];
    cv.sprite(PLANT[st], sx, gY - PLANT[st].length, pal);
    if (p.pest) for (let k = 0; k < 2; k++) cv.px(sx + 1 + 2 * k, gY - 3 + k, scale(0x9be564, L), '`'); // aphids
  }
  // the season over your garden: petals, leaves or snow
  if (look.particle && biomeAt(cam + W / 2).name === GARDEN) for (let f = 0; f < W / 5; f++) {
    const r = hash(f * 13 + 9), span = W + 10;
    let fx = ((r % span) - cam * 0.3 + Math.sin(now / 1500 + f) * 3) % span; if (fx < 0) fx += span;
    cv.px(fx, ((r >>> 7) % gY + now / (90 + (r % 50))) % gY, look.particle, look.ch);
  }
  // snow
  if (biomeAt(cam + W / 2).snow && !forceNight) for (let f = 0; f < W / 6; f++) {
    const r = hash(f * 17 + 5), span = W + 10;
    let fx = ((r % span) - cam * 0.3 + Math.sin(now / 1300 + f) * 3) % span; if (fx < 0) fx += span;
    cv.px(fx, ((r >>> 7) % gY + now / (60 + (r % 40))) % gY, 0xffffff, '.');
  }
  // fireflies
  if (L < 0.7) for (let f = 0; f < W / 14; f++) {
    const r = hash(f * 31 + 1); let fx = ((r % (W + 20)) - cam * 0.7 + Math.sin(now / 900 + f) * 4) % (W + 20); if (fx < 0) fx += W + 20;
    if (Math.floor(now / 300 + f) % 3) cv.px(fx, gY - 4 - ((r >>> 9) % Math.max(1, gY / 2)) + Math.cos(now / 1100 + f) * 2, 0xfff27a, '+');
  }
  return sk;
}

