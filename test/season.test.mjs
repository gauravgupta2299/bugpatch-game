process.env.TZ = 'UTC';
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { seasonOf, SEASON_GROWTH } = await import('../src/game/season.mjs');
const { freshSave } = await import('../src/store.mjs');
const { tick } = await import('../src/world.mjs');

const t = d => Date.parse(`${d}T12:00:00Z`);

test('seasons follow the calendar: 24 Dec is winter in the north and summer in the south', () => {
  assert.equal(seasonOf(t('2026-12-24')), 'winter');
  assert.equal(seasonOf(t('2026-12-24'), true), 'summer');
});

test('season boundaries fall on the first of March, June, September and December', () => {
  assert.equal(seasonOf(t('2026-02-28')), 'winter');
  assert.equal(seasonOf(t('2026-03-01')), 'spring');
  assert.equal(seasonOf(t('2026-05-31')), 'spring');
  assert.equal(seasonOf(t('2026-06-01')), 'summer');
  assert.equal(seasonOf(t('2026-09-01')), 'autumn');
  assert.equal(seasonOf(t('2026-12-01')), 'winter');
  assert.equal(seasonOf(t('2026-03-01'), true), 'autumn');
});

test('time growth follows the season: ×0.75 in winter and ×1.25 in spring, against summer', () => {
  const grown = (day, south = false) => {
    const s = freshSave();
    s.beds.p = { plants: [{ g: 1, v: 0 }], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: 'claude', lastT: 0, lastKind: '', lastDay: day };
    s.dayDone = day; s.decayFrom = day; s.lastTick = t(day);
    tick(s, t(day) + 4 * 3600e3, null, { south });
    return s.beds.p.plants[0].g - 1;
  };
  const summer = grown('2026-07-10');
  assert.ok(Math.abs(grown('2026-12-10') - summer * SEASON_GROWTH.winter) < 1e-9);
  assert.ok(Math.abs(grown('2026-04-10') - summer * SEASON_GROWTH.spring) < 1e-9);
  assert.ok(Math.abs(grown('2026-12-10', true) - summer) < 1e-9, 'December is summer in the south');
});
