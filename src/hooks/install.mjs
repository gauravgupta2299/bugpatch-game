// `bugpatch hooks install|remove|status`: optional live hooks so a run pauses the moment an agent finishes.
// Every change is backed up, shown as a diff, and reversible byte for byte.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { BIN } from '../paths.mjs';
import { atomicWrite } from '../store.mjs';
import { NOTIFY, planAdapters, recordOriginal, forgetOriginal, planRemoveAdapters, adaptersStatus } from './adapters.mjs';

export { BIN, NOTIFY };
export { parseTomlStrings } from './adapters.mjs';

// Prefer a PATH entry (e.g. /opt/homebrew/bin/node) over a versioned install path that breaks on upgrade.
export function stableNode(execPath = process.execPath, pathEnv = process.env.PATH || '') {
  let real; try { real = fs.realpathSync(execPath); } catch { return execPath; }
  const name = process.platform === 'win32' ? 'node.exe' : 'node';
  for (const d of pathEnv.split(path.delimiter)) {
    if (!d) continue;
    const c = path.join(d, name);
    try { if (fs.realpathSync(c) === real) return c; } catch { }
  }
  return execPath;
}
const stamp = (d = new Date()) => d.toISOString().replace(/[-:T.Z]/g, '').slice(0, 17);
// A backup name that is never reused (millisecond stamp + counter).
function backupName(file) {
  const base = `${file}.bugpatch-backup-${stamp()}`;
  let name = base;
  for (let i = 1; fs.existsSync(name); i++) name = `${base}-${i}`;
  return name;
}

export function planInstall(P, { node = stableNode(), bin = BIN, notify = NOTIFY, statusline = false, extras = [] } = {}) {
  if (/[\\/]_npx[\\/]/.test(bin)) return { error: 'bugpatch is running from a temporary npx cache, so hooks would break when it is cleaned. Install it first: npm i -g bugpatch', changes: [] };
  return planAdapters(P, node, bin, { notify, statusline, extras });
}

function writeWithBackup(file, before, after) {
  if (before) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(backupName(file), before); }
  atomicWrite(file, after);
}

export function applyInstall(P, plan) {
  for (const c of plan.changes) { recordOriginal(P, c); writeWithBackup(c.file, c.before, c.after); }
}

export const planRemove = P => ({ changes: planRemoveAdapters(P) });

export function removeHooks(P) {
  const plan = planRemove(P);
  for (const c of plan.changes) {
    if (c.deleteFile) { fs.writeFileSync(backupName(c.file), c.before); fs.unlinkSync(c.file); }
    else writeWithBackup(c.file, c.before, c.after);
    forgetOriginal(P, c.agent);
  }
  return plan;
}

export const hooksStatus = adaptersStatus;

// Minimal line diff (LCS) for the preview.
export function diff(a, b) {
  const A = a.split('\n'), B = b.split('\n'), n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { i++; j++; continue; }
    if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) out.push(`+ ${B[j++]}`);
    else out.push(`- ${A[i++]}`);
  }
  return out.join('\n');
}

const ask = q => new Promise(ok => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); ok(/^y(es)?$/i.test(a.trim())); }); });

export async function hooksCommand(P, pos, flags, { setup = false } = {}) {
  const sub = pos[0] || 'status';
  if (sub === 'status') { console.log(hooksStatus(P)); return 0; }
  if (sub !== 'install' && sub !== 'remove') { console.error('usage: bugpatch hooks install|remove|status [--yes] [--dry-run]'); return 2; }
  if (setup) console.log('bugpatch setup: live hooks for your agents, the Claude Code statusline and a tmux key (prefix + B).\nEverything is shown first, backed up, and undone by: bugpatch hooks remove');
  const plan = sub === 'install' ? planInstall(P, setup ? { statusline: true, extras: ['tmux'] } : {}) : planRemove(P);
  if (plan.error) { console.error(`bugpatch: ${plan.error}`); return 1; }
  for (const n of plan.notes || []) console.log(`(${n})`);
  if (!plan.changes.length) { console.log(sub === 'install' ? (setup ? 'everything is already set up.' : 'hooks are already installed.') : 'no bugpatch hooks found.'); return 0; }
  for (const c of plan.changes) console.log(`\n${c.label}: ${c.file}\n${c.deleteFile ? '(file created by bugpatch: will be deleted)' : diff(c.before, c.after)}`);
  if (flags['dry-run']) { console.log('\n(dry run: nothing was changed)'); return 0; }
  if (!flags.yes) {
    if (!process.stdin.isTTY) { console.log('\nre-run with --yes to apply.'); return 1; }
    if (!(await ask('\napply these changes? backups are written next to each file. [y/N] '))) { console.log('nothing was changed.'); return 0; }
  }
  if (sub === 'install') applyInstall(P, plan); else removeHooks(P);
  console.log(sub === 'install' ? '\ndone. Your next agent turn will pause bugpatch the moment it ends. Undo: bugpatch hooks remove' : '\nremoved. Everything else was left as it was.');
  if (setup && plan.changes.some(c => c.agent === 'tmux')) console.log('tmux: reload with  tmux source-file ' + plan.changes.find(c => c.agent === 'tmux').file + '  then press prefix + B.');
  if (setup) console.log('play now: bugpatch   ·   in a side pane: bugpatch pane   ·   in a browser: bugpatch web');
  return 0;
}
