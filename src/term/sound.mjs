import fs from 'node:fs';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';
import { SOUNDS, soundDuration, renderNotes } from '../game/sfx.mjs';
import { trackNotes, trackSeconds } from '../game/music.mjs';
import { onPath } from '../proc.mjs';

export const RATE = 22050;
const MAX_LIVE = 3, DEDUPE_MS = 60;

// 16-bit mono PCM WAV from samples in [-1, 1].
function wavBytes(pcm) {
  const n = pcm.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(pcm[i] * 32767), 44 + i * 2);
  return b;
}
export const synthWav = name => wavBytes(renderNotes(SOUNDS[name], soundDuration(name), RATE));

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
  const ready = new Set(); // files known to exist: no disk check per sound
  const file = name => {
    const f = path.join(dir, `${name}.wav`);
    if (!ready.has(f)) {
      if (!fs.existsSync(f)) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, synthWav(name)); }
      ready.add(f);
    }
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

const PLAYED_ENOUGH = 0.5; // a loop that ends before half its length means the player failed
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };

// Windows: music gets its own long-lived PowerShell (a process plays one SoundPlayer sound at a time, so effects
// in the other one still play over it). A path starts that file looping; an empty line stops.
const WIN_MUSIC = "$i=[Console]::In; $p=$null; while(($l=$i.ReadLine()) -ne $null){ try { if($p){$p.Stop()}; $p=$null; if($l){ $p=New-Object Media.SoundPlayer $l; $p.PlayLooping() } } catch {} }";

// Loops one music track through the OS player: elsewhere the player is started again each time it ends.
// `play(name)` switches track (null for silence); never blocks, never throws.
export function createMusic({ dir, enabled = false, ssh = false, platform = process.platform, spawn = nodeSpawn, which = onPath, clock = Date.now }) {
  const player = ssh ? null : pickPlayer(platform, which);
  let track = null, ch = null, ps = null;
  // Named by a hash of the tune, so a version that changes it writes a new file (and drops the old one).
  const file = name => {
    const notes = trackNotes(name), f = path.join(dir, `music-${name}-${fnv(JSON.stringify(notes))}.wav`);
    if (!fs.existsSync(f)) {
      fs.mkdirSync(dir, { recursive: true });
      for (const old of fs.readdirSync(dir)) if (old.startsWith(`music-${name}-`)) fs.rmSync(path.join(dir, old), { force: true });
      fs.writeFileSync(f, wavBytes(renderNotes(notes, trackSeconds(name), RATE)));
    }
    return f;
  };
  const toWin = line => {
    if (!ps) {
      ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_MUSIC], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
      const gone = () => { ps = null; };
      ps.on('exit', gone); ps.on('error', gone); ps.stdin.on('error', gone); ps.unref();
    }
    ps.stdin.write(line + '\n');
  };
  // Played to (nearly) the end: start it again. A player that quits early failed: leave it until the next track.
  const start = name => {
    const [cmd, args] = player(file(name)), began = clock();
    const mine = ch = spawn(cmd, args, { stdio: 'ignore' });
    const again = () => {
      if (ch !== mine) return;
      ch = null;
      if (track === name && clock() - began >= trackSeconds(name) * 1000 * PLAYED_ENOUGH) safely(() => start(name));
    };
    mine.on('exit', again); mine.on('error', () => { if (ch === mine) ch = null; }); // no player: silent until the next track
    mine.unref();
  };
  const halt = () => {
    if (player && player.persistent) { if (ps) ps.stdin.write('\n'); return; }
    const old = ch; ch = null;
    if (old) old.kill();
  };
  const safely = fn => { try { fn(); } catch { } }; // a failure stays silent until the next track
  const api = {
    available: !!player,
    enabled: enabled && !!player,
    setEnabled(on) { api.enabled = !!on && !!player; if (!api.enabled) api.stop(); },
    play(name) {
      if (!api.enabled) name = null;
      if (name === track) return;
      track = name;
      safely(() => {
        if (!name) return halt();
        if (player.persistent) return toWin(file(name));
        halt(); start(name);
      });
    },
    stop() { api.play(null); },
  };
  return api;
}
