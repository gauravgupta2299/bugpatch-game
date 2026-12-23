import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, stepGame, isHazard } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { BIOMES, BIOME_LEN } from '../src/game/world-draw.mjs';
import { ART, SCENERY } from '../src/game/art.mjs';
import { Canvas } from '../src/game/canvas.mjs';
import { drawGame } from '../src/game/screens.mjs';

const W = 120, H2 = 68;
const NEW = { 'DESERT BLOOM': 'scorpion', 'SNOWY GARDEN': 'hail', ROOFTOPS: 'pigeon' };

test('three new areas, each with its own scenery', () => {
  assert.equal(BIOMES.length, 8);
  for (const name of Object.keys(NEW)) { const b = BIOMES.find(x => x.name === name); assert.ok(b, name); assert.ok(SCENERY[b.prop], b.prop); }
  for (const s of Object.values(SCENERY)) for (const r of s.spr) assert.equal(r.length, s.spr[0].length);
});
test('each new area throws its own hazard at you, and it hurts', () => {
  for (const [name, type] of Object.entries(NEW)) {
    assert.ok(isHazard({ type }), type);
    for (const f of ART[type].frames) for (const r of f) assert.equal(r.length, f[0].length, type);
    const g = newGame(0, [], 'bed', 0, mulberry32(3)); stepGame(g, W, H2, 0.001);
    g.cam = BIOME_LEN * BIOMES.findIndex(b => b.name === name) + 10;
    const seen = new Set();
    for (let i = 0; i < 3000 && !seen.has(type); i++) { g.lives = 9; g.inv = 9; stepGame(g, W, H2, 0.05); for (const e of g.ents) seen.add(e.type); }
    assert.ok(seen.has(type), `${type} in ${name}`);
  }
});
test('a full lap now takes eight areas', () => {
  const g = newGame(0, [], 'bed', 0, mulberry32(1)); stepGame(g, W, H2, 0.001);
  g.cam = BIOME_LEN * 8 - g.px + 1; stepGame(g, W, H2, 0.001);
  assert.match(g.msg, /lap 2/);
});

const frame = (g, opts) => { const cv = new Canvas(W, H2); drawGame(cv, g, 1000, opts); return cv; };
test('reduced motion: no screen shake, no flash', () => {
  const g = newGame(0, [], 'bed', 0, mulberry32(5)); stepGame(g, W, H2, 0.001); g.nextPat = 1e9;
  const calm = frame(g, { reduceMotion: true });
  g.shake = 0.4; g.flash = 0.25; g.flashCol = 0xff2d2d;
  assert.deepEqual(frame(g, { reduceMotion: true }).c, calm.c);
  assert.notDeepEqual(frame(g, {}).c, calm.c);
});
test('colour-blind mode outlines every hazard in black and white', () => {
  const g = newGame(0, [], 'bed', 0, mulberry32(5)); stepGame(g, W, H2, 0.001); g.nextPat = 1e9; g.nextPower = 1e9;
  g.ents = []; g.ents.push({ type: 'wasp', x: 80, y: 30, t: 0, vx: 0, vy: 0, w: 12, h: 7, amp: 0, base: 0 });
  const cv = frame(g, { colorblind: true }), plain = frame(g, {});
  let edge = 0; for (let y = 28; y < 39; y++) for (let x = 78; x < 94; x++) { const c = cv.get(x, y); if ((c === 0xffffff || c === 0x000000) && plain.get(x, y) !== c) edge++; }
  assert.ok(edge > 10, `outline pixels: ${edge}`);
});
