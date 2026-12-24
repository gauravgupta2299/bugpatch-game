process.env.TZ = 'UTC'; // calendar days are local: pin the zone so the tests mean the same everywhere
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { freshSave } = await import('../src/store.mjs');
const { applyEvents } = await import('../src/world.mjs');
const L = await import('../src/living.mjs');

const at = (day, h = 12) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00Z`);
const ev = (day, kind = 'edit', extra = {}) => ({ t: at(day), agent: 'claude', project: 'p', kind, ...extra });

// ── Task 1: calendar days and the activity record ──
test('localDay, dayAdd and dayDiff: plain calendar arithmetic, across months and years', () => {
  assert.equal(L.localDay(at('2026-12-24', 23)), '2026-12-24');
  assert.equal(L.dayAdd('2026-12-31', 1), '2027-01-01');
  assert.equal(L.dayAdd('2026-03-01', -1), '2026-02-28');
  assert.equal(L.dayDiff('2026-12-24', '2027-01-03'), 10);
  assert.equal(L.dayDiff('2026-12-24', '2026-12-24'), 0);
});

test('dayAdd and dayDiff stay whole days across a daylight-saving change', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'Europe/Berlin'; // clocks went forward on 29 Mar 2026
  try {
    assert.equal(L.dayAdd('2026-03-28', 2), '2026-03-30');
    assert.equal(L.dayDiff('2026-03-28', '2026-03-30'), 2);
  } finally { process.env.TZ = tz; }
});

test('each counted agent event marks its day and its bed', () => {
  const s = freshSave();
  applyEvents(s, [ev('2026-12-20', 'prompt'), ev('2026-12-20', 'edit'), ev('2026-12-22', 'commit')]);
  assert.deepEqual(s.days, { '2026-12-20': 2, '2026-12-22': 1 });
  assert.equal(s.beds.p.lastDay, '2026-12-22');
});

test('only agent work counts: busy ticks, echoed hook prompts, turn ends and capped events do not', () => {
  const s = freshSave();
  applyEvents(s, [ev('2026-12-20', 'busy'), ev('2026-12-20', 'prompt', { echo: true }), ev('2026-12-20', 'turn_end'), ev('2026-12-20', 'needs_input')]);
  assert.deepEqual(s.days, {});
  const many = Array.from({ length: 40 }, () => ev('2026-12-21', 'edit')); // 30 an hour count
  applyEvents(s, many);
  assert.equal(s.days['2026-12-21'], 30);
});

test('days older than a year (DAYS_KEPT) are dropped', () => {
  const s = freshSave();
  applyEvents(s, [ev('2025-01-01'), ev('2026-12-24')]);
  assert.deepEqual(Object.keys(s.days), ['2026-12-24']);
});

test('heatmap: HEATMAP_WEEKS of days ending today, levels 0 to 4 by your own busy days', () => {
  const s = freshSave();
  s.days = { '2026-12-24': 40, '2026-12-23': 1, '2026-12-22': 10, '2026-12-21': 20, '2026-12-20': 5 };
  const h = L.heatmap(s, '2026-12-24');
  assert.equal(h.days.length, L.HEATMAP_WEEKS * 7);
  assert.equal(h.days.at(-1).day, '2026-12-24');
  assert.equal(h.days[0].day, L.dayAdd('2026-12-24', -(L.HEATMAP_WEEKS * 7 - 1)));
  const lv = Object.fromEntries(h.days.map(d => [d.day, d.level]));
  assert.equal(lv['2026-12-24'], 4);
  assert.equal(lv['2026-12-23'], 1);
  assert.equal(lv['2026-12-19'], 0);
  assert.ok(lv['2026-12-22'] > lv['2026-12-23'] && lv['2026-12-21'] >= lv['2026-12-22']);
  assert.equal(h.max, 40);
  assert.deepEqual(L.heatmap(freshSave(), '2026-12-24').days.map(d => d.level).filter(Boolean), [], 'an empty history is all level 0');
});

// ── Task 2: streak, dew drops, the streak bonus ──
const activeOn = (s, ...days) => { for (const d of days) s.days[d] = 3; };
const run = (from, n) => Array.from({ length: n }, (_, i) => L.dayAdd(from, i));

test('streak counts back from today; a quiet today does not break it until the day closes', () => {
  const s = freshSave();
  activeOn(s, '2026-12-21', '2026-12-22', '2026-12-23');
  assert.equal(L.streakOf(s, '2026-12-23'), 3);
  assert.equal(L.streakOf(s, '2026-12-24'), 3, 'today not active yet');
  assert.equal(L.streakOf(s, '2026-12-25'), 0, 'a whole day missed');
  assert.equal(L.streakOf(freshSave(), '2026-12-24'), 0);
});

test('a missed day spends a dew drop when you come back, and the streak survives', () => {
  const s = freshSave();
  activeOn(s, '2026-12-21', '2026-12-22', '2026-12-24');
  s.dew = 1;
  L.closeDay(s, '2026-12-23');
  assert.equal(s.dew, 1, 'nothing spent while you might not come back');
  assert.equal(L.streakOf(s, '2026-12-24'), 4, 'the drop you hold already covers the gap');
  L.closeDay(s, '2026-12-24');
  assert.equal(s.dew, 0);
  assert.deepEqual(s.frozen, ['2026-12-23']);
  assert.equal(L.streakOf(s, '2026-12-24'), 4);
  L.closeDay(s, '2026-12-25'); // no drop left: the gap stays a gap
  assert.equal(L.streakOf(s, '2026-12-26'), 0);
});

test('dew drops are kept when the break is longer than they can cover', () => {
  const s = freshSave();
  activeOn(s, '2026-12-10', '2026-12-11', '2026-12-19');
  s.dew = 2;
  for (const d of run('2026-12-12', 8)) L.closeDay(s, d);
  assert.equal(s.dew, 2);
  assert.deepEqual(s.frozen, []);
  assert.equal(L.streakOf(s, '2026-12-19'), 1);
});

test('a quiet day you can still cover keeps the streak showing', () => {
  const s = freshSave();
  activeOn(s, '2026-12-20', '2026-12-21', '2026-12-22');
  s.dew = 1;
  assert.equal(L.streakOf(s, '2026-12-24'), 4, 'yesterday missed, today not over: the drop you hold covers it');
  s.dew = 0;
  assert.equal(L.streakOf(s, '2026-12-24'), 0);
});

test('a missed day with no streak before it spends nothing', () => {
  const s = freshSave();
  s.dew = 2;
  L.closeDay(s, '2026-12-23');
  assert.equal(s.dew, 2);
  assert.deepEqual(s.frozen, []);
});

test('a dew drop is earned every DEW_EVERY streak days, holding at most DEW_MAX', () => {
  const s = freshSave();
  const days = run('2026-11-01', 3 * L.DEW_EVERY);
  activeOn(s, ...days);
  const held = [];
  for (const d of days) { L.closeDay(s, d); held.push(s.dew); }
  assert.equal(held[L.DEW_EVERY - 2], 0);
  assert.equal(held[L.DEW_EVERY - 1], 1);
  assert.equal(held[2 * L.DEW_EVERY - 1], 2);
  assert.equal(held.at(-1), L.DEW_MAX);
  assert.equal(s.record.bestStreak, 3 * L.DEW_EVERY);
});

test('streak bonus: ×1 at 0 days, ×1.5 at 15, ×2 at STREAK_CAP and beyond', () => {
  const s = freshSave();
  assert.equal(L.streakMult(s, '2026-12-24'), 1);
  activeOn(s, ...run('2026-12-10', 15));
  assert.equal(L.streakMult(s, '2026-12-24'), 1.5);
  activeOn(s, ...run('2026-10-01', 90));
  assert.equal(L.streakMult(s, '2026-12-24'), 2);
});

test('the streak bonus multiplies growth from agent events, run nectar and harvest nectar', async () => {
  const { harvest } = await import('../src/world.mjs');
  const { payout } = await import('../src/glue.mjs');
  const { RIPE } = await import('../src/game/art.mjs');
  const today = L.localDay(Date.now());
  const s = freshSave();
  activeOn(s, ...run(L.dayAdd(today, -14), 15)); // 15 days → ×1.5
  s.beds.p = { plants: [{ g: 0, v: 0 }], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: 'claude', lastT: 0, lastKind: '', lastDay: '' };
  applyEvents(s, [{ t: Date.now(), agent: 'claude', project: 'p', kind: 'edit' }]);
  assert.equal(s.beds.p.plants[0].g, 0.25 * 1.5);
  s.beds.p.plants[0].g = RIPE;
  s.nectar = 0;
  harvest(s);
  assert.equal(s.nectar, Math.floor(5 * 1.5));
  s.nectar = 0;
  payout(s, 'dart', 1000);
  assert.equal(s.nectar, Math.floor(1000 / 25 * 1.5));
});

// ── Task 3: the daily step: wilting, rot, pests, fallow ──
const { tick } = await import('../src/world.mjs');
const { RIPE, BLOOM, MAX_PLANTS } = await import('../src/game/art.mjs');
// A garden whose bed `p` was last worked on `last`, with decay counted from long before.
function garden(last, stages = [RIPE, RIPE, RIPE, RIPE, RIPE]) {
  const s = freshSave();
  applyEvents(s, [ev(last, 'edit')]);
  s.beds.p.plants = stages.map((g, v) => ({ g, v }));
  Object.assign(s, { decayFrom: '2026-01-01', dayDone: last });
  return s;
}
const stepTo = (s, day) => L.stepDays(s, at(day));
const stages = s => s.beds.p.plants.map(p => p.g);

test('the first step after an upgrade only starts the clock: old quiet beds do not wilt', () => {
  const s = freshSave();
  applyEvents(s, [ev('2026-11-01', 'edit')]);
  s.beds.p.plants = [{ g: RIPE, v: 0 }];
  L.stepDays(s, at('2026-12-24'));
  assert.equal(s.decayFrom, '2026-12-24');
  assert.equal(s.dayDone, '2026-12-23');
  L.stepDays(s, at('2026-12-26')); // two quiet days since the upgrade: still grace
  assert.deepEqual(stages(s), [RIPE]);
});

test('grace: two quiet days change nothing', () => {
  const s = garden('2026-12-01');
  stepTo(s, '2026-12-04'); // closes the 2nd and 3rd: idle days 1 and 2
  assert.deepEqual(stages(s), [RIPE, RIPE, RIPE, RIPE, RIPE]);
  assert.equal(s.beds.p.wiltFrom, undefined);
});

test('the third quiet day takes half a stage from every plant, and ripe fruit rots', () => {
  const s = garden('2026-12-01', [RIPE, 2, 1]);
  const compost = s.beds.p.compost;
  stepTo(s, '2026-12-05');
  assert.deepEqual(stages(s), [RIPE - L.WILT_PER_DAY, 2 - L.WILT_PER_DAY, 1 - L.WILT_PER_DAY]);
  assert.equal(s.beds.p.compost, compost + 1, 'the fruit rotted');
  assert.deepEqual(s.beds.p.wiltFrom.map(p => p.g), [RIPE, 2, 1], 'the stages before wilting, for revive');
});

test('a ripe bed is bare within 10 quiet days (pests from day 5 speed it up)', () => {
  const s = garden('2026-12-01');
  stepTo(s, '2026-12-08'); // idle days 1..6
  assert.equal(s.beds.p.plants.length, MAX_PLANTS);
  stepTo(s, '2026-12-12'); // idle day 10
  assert.equal(s.beds.p.plants.length, 0);
});

test('pests arrive on the 5th quiet day, one more each day, never more than the bed has slots', () => {
  const s = garden('2026-12-01');
  stepTo(s, '2026-12-06');
  assert.equal(s.beds.p.pests, 0);
  stepTo(s, '2026-12-07');
  assert.equal(s.beds.p.pests, 1);
  stepTo(s, '2026-12-08');
  assert.equal(s.beds.p.pests, 2);
  stepTo(s, '2026-12-30');
  assert.equal(s.beds.p.pests, L.slotsOf(s.beds.p));
});

test('an infested plant does not grow and wilts twice as fast', () => {
  const s = garden('2026-12-01', [2, 2]);
  s.beds.p.pests = 1;
  stepTo(s, '2026-12-05');
  assert.deepEqual(stages(s), [2 - 2 * L.WILT_PER_DAY, 2 - L.WILT_PER_DAY]);
  applyEvents(s, [ev('2026-12-05', 'test_fail'), ev('2026-12-05', 'commit')]);
  assert.equal(s.beds.p.plants[0].g, 2 - 2 * L.WILT_PER_DAY, 'agent work skips it');
  const g = s.beds.p.plants[0].g;
  tick(s, at('2026-12-05', 13));
  tick(s, at('2026-12-05', 20));
  assert.equal(s.beds.p.plants[0].g, g, 'time skips it');
});

test('an active day stops wilting and drives one pest away, even without tests', () => {
  const s = garden('2026-12-01', [2, 2]);
  s.beds.p.pests = 2;
  stepTo(s, '2026-12-05');
  applyEvents(s, [ev('2026-12-05', 'prompt')]);
  const before = stages(s);
  stepTo(s, '2026-12-06');
  assert.equal(s.beds.p.pests, 1);
  assert.deepEqual(stages(s), before);
  assert.equal(s.beds.p.wiltFrom, undefined);
});

test('a passing test drives a pest away', () => {
  const s = garden('2026-12-01', [2, 2]);
  s.beds.p.pests = 2;
  applyEvents(s, [ev('2026-12-05', 'test_pass')]);
  assert.equal(s.beds.p.pests, 1);
});

test('a laptop closed for 10 days catches up exactly once', () => {
  const s = garden('2026-12-01');
  tick(s, at('2026-12-12'));
  const after = JSON.stringify(s.beds);
  assert.equal(s.beds.p.plants.length, 0);
  tick(s, at('2026-12-12', 18));
  assert.equal(JSON.stringify(s.beds), after);
});

test('two windows ticking at the same moment give the same garden', () => {
  const a = garden('2026-12-01'), b = structuredClone(a); // one save, two copies (two fresh saves differ in `created`)
  tick(a, at('2026-12-08')); tick(b, at('2026-12-08')); tick(b, at('2026-12-08'));
  assert.deepEqual(a, b);
});

test('time growth stops while a bed wilts, and goes on in a bed in its grace days', () => {
  const s = garden('2026-12-01', [1, 1]);
  s.lastTick = at('2026-12-03');
  tick(s, at('2026-12-03', 18));
  assert.ok(s.beds.p.plants[0].g > 1, 'grace: still growing');
  const s2 = garden('2026-12-01', [2, 2]);
  s2.lastTick = at('2026-12-06');
  tick(s2, at('2026-12-06', 18));
  assert.deepEqual(stages(s2), [2 - 2 * L.WILT_PER_DAY, 2 - 2 * L.WILT_PER_DAY], 'wilting: only the wilt');
});

test('a bare bed quiet for FALLOW_DAYS leaves the garden for the record', () => {
  const s = garden('2026-11-01', []);
  s.beds.p.blooms = 7;
  stepTo(s, L.dayAdd('2026-11-01', L.FALLOW_DAYS));
  assert.ok(s.beds.p, 'not yet');
  stepTo(s, L.dayAdd('2026-11-01', L.FALLOW_DAYS + 1));
  assert.equal(s.beds.p, undefined);
  assert.equal(s.record.beds.p.blooms, 7);
  assert.equal(s.record.beds.p.last, '2026-11-01');
});

// ── Task 5: the nectar shop and the record ──
const { harvest } = await import('../src/world.mjs');
const { VARIETIES } = await import('../src/game/art.mjs');
const offer = (s, id, bed = 'p', now = at('2026-12-24')) => L.shopOffers(s, bed, now).find(o => o.id === id);
const rich = s => { s.nectar = 10000; return s; };

test('revive brings wilted plants back, bare ones too, clears pests, costs REVIVE a plant and restarts the grace', () => {
  const s = rich(garden('2026-12-01', [RIPE, 3, 0.5]));
  stepTo(s, '2026-12-08'); // idle 3..6: the 0.5 sprout went bare, pests came
  assert.equal(s.beds.p.plants.length, 2);
  assert.ok(s.beds.p.pests > 0);
  const o = offer(s, 'revive', 'p', at('2026-12-08'));
  assert.equal(o.cost, 3 * L.REVIVE);
  assert.ok(o.ok);
  L.buy(s, 'revive', 'p', at('2026-12-08'));
  assert.deepEqual(stages(s), [RIPE, 3, 0.5]);
  assert.equal(s.beds.p.pests, 0);
  assert.equal(s.nectar, 10000 - 3 * L.REVIVE);
  stepTo(s, '2026-12-10'); // two quiet days after the revive: grace again
  assert.deepEqual(stages(s), [RIPE, 3, 0.5]);
});

test('revive is not offered for a healthy bed, and buying it anyway changes nothing', () => {
  const s = rich(garden('2026-12-23', [2]));
  assert.equal(offer(s, 'revive').ok, false);
  const before = JSON.stringify(s);
  assert.match(L.buy(s, 'revive', 'p', at('2026-12-24')), /healthy|nothing/i);
  assert.equal(JSON.stringify(s), before);
});

test('a 6th slot costs 150 and a 7th 300; then no more, and a 6th plant can grow', () => {
  const s = rich(garden('2026-12-23', [1, 1, 1, 1, 1]));
  assert.equal(offer(s, 'slot').cost, L.SLOT_COSTS[0]);
  L.buy(s, 'slot', 'p', at('2026-12-24'));
  assert.equal(L.slotsOf(s.beds.p), MAX_PLANTS + 1);
  assert.equal(offer(s, 'slot').cost, L.SLOT_COSTS[1]);
  L.buy(s, 'slot', 'p', at('2026-12-24'));
  assert.equal(L.slotsOf(s.beds.p), L.MAX_SLOTS);
  assert.equal(offer(s, 'slot').ok, false);
  assert.equal(s.nectar, 10000 - L.SLOT_COSTS[0] - L.SLOT_COSTS[1]);
  applyEvents(s, [ev('2026-12-24', 'prompt'), ev('2026-12-24', 'prompt'), ev('2026-12-24', 'prompt')]);
  assert.equal(s.beds.p.plants.length, L.MAX_SLOTS);
  assert.equal(s.beds.p.seeds, 1);
});

test('a variety unlocks the next shop flower, and new sprouts can be one', () => {
  const s = rich(freshSave());
  const shopKinds = VARIETIES.map((v, i) => (v.shop ? i : -1)).filter(i => i >= 0);
  assert.ok(shopKinds.length >= 1);
  for (let i = 0; i < 40; i++) applyEvents(s, [ev('2026-12-24', 'prompt', { project: `a${i}` })]);
  assert.ok(Object.values(s.beds).every(b => !VARIETIES[b.plants[0].v].shop), 'not before you own one');
  L.buy(s, 'variety', 'p', at('2026-12-24'));
  assert.deepEqual(s.varieties, [shopKinds[0]]);
  for (let i = 0; i < 40; i++) applyEvents(s, [ev('2026-12-24', 'prompt', { project: `b${i}` })]);
  assert.ok(Object.entries(s.beds).some(([n, b]) => n.startsWith('b') && b.plants[0].v === shopKinds[0]));
  for (const _ of shopKinds) L.buy(s, 'variety', 'p', at('2026-12-24'));
  assert.equal(offer(s, 'variety').ok, false, 'all owned');
});

test('a dew drop costs DEW_COST, up to DEW_MAX', () => {
  const s = rich(freshSave());
  for (let i = 0; i < L.DEW_MAX + 1; i++) L.buy(s, 'dew', 'p', at('2026-12-24'));
  assert.equal(s.dew, L.DEW_MAX);
  assert.equal(s.nectar, 10000 - L.DEW_MAX * L.DEW_COST);
});

test('without enough nectar nothing is bought and the shop says why', () => {
  const s = freshSave();
  s.nectar = L.DEW_COST - 1;
  const o = offer(s, 'dew');
  assert.equal(o.ok, false);
  assert.match(o.why, /nectar/);
  L.buy(s, 'dew', 'p', at('2026-12-24'));
  assert.equal(s.dew, 0);
  assert.equal(s.nectar, L.DEW_COST - 1);
});

test('the record only grows: harvests, fallow beds and purchases never take from it', () => {
  const s = rich(garden('2026-11-01', [RIPE, RIPE]));
  s.beds.p.blooms = 4;
  const seen = [];
  const snap = () => { const r = L.recordView(s, at('2026-12-24')); seen.push(r); return r; };
  snap();
  harvest(s, at('2026-11-01'));
  snap();
  L.buy(s, 'dew', 'p', at('2026-11-02'));
  stepTo(s, '2026-12-24'); // wilts bare, then fallow
  assert.equal(s.beds.p, undefined);
  const last = snap();
  for (const k of ['harvested', 'blooms', 'activeDays', 'bestStreak']) {
    assert.ok(seen.every((r, i) => i === 0 || r[k] >= seen[i - 1][k]), k);
  }
  assert.equal(last.harvested, 2);
  assert.equal(last.blooms, 4);
  assert.equal(last.beds[0].name, 'p');
  assert.equal(last.beds[0].harvested, 2);
});

test('the record keeps a project called __proto__ like any other', () => {
  const s = garden('2026-11-01', []);
  s.beds = {}; applyEvents(s, [ev('2026-11-01', 'commit', { project: '__proto__' })]);
  s.beds.__proto__.plants = [];
  stepTo(s, '2026-12-24');
  assert.equal(Object.hasOwn(s.record.beds, '__proto__'), true);
  assert.equal(L.recordView(s, at('2026-12-24')).beds[0].name, '__proto__');
  assert.equal(Object.getPrototypeOf(s.record.beds), Object.prototype);
});

test('before the first daily step, a bed with no known day is not idle (and nothing throws)', () => {
  const s = freshSave();
  s.beds.p = { plants: [{ g: 4, v: 0 }], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: 'claude', lastT: 0, lastKind: '' };
  assert.equal(L.idleDays(s, s.beds.p, '2026-12-24'), 0);
  assert.equal(L.isWilting(s, s.beds.p, '2026-12-24'), false);
});

test('the harvest hint and the harvest message count the streak bonus', async () => {
  const { gardenView } = await import('../src/glue.mjs');
  const { harvestAction } = await import('../src/term/app.mjs');
  const now = Date.now(), today = L.localDay(now);
  const s = freshSave();
  activeOn(s, ...run(L.dayAdd(today, -14), 15)); // ×1.5
  s.beds.p = { plants: [{ g: RIPE, v: 0 }, { g: RIPE, v: 1 }], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: 'claude', lastT: 0, lastKind: '', lastDay: today };
  assert.match(gardenView(s, now).harvest, /\+15 nectar/);
  assert.match(harvestAction(s, true), /\+15 nectar/);
  assert.equal(s.nectar, 15);
});

test('shopAction: only the window that owns the garden buys', async () => {
  const { shopAction } = await import('../src/term/app.mjs');
  const s = rich(freshSave());
  assert.match(shopAction(s, false, 'dew', 'p'), /another bugpatch window/);
  assert.equal(s.dew, 0);
  assert.match(shopAction(s, true, 'dew', 'p'), /bought/);
  assert.equal(s.dew, 1);
});

test('the record dates a bed from before the upgrade by when it was last touched', () => {
  const s = freshSave();
  s.beds.old = { plants: [], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 3, agent: 'claude', lastT: at('2026-12-17'), lastKind: '' };
  assert.equal(L.recordView(s, at('2026-12-24')).beds[0].last, '2026-12-17');
});

// ── Task 10: the statusline and trophies ──
test('the statusline shows the streak as 🔥 n, and nothing without one', async () => {
  const { statusLine } = await import('../src/world.mjs');
  const s = freshSave(), today = L.localDay(Date.now());
  assert.doesNotMatch(statusLine(s, Date.now()), /🔥/);
  activeOn(s, ...run(L.dayAdd(today, -8), 9));
  assert.match(statusLine(s, Date.now()), /^🌱 bugpatch · 🔥 9 · \d+ blooms/);
});

test('trophies for a 30-day streak and for catching 25 aphids', async () => {
  const { checkAchievements } = await import('../src/game/progress.mjs');
  const s = freshSave();
  assert.deepEqual(checkAchievements(s, null).map(a => a.id), []);
  s.record.bestStreak = 30; s.record.pestsCaught = 25;
  assert.deepEqual(checkAchievements(s, null).map(a => a.id).sort(), ['aphids', 'evergreen']);
});

// ── final review fixes ──
test('coming back after 10 quiet days wilts the bed even when today\'s work is read before the catch-up', () => {
  const s = garden('2026-12-01');
  applyEvents(s, [ev('2026-12-12', 'prompt')]); // what the statusline does: events first…
  tick(s, at('2026-12-12', 13)); // …then the tick
  assert.equal(s.beds.p.plants.length, 1, 'bare, then today\'s prompt planted one seed');
  assert.ok(s.beds.p.pests > 0);
});

test('lifetime blooms in the statusline keep beds that went fallow', async () => {
  const { statusLine, totalBlooms } = await import('../src/world.mjs');
  const s = garden('2026-11-01', []);
  s.beds.p.blooms = 7;
  const before = totalBlooms(s);
  stepTo(s, '2026-12-24');
  assert.equal(s.beds.p, undefined);
  assert.equal(totalBlooms(s), before);
  assert.match(statusLine(s, at('2026-12-24')), /7 blooms/);
});

test('aphids caught over a bed that went bare mid-run clear that bed, not another', async () => {
  const { payout } = await import('../src/glue.mjs');
  const s = garden('2026-12-01', []);
  applyEvents(s, [ev('2026-12-24', 'prompt', { project: 'other' })]);
  s.beds.p.pests = 2; s.beds.other.pests = 3;
  payout(s, 'dart', 0, 0, { char: 'dart', score: 0, m: 0, caught: 0, smashed: 0, nearMiss: 0, maxCombo: 0, biome: 0, daily: null, bed: 'p', aphids: 2 });
  assert.equal(s.beds.p.pests, 0);
  assert.equal(s.beds.other.pests, 3);
});

test('events older than the kept year never count as active days', () => {
  const s = freshSave();
  applyEvents(s, [ev('2026-12-24')]);
  applyEvents(s, [ev('2025-01-01'), ev('2025-01-02'), ev('2025-01-02')]);
  assert.deepEqual(Object.keys(s.days), ['2026-12-24']);
  assert.equal(s.record.olderDays, 0);
});

test('a bed new today is not quiet, even long after the upgrade', () => {
  const s = garden('2026-12-01');
  applyEvents(s, [ev('2026-12-24', 'busy', { project: 'fresh' })]); // a step inside a turn: no counted work yet
  stepTo(s, '2026-12-25');
  assert.ok(s.beds.fresh, 'still there');
  assert.equal(L.idleDays(s, s.beds.fresh, '2026-12-24'), 0);
});
