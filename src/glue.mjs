// Glue between the garden save and a game run. Pure (no I/O): callers persist.
import { CHARS } from './game/runner.mjs';
import { startRun, colourOf, checkAchievements, recordDaily, runStats, trophies, nectarFor } from './game/progress.mjs';
import { RIPE } from './game/art.mjs';
import { streakMult, streakOf, localDay, slotsOf, heatmap, idleDays, isWilting, isInfested } from './living.mjs';
import { seasonOf } from './game/season.mjs';
import { activeNight, bedsByRecency, bedStatus, longTurns, plantCounts, harvestNectar, agentsOf } from './world.mjs';

// The beds a run can fly over (those with plants): the most infested first (its pests are waiting to be
// caught), then the most recently active.
export const runBeds = save => bedsByRecency(save).filter(([, b]) => b.plants.length)
  .sort((a, z) => (z[1].pests || 0) - (a[1].pests || 0)).map(([name]) => name);
// The bed a run flies over: the one picked (when it can be flown over), else the first of runBeds.
export function targetBed(save, pick = null) {
  const name = pick && runBeds(save).includes(pick) ? pick : runBeds(save)[0];
  return name ? [name, save.beds[name]] : null;
}
export const targetBedName = (save, pick = null) => (targetBed(save, pick) || ['practice bed'])[0];
const plantView = bed => bed.plants.slice(0, slotsOf(bed)).map(p => ({ g: p.g, v: p.v }));
export const targetPlants = (save, pick = null) => { const t = targetBed(save, pick); return t ? plantView(t[1]) : []; };

export function gameFor(save, ci, rng, { daily = null, bed = null, south = false, now = Date.now() } = {}) {
  const t = targetBed(save, bed), id = CHARS[ci].id;
  const look = t ? { pests: t[1].pests || 0, wilting: isWilting(save, t[1], localDay(now)) } : {};
  return startRun(ci, {
    plants: t ? plantView(t[1]) : [], bedName: t ? t[0] : targetBedName(save), best: save.bests[id], daily, colour: colourOf(save, id), rng,
    ...look, season: seasonOf(now, south),
  });
}

// Pays out a finished run: nectar = score/25 × the streak bonus, per-guardian best, the flown-over bed's plants
// grow a little.
export function payout(save, charId, score, caught = 0, stats = null, now = Date.now()) {
  const nectar = Math.floor(nectarFor(score) * streakMult(save, localDay(now)));
  save.nectar += nectar; save.totals.caught += caught;
  const newBest = score > (save.bests[charId] || 0);
  if (newBest) save.bests[charId] = score;
  const run = stats || { char: charId, score, m: 0, caught, smashed: 0, nearMiss: 0, maxCombo: 0, biome: 0, daily: null };
  // The bed the run flew over, by name (it may have gone bare mid-run); without one, the default.
  const target = run.bed == null ? targetBed(save) : Object.hasOwn(save.beds, run.bed) ? [run.bed, save.beds[run.bed]] : null;
  if (target) {
    const b = target[1], cleared = Math.min(run.aphids || 0, b.pests || 0); // only pests that were there count
    b.pests = (b.pests || 0) - cleared; save.record.pestsCaught += cleared;
    b.plants.forEach((p, i) => { if (!isInfested(b, i)) p.g = Math.min(RIPE, p.g + 0.3); });
  }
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
// Every agent on a long turn (longest first) and the longest time, or null.
function longTurnView(save, now) {
  const lts = longTurns(save, now);
  return lts.length ? { agents: [...new Set(lts.map(t => t.agent))], ms: lts[0].ms } : null;
}
export function gardenView(save, now, { demoAt = null, lookedIn = '', ascii = false, update = null, south = false, reduceMotion = false } = {}) {
  const totals = { seeds: 0, water: 0, sun: 0, compost: 0 }, today = localDay(now);
  const beds = bedsByRecency(save).map(([name, b]) => {
    totals.seeds += b.seeds; totals.water += b.water; totals.sun += b.sun; totals.compost += b.compost;
    return {
      name, agent: b.agent, agents: agentsOf(b), status: bedStatus(b, save, now), plants: plantView(b), fruit: b.plants.filter(p => p.g >= RIPE).length,
      wilting: isWilting(save, b, today) ? idleDays(save, b, today) : 0, pests: b.pests || 0, slots: slotsOf(b),
    };
  });
  const usage = save.usage.codex && save.usage.codex.resetsAt > now ? save.usage.codex : null;
  return { beds, totals, nectar: save.nectar, night: activeNight(save, now, demoAt), usage, lookedIn, ascii, update, harvest: harvestHint(save, now), longTurn: longTurnView(save, now), reduceMotion, trophies: trophies(save),
    heatmap: heatmap(save, today), streak: { n: streakOf(save, today), mult: streakMult(save, today), dew: save.dew }, season: seasonOf(now, south) };
}
