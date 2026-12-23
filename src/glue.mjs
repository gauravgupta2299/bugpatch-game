// Glue between the garden save and a game run. Pure (no I/O): callers persist.
import { newGame, CHARS } from './game/runner.mjs';
import { MAX_PLANTS } from './game/art.mjs';
import { activeNight, bedsByRecency, bedStatus, longTurn } from './world.mjs';

export function gameFor(save, ci, rng) {
  const target = bedsByRecency(save).find(([, b]) => b.plants.length);
  return newGame(ci, target ? target[1].plants : [], target ? target[0] : 'practice bed', (save.bests || {})[CHARS[ci].id], rng);
}

// Pays out a finished run: nectar = score/25, per-guardian best, the flown-over bed's plants grow a little.
export function payout(save, charId, score, caught = 0) {
  const nectar = Math.floor(score / 25);
  save.nectar += nectar; save.totals.caught += caught;
  save.bests = save.bests || {};
  const newBest = score > (save.bests[charId] || 0);
  if (newBest) save.bests[charId] = score;
  const target = bedsByRecency(save).find(([, b]) => b.plants.length);
  if (target) for (const p of target[1].plants.slice(0, MAX_PLANTS)) p.g = Math.min(4, p.g + 0.3);
  return { nectar, newBest };
}

// Terminal runs: pay out exactly once.
export function finishGame(g, save) {
  if (!g.result) g.result = payout(save, g.ch.id, g.score, g.caught);
  return g.result;
}

export const targetBedName = save => (bedsByRecency(save).find(([, b]) => b.plants.length) || ['practice bed'])[0];

// What the garden screen needs, and nothing else (also sent to the browser).
export function gardenView(save, now, { demoAt = null, lookedIn = '', ascii = false } = {}) {
  const totals = { seeds: 0, water: 0, sun: 0, compost: 0 };
  const beds = bedsByRecency(save).map(([name, b]) => {
    totals.seeds += b.seeds; totals.water += b.water; totals.sun += b.sun; totals.compost += b.compost;
    return { name, agent: b.agent, status: bedStatus(b, save, now), plants: b.plants.slice(0, MAX_PLANTS).map(p => ({ g: p.g, v: p.v })), fruit: b.plants.filter(p => p.g >= 4).length };
  });
  const usage = save.usage.codex && save.usage.codex.resetsAt > now ? save.usage.codex : null;
  return { beds, totals, nectar: save.nectar, night: activeNight(save, now, demoAt), usage, bests: save.bests || {}, lookedIn, ascii, longTurn: longTurn(save, now) };
}
