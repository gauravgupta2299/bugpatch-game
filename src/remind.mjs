// `bugpatch remind`: wait (in the background) for the rate limit to reset, notify, exit.
import fs from 'node:fs';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';
import { BIN } from './paths.mjs';
import { loadSave, alive } from './store.mjs';
import { spawnDetached } from './proc.mjs';
import { detectCaps } from './term/caps.mjs';
import { scanAll } from './sensors/scan.mjs';
import { applyEvents, activeNight, fmtClock } from './world.mjs';
import { notify } from './term/notify.mjs';

const pidFile = P => path.join(P.state, 'remind.pid');

// Current limit from the save plus any new log lines (never writes the save). The waiter calls it
// every 30 s for hours: it keeps the save and positions in memory and reads only what was appended.
function logWatcher(P) {
  let save = null;
  const mem = new Map();
  return () => {
    if (!save) save = loadSave(P.save);
    applyEvents(save, scanAll(save, P, mem));
    return activeNight(save, Date.now());
  };
}

export function startRemind(P, { spawn = nodeSpawn, nightAt = logWatcher(P), ssh = detectCaps().ssh } = {}) {
  if (ssh) return { status: 'ssh' }; // a desktop notification would pop up on the remote machine
  try { const pid = Number(fs.readFileSync(pidFile(P), 'utf8')); if (pid && alive(pid)) return { status: 'already running' }; } catch { }
  const night = nightAt();
  if (!night) return { status: 'no limit' };
  const ch = spawnDetached(process.execPath, [BIN, 'remind', '--run'], {}, spawn);
  if (!ch) return { status: 'failed' };
  fs.mkdirSync(P.state, { recursive: true });
  fs.writeFileSync(pidFile(P), String(ch.pid));
  return { status: 'started', until: night.until };
}

// Checks the wall clock (not a long timer) so laptop sleep can't make it late or skip it.
export async function runRemind(P, {
  now = Date.now,
  sleep = ms => new Promise(r => setTimeout(r, ms)),
  notifyFn = m => { process.stdout.write(notify(m, { local: true })); },
  nightAt = logWatcher(P),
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
  else if (r.status === 'failed') console.log("couldn't start the background reminder");
  else if (r.status === 'ssh') console.log("remind can't reach your desktop over SSH. Keep bugpatch open in a pane instead: it shows dawn and rings (bugpatch config bell on).");
  else console.log(`I'll notify you at ${fmtClock(r.until)}`);
  return 0;
}
