import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, stepGame, steer, ability, agentAssist, addEntity, CHARS, pauseRun, pauseKey, pauseOptions } from '../src/game/runner.mjs';
import { mulberry32 } from '../src/game/rng.mjs';
import { BIOME_LEN } from '../src/game/world-draw.mjs';

const W = 120, H2 = 68;
const fresh = (ci = 0, seed = 42) => { const g = newGame(ci, [], 'bed', 0, mulberry32(seed)); stepGame(g, W, H2, 0.001); g.nextPat = 1e9; g.nextPower = 1e9; return g; };
const onPlayer = (g, type, extra) => addEntity(g, type, g.px + 2, g.py + 1, extra);

test('mulberry32 is deterministic', () => {
  const a = mulberry32(1), b = mulberry32(1);
  assert.equal(a(), b()); assert.ok(a() >= 0 && a() < 1);
});
test('the world scrolls, speeds up and spawns things', () => {
  const g = newGame(1, [], 'bed', 0, mulberry32(7));
  let maxEnts = 0, maxSpeed = 0;
  for (let i = 0; i < 1200; i++) { stepGame(g, W, H2, 0.05); maxEnts = Math.max(maxEnts, g.ents.length); maxSpeed = Math.max(maxSpeed, g.speed); }
  assert.ok(g.cam > 0); assert.ok(maxSpeed > 34); assert.ok(maxEnts > 0);
});
test('a wasp costs one heart, then you are briefly untouchable', () => {
  const g = fresh(), lives = g.lives;
  onPlayer(g, 'wasp', { vx: 0, amp: 0, base: 0 }); stepGame(g, W, H2, 0.001);
  assert.equal(g.lives, lives - 1); assert.ok(g.inv > 0);
  onPlayer(g, 'wasp', { vx: 0, amp: 0, base: 0 }); stepGame(g, W, H2, 0.001);
  assert.equal(g.lives, lives - 1);
});
test('a shield absorbs a hit', () => {
  const g = fresh(), lives = g.lives; g.fx.shield = 5;
  onPlayer(g, 'bramble'); stepGame(g, W, H2, 0.001);
  assert.equal(g.lives, lives); assert.equal(g.fx.shield, 0);
});
test('dashing smashes hazards', () => {
  const g = fresh(0), lives = g.lives;
  ability(g); onPlayer(g, 'wasp', { vx: 0, amp: 0, base: 0 }); stepGame(g, W, H2, 0.001);
  assert.equal(g.lives, lives); assert.equal(g.smashed, 1);
  assert.ok(!g.ents.some(e => e.type === 'wasp'));
});
test('pollen scores 10; a streak multiplies from the 5th pickup', () => {
  const g = fresh(); const s0 = g.score;
  onPlayer(g, 'pollen'); stepGame(g, W, H2, 0.001);
  assert.equal(g.score - s0, 10); assert.equal(g.caught, 1);
  for (let i = 0; i < 3; i++) { onPlayer(g, 'pollen'); stepGame(g, W, H2, 0.001); }
  const s4 = g.score; onPlayer(g, 'pollen'); stepGame(g, W, H2, 0.001);
  assert.equal(g.score - s4, 20);
});
test('a web slows you but costs no heart', () => {
  const g = fresh(), lives = g.lives;
  onPlayer(g, 'web'); stepGame(g, W, H2, 0.001);
  assert.ok(g.stuck > 0); assert.equal(g.lives, lives);
});
test('a commit by your agent pays 250 and drops a golden seed', () => {
  const g = fresh(), s0 = g.score;
  agentAssist(g, { agent: 'claude', kind: 'commit' });
  assert.equal(g.score - s0, 250);
  assert.ok(g.ents.some(e => e.type === 'power' && e.kind === 'golden'));
});
test('entering a new area pays 200', () => {
  const g = fresh(), s0 = g.score;
  g.cam = BIOME_LEN - g.px - 0.01; stepGame(g, W, H2, 0.01);
  assert.equal(g.biome, 1); assert.ok(g.score - s0 >= 200);
});
test('losing the last heart ends the run and freezes the score', () => {
  const g = fresh(); g.lives = 1;
  onPlayer(g, 'spider', { anchor: g.py + 1, span: 0, sp: 0 }); stepGame(g, W, H2, 0.001);
  assert.equal(g.over, true);
  const s = g.score; for (let i = 0; i < 20; i++) stepGame(g, W, H2, 0.05);
  assert.equal(g.score, s);
});
test('same seed + same inputs = same run', () => {
  const run = () => { const g = newGame(2, [], 'b', 0, mulberry32(99)); for (let i = 0; i < 600; i++) { if (i % 10 === 0) steer(g, 0, i % 20 ? 1 : -1); if (i % 50 === 0) ability(g); stepGame(g, W, H2, 0.05); } return [g.score, g.cam, g.lives]; };
  assert.deepEqual(run(), run());
});
test('three guardians with distinct abilities', () => {
  assert.deepEqual(CHARS.map(c => c.ability), ['DASH', 'ZIP', 'SONAR']);
});

test('a pause from the agent survives the keys you fly with, then offers: Enter keeps playing, b goes back', () => {
  const g = fresh();
  pauseRun(g, 'claude finished · app', 1000, { agent: true });
  assert.equal(pauseKey(g, 1050, {}), null, 'an arrow key mid-flight must not dismiss it');
  assert.equal(pauseKey(g, 1050, { enter: true }), null, 'not even Enter, in the first moment');
  assert.equal(pauseKey(g, 1050, { back: true }), null);
  assert.equal(pauseKey(g, 5000, {}), null);
  assert.equal(g.paused, 'claude finished · app');
  assert.deepEqual(pauseOptions(g).map(o => o.key), ['enter', 'b']);
  assert.equal(pauseKey(g, 5000, { back: true }), 'back');
  assert.equal(g.paused, 'claude finished · app', 'going back ends the run; the caller does that');
  assert.equal(pauseKey(g, 5000, { enter: true }), 'resume');
  assert.equal(g.paused, null);
});

test('a pause you made with p resumes on any key', () => {
  const g = fresh();
  pauseRun(g, 'paused', 1000);
  assert.deepEqual(pauseOptions(g).map(o => o.key), ['any key']);
  assert.equal(pauseKey(g, 1001, {}), 'resume');
  assert.equal(g.paused, null);
});

test('the pause card draws every option inside a box', async () => {
  const { Canvas } = await import('../src/game/canvas.mjs');
  const { drawPause } = await import('../src/game/screens.mjs');
  const g = fresh(), cv = new Canvas(100, 60);
  pauseRun(g, 'claude finished · app', 0, { agent: true });
  drawPause(cv, g);
  const text = [...cv.ov.values()].map(v => v[0]).join('');
  for (const w of ['claude', 'finished', 'enter', 'keep', 'playing', 'back']) assert.ok(text.replace(/\s/g, '').includes(w), w);
});

// ── the living garden in a run ──
const flyFor = (g, seconds) => { for (let i = 0; i < seconds * 20; i++) { stepGame(g, W, H2, 0.05); g.lives = 3; g.inv = 1; } };
const aphidsSeen = g => g.aphidsSpawned;

test('a run over a bed with pests sends that many aphids to catch; none without pests', () => {
  const g = newGame(0, [{ g: 3, v: 0 }], 'bed', 0, mulberry32(7), { pests: 3 });
  flyFor(g, 120);
  assert.equal(aphidsSeen(g), 3);
  const clean = newGame(0, [{ g: 3, v: 0 }], 'bed', 0, mulberry32(7));
  flyFor(clean, 120);
  assert.equal(aphidsSeen(clean), 0);
});

test('catching an aphid counts it', () => {
  const g = fresh();
  onPlayer(g, 'aphid');
  stepGame(g, W, H2, 0.05);
  assert.equal(g.aphids, 1);
});

test('aphids never change the course: the same seed lays the same hazards with or without pests', () => {
  const course = pests => {
    const g = newGame(0, [], 'bed', 0, mulberry32(99), { pests });
    const seen = [];
    for (let i = 0; i < 1200; i++) { stepGame(g, W, H2, 0.05); g.lives = 3; g.inv = 1; for (const e of g.ents) if (e.type !== 'aphid' && !e.seen) { e.seen = true; seen.push(`${e.type}@${Math.round(g.cam)}`); } }
    return seen;
  };
  assert.deepEqual(course(5), course(0));
});

test('a bed with 7 slots puts all 7 plants in the first area', () => {
  const plants = Array.from({ length: 7 }, (_, v) => ({ g: 4, v }));
  assert.equal(newGame(0, plants, 'bed', 0, mulberry32(1)).garden.length, 7);
});

test('the first area shows wilting and pests on the plants they belong to', () => {
  const g = newGame(0, [{ g: 3, v: 0 }, { g: 3, v: 1 }], 'bed', 0, mulberry32(1), { pests: 1, wilting: true });
  assert.deepEqual(g.garden.map(p => [p.pest, p.wilt]), [[true, true], [false, true]]);
});
