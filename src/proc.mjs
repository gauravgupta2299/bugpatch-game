// Small helpers for running other programs.
import fs from 'node:fs';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';

// Is `cmd` an executable on PATH? (Windows: any PATHEXT extension.)
export function onPath(cmd, env = process.env, platform = process.platform) {
  const win = platform === 'win32';
  const exts = win ? ['', ...(env.PATHEXT || '.EXE;.CMD').toLowerCase().split(';')] : [''];
  for (const d of (env.PATH || '').split(path.delimiter)) for (const x of exts) {
    if (!d) continue;
    try { fs.accessSync(path.join(d, cmd + x), win ? fs.constants.F_OK : fs.constants.X_OK); return true; } catch { }
  }
  return false;
}

// Start a program in the background and forget it: no console window, no output, never throws.
export function spawnDetached(cmd, args, opts = {}, spawn = nodeSpawn) {
  try {
    const ch = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true, ...opts });
    ch.on('error', () => { });
    ch.unref();
    return ch;
  } catch { return null; }
}
