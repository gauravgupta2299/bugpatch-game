import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Canvas } from '../src/game/canvas.mjs';
import { newGame, stepGame } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { drawGame, drawGameOver, drawSelect, drawGarden } from '../src/game/screens.mjs';

const T = 2 ** 41;
const mk = (w, h) => new Canvas(w, h * 2);
const rows = cv => { const r = Array.from({ length: cv.h / 2 }, () => Array(cv.w).fill(' ')); for (const [i, [ch]] of cv.ov) r[Math.floor(i / cv.w)][i % cv.w] = ch; return r.map(x => x.join('')); };
const all = cv => rows(cv).join('\n');
const game = (w = 100, h = 30) => { const g = newGame(0, [{ g: 3, v: 1 }], 'bed', 0, mulberry32(3)); for (let i = 0; i < 40; i++) stepGame(g, w, (h - 1) * 2, 0.05); return g; };
const view = extra => ({ beds: [], totals: { seeds: 1, water: 2, sun: 3, compost: 4 }, nectar: 5, night: null, usage: null, bests: {}, ...extra });
const bed = { name: 'proj', agent: 'claude', status: 'working…', plants: [{ g: 3, v: 0 }, { g: 4, v: 2 }], fruit: 1 };

test('game HUD shows score and distance', () => {
  const cv = mk(100, 30); drawGame(cv, game(), T);
  assert.match(rows(cv)[0], /SCORE/); assert.match(rows(cv)[0], / m /);
});
test('game over shows score and nectar earned', () => {
  const g = game(); g.over = true; const cv = mk(100, 30);
  drawGameOver(cv, g, T, { nectar: 12, newBest: true });
  assert.match(all(cv), /score/i); assert.match(all(cv), /nectar for your garden/);
});
test('select shows all three guardians when wide, only the chosen one when narrow', () => {
  let cv = mk(100, 30); drawSelect(cv, 1, T, {}, 'bed');
  for (const n of ['DART', 'HUM', 'NOX']) assert.ok(all(cv).includes(n), n);
  cv = mk(40, 24); drawSelect(cv, 1, T, {}, 'bed');
  assert.ok(all(cv).includes('HUM')); assert.ok(!all(cv).includes('DART') && !all(cv).includes('NOX'));
});
test('garden shows the dawn countdown at night', () => {
  const cv = mk(100, 30);
  drawGarden(cv, view({ beds: [bed], night: { agent: 'claude', at: T - 60e3, until: T + 3600e3 } }), T, 0, null);
  assert.match(all(cv), /dawn at/); assert.match(all(cv), /proj/);
});
test('an empty garden explains itself, and the footer lists the keys', () => {
  const cv = mk(100, 30); drawGarden(cv, view(), T, 0, null);
  assert.match(all(cv), /no agent activity found yet/);
  assert.match(all(cv), /\[m\] sound/);
});
test('no screen throws on a tiny 20x8 pane', () => {
  const g = game(20, 8);
  for (const f of [cv => drawGame(cv, g, T), cv => drawGameOver(cv, { ...g, over: true }, T, { nectar: 0, newBest: false }), cv => drawSelect(cv, 0, T, {}, 'b'), cv => drawGarden(cv, view({ beds: [bed] }), T, 3, 'hi')]) f(mk(20, 8));
});
test('screen shake after a hit draws without throwing', () => {
  const g = game(); g.shake = 0.3; g.flash = 0.2; g.flashCol = 0xff2d2d;
  drawGame(mk(100, 30), g, T);
});
test('garden offers a run while an agent is on a long turn', () => {
  const cv = new Canvas(120, 68);
  drawGarden(cv, { beds: [], totals: { seeds: 0, water: 0, sun: 0, compost: 0 }, nectar: 0, night: null, usage: null, bests: {}, lookedIn: '', ascii: false, longTurn: { agents: ['codex'], ms: 95e3 } }, Date.now(), 0, null);
  const rows = new Map(); for (const [k, [ch]] of cv.ov) { const y = Math.floor(k / cv.w); rows.set(y, (rows.get(y) || []).concat([[k % cv.w, ch]])); }
  const text = [...rows.values()].map(r => r.sort((a, b) => a[0] - b[0]).map(c => c[1]).join('')).join('\n');
  assert.match(text, /codex is on a long turn \(1m\): press b to play/);
});
test('select shows daily run and colour controls', () => {
  const cv = mk(120, 40);
  drawSelect(cv, 0, T, {}, 'bed', { daily: true, dailyBest: 840, colours: { dart: 1 }, nextCost: 120, nectar: 50 });
  const s = all(cv);
  assert.match(s, /DAILY RUN/); assert.match(s, /today's best 840/); assert.match(s, /colour meadow/); assert.match(s, /unlock 120 nectar/);
});
test('game over lists new trophies and the daily best', () => {
  const g = newGame(0, [], 'bed', 0, mulberry32(1)); g.over = true; stepGame(g, 120, 80, 0.01);
  const cv = mk(120, 40);
  drawGameOver(cv, g, T, { nectar: 3, newBest: false, unlocked: [{ name: 'First flight' }], daily: { best: 900, newBest: true } });
  const s = all(cv); assert.match(s, /trophy: First flight/); assert.match(s, /daily best 900/);
});
test('garden shows the trophy count; the trophy shelf lists them', async () => {
  const { drawTrophies } = await import('../src/game/screens.mjs');
  const view = { beds: [], totals: { seeds: 0, water: 0, sun: 0, compost: 0 }, nectar: 0, night: null, usage: null, bests: {}, lookedIn: '', ascii: false, trophies: { got: 2, total: 13 } };
  const cv = mk(120, 34); drawGarden(cv, view, T, 0, null); assert.match(all(cv), /trophies 2\/13/);
  const cv2 = mk(100, 30); drawTrophies(cv2, { got: 1, total: 2, list: [{ name: 'First flight', desc: 'finish a run', got: true }, { name: 'Migration', desc: 'fly 3,000 m in one run', got: false }] });
  const s = all(cv2); assert.match(s, /First flight/); assert.match(s, /Migration/); assert.match(s, /1 \/ 2/);
});

test('garden: in a tall pane the beds sit in the middle, not stranded at the top above empty sky', () => {
  const beds = Array.from({ length: 3 }, (_, i) => ({ ...bed, name: `proj${i}` }));
  const cv = mk(100, 60); drawGarden(cv, view({ beds }), T, 0, null);
  const y = rows(cv).findIndex(r => r.includes('proj0'));
  assert.ok(y > 20 && y < 40, `bed row at ${y}`);
});

test('garden: a short pane (14 rows) still shows the beds', () => {
  const cv = mk(230, 14); drawGarden(cv, view({ beds: [bed] }), T, 0, null);
  assert.ok(all(cv).includes('proj'));
});

test('garden: a bed says how much of its fruit is ripe, in words', () => {
  const cv = mk(100, 30); drawGarden(cv, view({ beds: [{ ...bed, fruit: 5 }] }), T, 0, null);
  assert.ok(all(cv).includes('5 ripe'));
  const empty = mk(100, 30); drawGarden(empty, view({ beds: [{ ...bed, fruit: 0 }] }), T, 0, null);
  assert.ok(!all(empty).includes('ripe'));
});

test('garden: Patch, the mascot, sits in the corner of the sky', async () => {
  const { MASCOT } = await import('../src/game/art.mjs');
  const cv = mk(100, 30); drawGarden(cv, view({ beds: [bed] }), T, 0, null);
  let red = 0; for (let y = 2; y < 12; y++) for (let x = 0; x < 12; x++) if (cv.get(x, y) === MASCOT.pal.R[0]) red++;
  assert.ok(red >= 8, `red pixels: ${red}`);
});

// ── the living garden ──
const { HUD_BG } = await import('../src/game/canvas.mjs');
const { SKY_HEAT: HEAT, SKY_HEAT_ALT: HEAT_ALT, drawShop, drawTrophies } = await import('../src/game/screens.mjs');
const { SEASON_LOOK } = await import('../src/game/season.mjs');
const heat = level => ({ days: Array.from({ length: 112 }, (_, i) => ({ day: `d${i}`, n: level, level })), max: 9 });
const living = extra => view({ beds: [bed], heatmap: heat(4), streak: { n: 9, mult: 1.3, dew: 1 }, season: 'summer', ...extra });
const countColour = (cv, rgb) => { let n = 0; for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) if (cv.get(x, y) === rgb) n++; return n; };

test('garden: 16 weeks of heatmap and the streak, the season and dew drops', () => {
  const cv = mk(100, 30); drawGarden(cv, living(), T, 0, null);
  assert.equal(countColour(cv, HEAT[4]), 112);
  assert.match(all(cv), /summer/);
  assert.match(all(cv), /streak 9 days/);
  assert.match(all(cv), /×1\.3/);
  assert.match(all(cv), /dew 1/);
});

test('garden: a quiet heatmap reads as a light, labelled calendar on the sky, not a dark box', () => {
  const cv = mk(100, 30); drawGarden(cv, living({ heatmap: heat(0) }), T, 0, null);
  let dark = 0; for (let y = 2; y < 12; y++) for (let x = 0; x < 40; x++) if (cv.get(x, y) === HUD_BG) dark++;
  assert.equal(dark, 0);
  assert.equal(countColour(cv, HEAT[0]) + countColour(cv, HEAT_ALT), 112);
  assert.match(all(cv), /16 weeks/);
});

test('garden: under 40 columns there is no heatmap, and the beds still show', () => {
  const cv = mk(36, 24); drawGarden(cv, living(), T, 0, null);
  assert.equal(countColour(cv, HEAT[4]), 0);
  assert.match(all(cv), /proj/);
});

test('garden: a wilting bed says how long it has been quiet, and its pests', () => {
  const cv = mk(100, 30); drawGarden(cv, living({ beds: [{ ...bed, status: 'idle', wilting: 4, pests: 2 }] }), T, 0, null);
  assert.match(all(cv), /wilting · 4 days quiet/);
  assert.match(all(cv), /2 pests/);
});

test('garden: snow falls in winter, nothing in summer', () => {
  const snow = SEASON_LOOK.winter.particle;
  let cv = mk(100, 30); drawGarden(cv, living({ season: 'winter' }), T, 0, null);
  assert.ok(countColour(cv, snow) > 5);
  cv = mk(100, 30); drawGarden(cv, living({ season: 'summer' }), T, 0, null);
  assert.equal(countColour(cv, snow), 0);
});

test('garden: a bed with 7 slots fits all 7 plants', async () => {
  const { VARIETIES } = await import('../src/game/art.mjs');
  const plants = Array.from({ length: 7 }, () => ({ g: 4, v: 0 }));
  plants[6] = { g: 4, v: 6 }; // the 7th plant: a colour no other plant has
  const cv = mk(100, 30); drawGarden(cv, living({ beds: [{ ...bed, plants, slots: 7 }] }), T, 0, null);
  assert.ok(countColour(cv, VARIETIES[6].F) >= 3, 'the 7th plant is drawn');
  const { PLANK } = await import('../src/game/canvas.mjs');
  assert.ok(countColour(cv, PLANK) >= 2 * (2 + 7 * 5), 'and the bed is wide enough to hold it');
});

test('shop: every item with its price; what you cannot buy is greyed with the reason', () => {
  const offers = [
    { id: 'revive', label: 'revive proj (3 plants)', cost: 45, ok: true, why: '' },
    { id: 'dew', label: 'dew drop', cost: 40, ok: false, why: 'needs 40 nectar' },
  ];
  const cv = mk(100, 30); drawShop(cv, { bed: 'proj', offers, sel: 1, nectar: 12, msg: '' });
  const text = all(cv);
  assert.match(text, /nectar shop/); assert.match(text, /12 nectar/);
  assert.match(text, /revive proj \(3 plants\)\s+45/);
  assert.match(text, /needs 40 nectar/);
  assert.match(text, /enter buy/);
});

test('trophies: the second page is the record, with every bed ever grown', () => {
  const tr = { got: 1, total: 2, list: [{ name: 'First flight', desc: 'finish a run', got: true }] };
  const record = { bestStreak: 12, activeDays: 40, blooms: 73, harvested: 20, pestsCaught: 3, beds: [{ name: 'old-proj', first: '2026-01-02', last: '2026-03-04', blooms: 9, harvested: 2 }] };
  const cv = mk(100, 30); drawTrophies(cv, tr, record, 1);
  const text = all(cv);
  assert.match(text, /pressed flowers/); assert.match(text, /best streak 12 days/); assert.match(text, /old-proj/);
});

test('select: says which bed the run flies over, its pests, and how to switch', () => {
  const cv = mk(100, 30); drawSelect(cv, 0, T, {}, 'proj', { pests: 3, beds: 2 });
  assert.match(all(cv), /3 pests in proj: catch them in flight/);
  assert.match(all(cv), /b bed/);
});

test('the first area of a run snows in winter', async () => {
  const { drawWorld } = await import('../src/game/world-draw.mjs');
  const snow = SEASON_LOOK.winter.particle;
  let cv = mk(100, 30); drawWorld(cv, 0, T, 50, { season: 'winter', gardenPlants: [{ g: 3, v: 0 }] });
  assert.ok(countColour(cv, snow) > 5);
  cv = mk(100, 30); drawWorld(cv, 0, T, 50, { season: 'summer', gardenPlants: [{ g: 3, v: 0 }] });
  assert.equal(countColour(cv, snow), 0);
});

test('garden: at night the heatmap stays when the countdown leaves room for it, and gives way when not', () => {
  const night = { agent: 'claude', at: T - 60e3, until: T + 3600e3 };
  let cv = mk(120, 30); drawGarden(cv, living({ night }), T, 0, null);
  assert.equal(countColour(cv, HEAT[4]), 112);
  cv = mk(44, 30); drawGarden(cv, living({ night }), T, 0, null);
  assert.equal(countColour(cv, HEAT[4]), 0);
});

test('garden footer: every key fits a wide pane; a narrower one drops the least needed first, never quit or play', () => {
  const foot = cv => rows(cv).at(-1);
  let cv = mk(130, 30); drawGarden(cv, view({ beds: [bed] }), T, 0, null);
  for (const k of ['[b] play', '[h] harvest', '[$] shop', '[t] trophies', '[n] preview night', '[m] sound', '[M] music', '[q] quit']) assert.ok(foot(cv).includes(k), k);
  cv = mk(80, 30); drawGarden(cv, view({ beds: [bed] }), T, 0, null);
  assert.ok(foot(cv).trimEnd().endsWith('[q] quit'), foot(cv));
  assert.ok(foot(cv).includes('[b] play') && foot(cv).includes('[M] music'));
  assert.ok(!foot(cv).includes('preview night'));
});

test('garden: a bed shows its status, then every agent that worked there, the most recent first', () => {
  let cv = mk(100, 30); drawGarden(cv, view({ beds: [{ ...bed, fruit: 0, agent: 'codex', agents: ['codex', 'claude'] }] }), T, 0, null);
  assert.match(all(cv), / working… · codex & claude/);
  cv = mk(100, 30); drawGarden(cv, view({ beds: [{ ...bed, fruit: 0, agent: 'antigravity', agents: ['antigravity'] }] }), T, 0, null);
  assert.match(all(cv), / working… · antigravity/);
  cv = mk(100, 30); drawGarden(cv, view({ beds: [{ ...bed, fruit: 0, agent: '', agents: [] }] }), T, 0, null);
  assert.match(all(cv), / working… *\n/, 'no agent known: just the status');
});

test('garden: names that don\'t fit on a bed tick slowly across it; with reduce motion they end in …', () => {
  const b = { ...bed, fruit: 0, agents: ['claude', 'codex', 'antigravity'] };
  const still = mk(100, 30); drawGarden(still, view({ beds: [b], reduceMotion: true }), T, 0, null);
  assert.match(all(still), / working… · claude & codex[^\n]*…/);
  const seen = new Set();
  for (let t = 0; t < 20e3; t += 500) { const cv = mk(100, 30); drawGarden(cv, view({ beds: [b] }), T + t, 0, null); seen.add(all(cv).match(/ working… · [^\n]*/)[0].trimEnd()); }
  assert.ok(seen.size > 3, 'it moves');
  for (const part of ['claude', 'codex', 'antigravity']) assert.ok([...seen].some(l => l.includes(part)), `every name passes by (${part})`);
});

test('garden: a banner wider than the pane ticks across it; with reduce motion it ends in …', () => {
  const lt = { agents: ['claude', 'antigravity', 'codex', 'aider', 'opencode'], ms: 125e3 };
  const still = mk(60, 30); drawGarden(still, view({ beds: [bed], longTurn: lt, reduceMotion: true }), T, 0, null);
  assert.match(all(still), / claude & antigravity & codex[^\n]*…/);
  const a = mk(60, 30), b = mk(60, 30);
  drawGarden(a, view({ beds: [bed], longTurn: lt }), T, 0, null); drawGarden(b, view({ beds: [bed], longTurn: lt }), T + 3e3, 0, null);
  const row = all(a).split('\n').findIndex(l => l.includes('long turn') || / & /.test(l));
  assert.ok(row >= 0);
  assert.notEqual(all(a).split('\n')[row], all(b).split('\n')[row]);
});

test('garden: the long-turn offer names every agent on a long turn', () => {
  const cv = mk(100, 30); drawGarden(cv, view({ beds: [bed], longTurn: { agents: ['claude', 'antigravity'], ms: 125e3 } }), T, 0, null);
  assert.match(all(cv), /claude & antigravity are on long turns \(2m\): press b to play/);
  const one = mk(100, 30); drawGarden(one, view({ beds: [bed], longTurn: { agents: ['codex'], ms: 61e3 } }), T, 0, null);
  assert.match(all(one), /codex is on a long turn \(1m\): press b to play/);
});

test('agentList: one convention for naming several agents, everywhere', async () => {
  const { agentList } = await import('../src/game/text.mjs');
  assert.equal(agentList(['claude']), 'claude');
  assert.equal(agentList(['codex', 'claude', 'antigravity']), 'codex & claude & antigravity');
  assert.equal(agentList([]), '');
});
