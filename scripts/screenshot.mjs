#!/usr/bin/env node
// Writes PNG screenshots of every screen to docs/img/, using sample data (never your own logs or save).
// Pixels come from the shared canvas; text cells are drawn with the built-in 3x5 pixel font.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { paths } from '../src/paths.mjs';
import { appendEvent } from '../src/sensors/manual.mjs';
import { loadSave } from '../src/store.mjs';
import { scanAll } from '../src/sensors/scan.mjs';
import { applyEvents } from '../src/world.mjs';
import { Canvas, FONT } from '../src/game/canvas.mjs';
import { MASCOT } from '../src/game/art.mjs';
import { stepGame, steer } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { drawGame, drawGameOver, drawSelect, drawGarden } from '../src/game/screens.mjs';
import { gameFor, gardenView } from '../src/glue.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'img');
let S = 6; // output pixels per canvas pixel (a cell is S wide, 2S tall)

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };

function pngScaled(cv, k) { const old = S; S = k; try { return png(cv); } finally { S = old; } }
function png(cv) {
  const w = cv.w * S, h = cv.h * S, raw = Buffer.alloc(h * (w * 3 + 1));
  const put = (x, y, rgb) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (rgb >> 16) & 255; raw[o + 1] = (rgb >> 8) & 255; raw[o + 2] = rgb & 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, cv.c[Math.floor(y / S) * cv.w + Math.floor(x / S)]);
  for (const [k, [ch, fg, bg]] of cv.ov) {
    const cx = (k % cv.w) * S, cy = Math.floor(k / cv.w) * 2 * S;
    if (bg != null) for (let y = 0; y < 2 * S; y++) for (let x = 0; x < S; x++) put(cx + x, cy + y, bg);
    const gl = FONT[ch.toUpperCase()];
    if (gl) for (let j = 0; j < gl.length; j++) for (let i = 0; i < gl[j].length; i++) if (gl[j][i] !== '.') for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) put(cx + i * 2 + a, cy + 1 + j * 2 + b, fg);
  }
  const hdr = Buffer.alloc(13); hdr.writeUInt32BE(w, 0); hdr.writeUInt32BE(h, 4); hdr[8] = 8; hdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-shot-'));
const P = paths({ BUGPATCH_HOME: d, CLAUDE_CONFIG_DIR: path.join(d, 'none'), CODEX_HOME: path.join(d, 'none') });
const now = Date.now();
const sample = [['my-app', 'claude'], ['api-server', 'codex'], ['docs-site', 'aider']];
sample.forEach(([project, agent], b) => {
  for (let i = 0; i < 5; i++) appendEvent(P.events, { t: now - 3600e3 + b * 1000 + i, agent, project, kind: 'prompt' });
  for (let i = 0; i < 12 - b * 3; i++) appendEvent(P.events, { t: now - 1800e3 + i, agent, project, kind: i % 4 ? 'edit' : 'test_pass' });
  for (let i = 0; i < 3 - b; i++) appendEvent(P.events, { t: now - 600e3 + i, agent, project, kind: 'commit' });
});
const save = loadSave(P.save);
applyEvents(save, scanAll(save, P, new Map()));
save.beds['my-app'].lastT = now - 30e3; save.beds['my-app'].lastKind = 'edit';
const [W, H] = [120, 34];
const shots = {
  garden: cv => drawGarden(cv, gardenView(save, now), now, 0, null),
  night: cv => drawGarden(cv, gardenView(save, now, { demoAt: now - 1800e3 }), now, 0, null),
  select: cv => drawSelect(cv, 0, now, { dart: 1840 }, 'my-app'),
  play: cv => {
    const g = gameFor(save, 1, mulberry32(7));
    for (let i = 0; i < 900; i++) { const tg = g.ents.find(e => ['pollen', 'nectar', 'star', 'power'].includes(e.type) && e.x > g.px); if (tg) steer(g, 0, Math.sign(tg.y - g.py)); stepGame(g, W, (H - 1) * 2, 0.05); g.lives = Math.max(g.lives, 2); }
    drawGame(cv, g, now);
  },
};
fs.mkdirSync(OUT, { recursive: true });
for (const [name, draw] of Object.entries(shots)) {
  const cv = new Canvas(W, H * 2); draw(cv);
  fs.writeFileSync(path.join(OUT, `${name}.png`), png(cv));
  console.log(`docs/img/${name}.png`);
}
// the logo: Patch on a sky tile
{
  const sw = MASCOT.spr[0].length, sh = MASCOT.spr.length, cv = new Canvas(sw + 4, sh + 4);
  cv.rect(0, 0, cv.w, cv.h, 0xbfe6ff); cv.sprite(MASCOT.spr, 2, 2, MASCOT.pal);
  fs.writeFileSync(path.join(OUT, 'logo.png'), pngScaled(cv, 16)); console.log('docs/img/logo.png');
}
fs.rmSync(d, { recursive: true, force: true });
