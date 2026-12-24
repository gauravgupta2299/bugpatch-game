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
