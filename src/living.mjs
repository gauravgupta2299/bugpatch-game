// The living garden: calendar days, the activity heatmap, streaks, wilting, pests, the shop and the record.
// Pure functions over the save (no I/O), driven by src/world.mjs. Everything is by local calendar day
// ('YYYY-MM-DD'), computed from timestamps, so sleep, restarts and several open windows can't skew it.
// Design: docs/superpowers/specs/2026-12-24-living-garden-design.md

import { MAX_PLANTS, RIPE, VARIETIES } from './game/art.mjs';

export const DAYS_KEPT = 371; // 53 weeks of daily counts
export const HEATMAP_WEEKS = 16;
export const STREAK_CAP = 30; // the streak bonus grows to ×2 at this many days
export const DEW_EVERY = 7, DEW_MAX = 2; // a streak freeze is earned every 7 streak days; hold at most 2
export const GRACE_DAYS = 2; // quiet days a bed takes without any change
export const WILT_PER_DAY = 0.5; // stages lost per quiet day after the grace (twice that with a pest)
export const PEST_AFTER = 5; // quiet days before the first pest; then one more a day
export const FALLOW_DAYS = 30; // a bare bed quiet this long moves to the record
// Nectar prices.
export const REVIVE = 15; // per plant
export const SLOT_COSTS = [150, 300]; // the 6th and 7th plant slot of a bed
export const MAX_SLOTS = MAX_PLANTS + SLOT_COSTS.length;
export const VARIETY_COST = 100, DEW_COST = 40;

// Sets an own property, so a project named "__proto__" or "constructor" is a key like any other.
export function setOwn(obj, key, value) {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
  return value;
}

// ───────────────────────────── calendar days ─────────────────────────────
const pad = n => String(n).padStart(2, '0');
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parts = day => day.split('-').map(Number);
export const localDay = t => fmt(new Date(t));
// Built from the calendar fields, so a daylight-saving change never adds or loses a day.
export const dayAdd = (day, n) => { const [y, m, d] = parts(day); return fmt(new Date(y, m - 1, d + n)); };
export const dayDiff = (a, b) => { const [ay, am, ad] = parts(a), [by, bm, bd] = parts(b); return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 864e5); };
const later = (a, b) => (a > b ? a : b); // ISO days compare as strings

// ───────────────────────────── activity ─────────────────────────────
// A counted agent event (src/world.mjs decides which) marks its day and its bed.
export function markActive(save, bed, t) {
  const day = markDay(save, t);
  bed.lastDay = later(bed.lastDay || '', day);
  bed.firstDay = bed.firstDay && bed.firstDay < day ? bed.firstDay : day;
}
// Counts an event on its day (not one older than the kept year). A new day drops every day more than DAYS_KEPT
// before the newest one (the record keeps how many).
export function markDay(save, t) {
  const day = localDay(t), isNew = !save.days[day];
  const known = Object.keys(save.days);
  if (known.length && day < dayAdd(known.reduce(later), -(DAYS_KEPT - 1))) return day;
  save.days[day] = (save.days[day] || 0) + 1;
  if (isNew) prune(save);
  return day;
}
function prune(save) {
  const oldest = dayAdd(Object.keys(save.days).reduce(later), -(DAYS_KEPT - 1));
  for (const k of Object.keys(save.days)) if (k < oldest) { delete save.days[k]; save.record.olderDays++; }
  save.frozen = save.frozen.filter(d => d >= oldest);
}

// The last `weeks` × 7 days ending today, each with a level 0–4: quartiles of your own busy days in the
// window (like GitHub's graph), so a quiet coder and a busy one both see a full range of shades.
export function heatmap(save, today, weeks = HEATMAP_WEEKS) {
  const n = weeks * 7, start = dayAdd(today, -(n - 1));
  const days = Array.from({ length: n }, (_, i) => { const day = dayAdd(start, i); return { day, n: save.days[day] || 0 }; });
  const counts = days.map(d => d.n).filter(Boolean).sort((a, b) => a - b);
  const q = f => counts[Math.min(counts.length - 1, Math.floor(f * counts.length))];
  const cuts = counts.length ? [q(0.25), q(0.5), q(0.75)] : [];
  for (const d of days) d.level = d.n ? 1 + cuts.filter(c => d.n > c).length : 0;
  return { days, max: counts.at(-1) || 0 };
}

// ───────────────────────────── streak ─────────────────────────────
const kept = (save, day) => !!save.days[day] || save.frozen.includes(day); // active, or saved by a dew drop
// Consecutive kept days ending exactly on `day` (0 when `day` itself isn't kept), counting at most `cap`.
function streakThrough(save, day, cap = Infinity) {
  let n = 0;
  while (n < cap && kept(save, dayAdd(day, -n))) n++;
  return n;
}
// Missed days ending exactly on `day`, counting at most `max`.
function gapEnding(save, day, max) {
  let g = 0;
  while (g < max && !kept(save, dayAdd(day, -g))) g++;
  return g;
}
// A gap the dew drops you hold can cover: its length, or 0 (none, too long, or no streak before it).
function coverable(save, day, dew) {
  const g = gapEnding(save, day, dew + 1);
  return g && g <= dew && kept(save, dayAdd(day, -g)) ? g : 0;
}
// The streak as you see it: today not being active yet doesn't break it until the day is over, and a gap your
// dew drops will cover when you come back doesn't break it either.
export function streakOf(save, today, cap = Infinity) {
  let day = kept(save, today) ? today : dayAdd(today, -1), n = 0, dew = save.dew;
  for (;;) {
    const run = streakThrough(save, day, cap - n);
    n += run; day = dayAdd(day, -run);
    const g = n < cap ? coverable(save, day, dew) : 0;
    if (!g) return n;
    dew -= g; n += g; day = dayAdd(day, -g);
  }
}
export const streakMult = (save, today) => 1 + Math.min(STREAK_CAP, streakOf(save, today, STREAK_CAP)) / STREAK_CAP;

// Settles a day that has ended (src/world.mjs calls it once per day). An active day spends dew drops on the gap
// just before it, if they cover all of it (a drop is never spent on a break it can't save), may earn a drop,
// and the best streak is remembered.
export function closeDay(save, day) {
  if (!save.days[day]) return;
  const g = coverable(save, dayAdd(day, -1), save.dew);
  for (let i = 1; i <= g; i++) save.frozen.push(dayAdd(day, -i));
  save.dew -= g;
  const n = streakThrough(save, day);
  if (n % DEW_EVERY === 0) save.dew = Math.min(DEW_MAX, save.dew + 1);
  save.record.bestStreak = Math.max(save.record.bestStreak, n);
}

// ───────────────────────────── the daily step ─────────────────────────────
export const slotsOf = bed => bed.slots || MAX_PLANTS;
export const isInfested = (bed, i) => i < (bed.pests || 0); // pests sit on the first plants
// Full quiet days between a bed's last active day (or revive, or the upgrade) and `day`; 0 when none is known.
// A bed with no active day yet (only steps inside a turn so far) counts from its last event.
export function idleDays(save, bed, day) {
  const since = [bed.lastDay || (bed.lastT ? localDay(bed.lastT) : ''), bed.revivedDay, save.decayFrom].filter(Boolean);
  return since.length ? dayDiff(since.reduce(later), day) : 0;
}
export const isWilting = (save, bed, day) => idleDays(save, bed, day) > GRACE_DAYS;

function wiltDay(save, name, day) {
  const bed = save.beds[name], idle = idleDays(save, bed, day);
  if (idle <= 0) { bed.pests = Math.max(0, (bed.pests || 0) - 1); delete bed.wiltFrom; return; } // active: recovering
  if (idle > GRACE_DAYS) {
    bed.wiltFrom ||= bed.plants.map(p => ({ ...p })); // what revive brings back
    bed.plants.forEach((p, i) => {
      const was = p.g;
      p.g -= WILT_PER_DAY * (isInfested(bed, i) ? 2 : 1);
      if (was >= RIPE && p.g < RIPE) bed.compost++; // the fruit rots
    });
    bed.plants = bed.plants.filter(p => p.g > 0); // wilted past a seedling: bare soil
  }
  if (idle >= PEST_AFTER) bed.pests = Math.min(slotsOf(bed), (bed.pests || 0) + 1);
  if (!bed.plants.length && idle >= FALLOW_DAYS) { foldToRecord(save, name); delete save.beds[name]; }
}

// Applies every day that has ended since the last step, once (the save remembers `dayDone`), so a closed
// laptop catches up exactly and a second window finds nothing left to do. The first step only starts the
// clock: quiet days before this version count for nothing.
export function stepDays(save, now) {
  const today = localDay(now), yesterday = dayAdd(today, -1);
  if (!save.dayDone) { save.dayDone = yesterday; save.decayFrom = today; return; }
  const oldest = dayAdd(yesterday, -(DAYS_KEPT - 1)); // nothing older can matter
  for (let d = later(dayAdd(save.dayDone, 1), oldest); d <= yesterday; d = dayAdd(d, 1)) {
    closeDay(save, d);
    for (const name of Object.keys(save.beds)) wiltDay(save, name, d);
    save.dayDone = d;
  }
}

// ───────────────────────────── the record ─────────────────────────────
// A bed leaving the garden adds itself to its line in the record (a project can come back and leave again).
export function foldToRecord(save, name) {
  const b = save.beds[name];
  const r = Object.hasOwn(save.record.beds, name) ? save.record.beds[name] : setOwn(save.record.beds, name, { first: '', last: '', blooms: 0, harvested: 0 });
  r.blooms += b.blooms || 0; r.harvested += b.harvested || 0;
  r.first = [r.first, b.firstDay].filter(Boolean).sort()[0] || '';
  r.last = later(r.last, b.lastDay || '');
}

// Everything you ever grew: live beds plus the ones that went fallow, merged by name.
export function recordView(save, now) {
  const beds = new Map(Object.entries(save.record.beds).map(([name, r]) => [name, { name, ...r }]));
  for (const [name, b] of Object.entries(save.beds)) {
    const r = beds.get(name) || { name, first: '', last: '', blooms: 0, harvested: 0 };
    const last = b.lastDay || (b.lastT ? localDay(b.lastT) : ''); // beds from before v3 have no lastDay yet
    beds.set(name, { name, first: [r.first, b.firstDay].filter(Boolean).sort()[0] || '', last: later(r.last, last), blooms: r.blooms + (b.blooms || 0), harvested: r.harvested + (b.harvested || 0) });
  }
  const list = [...beds.values()].sort((a, b) => (b.last > a.last ? 1 : b.last < a.last ? -1 : 0));
  return {
    bestStreak: Math.max(save.record.bestStreak, streakOf(save, localDay(now))),
    activeDays: Object.keys(save.days).length + save.record.olderDays,
    harvested: save.totals.harvested, pestsCaught: save.record.pestsCaught,
    blooms: list.reduce((n, b) => n + b.blooms, 0), beds: list,
  };
}

// ───────────────────────────── the shop ─────────────────────────────
// Flower varieties new sprouts can be: the base ones and the ones bought, in VARIETIES order.
export const ownedVarieties = save => VARIETIES.map((v, i) => i).filter(i => !VARIETIES[i].shop || save.varieties.includes(i));
const nextVariety = save => VARIETIES.findIndex((v, i) => v.shop && !save.varieties.includes(i));
// The plants a revive would bring back: the bed's plants when it started wilting, or the ones pests sit on.
const reviveCount = bed => (bed.wiltFrom ? bed.wiltFrom.length : Math.min(bed.pests || 0, bed.plants.length));

// What the shop offers for the bed you're looking at: each with its price, and why not when you can't.
export function shopOffers(save, bedName, now) {
  const bed = Object.hasOwn(save.beds, bedName) ? save.beds[bedName] : null, today = localDay(now);
  const item = (id, label, cost, why) => ({ id, label, cost, ok: !why && save.nectar >= cost, why: why || (save.nectar < cost ? `needs ${cost} nectar` : '') });
  const n = bed ? reviveCount(bed) : 0, slots = bed ? slotsOf(bed) : MAX_PLANTS, v = nextVariety(save);
  return [
    item('revive', `revive ${bedName}${n ? ` (${n} plant${n > 1 ? 's' : ''})` : ''}`, REVIVE * n,
      !bed ? 'no bed here' : !n || !(isWilting(save, bed, today) || bed.pests > 0) ? 'this bed is healthy: nothing to revive' : ''),
    item('slot', `extra plant slot for ${bedName}`, SLOT_COSTS[slots - MAX_PLANTS] || 0, !bed ? 'no bed here' : slots >= MAX_SLOTS ? `${MAX_SLOTS} slots is the most a bed holds` : ''),
    item('variety', v < 0 ? 'new flower variety' : `new flower: ${VARIETIES[v].name}`, VARIETY_COST, v < 0 ? 'you have every flower' : ''),
    item('dew', 'dew drop (keeps your streak through a missed day)', DEW_COST, save.dew >= DEW_MAX ? `you hold the most (${DEW_MAX})` : ''),
  ];
}

// Buys one item; never takes nectar for nothing. Returns what happened, for the screen.
export function buy(save, id, bedName, now) {
  const o = shopOffers(save, bedName, now).find(x => x.id === id);
  if (!o) return 'nothing to buy';
  if (!o.ok) return o.why;
  save.nectar -= o.cost;
  const bed = save.beds[bedName];
  if (id === 'revive') {
    if (bed.wiltFrom) bed.plants = bed.wiltFrom.slice(0, slotsOf(bed)).map(p => ({ ...p }));
    delete bed.wiltFrom; bed.pests = 0; bed.revivedDay = localDay(now);
  } else if (id === 'slot') bed.slots = slotsOf(bed) + 1;
  else if (id === 'variety') save.varieties.push(nextVariety(save));
  else if (id === 'dew') save.dew++;
  return `bought: ${o.label}`;
}
