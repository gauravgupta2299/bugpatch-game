#!/usr/bin/env node
// Writes docs/img/demo.gif: the garden, then a run flown by a simple bot. Sample data only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Canvas } from '../src/game/canvas.mjs';
import { stepGame, steer, ability, autopilot } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { drawGame, drawGarden } from '../src/game/screens.mjs';
import { rasterize } from '../src/game/raster.mjs';
import { gameFor, gardenView } from '../src/glue.mjs';
import { encodeGif, quantize } from './gif.mjs';
import { sampleGarden } from './sample.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'img', 'demo.gif');
const [W, H, S, FPS] = [110, 30, 3, 12];
const now0 = Date.UTC(2026, 11, 23, 12);
const { save, cleanup } = sampleGarden(now0, [['my-app', 'claude', 4, 9, 2], ['api-server', 'codex', 4, 6, 2]], { workEvery: 3, historyDays: 111 });
save.beds['my-app'].lastT = now0 - 20e3; save.beds['my-app'].lastKind = 'edit';

const raws = [], counts = new Map();
const grab = cv => { const r = rasterize(cv, S); raws.push(r.px); for (const c of r.px) counts.set(c, (counts.get(c) || 0) + 1); return r; };
let size;
for (let i = 0; i < FPS * 2; i++) { const cv = new Canvas(W, H * 2); drawGarden(cv, gardenView(save, now0 + i * 83), now0 + i * 83, 0, i > FPS ? 'b: play a run while claude works' : null); size = grab(cv); }
const g = gameFor(save, 0, mulberry32(11));
for (let i = 0; i < FPS * 9; i++) {
  for (let k = 0; k < 4; k++) {
    const { dy, danger } = autopilot(g);
    if (dy) steer(g, 0, dy);
    if (danger && danger.x - g.px < 14) ability(g);
    stepGame(g, W, H * 2, 1 / FPS / 4); g.lives = Math.max(g.lives, 2);
  }
  const cv = new Canvas(W, H * 2); drawGame(cv, g, now0 + i * 83); grab(cv);
}
const { pal, index } = quantize(counts);
const frames = raws.map(px => Uint8Array.from(px, index));
fs.writeFileSync(OUT, encodeGif(size.w, size.h, pal, frames, Math.round(100 / FPS)));
cleanup();
console.log(`docs/img/demo.gif · ${frames.length} frames · ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
