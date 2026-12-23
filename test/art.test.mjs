import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Canvas, FONT, drawBig, bigTextWidth } from '../src/game/canvas.mjs';
import { CHARS, ART, POWERS, SCENERY, PLANT, BASE, plantPal, VARIETIES } from '../src/game/art.mjs';
import { drawWorld, skyAt, biomeAt, BIOMES, BIOME_LEN } from '../src/game/world-draw.mjs';

const sprites = [];
CHARS.forEach(c => c.frames.forEach((f, i) => sprites.push([`${c.id}#${i}`, f, c.pal])));
for (const [k, a] of Object.entries(ART)) a.frames.forEach((f, i) => sprites.push([`${k}#${i}`, f, a.pal]));
for (const [k, p] of Object.entries(POWERS)) sprites.push([k, p.spr, p.pal]);
for (const [k, s] of Object.entries(SCENERY)) sprites.push([k, s.spr, s.pal]);
PLANT.forEach((s, i) => sprites.push([`plant${i}`, s, plantPal(0)]));

test('every sprite is rectangular and fully coloured', () => {
  for (const [name, spr, pal] of sprites) {
    const w = spr[0].length;
    spr.forEach((row, i) => assert.equal(row.length, w, `${name} row ${i}`));
    for (const ch of spr.join('')) if (ch !== '.') assert.ok(pal[ch], `${name} uses '${ch}' with no palette entry`);
  }
});
test('the font covers digits and A-Z', () => {
  for (const ch of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') assert.ok(FONT[ch], ch);
  assert.equal(bigTextWidth('AB', 2), 14);
});
test('drawBig and sprites draw pixels', () => {
  const cv = new Canvas(40, 20);
  drawBig(cv, 'HI', 20, 2, 0xffffff, 1, null);
  assert.ok(cv.c.some(c => c === 0xffffff));
});
test('each biome has its own sky and the world draws without throwing', () => {
  const tops = new Set();
  for (let i = 0; i < BIOMES.length; i++) {
    const cam = i * BIOME_LEN + 10;
    assert.equal(biomeAt(cam), BIOMES[i]);
    tops.add(skyAt(cam).top);
    const cv = new Canvas(80, 40);
    drawWorld(cv, cam, 2 ** 41, 34, { gardenPlants: [{ g: 3, v: 1 }] });
    assert.ok(cv.c.some(c => c !== 0));
  }
  assert.equal(tops.size, BIOMES.length);
});
test('forced night uses the night palette', () => {
  assert.equal(skyAt(100, true).top, BIOMES[4].sky[0]);
});
test('nothing in src/game imports node built-ins or touches process', () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'game');
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/from ['"]node:|require\(|\bprocess\./.test(src), f);
  }
});
test('Patch the mascot: rectangular sprite, every pixel in its palette', async () => {
  const { MASCOT } = await import('../src/game/art.mjs');
  const w = MASCOT.spr[0].length;
  for (const r of MASCOT.spr) { assert.equal(r.length, w); for (const ch of r) assert.ok(ch === '.' || MASCOT.pal[ch], ch); }
});
test('the browser page draws its favicon from the mascot', () => {
  const page = fs.readFileSync(new URL('../src/web/index.html', import.meta.url), 'utf8');
  assert.match(page, /MASCOT/); assert.match(page, /rel = 'icon'|rel="icon"/);
});
