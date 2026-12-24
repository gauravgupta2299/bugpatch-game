// Glue between the garden save and a game run. Pure (no I/O): callers persist.
import { CHARS } from './game/runner.mjs';
import { startRun, colourOf, checkAchievements, recordDaily, runStats, trophies, nectarFor } from './game/progress.mjs';
import { MAX_PLANTS, RIPE } from './game/art.mjs';
import { streakMult, streakOf, localDay, slotsOf, heatmap, idleDays, isWilting } from './living.mjs';
import { seasonOf } from './game/season.mjs';
import { activeNight, bedsByRecency, bedStatus, longTurn, plantCounts, harvestNectar } from './world.mjs';

// The bed a run flies over: the most recently active one that has plants.
export const targetBed = save => bedsByRecency(save).find(([, b]) => b.plants.length) || null;
export const targetBedName = save => (targetBed(save) || ['practice bed'])[0];
const plantView = bed => bed.plants.slice(0, slotsOf(bed)).map(p => ({ g: p.g, v: p.v }));
export const targetPlants = save => { const t = targetBed(save); return t ? plantView(t[1]) : []; };

export function gameFor(save, ci, rng, { daily = null } = {}) {
  const t = targetBed(save), id = CHARS[ci].id;
  return startRun(ci, { plants: t ? t[1].plants : [], bedName: targetBedName(save), best: save.bests[id], daily, colour: colourOf(save, id), rng });
}

// Pays out a finished run: nectar = score/25 × the streak bonus, per-guardian best, the flown-over bed's plants
// grow a little.
export function payout(save, charId, score, caught = 0, stats = null, now = Date.now()) {
  const nectar = Math.floor(nectarFor(score) * streakMult(save, localDay(now)));
  save.nectar += nectar; save.totals.caught += caught;
  const newBest = score > (save.bests[charId] || 0);
  if (newBest) save.bests[charId] = score;
  const target = targetBed(save);
  if (target) for (const p of target[1].plants.slice(0, MAX_PLANTS)) p.g = Math.min(RIPE, p.g + 0.3);
  const run = stats || { char: charId, score, m: 0, caught, smashed: 0, nearMiss: 0, maxCombo: 0, biome: 0, daily: null };
  const daily = recordDaily(save, run.daily, score);
  return { nectar, newBest, daily, unlocked: checkAchievements(save, run) };
}

// Terminal runs: pay out exactly once.
export function finishGame(g, save) {
  if (!g.result) g.result = payout(save, g.ch.id, g.score, g.caught, runStats(g));
  return g.result;
}

// Where the garden looked for agent logs (shown when it finds none).
export const lookedIn = P => `${P.claude}, ~/.claude-*, ${P.codex} and ~/.codex-*`;

// Ripe fruit just sits there until it's picked: say so.
const harvestHint = (save, now) => {
  const { fruit } = plantCounts(save);
  return fruit ? `${fruit} ripe fruit: press h to harvest (+${harvestNectar(save, fruit, now)} nectar)` : null;
};

// What the garden screen needs, and nothing else (also sent to the browser).
export function gardenView(save, now, { demoAt = null, lookedIn = '', ascii = false, update = null, south = false } = {}) {
  const totals = { seeds: 0, water: 0, sun: 0, compost: 0 }, today = localDay(now);
  const beds = bedsByRecency(save).map(([name, b]) => {
    totals.seeds += b.seeds; totals.water += b.water; totals.sun += b.sun; totals.compost += b.compost;
    return {
      name, agent: b.agent, status: bedStatus(b, save, now), plants: plantView(b), fruit: b.plants.filter(p => p.g >= RIPE).length,
      wilting: isWilting(save, b, today) ? idleDays(save, b, today) : 0, pests: b.pests || 0, slots: slotsOf(b),
    };
  });
  const usage = save.usage.codex && save.usage.codex.resetsAt > now ? save.usage.codex : null;
  return { beds, totals, nectar: save.nectar, night: activeNight(save, now, demoAt), usage, lookedIn, ascii, update, harvest: harvestHint(save, now), longTurn: longTurn(save, now), trophies: trophies(save),
    heatmap: heatmap(save, today), streak: { n: streakOf(save, today), mult: streakMult(save, today), dew: save.dew }, season: seasonOf(now, south) };
}
