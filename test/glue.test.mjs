import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshSave } from '../src/store.mjs';
import { applyEvents } from '../src/world.mjs';
import { gameFor, finishGame, gardenView, targetPlants } from '../src/glue.mjs';

const T0 = Date.parse('2026-12-16T10:00:00Z');
const seeded = () => { const s = freshSave(); applyEvents(s, [{ t: T0, agent: 'claude', project: 'proj', kind: 'prompt' }, { t: T0 + 1, agent: 'claude', project: 'proj', kind: 'commit' }]); return s; };

test('a run flies over the most recent bed with plants', () => {
  const g = gameFor(seeded(), 0);
  assert.equal(g.bedName, 'proj'); assert.equal(g.garden.length, 1);
  assert.equal(gameFor(freshSave(), 1).bedName, 'practice bed');
});
test('finishing pays score/25 nectar, records the best and feeds real plants, once', () => {
  const s = seeded(), g = gameFor(s, 2), g0 = s.beds.proj.plants[0].g;
  g.score = 260; g.caught = 4; g.over = true;
  { const r = finishGame(g, s); assert.deepEqual([r.nectar, r.newBest], [10, true]); }
  assert.equal(s.nectar, 10); assert.equal(s.bests.nox, 260); assert.equal(s.totals.caught, 4);
  assert.ok(s.beds.proj.plants[0].g > g0);
  finishGame(g, s); assert.equal(s.nectar, 10);
  const g2 = gameFor(s, 2); g2.score = 100;
  assert.equal(finishGame(g2, s).newBest, false);
});
test('gardenView summarises beds without leaking the save', () => {
  const s = seeded(); s.beds.proj.plants[0].g = 4;
  const v = gardenView(s, T0 + 1000, {});
  assert.equal(v.beds[0].name, 'proj'); assert.equal(v.beds[0].fruit, 1); assert.equal(v.beds[0].agent, 'claude');
  assert.deepEqual(Object.keys(v.totals).sort(), ['compost', 'seeds', 'sun', 'water']);
  assert.equal(v.night, null);
  assert.ok(gardenView(s, T0, { demoAt: T0 }).night);
});

test('a bed with bought slots shows all its plants', () => {
  const s = freshSave();
  applyEvents(s, Array.from({ length: 7 }, (_, i) => ({ t: Date.now() + i, agent: 'claude', project: 'p', kind: 'prompt' })));
  assert.equal(gardenView(s, Date.now()).beds[0].plants.length, 5);
  s.beds.p.slots = 7;
  applyEvents(s, [0, 1].map(i => ({ t: Date.now() + 3600e3 + i, agent: 'claude', project: 'p', kind: 'prompt' })));
  assert.equal(gardenView(s, Date.now()).beds[0].plants.length, 7);
  assert.equal(targetPlants(s).length, 7);
});

test('the garden view carries the heatmap, streak, season, and each bed\'s wilting, pests and slots', async () => {
  const { localDay, dayAdd, HEATMAP_WEEKS } = await import('../src/living.mjs');
  const now = Date.parse('2026-12-24T12:00:00Z'), today = localDay(now);
  const s = freshSave();
  applyEvents(s, [{ t: now, agent: 'claude', project: 'p', kind: 'prompt' }]);
  applyEvents(s, [{ t: now - 6 * 864e5, agent: 'claude', project: 'q', kind: 'prompt' }]);
  s.decayFrom = dayAdd(today, -30);
  s.beds.q.pests = 2;
  const v = gardenView(s, now);
  assert.equal(v.heatmap.days.length, HEATMAP_WEEKS * 7);
  assert.deepEqual(v.streak, { n: 1, mult: 1 + 1 / 30, dew: 0 });
  assert.equal(v.season, 'winter');
  assert.equal(gardenView(s, now, { south: true }).season, 'summer');
  const q = v.beds.find(b => b.name === 'q'), p = v.beds.find(b => b.name === 'p');
  assert.deepEqual([q.wilting, q.pests, q.slots], [6, 2, 5]);
  assert.deepEqual([p.wilting, p.pests], [0, 0]);
});

test('a run flies over the bed with the most pests, or the one you pick', async () => {
  const { runBeds } = await import('../src/glue.mjs');
  const s = seeded();
  applyEvents(s, [{ t: T0 - 864e5, agent: 'claude', project: 'buggy', kind: 'prompt' }]);
  s.beds.buggy.pests = 2;
  assert.deepEqual(runBeds(s), ['buggy', 'proj']);
  assert.equal(gameFor(s, 0).bedName, 'buggy');
  assert.equal(gameFor(s, 0, undefined, { bed: 'proj' }).bedName, 'proj');
  assert.equal(gameFor(s, 0, undefined, { bed: 'nope' }).bedName, 'buggy', 'an unknown bed falls back to the default');
  assert.equal(gameFor(s, 0).pests, 2);
});

test('aphids caught in a run clear that bed\'s pests and count in the record', async () => {
  const { payout } = await import('../src/glue.mjs');
  const s = seeded();
  applyEvents(s, [{ t: T0 - 864e5, agent: 'claude', project: 'buggy', kind: 'prompt' }]);
  s.beds.buggy.pests = 3;
  payout(s, 'dart', 100, 0, { char: 'dart', score: 100, m: 0, caught: 0, smashed: 0, nearMiss: 0, maxCombo: 0, biome: 0, daily: null, bed: 'buggy', aphids: 2 });
  assert.equal(s.beds.buggy.pests, 1);
  assert.equal(s.record.pestsCaught, 2);
  payout(s, 'dart', 100, 0, { char: 'dart', score: 100, m: 0, caught: 0, smashed: 0, nearMiss: 0, maxCombo: 0, biome: 0, daily: null, bed: 'buggy', aphids: 9 });
  assert.equal(s.beds.buggy.pests, 0);
  assert.equal(s.record.pestsCaught, 3, 'only pests that were there count');
});

test('garden view: every agent on a long turn, the longest time', async () => {
  const { freshSave } = await import('../src/store.mjs');
  const { applyEvents } = await import('../src/world.mjs');
  const now = Date.now(), s = freshSave();
  applyEvents(s, [{ t: now - 200e3, agent: 'claude', project: 'a', kind: 'prompt' }, { t: now - 90e3, agent: 'antigravity', project: 'b', kind: 'prompt' }, { t: now - 5e3, agent: 'claude', project: 'a', kind: 'busy' }]);
  assert.deepEqual(gardenView(s, now).longTurn, { agents: ['claude', 'antigravity'], ms: 200e3 });
});
