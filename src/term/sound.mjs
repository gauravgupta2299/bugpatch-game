import fs from 'node:fs';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';
import { SOUNDS, soundDuration } from '../game/sfx.mjs';

export const RATE = 22050;
const MAX_LIVE = 3, DEDUPE_MS = 60;

const wave = (type, ph) => {
  const f = ph - Math.floor(ph);
  if (type === 'square') return f < 0.5 ? 1 : -1;
  if (type === 'sawtooth') return 2 * f - 1;
  if (type === 'triangle') return 1 - 4 * Math.abs(f - 0.5);
  return Math.sin(2 * Math.PI * f);
};

// Render a recipe to a 16-bit mono PCM WAV.
export function synthWav(name) {
  const n = Math.round(RATE * soundDuration(name));
  const mix = new Float64Array(n);
  for (const [f, d, type, v, slide, at] of SOUNDS[name]) {
    const s0 = Math.round(at * RATE), len = Math.round(d * RATE);
    let ph = 0;
    for (let i = 0; i < len && s0 + i < n; i++) {
      const p = i / len, freq = slide ? f * Math.pow(slide, p) : f;
      ph += freq / RATE;
      mix[s0 + i] += wave(type, ph) * v * 6 * Math.pow(0.0001 / v, p);
    }
  }
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix[i])) * 32767), 44 + i * 2);
  return b;
}

function onPath(cmd) {
  const exts = process.platform === 'win32' ? ['', ...(process.env.PATHEXT || '.EXE;.CMD').toLowerCase().split(';')] : [''];
  for (const d of (process.env.PATH || '').split(path.delimiter)) for (const x of exts) {
    if (!d) continue;
    try { fs.accessSync(path.join(d, cmd + x), process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK); return true; } catch { }
  }
  return false;
}
// Windows: one long-lived PowerShell reads WAV paths from stdin and plays them (starting one per sound is slow).
const WIN_PLAYER = "$i=[Console]::In; while(($l=$i.ReadLine()) -ne $null){ try { (New-Object Media.SoundPlayer $l).Play() } catch {} }";

function pickPlayer(platform, which) {
  if (platform === 'darwin') return which('afplay') ? Object.assign(f => ['afplay', [f]], { label: 'afplay' }) : null;
  if (platform === 'win32') return which('powershell.exe') ? Object.assign(() => null, { label: 'powershell', persistent: true }) : null;
  for (const p of ['paplay', 'pw-play', 'aplay']) if (which(p)) return Object.assign(f => [p, p === 'aplay' ? ['-q', f] : [f]], { label: p });
  return null;
}

// Plays short WAVs through the OS player. Never blocks, never throws.
export function createSound({ dir, enabled = true, ssh = false, platform = process.platform, spawn = nodeSpawn, which = onPath }) {
  const player = ssh ? null : pickPlayer(platform, which);
  let live = 0;
  const last = new Map();
  const file = name => {
    const f = path.join(dir, `${name}.wav`);
    if (!fs.existsSync(f)) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, synthWav(name)); }
    return f;
  };
  let ps = null; // the persistent Windows player
  const playWin = f => {
    if (!ps) {
      ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_PLAYER], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
      const gone = () => { ps = null; };
      ps.on('exit', gone); ps.on('error', gone); ps.stdin.on('error', gone); ps.unref();
    }
    ps.stdin.write(f + '\n');
  };
  const api = {
    available: !!player,
    player: player ? player.label : null,
    enabled: enabled && !!player,
    setEnabled(on) { api.enabled = !!on && !!player; },
    play(name) {
      if (!api.enabled || !SOUNDS[name] || live >= MAX_LIVE) return;
      const now = Date.now();
      if (now - (last.get(name) || -1e9) < DEDUPE_MS) return;
      last.set(name, now);
      try {
        if (player.persistent) { playWin(file(name)); return; }
        const [cmd, args] = player(file(name));
        const ch = spawn(cmd, args, { stdio: 'ignore', detached: true });
        live++;
        let done = false;
        const end = () => { if (!done) { done = true; live--; } };
        ch.on('exit', end); ch.on('error', end);
        ch.unref();
      } catch { }
    },
  };
  return api;
}
