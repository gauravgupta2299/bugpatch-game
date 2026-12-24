#!/usr/bin/env node
// Writes PNG screenshots of every screen to docs/img/, using sample data (never your own logs or save).
// Pixels come from the shared canvas; text cells are drawn with the built-in 3x5 pixel font.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Canvas } from '../src/game/canvas.mjs';
import { MASCOT } from '../src/game/art.mjs';
import { stepGame, steer, autopilot } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { drawGame, drawSelect, drawGarden } from '../src/game/screens.mjs';
import { rasterize } from '../src/game/raster.mjs';
import { gameFor, gardenView } from '../src/glue.mjs';
import { sampleGarden } from './sample.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'img');
const S = 6; // output pixels per canvas pixel (a cell is S wide, 2S tall)

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };

// `clear`: a colour written as fully transparent (RGBA output), for the logo's round badge.
function png(cv, k = S, clear = null) {
  const { w, h, px } = rasterize(cv, k), ch = clear == null ? 3 : 4, raw = Buffer.alloc(h * (w * ch + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * ch + 1) + 1 + x * ch, rgb = px[y * w + x];
    raw[o] = (rgb >> 16) & 255; raw[o + 1] = (rgb >> 8) & 255; raw[o + 2] = rgb & 255;
    if (ch === 4) raw[o + 3] = rgb === clear ? 0 : 255;
  }
  const hdr = Buffer.alloc(13); hdr.writeUInt32BE(w, 0); hdr.writeUInt32BE(h, 4); hdr[8] = 8; hdr[9] = ch === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const now = Date.now();
const { save, cleanup } = sampleGarden(now, [['my-app', 'claude', 5, 12, 3], ['api-server', 'codex', 5, 9, 2], ['docs-site', 'aider', 5, 6, 1]], { historyDays: 111 });
save.beds['my-app'].lastT = now - 30e3; save.beds['my-app'].lastKind = 'edit';
const [W, H] = [120, 34];
const shots = {
  garden: cv => drawGarden(cv, gardenView(save, now), now, 0, null),
  night: cv => drawGarden(cv, gardenView(save, now, { demoAt: now - 1800e3 }), now, 0, null),
  select: cv => drawSelect(cv, 0, now, { dart: 1840 }, 'my-app'),
  play: cv => {
    const g = gameFor(save, 1, mulberry32(7));
    for (let i = 0; i < 900; i++) { const { dy } = autopilot(g); if (dy) steer(g, 0, dy); stepGame(g, W, (H - 1) * 2, 0.05); g.lives = Math.max(g.lives, 2); }
    drawGame(cv, g, now);
  },
};
fs.mkdirSync(OUT, { recursive: true });
for (const [name, draw] of Object.entries(shots)) {
  const cv = new Canvas(W, H * 2); draw(cv);
  fs.writeFileSync(path.join(OUT, `${name}.png`), png(cv));
  console.log(`docs/img/${name}.png`);
}
// the logo: Patch on a round sky badge, transparent around it (reads on light and dark pages)
{
  const sw = MASCOT.spr[0].length, sh = MASCOT.spr.length, n = Math.max(sw, sh) + 7, CLEAR = 0xff00ff;
  const cv = new Canvas(n, n), c = (n - 1) / 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x - c, y - c);
    cv.px(x, y, d <= c - 0.2 ? 0xbfe6ff : d <= c + 0.5 ? 0x56d364 : CLEAR);
  }
  cv.sprite(MASCOT.spr, Math.floor((n - sw) / 2), Math.floor((n - sh) / 2), MASCOT.pal);
  fs.writeFileSync(path.join(OUT, 'logo.png'), png(cv, 16, CLEAR)); console.log('docs/img/logo.png');
}
cleanup();
