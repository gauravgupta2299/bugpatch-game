import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, checkAchievements, runStats, dayKey, dailySeed, COLOURS, skinPal, buyColour, nextColour, colourOf, setupRun } from '../src/game/progress.mjs';
import { newGame, stepGame, CHARS } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { freshSave } from '../src/store.mjs';
import { payout, gameFor, finishGame } from '../src/glue.mjs';

const stats = o => ({ char: 'dart', score: 0, m: 0, caught: 0, smashed: 0, nearMiss: 0, maxCombo: 0, biome: 0, daily: null, ...o });

test('achievements: first run unlocks once; thresholds are respected', () => {
  const s = freshSave();
  assert.deepEqual(checkAchievements(s, stats({})).map(a => a.id), ['first']);
  assert.deepEqual(checkAchievements(s, stats({})), []);
  assert.deepEqual(checkAchievements(s, stats({ m: 999 })), []);
  assert.deepEqual(checkAchievements(s, stats({ m: 1000, smashed: 10 })).map(a => a.id).sort(), ['km1', 'smash']);
  s.totals.harvested = 10; assert.deepEqual(checkAchievements(s, null).map(a => a.id), ['harvest']);
  assert.ok(ACHIEVEMENTS.length >= 12); assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length);
});
test('runStats reads a finished game', () => {
  const g = newGame(0, [], 'bed', 0, mulberry32(2));
  for (let i = 0; i < 400; i++) { g.lives = 9; stepGame(g, 120, 68, 0.05); }
  const st = runStats(g);
  assert.equal(st.char, 'dart'); assert.ok(st.m > 0); assert.equal(st.maxCombo >= 0, true); assert.equal(st.daily, null);
});
test('daily run: one seed per UTC day, same course for everyone', () => {
  assert.equal(dayKey(Date.UTC(2026, 11, 23, 23, 59)), '2026-12-23');
  assert.equal(dailySeed('2026-12-23'), dailySeed('2026-12-23'));
  assert.notEqual(dailySeed('2026-12-23'), dailySeed('2026-12-24'));
  const run = () => { const g = newGame(1, [], 'bed', 0, mulberry32(dailySeed('2026-12-23'))); for (let i = 0; i < 300; i++) { g.lives = 9; stepGame(g, 120, 68, 0.05); } return g.ents.map(e => `${e.type}${Math.round(e.x)}`).join(); };
  assert.equal(run(), run());
});
test('daily best is kept per day and resets the next day', () => {
  const s = freshSave();
  assert.equal(payout(s, 'dart', 500, 0, stats({ score: 500, daily: '2026-12-23' })).daily.newBest, true);
  assert.equal(payout(s, 'dart', 300, 0, stats({ score: 300, daily: '2026-12-23' })).daily.best, 500);
  assert.equal(payout(s, 'dart', 100, 0, stats({ score: 100, daily: '2026-12-24' })).daily.best, 100);
});
test('payout reports newly unlocked achievements', () => {
  const s = freshSave();
  assert.deepEqual(payout(s, 'dart', 6000, 0, stats({ score: 6000 })).unlocked.map(a => a.id).sort(), ['first', 'pts5k']);
});
test('colours: bought with nectar, cycled, applied to the guardian', () => {
  const s = freshSave(); s.nectar = 100;
  assert.equal(colourOf(s, 'dart'), 0);
  assert.match(buyColour(s, 'dart'), /unlocked meadow/); assert.equal(s.nectar, 100 - COLOURS[1].cost); assert.equal(colourOf(s, 'dart'), 1);
  assert.match(buyColour(s, 'dart'), /need \d+ nectar/);
  nextColour(s, 'dart'); assert.equal(colourOf(s, 'dart'), 0); nextColour(s, 'dart'); assert.equal(colourOf(s, 'dart'), 1);
  assert.ok(s.achievements.colour);
  const pal = CHARS[0].pal, k = Object.keys(pal).find(k => pal[k][0] !== 0x161b22);
  assert.notEqual(skinPal(pal, 1)[k][0], pal[k][0]); assert.deepEqual(skinPal(pal, 0), pal);
});
test('setupRun applies the daily seed and colour; gameFor uses them', () => {
  const s = freshSave(); s.nectar = 999; buyColour(s, 'hum');
  const g = gameFor(s, 1, undefined, { daily: '2026-12-23' });
  assert.equal(g.daily, '2026-12-23'); assert.notDeepEqual(g.ch.pal, CHARS[1].pal);
  const g2 = gameFor(s, 1, undefined, { daily: '2026-12-23' });
  for (let i = 0; i < 200; i++) { g.lives = g2.lives = 9; stepGame(g, 120, 68, 0.05); stepGame(g2, 120, 68, 0.05); }
  assert.equal(g.score, g2.score);
  g.over = true; assert.ok(finishGame(g, s).daily);
});
