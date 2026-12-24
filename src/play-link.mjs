// The statusline's "▶ Play" link. Claude Code renders OSC 8 links (Cmd/Ctrl+click), so the game is always one
// click away, right where you're looking. The link opens the browser game, served by a background
// `bugpatch web --background` that is started on first need and stops itself when idle.
import fs from 'node:fs';
import { spawn as spawnChild } from 'node:child_process';
import { BIN } from './paths.mjs';
import { alive } from './store.mjs';

export const hyperlink = (url, text) => `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`;
// Terminals that show OSC 8 text but can't click it (see https://code.claude.com/docs/en/statusline).
const NO_LINKS = new Set(['Apple_Terminal']);

export function runningWeb(P) {
  try {
    const w = JSON.parse(fs.readFileSync(P.web, 'utf8'));
    return w && Number.isInteger(w.pid) && Number.isInteger(w.port) && /^[0-9a-f]{24}$/.test(w.token) && alive(w.pid) ? w : null;
  } catch { return null; }
}

const STARTING_MS = 15e3;
// Only one statusline refresh starts the server: the marker is created exclusively; a stale one is replaced.
function claimStart(P) {
  const f = `${P.web}.starting`;
  try { if (Date.now() - fs.statSync(f).mtimeMs < STARTING_MS) return false; fs.unlinkSync(f); } catch { }
  try { fs.mkdirSync(P.state, { recursive: true }); fs.closeSync(fs.openSync(f, 'wx')); return true; } catch { return false; }
}
const startBackground = () => spawnChild(process.execPath, [BIN, 'web', '--background'], { detached: true, stdio: 'ignore' }).unref();
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// The link, labelled `label`, or null when the server isn't up yet (the statusline's next refresh shows it).
// Where links can't be clicked, the command to type instead.
export function playLink(P, { env = process.env, spawn = startBackground, waitMs = 600, claim = claimStart } = {}, label = '▶ Play') {
  if (NO_LINKS.has(env.TERM_PROGRAM)) return `${label}: run bugpatch web`;
  let w = runningWeb(P);
  if (!w) {
    if (!claim(P)) return null; // another refresh is starting it
    spawn();
    for (let t = 0; !w && t < waitMs; t += 50) { sleep(50); w = runningWeb(P); }
  }
  return w ? hyperlink(`http://127.0.0.1:${w.port}/?t=${w.token}`, label) : null;
}
