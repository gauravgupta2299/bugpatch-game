// bugpatch: progression that both front ends share. Pure functions over plain save objects. Browser-safe.
// Achievements, the daily seeded run, and guardian colours bought with nectar.
import { CHARS } from './art.mjs';
import { PX, newGame } from './runner.mjs';
import { mulberry32 } from './rng.mjs';

export const NECTAR_PER_POINTS = 25;
export const nectarFor = score => Math.floor(score / NECTAR_PER_POINTS);

// ───────────────────────────── achievements ─────────────────────────────
// `r` is a finished run's stats (runStats), or null when checking after a harvest or purchase.
export const ACHIEVEMENTS = [
  { id: 'first', name: 'First flight', desc: 'finish a run', ok: (s, r) => !!r },
  { id: 'km1', name: 'Long haul', desc: 'fly 1,000 m in one run', ok: (s, r) => r && r.m >= 1000 },
  { id: 'km3', name: 'Migration', desc: 'fly 3,000 m in one run', ok: (s, r) => r && r.m >= 3000 },
  { id: 'pts5k', name: 'High flyer', desc: 'score 5,000 in one run', ok: (s, r) => r && r.score >= 5000 },
  { id: 'streak', name: 'In the zone', desc: 'a 25-pollen streak', ok: (s, r) => r && r.maxCombo >= 25 },
  { id: 'smash', name: 'Pest control', desc: 'smash 10 pests in one run', ok: (s, r) => r && r.smashed >= 10 },
  { id: 'close', name: 'Daredevil', desc: '10 close calls in one run', ok: (s, r) => r && r.nearMiss >= 10 },
  { id: 'far', name: 'Rooftop view', desc: 'reach the rooftops', ok: (s, r) => r && r.biome >= 7 },
  { id: 'lap', name: 'Round trip', desc: 'fly a whole lap of the world', ok: (s, r) => r && r.biome >= 8 },
  { id: 'trio', name: 'Full crew', desc: 'set a best with every guardian', ok: s => CHARS.every(c => (s.bests || {})[c.id] > 0) },
  { id: 'harvest', name: 'Green thumb', desc: 'harvest 10 fruit', ok: s => (s.totals || {}).harvested >= 10 },
  { id: 'daily', name: 'Daily flyer', desc: 'finish a daily run', ok: (s, r) => r && !!r.daily },
  { id: 'colour', name: 'New look', desc: 'unlock a guardian colour', ok: s => Object.values(s.skins || {}).some(k => k.owned.length > 1) },
  { id: 'evergreen', name: 'Evergreen', desc: 'a 30-day streak of agent work', ok: s => (s.record || {}).bestStreak >= 30 },
  { id: 'aphids', name: 'Aphid hunter', desc: 'catch 25 aphids from your beds', ok: s => (s.record || {}).pestsCaught >= 25 },
];

export function checkAchievements(save, run) {
  save.achievements = save.achievements || {};
  const got = [];
  for (const a of ACHIEVEMENTS) if (!save.achievements[a.id] && a.ok(save, run)) { save.achievements[a.id] = Date.now(); got.push({ id: a.id, name: a.name, desc: a.desc }); }
  return got;
}
export function trophies(save) {
  const have = save.achievements || {};
  const list = ACHIEVEMENTS.map(a => ({ name: a.name, desc: a.desc, got: !!have[a.id] }));
  return { got: list.filter(t => t.got).length, total: ACHIEVEMENTS.length, list };
}

export const runStats = g => ({ char: g.ch.id, score: g.score, m: Math.floor(g.cam / PX), caught: g.caught, smashed: g.smashed, nearMiss: g.nearMiss, maxCombo: g.maxCombo, biome: g.biome, daily: g.daily || null, bed: g.bedName, aphids: g.aphids || 0 });

// ───────────────────────────── daily run ─────────────────────────────
export const dayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10); // UTC, so everyone shares a course
export function dailySeed(day) { let h = 0x811c9dc5; for (const c of `bugpatch:${day}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); } return h >>> 0; }
export function recordDaily(save, day, score) {
  if (!day) return null;
  if (!save.daily || save.daily.day !== day) save.daily = { day, best: 0 };
  const newBest = score > save.daily.best;
  if (newBest) save.daily.best = score;
  return { day, best: save.daily.best, newBest };
}
export const dailyBest = (save, day) => (save.daily && save.daily.day === day ? save.daily.best : 0);

// ───────────────────────────── colours ─────────────────────────────
export const COLOURS = [
  { name: 'classic', hue: 0, cost: 0 },
  { name: 'meadow', hue: 90, cost: 60 },
  { name: 'ember', hue: 180, cost: 120 },
  { name: 'orchid', hue: 270, cost: 200 },
];
function hueShift(rgb, deg) {
  let r = (rgb >> 16 & 255) / 255, g = (rgb >> 8 & 255) / 255, b = (rgb & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 0.08) return rgb; // greys, black and white stay put (eyes, outlines)
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = ((h * 60 + deg) % 360 + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return (Math.round((r + m) * 255) << 16) | (Math.round((g + m) * 255) << 8) | Math.round((b + m) * 255);
}
export function skinPal(pal, i) {
  if (!i) return pal;
  const out = {};
  for (const k in pal) out[k] = [hueShift(pal[k][0], COLOURS[i].hue), pal[k][1]];
  return out;
}
const skin = (save, id) => { save.skins = save.skins || {}; return save.skins[id] = save.skins[id] || { owned: [0], on: 0 }; };
export const colourOf = (save, id) => ((save.skins || {})[id] || { on: 0 }).on;
export const coloursOf = save => Object.fromEntries(CHARS.map(c => [c.id, colourOf(save, c.id)]));
export function buyColour(save, id) {
  const k = skin(save, id), i = COLOURS.findIndex((c, j) => !k.owned.includes(j));
  if (i < 0) return 'every colour unlocked';
  if (save.nectar < COLOURS[i].cost) return `${COLOURS[i].name}: need ${COLOURS[i].cost} nectar (you have ${save.nectar})`;
  save.nectar -= COLOURS[i].cost; k.owned.push(i); k.on = i;
  const extra = checkAchievements(save, null);
  return `unlocked ${COLOURS[i].name} · -${COLOURS[i].cost} nectar${extra.length ? ` · trophy: ${extra[0].name}` : ''}`;
}
export function nextColour(save, id) {
  const k = skin(save, id), j = k.owned.indexOf(k.on);
  k.on = k.owned[(j + 1) % k.owned.length];
  return COLOURS[k.on].name;
}
export const nextCost = (save, id) => { const k = (save.skins || {})[id] || { owned: [0] }; const c = COLOURS.find((_, j) => !k.owned.includes(j)); return c ? c.cost : null; };

// Apply the daily marker and the chosen colour to a fresh game.
export function setupRun(g, { daily = null, colour = 0 } = {}) {
  g.daily = daily;
  if (colour) g.ch = { ...g.ch, pal: skinPal(g.ch.pal, colour), trail: hueShift(g.ch.trail, COLOURS[colour].hue) };
  return g;
}

// A new run for guardian `ci` over a bed's plants: the daily seed (or `rng`), then the chosen colour.
export function startRun(ci, { plants = [], bedName = 'practice bed', best = 0, daily = null, colour = 0, rng = Math.random, pests = 0, wilting = false, season } = {}) {
  return setupRun(newGame(ci, plants, bedName, best, daily ? mulberry32(dailySeed(daily)) : rng, { pests, wilting, season }), { daily, colour });
}
