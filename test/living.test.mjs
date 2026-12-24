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

test('closing a missed day spends a dew drop and the streak survives', () => {
  const s = freshSave();
  activeOn(s, '2026-12-21', '2026-12-22', '2026-12-24');
  s.dew = 1;
  L.closeDay(s, '2026-12-23');
  assert.equal(s.dew, 0);
  assert.deepEqual(s.frozen, ['2026-12-23']);
  assert.equal(L.streakOf(s, '2026-12-24'), 4);
  L.closeDay(s, '2026-12-25'); // no drop left: the gap stays a gap
  assert.deepEqual(s.frozen, ['2026-12-23']);
  assert.equal(L.streakOf(s, '2026-12-26'), 0);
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
  const a = garden('2026-12-01'), b = garden('2026-12-01');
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
