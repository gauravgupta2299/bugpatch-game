// Parses Claude Code's rate-limit text, e.g.
//   "You've hit your 5-hour limit · resets 8:10pm (Asia/Calcutta)"
//   "weekly limit · resets Dec 18, 3pm (UTC)"
// into an epoch-ms reset time. Falls back to t + 5h when unparseable.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const FALLBACK = 5 * 3600e3;

function partsIn(ts, tz) {
  const o = {};
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  for (const p of fmt.formatToParts(ts)) if (p.type !== 'literal') o[p.type] = +p.value;
  return o;
}
function tzOffset(ts, tz) {
  const p = partsIn(ts, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
}
function zonedToUtc(y, mo, d, h, mi, tz) {
  const base = Date.UTC(y, mo - 1, d, h, mi);
  const guess = base - tzOffset(base, tz);
  return base - tzOffset(guess, tz);
}

export function parseReset(text, t) {
  const m = /resets\s+(?:([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:\(([^)]+)\))?/i.exec(text || '');
  if (!m) return t + FALLBACK;
  const [, mon, day, hh, mm, ap, tzRaw] = m;
  let h = +hh;
  if (ap) h = (h % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0);
  const mi = mm ? +mm : 0;
  const tz = tzRaw || Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    const p = partsIn(t, tz);
    if (mon) {
      const mo = MONTHS.indexOf(mon.slice(0, 3).toLowerCase()) + 1;
      if (!mo) return t + FALLBACK;
      let r = zonedToUtc(p.year, mo, +day, h, mi, tz);
      if (r < t - 864e5) r = zonedToUtc(p.year + 1, mo, +day, h, mi, tz);
      return r;
    }
    let r = zonedToUtc(p.year, p.month, p.day, h, mi, tz);
    if (r <= t) r = zonedToUtc(p.year, p.month, p.day + 1, h, mi, tz);
    return r;
  } catch { return t + FALLBACK; }
}
