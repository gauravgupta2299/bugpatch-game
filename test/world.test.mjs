import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshSave } from '../src/store.mjs';
import { SEASON_GROWTH } from '../src/game/season.mjs';
import { applyEvents, tick, activeNight, harvest, bedsByRecency, bedStatus, statusLine, longTurn, longTurns, agentsOf, MAX_PLANTS } from '../src/world.mjs';

const H = 3600e3, T0 = Date.parse('2026-12-16T10:00:00Z');
const ev = (kind, i = 0, extra = {}) => ({ t: T0 + i * 1000, agent: 'claude', project: 'p', kind, ...extra });

test('prompts plant up to 5 plants, then bank seeds; capped at 10 per hour', () => {
  const s = freshSave();
  applyEvents(s, Array.from({ length: 11 }, (_, i) => ev('prompt', i)));
  assert.equal(s.beds.p.plants.length, MAX_PLANTS);
  assert.equal(s.beds.p.seeds, 5);
});
test('edits are capped at 30 per bed per hour', () => {
  const s = freshSave();
  applyEvents(s, [ev('prompt'), ...Array.from({ length: 40 }, (_, i) => ev('edit', i + 1))]);
  assert.equal(s.beds.p.water, 30);
});
test('commit blooms a plant', () => {
  const s = freshSave();
  applyEvents(s, [ev('prompt'), ev('commit', 1)]);
  assert.ok(s.beds.p.plants[0].g >= 3);
});
test('ok after rate_limited clears the limit', () => {
  const s = freshSave();
  applyEvents(s, [ev('rate_limited', 0, { until: T0 + 5 * H })]);
  assert.ok(activeNight(s, T0 + H));
  applyEvents(s, [ev('ok', 10)]);
  assert.equal(activeNight(s, T0 + H), null);
});
test('night ends by the clock', () => {
  const s = freshSave();
  applyEvents(s, [ev('rate_limited', 0, { until: T0 + 2 * H })]);
  assert.equal(activeNight(s, T0 + 3 * H), null);
});
test('demo night lasts 90 minutes from demoAt', () => {
  assert.equal(activeNight(freshSave(), T0 + 60e3, T0).until, T0 + 90 * 60e3);
});
test('offline growth is capped at 12h; a clock going backwards adds nothing', () => {
  const s = freshSave(); applyEvents(s, [ev('prompt'), ev('commit', 1)]);
  const g0 = s.beds.p.plants[0].g;
  s.lastTick = T0 - 72 * H; tick(s, T0);
  const grown = s.beds.p.plants[0].g - g0;
  assert.ok(grown > 0 && grown <= 0.03 * 12 + 1e-9, String(grown));
  const g1 = s.beds.p.plants[0].g; s.lastTick = T0 + H; tick(s, T0);
  assert.equal(s.beds.p.plants[0].g, g1);
});
test('seeds sprout on their own (g<1 gets +0.1/h, slower in winter)', () => {
  const s = freshSave(); applyEvents(s, [ev('prompt')]);
  s.lastTick = T0; tick(s, T0 + 10 * H / SEASON_GROWTH.winter); // T0 is in December
  assert.ok(s.beds.p.plants[0].g >= 1, String(s.beds.p.plants[0].g));
});
test('harvest turns fruit into buds and pays 5 nectar each', () => {
  const s = freshSave(); applyEvents(s, [ev('prompt'), ev('prompt', 1)]);
  s.beds.p.plants.forEach(p => { p.g = 4; });
  assert.equal(harvest(s), 2); assert.equal(s.nectar, 10);
  assert.ok(s.beds.p.plants.every(p => p.g === 2));
});
test('beds sort by recency; status reflects activity', () => {
  const s = freshSave();
  applyEvents(s, [{ ...ev('edit'), project: 'old' }, { ...ev('edit', 100), project: 'new' }]);
  assert.deepEqual(bedsByRecency(s).map(([n]) => n), ['new', 'old']);
  assert.equal(bedStatus(s.beds.new, s, T0 + 110e3), 'working…');
  assert.equal(bedStatus(s.beds.new, s, T0 + 3 * H), 'idle');
  applyEvents(s, [{ ...ev('needs_input', 200), project: 'new' }]);
  assert.equal(bedStatus(s.beds.new, s, T0 + 210e3), 'needs you');
});
test('statusLine mentions dawn during a limit', () => {
  const s = freshSave(); applyEvents(s, [ev('rate_limited', 0, { until: T0 + 2 * H })]);
  assert.match(statusLine(s, T0 + H), /dawn/);
  assert.match(statusLine(freshSave(), T0), /bugpatch/);
});

test('long turn: an agent busy for 30 s+ since your prompt is offered as a reason to play', () => {
  const s = freshSave(), t0 = Date.now() - 45e3;
  applyEvents(s, [{ t: t0, agent: 'claude', project: 'app', kind: 'prompt' }, { t: t0 + 40e3, agent: 'claude', project: 'app', kind: 'edit' }]);
  const lt = longTurn(s, t0 + 45e3);
  assert.deepEqual([lt.agent, lt.project], ['claude', 'app']); assert.ok(lt.ms >= 45e3);
  assert.match(statusLine(s, t0 + 45e3), /claude working 0m 45s/);
  assert.equal(longTurn(s, t0 + 20e3), null, 'too short');
  assert.equal(longTurn(s, t0 + 40e3 + 130e3), null, 'gone quiet');
  applyEvents(s, [{ t: t0 + 44e3, agent: 'claude', project: 'app', kind: 'turn_end' }]);
  assert.equal(longTurn(s, t0 + 45e3), null, 'turn over');
});
test('a project named like an Object.prototype key is an ordinary bed', () => {
  for (const project of ['constructor', 'toString', '__proto__']) {
    const s = freshSave();
    applyEvents(s, [{ t: Date.now(), agent: 'claude', project, kind: 'prompt' }]);
    assert.ok(Object.hasOwn(s.beds, project), project);
    assert.equal(s.beds[project].plants.length, 1);
    assert.equal(({}).lastT, undefined);
    assert.equal(JSON.parse(JSON.stringify(s)).beds[project].plants.length, 1);
  }
});

test('harvest replants a picked plant from a spare seed, as a new sprout', () => {
  const s = freshSave();
  applyEvents(s, Array.from({ length: 7 }, (_, i) => ev('prompt', i))); // 5 plants + 2 spare seeds
  s.beds.p.plants.forEach(p => { p.g = 4; });
  assert.equal(harvest(s), 5); assert.equal(s.nectar, 25);
  const g = s.beds.p.plants.map(p => p.g);
  assert.deepEqual(g.filter(x => x === 0).length, 2, 'two seeds became sprouts');
  assert.deepEqual(g.filter(x => x === 2).length, 3, 'the rest drop back to buds');
  assert.equal(s.beds.p.seeds, 0);
  assert.equal(s.beds.p.plants.length, MAX_PLANTS);
});

test('the statusline counts every bloom your commits made, not just plants blooming right now', () => {
  const s = freshSave(); s.lastTick = T0;
  applyEvents(s, [ev('prompt'), ev('commit', 1), ev('commit', 2), ev('commit', 3)]);
  s.beds.p.plants.forEach(p => { p.g = 4; }); // all ripe: none "in bloom" any more
  assert.match(statusLine(s, T0 + 10e3), /3 blooms · 1 ripe fruit/);
});

test('an echoed prompt (also in the logs) marks the turn but grows nothing', () => {
  const s = freshSave();
  applyEvents(s, [ev('prompt', 0, { echo: true })]);
  assert.equal(s.beds.p.plants.length, 0);
  assert.equal(s.beds.p.promptT, T0);
});

test('a recount only counts: no plant grows or appears, then the flag is cleared', () => {
  const s = freshSave(); s.recount = true;
  applyEvents(s, [ev('prompt', 0), ev('edit', 1), ev('test_pass', 2), ev('commit', 3)]);
  assert.deepEqual(s.beds.p.plants, []);
  assert.deepEqual([s.beds.p.water, s.beds.p.sun, s.beds.p.blooms], [1, 1, 1]);
  assert.equal(s.recount, undefined);
});

test('statusline: during a long turn the play offer becomes the link it is given', () => {
  const s = freshSave();
  applyEvents(s, [ev('prompt', 0), ev('edit', 5)]);
  const now = T0 + 45e3;
  assert.match(statusLine(s, now), /claude working 0m 45s: play while you wait$/);
  assert.match(statusLine(s, now, null, { play: l => `[${l}]` }), /claude is working 0m 45s · \[▶ Play in the meantime\]$/);
});

test('statusline with a play link: always there, "▶ Play" when idle, "Play in the meantime" from the start of a turn', () => {
  const s = freshSave(), play = l => `[${l}]`;
  assert.match(statusLine(s, T0, null, { play }), /nectar · \[▶ Play\]$/, 'idle, even with an empty garden');
  applyEvents(s, [ev('prompt', 0)]);
  assert.match(statusLine(s, T0 + 5e3, null, { play }), /claude is working 0m 05s · \[▶ Play in the meantime\]$/, 'no 30 s wait');
  applyEvents(s, [ev('turn_end', 20)]);
  assert.match(statusLine(s, T0 + 21e3, null, { play }), /nectar · \[▶ Play\]$/);
  assert.doesNotMatch(statusLine(s, T0 + 21e3), /Play/, 'plain status --line (shell prompts, tmux) stays as it was');
  assert.match(statusLine(s, T0 + 21e3, null, { play: () => null }), /nectar$/, 'no link yet (server starting): nothing');
});

test('a recount drops beds its history no longer names (e.g. a subfolder from before the repo had git), keeping older ones', () => {
  const s = freshSave(); s.recount = true;
  const old = T0 - 60 * 24 * H;
  s.beds.web = { plants: [{ g: 1, v: 0 }], blooms: 0, seeds: 0, water: 0, sun: 0, compost: 0, lastT: T0 - 1000, agent: 'claude' };
  s.beds.aiderbed = { plants: [], blooms: 0, seeds: 0, water: 0, sun: 0, compost: 0, lastT: T0 - 1000, agent: 'aider' };
  s.beds.ripe = { plants: [{ g: 4, v: 0 }], blooms: 0, seeds: 0, water: 0, sun: 0, compost: 0, lastT: T0 - 1000, agent: 'claude' };
  s.beds.ancient = { plants: [{ g: 4, v: 0 }], blooms: 0, seeds: 0, water: 0, sun: 0, compost: 0, lastT: old };
  applyEvents(s, [ev('prompt', 0)], T0 + 5000);
  assert.ok(s.beds.p);
  assert.equal(s.beds.web, undefined);
  assert.ok(s.beds.ancient, 'beds older than the history window were never re-read: kept');
  assert.ok(s.beds.aiderbed, 'a hook-only agent\'s bed is kept (its events are not re-read)');
  assert.ok(s.beds.ripe, 'a bed with ripe fruit is kept');
});

test('statusline: two agents on long turns are both named', () => {
  const s = freshSave();
  applyEvents(s, [ev('prompt', 0), ev('edit', 40), { ...ev('prompt', 10), agent: 'codex', project: 'q' }, { ...ev('edit', 41), agent: 'codex', project: 'q' }]);
  assert.match(statusLine(s, T0 + 45e3), /claude \+ codex working 0m 45s/);
});

test('busy ticks keep a long read-only turn live (link stays) but grow nothing and never undo a finished turn', () => {
  const s = freshSave();
  applyEvents(s, [ev('prompt', 0)]);
  const before = JSON.stringify(s.beds.p.plants);
  applyEvents(s, [ev('busy', 170), ev('busy', 290)]); // 5 minutes of reading, no edits
  assert.ok(longTurn(s, T0 + 300e3), 'still a live turn at 5 minutes');
  assert.equal(JSON.stringify(s.beds.p.plants), before);
  applyEvents(s, [ev('turn_end', 300), ev('busy', 300)]);
  assert.equal(longTurn(s, T0 + 301e3), null, 'a busy tick at the same moment does not reopen the turn');
});

test('a bed keeps every agent that worked in it, the most recent first', async () => {
  const s = freshSave();
  applyEvents(s, [ev('edit', 0, { agent: 'codex' }), ev('edit', 1), ev('prompt', 2, { agent: 'antigravity' }), ev('edit', 3)]);
  assert.deepEqual(agentsOf(s.beds.p), ['claude', 'antigravity', 'codex']);
  assert.equal(s.beds.p.agent, 'claude');
  const old = freshSave(); applyEvents(old, [ev('edit')]); delete old.beds.p.agents; // a bed from before
  assert.deepEqual(agentsOf(old.beds.p), ['claude']);
  applyEvents(s, [ev('edit', 4, { agent: '__proto__' })]);
  assert.equal(agentsOf(s.beds.p)[0], '__proto__');
});

test('statusline: one agent busy in two projects is still "is working"', () => {
  const s = freshSave(), now = T0 + 60e3;
  applyEvents(s, [ev('prompt', 0), ev('prompt', 1, { project: 'q' })]);
  const line = statusLine(s, now, null, { play: t => t });
  assert.match(line, /claude is working/);
});

test('a bed first seen through a step inside a turn still knows its agent', () => {
  const s = freshSave();
  applyEvents(s, [ev('busy', 0, { agent: 'codex' })]);
  assert.equal(s.beds.p.agent, 'codex');
  assert.equal(s.beds.p.lastKind, '', 'a step still never opens or closes a turn');
});

test('statusline inside one agent shows only that agent\'s turn; elsewhere it shows every agent', () => {
  const s = freshSave(), now = T0 + 60e3, play = t => t;
  applyEvents(s, [ev('prompt', 0), ev('prompt', 1, { agent: 'antigravity', project: 'q' })]);
  assert.match(statusLine(s, now, null, { play }), /claude \+ antigravity are working/);
  const agy = statusLine(s, now, null, { play, agent: 'antigravity' });
  assert.match(agy, /antigravity is working/);
  assert.doesNotMatch(agy, /claude/);
  const quiet = freshSave(); applyEvents(quiet, [ev('prompt', 0)]);
  const line = statusLine(quiet, now, null, { play, agent: 'antigravity' });
  assert.doesNotMatch(line, /claude/);
  assert.match(line, /▶ Play$/, 'nothing of its own running: the plain link');
});

test('a bed from before agents were kept keeps its old agent when another one works there', () => {
  const s = freshSave();
  applyEvents(s, [ev('prompt', 0, { agent: 'antigravity' })]);
  delete s.beds.p.agents; // as 0.7.0 saved it
  applyEvents(s, [ev('prompt', 1)]);
  assert.deepEqual(agentsOf(s.beds.p), ['claude', 'antigravity']);
});

test('two agents on long turns in one project are both named; one finishing leaves the other', () => {
  const s = freshSave(), now = T0 + 60e3;
  applyEvents(s, [ev('prompt', 0), ev('prompt', 5, { agent: 'antigravity' }), ev('busy', 50), ev('busy', 55, { agent: 'antigravity' })]);
  assert.deepEqual(longTurns(s, now).map(t => t.agent), ['claude', 'antigravity']);
  applyEvents(s, [ev('turn_end', 56)]);
  assert.deepEqual(longTurns(s, now).map(t => t.agent), ['antigravity']);
  const old = freshSave(); applyEvents(old, [ev('prompt', 0)]); delete old.beds.p.turns; // a bed from 0.7.0
  assert.deepEqual(longTurns(old, now).map(t => t.agent), ['claude']);
  const odd = freshSave(); applyEvents(odd, [ev('prompt', 0, { agent: '__proto__' })]);
  assert.deepEqual(longTurns(odd, now).map(t => t.agent), ['__proto__']);
});
