// The living garden: calendar days, the activity heatmap, streaks, wilting, pests, the shop and the record.
// Pure functions over the save (no I/O), driven by src/world.mjs. Everything is by local calendar day
// ('YYYY-MM-DD'), computed from timestamps, so sleep, restarts and several open windows can't skew it.
// Design: docs/superpowers/specs/2026-12-24-living-garden-design.md

export const DAYS_KEPT = 371; // 53 weeks of daily counts
export const HEATMAP_WEEKS = 16;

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
// A counted agent event (src/world.mjs decides which) marks its day and its bed. A new day drops every day
// more than DAYS_KEPT before the newest one (an event older than that is dropped with them).
export function markActive(save, bed, t) {
  const day = localDay(t), isNew = !save.days[day];
  save.days[day] = (save.days[day] || 0) + 1;
  bed.lastDay = later(bed.lastDay || '', day);
  if (!isNew) return;
  const oldest = dayAdd(Object.keys(save.days).reduce(later), -(DAYS_KEPT - 1));
  for (const k of Object.keys(save.days)) if (k < oldest) delete save.days[k];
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
