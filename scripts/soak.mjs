#!/usr/bin/env node
// Soak test: a simple bot plays N seeded runs per guardian, drawing every few frames.
// Fails (exit 1) on any exception. Prints average run length per guardian.
import { Canvas } from '../src/game/canvas.mjs';
import { CHARS, newGame, stepGame, steer, ability, agentAssist, autopilot, PX } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { drawGame, drawGameOver } from '../src/game/screens.mjs';

const N = Number(process.argv[2]) || 30, W = 100, H2 = 58, DT = 0.05, MAX_T = 600;
let failed = 0;
for (let ci = 0; ci < CHARS.length; ci++) {
  let secs = 0, metres = 0;
  for (let run = 0; run < N; run++) {
    const rng = mulberry32(run * 101 + ci), g = newGame(ci, [{ g: 3, v: run % 4 }], 'soak', 0, mulberry32(run + 1));
    try {
      let t = 0;
      for (let i = 0; !g.over && t < MAX_T; i++, t += DT) {
        const { dy, danger } = autopilot(g);
        if (dy) steer(g, 0, dy);
        if (danger && rng() < 0.05) ability(g);
        if (rng() < 0.002) agentAssist(g, { agent: 'soak', kind: ['edit', 'test_pass', 'commit'][Math.floor(rng() * 3)] });
        stepGame(g, W, H2, DT);
        if (i % 4 === 0) drawGame(new Canvas(W, H2 + 2), g, 2 ** 41 + i * 50);
      }
      g.over = true; drawGameOver(new Canvas(W, H2 + 2), g, 2 ** 41, { nectar: 1, newBest: false });
      secs += g.t; metres += g.cam / PX;
    } catch (e) { failed++; console.error(`${CHARS[ci].id} run ${run}: ${e.stack}`); }
  }
  console.log(`${CHARS[ci].id} avg ${(secs / N).toFixed(0)}s ${(metres / N).toFixed(0)}m`);
}
process.exit(failed ? 1 : 0);
