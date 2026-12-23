// `bugpatch remind`: wait (in the background) for the rate limit to reset, notify, exit.
import fs from 'node:fs';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadSave } from './store.mjs';
import { scanAll } from './sensors/scan.mjs';
import { applyEvents, activeNight, fmtClock } from './world.mjs';
import { notify } from './term/notify.mjs';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'bugpatch.mjs');
const pidFile = P => path.join(P.state, 'remind.pid');
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// Current limit, read fresh from the save + any new log lines (never writes the save).
function nightFromLogs(P) {
  const save = loadSave(P.save);
  applyEvents(save, scanAll(save, P, new Map()));
  return activeNight(save, Date.now());
}

export function startRemind(P, { spawn = nodeSpawn, nightAt = () => nightFromLogs(P), ssh = !!(process.env.SSH_CONNECTION || process.env.SSH_CLIENT || process.env.SSH_TTY) } = {}) {
  if (ssh) return { status: 'ssh' }; // a desktop notification would pop up on the remote machine
  try { const pid = Number(fs.readFileSync(pidFile(P), 'utf8')); if (pid && alive(pid)) return { status: 'already running' }; } catch { }
  const night = nightAt();
  if (!night) return { status: 'no limit' };
  const ch = spawn(process.execPath, [BIN, 'remind', '--run'], { detached: true, stdio: 'ignore', windowsHide: true });
  ch.unref();
  fs.mkdirSync(P.state, { recursive: true });
  fs.writeFileSync(pidFile(P), String(ch.pid));
  return { status: 'started', until: night.until };
}

// Checks the wall clock (not a long timer) so laptop sleep can't make it late or skip it.
export async function runRemind(P, {
  now = Date.now,
  sleep = ms => new Promise(r => setTimeout(r, ms)),
  notifyFn = m => { process.stdout.write(notify(m, { local: true })); },
  nightAt = () => nightFromLogs(P),
} = {}) {
  let night = nightAt();
  try {
    while (night) {
      if (now() >= night.until) { notifyFn('bugpatch: dawn, your tokens are back'); return 'notified'; }
      await sleep(Math.min(30e3, Math.max(1000, night.until - now())));
      const next = nightAt();
      if (!next && now() < night.until) return 'cleared';
      if (next) night = next;
    }
    return 'cleared';
  } finally {
    try { if (Number(fs.readFileSync(pidFile(P), 'utf8')) === process.pid) fs.unlinkSync(pidFile(P)); } catch { }
  }
}

export async function runRemindCli(P, flags) {
  if (flags.run) { await runRemind(P); return 0; }
  const r = startRemind(P);
  if (r.status === 'no limit') console.log('no rate limit right now');
  else if (r.status === 'already running') console.log('a reminder is already waiting for dawn');
  else if (r.status === 'ssh') console.log("remind can't reach your desktop over SSH. Keep bugpatch open in a pane instead: it shows dawn and rings (bugpatch config bell on).");
  else console.log(`I'll notify you at ${fmtClock(r.until)}`);
  return 0;
}
