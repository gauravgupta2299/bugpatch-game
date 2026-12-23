import fs from 'node:fs';
import path from 'node:path';

export function freshSave() {
  const now = Date.now();
  return {
    v: 1, created: now, lastTick: now, nectar: 0, beds: {}, limits: {}, usage: {}, caps: {}, cursors: {},
    totals: { caught: 0, harvested: 0 }, bests: {}, lastChar: 0, hintedHooks: false,
  };
}

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

export function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

export function loadSave(file) {
  const d = readJson(file);
  return d && typeof d === 'object' ? { ...freshSave(), ...d } : freshSave();
}
export function writeSave(file, save) { atomicWrite(file, JSON.stringify(save)); }

const CONFIG_DEFAULTS = { sound: true, bell: false, autoFocus: true, ui: 'terminal' };
export function loadConfig(file) {
  const d = readJson(file);
  return { ...CONFIG_DEFAULTS, ...(d && typeof d === 'object' ? d : {}) };
}
export function writeConfig(file, cfg) { atomicWrite(file, JSON.stringify(cfg, null, 2) + '\n'); }

// Only one bugpatch window writes the save; the others read it.
function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
export function acquireLock(file, pid = process.pid) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    const held = Number(fs.readFileSync(file, 'utf8'));
    if (held && held !== pid && alive(held)) return false;
  } catch { /* no lock yet */ }
  atomicWrite(file, String(pid));
  return true;
}
export function releaseLock(file, pid = process.pid) {
  try { if (Number(fs.readFileSync(file, 'utf8')) === pid) fs.unlinkSync(file); } catch { }
}
