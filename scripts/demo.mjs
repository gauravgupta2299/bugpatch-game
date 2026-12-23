#!/usr/bin/env node
// Writes docs/img/demo.gif: the garden, then a run flown by a simple bot. Sample data only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { paths } from '../src/paths.mjs';
import { appendEvent } from '../src/sensors/manual.mjs';
import { loadSave } from '../src/store.mjs';
import { scanAll } from '../src/sensors/scan.mjs';
import { applyEvents } from '../src/world.mjs';
import { Canvas } from '../src/game/canvas.mjs';
import { stepGame, steer, ability, isHazard } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { drawGame, drawGarden } from '../src/game/screens.mjs';
import { gameFor, gardenView } from '../src/glue.mjs';
import { rasterize } from './raster.mjs';
import { encodeGif, quantize } from './gif.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'img', 'demo.gif');
const [W, H, S, FPS] = [110, 30, 3, 12];
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-demo-'));
const P = paths({ HOME: d, BUGPATCH_HOME: d, CLAUDE_CONFIG_DIR: path.join(d, 'none'), CODEX_HOME: path.join(d, 'none') });
const now0 = Date.UTC(2026, 11, 23, 12);
[['my-app', 'claude'], ['api-server', 'codex']].forEach(([project, agent], b) => {
  for (let i = 0; i < 4; i++) appendEvent(P.events, { t: now0 - 3600e3 + i, agent, project, kind: 'prompt' });
  for (let i = 0; i < 9 - b * 3; i++) appendEvent(P.events, { t: now0 - 1800e3 + i, agent, project, kind: i % 3 ? 'edit' : 'test_pass' });
  for (let i = 0; i < 2; i++) appendEvent(P.events, { t: now0 - 600e3 + i, agent, project, kind: 'commit' });
});
const save = loadSave(P.save);
applyEvents(save, scanAll(save, P, new Map()));
save.beds['my-app'].lastT = now0 - 20e3; save.beds['my-app'].lastKind = 'edit';

const raws = [], counts = new Map();
const grab = cv => { const r = rasterize(cv, S); raws.push(r.px); for (const c of r.px) counts.set(c, (counts.get(c) || 0) + 1); return r; };
let size;
for (let i = 0; i < FPS * 2; i++) { const cv = new Canvas(W, H * 2); drawGarden(cv, gardenView(save, now0 + i * 83), now0 + i * 83, 0, i > FPS ? 'b: play a run while claude works' : null); size = grab(cv); }
const g = gameFor(save, 0, mulberry32(11));
for (let i = 0; i < FPS * 9; i++) {
  for (let k = 0; k < 4; k++) {
    const danger = g.ents.find(e => isHazard(e) && e.x > g.px - 2 && e.x < g.px + 30 && Math.abs(e.y + e.h / 2 - g.py - 3) < 10);
    const food = g.ents.find(e => ['pollen', 'nectar', 'star', 'power'].includes(e.type) && e.x > g.px);
    if (danger) { steer(g, 0, danger.y + danger.h / 2 > g.py + 3 ? -1 : 1); if (danger.x - g.px < 14) ability(g); }
    else if (food) steer(g, 0, Math.sign(food.y - g.py - 2));
    stepGame(g, W, H * 2, 1 / FPS / 4); g.lives = Math.max(g.lives, 2);
  }
  const cv = new Canvas(W, H * 2); drawGame(cv, g, now0 + i * 83); grab(cv);
}
const { pal, index } = quantize(counts);
const frames = raws.map(px => Uint8Array.from(px, index));
fs.writeFileSync(OUT, encodeGif(size.w, size.h, pal, frames, Math.round(100 / FPS)));
fs.rmSync(d, { recursive: true, force: true });
console.log(`docs/img/demo.gif · ${frames.length} frames · ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
