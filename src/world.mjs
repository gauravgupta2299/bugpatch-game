// The garden simulation: pure functions over the save. No I/O (also loadable in a browser).
export const MAX_PLANTS = 5;
export const CAPS = { prompt: 10, edit: 30, test_pass: 12, test_fail: 12, commit: 6 };
export const VARIETY_COUNT = 4;
const H = 3600e3, OFFLINE_CAP = 12 * H;

// Own property only: a project named "constructor", "toString" or "__proto__" is a bed like any other.
function bed(save, name) {
  if (!Object.hasOwn(save.beds, name)) Object.defineProperty(save.beds, name, { value: { plants: [], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: '', lastT: 0, lastKind: '' }, enumerable: true, writable: true, configurable: true });
  return save.beds[name];
}
function capOk(save, e) {
  if (!CAPS[e.kind]) return true;
  const k = `${e.project}|${e.kind}|${Math.floor(e.t / H)}`;
  save.caps[k] = (save.caps[k] || 0) + 1;
  return save.caps[k] <= CAPS[e.kind];
}
function plant(b, name) {
  b.plants.push({ g: 0, v: (name.length * 7 + b.plants.length * 3 + b.blooms) % VARIETY_COUNT });
}

export function applyEvents(save, events) {
  for (const e of events) {
    if (e.kind === 'rate_limited') { save.limits[e.agent] = { at: e.t, until: e.until || e.t + 5 * H }; continue; }
    if (e.kind === 'ok') { const l = save.limits[e.agent]; if (l && e.t > l.at + 1000) delete save.limits[e.agent]; continue; }
    if (e.kind === 'usage') { const u = save.usage[e.agent]; if (!u || e.t >= u.t) save.usage[e.agent] = { t: e.t, pct: e.pct, resetsAt: e.resetsAt }; continue; }
    const b = bed(save, e.project);
    if (e.t >= b.lastT) { b.lastT = e.t; b.lastKind = e.kind; b.agent = e.agent; }
    if (e.kind === 'prompt' && e.t >= (b.promptT || 0)) b.promptT = e.t;
    if (!capOk(save, e)) continue;
    const ps = b.plants;
    const pick = () => (ps.length ? ps[(b.water + b.sun + b.compost) % ps.length] : null);
    switch (e.kind) {
      case 'prompt': if (ps.length < MAX_PLANTS) plant(b, e.project); else b.seeds++; break;
      case 'edit': { b.water++; const p = pick(); if (p) p.g = Math.min(4, p.g + 0.25); break; }
      case 'test_pass': b.sun++; for (const p of ps) p.g = Math.min(4, p.g + 0.3); break;
      case 'test_fail': { b.compost++; const p = pick(); if (p) p.g = Math.min(4, p.g + 0.08); break; }
      case 'commit': {
        b.blooms++;
        const cand = ps.filter(p => p.g < 3).sort((a, z) => z.g - a.g)[0];
        if (cand) cand.g = Math.max(3, cand.g + 1);
        break;
      }
    }
  }
  const keepHour = Math.floor(Date.now() / H) - 48;
  for (const k of Object.keys(save.caps)) if (+k.split('|').pop() < keepHour) delete save.caps[k];
}

export function activeNight(save, now, demoAt) {
  if (demoAt) return { agent: 'demo', at: demoAt, until: demoAt + 90 * 60e3 };
  let best = null;
  for (const [agent, l] of Object.entries(save.limits)) if (l.until > now && (!best || l.until > best.until)) best = { agent, ...l };
  return best;
}

export function tick(save, now, demoAt) {
  const dt = Math.max(0, Math.min(now - save.lastTick, OFFLINE_CAP));
  const hours = dt / H;
  const night = activeNight(save, now, demoAt);
  const nightBoost = night ? dt / Math.max(H, night.until - night.at) : 0;
  for (const b of Object.values(save.beds)) for (const p of b.plants) {
    p.g = Math.min(4, p.g + 0.03 * hours + nightBoost + (p.g < 1 ? 0.1 * hours : 0));
  }
  if (now > save.lastTick) save.lastTick = now;
}

export function harvest(save) {
  let n = 0;
  for (const b of Object.values(save.beds)) for (const p of b.plants) if (p.g >= 4) { p.g = 2; n++; }
  save.nectar += n * 5; save.totals.harvested += n;
  return n;
}

export const bedsByRecency = save => Object.entries(save.beds).sort((a, b) => b[1].lastT - a[1].lastT);

export function bedStatus(b, save, now) {
  if (save.limits[b.agent] && save.limits[b.agent].until > now) return 'resting (limit)';
  if (b.lastKind === 'needs_input') return 'needs you';
  if (now - b.lastT < 120e3 && b.lastKind !== 'turn_end') return 'working…';
  return 'idle';
}

export const fmtDur = ms => { ms = Math.max(0, ms); const h = Math.floor(ms / H), m = Math.floor(ms / 60e3) % 60, s = Math.floor(ms / 1000) % 60; return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s).padStart(2, '0')}s`; };
export const fmtClock = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// The agent has been busy on one turn for a while: a good moment to offer a run.
export function longTurn(save, now, minMs = 30e3) {
  let best = null;
  for (const [project, b] of Object.entries(save.beds)) {
    if (!b.promptT || b.lastKind === 'turn_end' || b.lastKind === 'needs_input') continue;
    if (now - b.lastT > 120e3 || now - b.promptT < minMs) continue;
    if (!best || b.promptT < best.since) best = { agent: b.agent, project, since: b.promptT, ms: now - b.promptT };
  }
  return best;
}

export function statusLine(save, now, demoAt) {
  const night = activeNight(save, now, demoAt);
  const all = Object.values(save.beds).flatMap(b => b.plants);
  const fruit = all.filter(p => p.g >= 4).length, blooms = all.filter(p => p.g >= 3 && p.g < 4).length;
  let s = `🌱 bugpatch · ${blooms} blooms · ${fruit} fruit · ${save.nectar} nectar`;
  if (night) s += ` · 🌙 dawn ${fmtClock(night.until)} (${fmtDur(night.until - now)})`;
  const cu = save.usage.codex;
  if (cu && cu.resetsAt > now) s += ` · codex ${Math.round(cu.pct)}%`;
  const lt = !night && longTurn(save, now);
  if (lt) s += ` · ${lt.agent} working ${fmtDur(lt.ms)}: play while you wait`;
  return s;
}
