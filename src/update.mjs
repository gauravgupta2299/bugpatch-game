// "bugpatch 0.2.0 is out" on the garden screen. bugpatch's one network request: at most once a day it
// asks the npm registry for the latest version number. Nothing about you or your projects is sent.
// Off with `bugpatch config updateCheck off`, NO_UPDATE_NOTIFIER=1, or in CI.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { readJson, atomicWrite } from './store.mjs';
import { BIN } from './paths.mjs';

export const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
export const DAY_MS = 24 * 3600e3;
const LATEST_URL = 'https://registry.npmjs.org/bugpatch/latest';
const TIMEOUT_MS = 3000;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function isNewer(a, b) {
  const x = SEMVER.exec(a), y = SEMVER.exec(b);
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i];
  return false;
}

// The command that upgrades this copy, from where it is installed.
export function upgradeCommand(bin = BIN) {
  const p = bin.replace(/\\/g, '/');
  if (p.includes('/Cellar/')) return 'brew upgrade bugpatch';
  if (p.startsWith('/usr/lib/bugpatch/')) return 'sudo apt upgrade bugpatch';
  if (p.includes('/_npx/')) return 'npx bugpatch@latest';
  return 'npm i -g bugpatch@latest';
}

// `bugpatch upgrade`: runs the command above (npm, Homebrew or apt), showing its output.
export function upgrade({ bin = BIN, run = cmd => spawnSync(cmd, { shell: true, stdio: 'inherit' }).status, log = console.log } = {}) {
  const cmd = upgradeCommand(bin);
  if (cmd.startsWith('npx')) { log(`bugpatch ${VERSION} is running through npx, which installs nothing to upgrade. For the newest: ${cmd}`); return 0; }
  log(`bugpatch ${VERSION} · ${cmd}`);
  return run(cmd) === 0 ? 0 : 1;
}

const enabled = (cfg, env) => cfg.updateCheck !== false && !env.NO_UPDATE_NOTIFIER && !env.CI;

export function updateMessage(P, current, { cfg = {}, env = process.env, bin = BIN } = {}) {
  if (!enabled(cfg, env)) return null;
  const rec = readJson(P.update);
  return rec && isNewer(rec.latest, current) ? `bugpatch ${rec.latest} is out: ${upgradeCommand(bin)}` : null;
}

// Never throws and never blocks a frame: callers don't await it before drawing.
export async function checkForUpdate(P, { cfg = {}, env = process.env, now = Date.now(), fetch = globalThis.fetch } = {}) {
  if (!enabled(cfg, env) || typeof fetch !== 'function') return;
  const rec = readJson(P.update) || {};
  if (now - (rec.checked || 0) < DAY_MS) return;
  let latest = rec.latest || null;
  try {
    const res = await fetch(LATEST_URL, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    const v = res.ok ? (await res.json()).version : null;
    if (typeof v === 'string' && SEMVER.test(v)) latest = v;
  } catch { } // offline, slow or blocked: try again tomorrow
  try { atomicWrite(P.update, JSON.stringify({ checked: now, latest })); } catch { }
}
