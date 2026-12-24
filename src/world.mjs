// The garden simulation: pure functions over the save. No I/O.
import { MAX_PLANTS, BLOOM, RIPE } from './game/art.mjs';
import { fmtDur, fmtClock, agentList } from './game/text.mjs';
import { seasonOf, SEASON_GROWTH } from './game/season.mjs';
import { markActive, markDay, streakOf, streakMult, localDay, setOwn, isInfested, isWilting, stepDays, slotsOf, ownedVarieties } from './living.mjs';

export { MAX_PLANTS, fmtDur, fmtClock };
export const CAPS = { prompt: 10, edit: 30, test_pass: 12, test_fail: 12, commit: 6 };
export const NECTAR_PER_FRUIT = 5;
export const HISTORY_DAYS = 30; // how far back agent logs are read
export const LOG_AGENTS = new Set(['claude', 'codex']); // agents whose logs are read (not only hooks)
const H = 3600e3, OFFLINE_CAP = 12 * H;
const ACTIVE_MS = 120e3; // a bed with an event this recent counts as being worked on

// Own property only: a project named "constructor", "toString" or "__proto__" is a bed like any other.
function bed(save, name) {
  if (Object.hasOwn(save.beds, name)) return save.beds[name];
  return setOwn(save.beds, name, { plants: [], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: '', lastT: 0, lastKind: '', lastDay: '', pests: 0, slots: MAX_PLANTS });
}
// Records that `agent` worked in bed `b` at `t` (every agent is kept, not only the latest).
export function noteAgent(b, agent, t) {
  if (!b.agents) { b.agents = {}; if (b.agent) setOwn(b.agents, b.agent, b.lastT); } // a bed from before v4
  if (!Object.hasOwn(b.agents, agent) || b.agents[agent] < t) setOwn(b.agents, agent, t);
}
// The agents that worked in a bed, the most recent first (a bed from before save v4 knows only its latest).
// Each agent's own turn in a bed (two agents can work in one project at once): its last turn event and prompt.
function noteTurn(b, e) {
  if (!b.turns) b.turns = {};
  if (!Object.hasOwn(b.turns, e.agent)) setOwn(b.turns, e.agent, { t: 0, kind: '', promptT: 0 });
  const tn = b.turns[e.agent];
  if (e.t >= tn.t) { tn.t = e.t; tn.kind = e.kind; }
  if (e.kind === 'prompt' && e.t >= tn.promptT) tn.promptT = e.t;
}
export const agentsOf = b => b.agents && Object.keys(b.agents).length
  ? Object.keys(b.agents).sort((x, y) => b.agents[y] - b.agents[x]) : b.agent ? [b.agent] : [];
// The bed of each event's project: the agents that worked there, nothing else (a one-time pass over history).
export function noteAgents(save, events) {
  for (const e of events) if (e.agent && Object.hasOwn(save.beds, e.project)) noteAgent(save.beds[e.project], e.agent, e.t);
}

// Within the hourly caps (counts it). `caps` is the save's, or a scratch one for a second pass.
function capOk({ caps }, e) {
  if (!CAPS[e.kind]) return true;
  const k = `${e.project}|${e.kind}|${Math.floor(e.t / H)}`;
  caps[k] = (caps[k] || 0) + 1;
  return caps[k] <= CAPS[e.kind];
}

// Save v3's one-off pass (src/sensors/scan.mjs): history earlier versions already read fills the heatmap only,
// counted like applyEvents counts (hook echoes skipped, hourly caps kept apart from the save's).
export function countHistory(save, events, now) {
  const scratch = { caps: {} }, since = now - HISTORY_DAYS * 864e5;
  for (const e of events) if (e.t >= since && CAPS[e.kind] && !e.echo && capOk(scratch, e)) markDay(save, e.t);
}
const variety = (save, b, name, i) => { const own = ownedVarieties(save); return own[(name.length * 7 + i * 3 + b.blooms) % own.length]; };
function plant(save, b, name) { b.plants.push({ g: 0, v: variety(save, b, name, b.plants.length) }); }

// A recount (see SAVE_VERSION in store.mjs) re-reads history for the counters only.
function count(b, kind) {
  if (kind === 'prompt' && b.plants.length >= slotsOf(b)) b.seeds++;
  else if (kind === 'edit') b.water++;
  else if (kind === 'test_pass') b.sun++;
  else if (kind === 'test_fail') b.compost++;
  else if (kind === 'commit') b.blooms++;
}
export function applyEvents(save, events, now = Date.now()) {
  const touched = new Set();
  for (const e of events) {
    if (e.kind === 'rate_limited') { save.limits[e.agent] = { at: e.t, until: e.until || e.t + 5 * H }; continue; }
    if (e.kind === 'ok') { const l = save.limits[e.agent]; if (l && e.t > l.at + 1000) delete save.limits[e.agent]; continue; }
    if (e.kind === 'usage') { const u = save.usage[e.agent]; if (!u || e.t >= u.t) save.usage[e.agent] = { t: e.t, pct: e.pct, resetsAt: e.resetsAt }; continue; }
    // Settle the days before this event first (events come sorted), or work read before the catch-up would
    // make a returning bed look active through its whole quiet spell. A history pass (no clock yet) skips it.
    if (CAPS[e.kind] && save.dayDone) stepDays(save, e.t);
    const b = bed(save, e.project);
    touched.add(e.project);
    noteAgent(b, e.agent, e.t);
    // busy: a step inside a turn (reading, thinking, any tool). Only keeps the turn live; grows nothing, and
    // can't reopen a finished turn (lastKind is left alone).
    if (e.kind === 'busy') { if (e.t > b.lastT) b.lastT = e.t; if (!b.agent) b.agent = e.agent; continue; }
    if (e.t >= b.lastT) { b.lastT = e.t; b.lastKind = e.kind; b.agent = e.agent; }
    if (e.kind === 'prompt' && e.t >= (b.promptT || 0)) b.promptT = e.t;
    noteTurn(b, e);
    if (e.echo || !capOk(save, e)) continue;
    if (CAPS[e.kind]) markActive(save, b, e.t); // only counted agent work marks a day (living.mjs)
    if (save.recount) { count(b, e.kind); continue; }
    const ps = b.plants;
    // Pests sit on the first plants and stop them growing; a passing test drives one off first.
    if (e.kind === 'test_pass' && b.pests > 0) b.pests--;
    const grow = (p, by) => { if (!isInfested(b, ps.indexOf(p))) p.g = Math.min(RIPE, p.g + by * streakMult(save, localDay(e.t))); };
    const pick = () => (ps.length ? ps[(b.water + b.sun + b.compost) % ps.length] : null);
    switch (e.kind) {
      case 'prompt': if (ps.length < slotsOf(b)) plant(save, b, e.project); else b.seeds++; break;
      case 'edit': { b.water++; const p = pick(); if (p) grow(p, 0.25); break; }
      case 'test_pass': b.sun++; for (const p of ps) grow(p, 0.3); break;
      case 'test_fail': { b.compost++; const p = pick(); if (p) grow(p, 0.08); break; }
      case 'commit': {
        b.blooms++;
        const cand = ps.filter((p, i) => p.g < BLOOM && !isInfested(b, i)).sort((a, z) => z.g - a.g)[0];
        if (cand) cand.g = Math.max(BLOOM, cand.g + 1);
        break;
      }
    }
  }
  if (save.recount) {
    // One batch: the first scan after loading reads the whole history. A bed from inside that window that
    // the history no longer names was made by older naming (a subfolder, before its repo had git): drop it.
    const since = now - HISTORY_DAYS * 864e5;
    // Only beds of agents whose logs are re-read (hook-only agents' events don't come back), and nothing ripe is lost.
    for (const [name, b] of Object.entries(save.beds)) {
      if (!touched.has(name) && b.lastT >= since && LOG_AGENTS.has(b.agent) && !b.plants.some(p => p.g >= RIPE)) delete save.beds[name];
    }
    delete save.recount;
  }
  const keepHour = Math.floor(now / H) - 48;
  for (const k of Object.keys(save.caps)) if (+k.split('|').pop() < keepHour) delete save.caps[k];
}

export function activeNight(save, now, demoAt) {
  if (demoAt) return { agent: 'demo', at: demoAt, until: demoAt + 90 * 60e3 };
  let best = null;
  for (const [agent, l] of Object.entries(save.limits)) if (l.until > now && (!best || l.until > best.until)) best = { agent, ...l };
  return best;
}

// Growth since the last tick (time × season, and the night boost), after settling any finished days.
export function tick(save, now, demoAt, { south = false } = {}) {
  stepDays(save, now); // wilting, pests and the streak, once per finished day (living.mjs)
  const today = localDay(now);
  const dt = Math.max(0, Math.min(now - save.lastTick, OFFLINE_CAP));
  const hours = dt / H * SEASON_GROWTH[seasonOf(now, south)]; // growing hours: slower in winter
  const night = activeNight(save, now, demoAt);
  const nightBoost = night ? dt / Math.max(H, night.until - night.at) : 0;
  for (const b of Object.values(save.beds)) {
    if (isWilting(save, b, today)) continue; // a quiet bed doesn't grow by itself
    b.plants.forEach((p, i) => {
      if (!isInfested(b, i)) p.g = Math.min(RIPE, p.g + 0.03 * hours + nightBoost + (p.g < 1 ? 0.1 * hours : 0));
    });
  }
  if (now > save.lastTick) save.lastTick = now;
}

// Picks every ripe fruit. A picked plant makes way for a new sprout from a spare seed when the bed
// has one (prompts beyond MAX_PLANTS bank seeds), or drops back to a bud. Nectar earns the streak bonus.
export function harvest(save, now = Date.now()) {
  let n = 0;
  for (const [name, b] of Object.entries(save.beds)) b.plants.forEach((p, i) => {
    if (p.g < RIPE) return;
    n++; b.harvested = (b.harvested || 0) + 1;
    if (b.seeds > 0) { b.seeds--; b.plants[i] = { g: 0, v: variety(save, b, name, i + n) }; } else p.g = BLOOM - 1;
  });
  save.nectar += harvestNectar(save, n, now); save.totals.harvested += n;
  return n;
}
// What n fruit pay, with the streak bonus.
export const harvestNectar = (save, n, now = Date.now()) => Math.floor(n * NECTAR_PER_FRUIT * streakMult(save, localDay(now)));

export const bedsByRecency = save => Object.entries(save.beds).sort((a, b) => b[1].lastT - a[1].lastT);

export function bedStatus(b, save, now) {
  if (save.limits[b.agent] && save.limits[b.agent].until > now) return 'resting (limit)';
  if (b.lastKind === 'needs_input') return 'needs you';
  if (now - b.lastT < ACTIVE_MS && b.lastKind !== 'turn_end') return 'working…';
  return 'idle';
}

// Every bloom your commits made, over all beds.
export const totalBlooms = save => [...Object.values(save.beds), ...Object.values(save.record.beds)].reduce((n, b) => n + (b.blooms || 0), 0);

// How many plants are in bloom (BLOOM ≤ g < RIPE), have bloomed (g ≥ BLOOM) and bear fruit (g ≥ RIPE).
export function plantCounts(save) {
  const c = { blooms: 0, bloomed: 0, fruit: 0 };
  for (const b of Object.values(save.beds)) for (const p of b.plants) {
    if (p.g >= BLOOM) c.bloomed++;
    if (p.g >= RIPE) c.fruit++; else if (p.g >= BLOOM) c.blooms++;
  }
  return c;
}

// The agent has been busy on one turn for a while: a good moment to offer a run.
// Every agent busy for minMs+ since your prompt, longest first.
export function longTurns(save, now, minMs = 30e3) {
  const out = [];
  for (const [project, b] of Object.entries(save.beds)) {
    // each agent's own turn; a bed from before save v4 knows only the latest agent's
    const turns = b.turns ? Object.entries(b.turns) : [[b.agent, { promptT: b.promptT, kind: b.lastKind, t: b.lastT }]];
    for (const [agent, tn] of turns) {
      if (!tn.promptT || tn.kind === 'turn_end' || tn.kind === 'needs_input') continue;
      const last = Math.max(tn.t, b.agents && Object.hasOwn(b.agents, agent) ? b.agents[agent] : 0); // steps keep it live
      if (now - last > ACTIVE_MS || now - tn.promptT < minMs) continue;
      out.push({ agent, project, since: tn.promptT, ms: now - tn.promptT });
    }
  }
  return out.sort((a, z) => a.since - z.since);
}
export const longTurn = (save, now, minMs) => longTurns(save, now, minMs)[0] || null;

// play: label => link text (or null while the server starts); see src/play-link.mjs. With it the game is always
// offered: "▶ Play", or "▶ Play in the meantime" from the moment an agent starts a turn. Without it (shell
// prompts, tmux bars) a turn past 30 s gets the plain "play while you wait".
// `agent`: the statusline inside that agent (only its own turn is shown); without, every agent's.
export function statusLine(save, now, demoAt, { play = null, agent = null } = {}) {
  const night = activeNight(save, now, demoAt);
  const { fruit } = plantCounts(save);
  const streak = streakOf(save, localDay(now)); // the living garden's pull: shown once there is one
  let s = `🌱 bugpatch · ${streak ? `🔥 ${streak} · ` : ''}${totalBlooms(save)} blooms · ${fruit} ripe fruit · ${save.nectar} nectar`;
  if (night) s += ` · 🌙 dawn ${fmtClock(night.until)} (${fmtDur(night.until - now)})`;
  const cu = save.usage.codex;
  if (cu && cu.resetsAt > now) s += ` · codex ${Math.round(cu.pct)}%`;
  const lts = night ? [] : longTurns(save, now, play ? 0 : undefined).filter(t => !agent || t.agent === agent), lt = lts[0];
  const names = [...new Set(lts.map(t => t.agent))], who = agentList(names);
  if (!play) return lt ? `${s} · ${who} working ${fmtDur(lt.ms)}: play while you wait` : s;
  const link = play(lt ? '▶ Play in the meantime' : '▶ Play');
  if (lt) s += ` · ${who} ${names.length > 1 ? 'are' : 'is'} working ${fmtDur(lt.ms)}`;
  return link ? `${s} · ${link}` : s;
}
