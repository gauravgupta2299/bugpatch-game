import { MAX_PLANTS } from './game/art.mjs';
import fs from 'node:fs';
import path from 'node:path';

export function freshSave() {
  const now = Date.now();
  return {
    v: SAVE_VERSION, created: now, lastTick: now, nectar: 0, beds: {}, limits: {}, usage: {}, caps: {}, cursors: {},
    totals: { caught: 0, harvested: 0 }, bests: {}, lastChar: 0, hintedHooks: false,
    days: {}, // the activity heatmap: counted agent events per local day (src/living.mjs)
    frozen: [], dew: 0, // days a dew drop kept the streak alive, and the drops held
    record: { bestStreak: 0, olderDays: 0, pestsCaught: 0, beds: {} }, // the permanent record: only ever grows
    varieties: [], // flower varieties bought (indexes into VARIETIES)
  };
}

export function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

export function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

// v2: a log reached by two names was counted again on every switch. Older saves recount their history once
// (the counters only: plants, fruit and nectar stay as they are).
// v3: the living garden (src/living.mjs). The heatmap is filled once from the history already read (backfill);
// a recount fills it anyway.
// v4: beds keep every agent that worked in them, filled in once from the history already read (backfillAgents).
export const SAVE_VERSION = 4;
function upgrade(s) {
  if (s.v < 2) {
    for (const b of Object.values(s.beds)) Object.assign(b, { blooms: 0, seeds: 0, water: 0, sun: 0, compost: 0 });
    Object.assign(s, { cursors: {}, caps: {}, recount: true });
  }
  if (s.v < 3 && !s.recount) s.backfill = true;
  if (s.v < 4 && !s.recount) s.backfillAgents = true;
  if (s.v < 4) { // beds made only by steps of a Codex session whose folder wasn't known yet (save v3 and older)
    const bogus = b => !b.agent && !b.lastKind && !b.plants.length && !(b.slots > MAX_PLANTS) && !b.seeds && !b.water && !b.sun && !b.compost;
    for (const [n, b] of Object.entries(s.beds)) if (bogus(b)) delete s.beds[n];
  }
  s.record = { ...freshSave().record, ...s.record };
  s.v = SAVE_VERSION;
  return s;
}
export function loadSave(file) {
  const d = readJson(file);
  return d && typeof d === 'object' ? upgrade({ ...freshSave(), v: 1, ...d }) : freshSave();
}
export function writeSave(file, save) { atomicWrite(file, JSON.stringify(save)); }

// The on/off settings (`bugpatch config <key> on|off`, and the browser's switches).
export const BOOL_KEYS = ['sound', 'music', 'bell', 'autoFocus', 'reduceMotion', 'colorblind', 'updateCheck', 'playLink'];
// Settings with a fixed set of values (`bugpatch config <key> <value>`); the first is the default.
export const CHOICE_KEYS = { ui: ['terminal', 'web'], hemisphere: ['north', 'south'] };
const CONFIG_DEFAULTS = {
  sound: true, music: false, bell: false, autoFocus: true, reduceMotion: false, colorblind: false, updateCheck: true, playLink: true,
  ...Object.fromEntries(Object.entries(CHOICE_KEYS).map(([k, vs]) => [k, vs[0]])),
};
export const isSouth = cfg => cfg.hemisphere === 'south';
export function loadConfig(file) {
  const d = readJson(file);
  return { ...CONFIG_DEFAULTS, ...(d && typeof d === 'object' ? d : {}) };
}
export function writeConfig(file, cfg) { atomicWrite(file, JSON.stringify(cfg, null, 2) + '\n'); }

// Only one bugpatch window writes the save; the others read it.
export function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
// Exclusive create ('wx'), so two windows starting together can't both win.
// A lock left by a dead process is moved aside atomically and retried once.
export function acquireLock(file, pid = process.pid) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, 'wx');
      try { fs.writeSync(fd, String(pid)); } finally { fs.closeSync(fd); }
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') return false;
    }
    let held = 0;
    try { held = Number(fs.readFileSync(file, 'utf8')); } catch { continue; } // vanished: retry
    if (held === pid) return true;
    if (held && alive(held)) return false;
    if (!held) { // being written right now, or garbage: only clear it if it's old
      try { if (Date.now() - fs.statSync(file).mtimeMs < 2000) return false; } catch { continue; }
    }
    const aside = `${file}.stale.${pid}`;
    try { fs.renameSync(file, aside); } catch { continue; }
    let moved = 0; try { moved = Number(fs.readFileSync(aside, 'utf8')); } catch { }
    if (moved !== held) { // we moved someone else's fresh lock: put it back and give up
      try { fs.linkSync(aside, file); } catch { }
      try { fs.unlinkSync(aside); } catch { }
      return false;
    }
    try { fs.unlinkSync(aside); } catch { }
  }
  return false;
}
export function releaseLock(file, pid = process.pid) {
  try { if (Number(fs.readFileSync(file, 'utf8')) === pid) fs.unlinkSync(file); } catch { }
}

// For windows starting up: a short command (statusline, greet) may hold the lock for a moment
// while it scans logs, so wait briefly before settling for being a read-only window.
export function waitLock(file, ms = 2000) {
  const end = Date.now() + ms, nap = new Int32Array(new SharedArrayBuffer(4));
  while (!acquireLock(file)) {
    if (Date.now() >= end) return false;
    Atomics.wait(nap, 0, 0, 50);
  }
  return true;
}
