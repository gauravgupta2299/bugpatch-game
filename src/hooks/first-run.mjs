// The first time `bugpatch` starts in a terminal with no agent connected, offer `bugpatch setup` once.
// Claude Code and Codex are seen from their logs anyway; the rest (Antigravity, Aider, OpenCode), the instant
// pause, the statusline ▶ Play link and the terminal key all come from setup.
import fs from 'node:fs';
import path from 'node:path';
import { askLine, setupWizard } from './setup.mjs';
import { hooksStatus } from './install.mjs';

const MARK = 'setup-offered'; // in the state folder: asked once, whatever the answer

const connected = P => { try { return /: (installed|out of date)/.test(hooksStatus(P)); } catch { return false; } };

// true when setup ran. Never asks without a terminal, in CI, or a second time.
export async function offerSetup(P, { ask = askLine, log = console.log, tty = !!(process.stdin.isTTY && process.stdout.isTTY), env = process.env } = {}) {
  if (!tty || env.CI) return false;
  const mark = path.join(P.state, MARK);
  if (fs.existsSync(mark)) return false;
  try { fs.mkdirSync(P.state, { recursive: true }); fs.writeFileSync(mark, `${new Date().toISOString()}\n`); } catch { return false; } // can't remember it: don't ask every time
  if (connected(P)) return false;
  log('Welcome to bugpatch. Your agents grow the garden while they work.');
  log('Setup connects them: an instant pause when an agent finishes, a ▶ Play link in the statusline, a key to open the');
  log('game beside your agent, and Antigravity, Aider and OpenCode (Claude Code and Codex are seen from their logs anyway).');
  log('It shows every change first; `bugpatch hooks remove` undoes it.');
  if (!/^(y(es)?)?$/i.test(String(await ask('Set it up now? [Y/n] ')).trim())) { log('No problem: run `bugpatch setup` later.'); return false; }
  await setupWizard(P, {}, { ask, log, tty: true });
  return true;
}
