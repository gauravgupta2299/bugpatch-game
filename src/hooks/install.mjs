// `bugpatch hooks install|remove|status`: optional live hooks so a run pauses the moment an agent finishes.
// Every change is backed up, shown as a diff, and reversible byte for byte.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { planMore, recordMore, planRemoveMore, forgetMore, statusMore } from './more.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BIN = path.resolve(HERE, '..', '..', 'bin', 'bugpatch.mjs');
export const NOTIFY = path.join(HERE, 'codex-notify.mjs');
const MARK = 'bugpatch.mjs" ';
const CLAUDE_HOOKS = [['UserPromptSubmit', 'emit prompt --agent claude'], ['Stop', 'emit turn_end --agent claude'], ['Notification', 'emit needs_input --agent claude'], ['SessionStart', 'greet --json']];

const files = P => ({ settings: path.join(P.claude, 'settings.json'), toml: path.join(P.codex, 'config.toml'), orig: path.join(P.state, 'codex-notify-original.json'), claudeOrig: path.join(P.state, 'claude-settings-original.json') });
// Re-serialise JSON in the file's own style (indent + trailing newline), so diffs stay small.
const styleOf = text => ({ indent: (text && /\n([ \t]+)"/.exec(text) || [, '  '])[1], nl: text == null || text === '' || text.endsWith('\n') });
const stringify = (obj, st) => JSON.stringify(obj, null, st.indent) + (st.nl ? '\n' : '');
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
// Prefer a PATH entry (e.g. /opt/homebrew/bin/node) over a versioned install path that breaks on upgrade.
export function stableNode(execPath = process.execPath, pathEnv = process.env.PATH || '') {
  let real; try { real = fs.realpathSync(execPath); } catch { return execPath; }
  for (const d of pathEnv.split(path.delimiter)) {
    if (!d) continue;
    for (const name of process.platform === 'win32' ? ['node.exe'] : ['node']) {
      const c = path.join(d, name);
      try { if (fs.realpathSync(c) === real) return c; } catch { }
    }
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

// TOML array of strings → JS strings (basic "..." with JSON-style escapes, literal '...').
export function parseTomlStrings(s) {
  const out = [], re = /"((?:[^"\\]|\\.)*)"|'([^']*)'/g;
  let m;
  while ((m = re.exec(s))) out.push(m[2] !== undefined ? m[2] : JSON.parse(`"${m[1]}"`));
  return out;
}

function claudePlan(P, node, bin, { statusline = false } = {}) {
  const f = files(P).settings, before = read(f);
  let s = {};
  if (before !== null && before.trim()) {
    try { s = JSON.parse(before); } catch { return { error: `${f} is not valid JSON; fix it first (nothing was changed)` }; }
    if (!s || typeof s !== 'object' || Array.isArray(s)) return { error: `${f} is not a JSON object (nothing was changed)` };
  }
  s.hooks = s.hooks && typeof s.hooks === 'object' ? s.hooks : {};
  let added = 0;
  const ours = e => JSON.stringify(e).includes(MARK.replace(/"/g, '\\"'));
  for (const [ev, args] of CLAUDE_HOOKS) {
    const want = `"${node}" "${bin}" ${args}`;
    const list = Array.isArray(s.hooks[ev]) ? s.hooks[ev] : (s.hooks[ev] = []);
    const mine = list.filter(ours);
    if (mine.length === 1 && mine[0].hooks?.length === 1 && mine[0].hooks[0].command === want) continue;
    s.hooks[ev] = list.filter(e => !ours(e)); // drop stale copies (an old install location)
    s.hooks[ev].push({ hooks: [{ type: 'command', command: want }] });
    added++;
  }
  let note = null;
  if (statusline) {
    const want = { type: 'command', command: `"${node}" "${bin}" status --line` };
    if (!s.statusLine) { s.statusLine = want; added++; }
    else if (JSON.stringify(s.statusLine).includes(MARK.replace(/"/g, '\\"'))) { if (s.statusLine.command !== want.command) { s.statusLine = want; added++; } }
    else note = 'you already have a statusline in Claude Code; to show bugpatch in it, add the output of `bugpatch status --line` to your script';
  }
  if (!added) return { change: null, note };
  let prior = null; try { prior = JSON.parse(fs.readFileSync(files(P).claudeOrig, 'utf8')); } catch { }
  if (prior && before && before.includes(MARK.replace(/"/g, '\\"'))) return { note, change: { file: f, label: 'Claude Code hooks', before, after: stringify(s, styleOf(before)) }, original: { text: prior.text, hadHooks: prior.hadHooks } };
  return { note, change: { file: f, label: 'Claude Code hooks', before: before ?? '', after: stringify(s, styleOf(before)) }, original: { text: before, hadHooks: before != null && /"hooks"\s*:/.test(before) } };
}

function topLevelNotify(lines) {
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\[/.test(lines[i])) return -1;
    if (/^\s*notify\s*=/.test(lines[i])) return i;
  }
  return -1;
}

function codexPlan(P, node, notify = NOTIFY) {
  const f = files(P).toml, before = read(f);
  if (before === null) return { change: null, skipped: 'no Codex config found' };
  const lines = before.split('\n'), i = topLevelNotify(lines);
  const ours = `notify = [${JSON.stringify(node)}, ${JSON.stringify(notify)}]`;
  if (i >= 0) {
    if (lines[i].includes('codex-notify.mjs')) {
      if (lines[i] === ours) return { change: null };
      return { change: { file: f, label: 'Codex notify', before, after: [...lines.slice(0, i), ours, ...lines.slice(i + 1)].join('\n') } }; // moved install: keep the saved original
    }
    const value = lines[i].slice(lines[i].indexOf('=') + 1).trim();
    if (value.startsWith('[') && !/\]\s*(#.*)?\r?$/.test(value)) return { error: `${f} has a multi-line notify setting; bugpatch won't edit it. Add bugpatch by hand (see docs/ADAPTERS.md).` };
    const after = [...lines.slice(0, i), ours, ...lines.slice(i + 1)].join('\n');
    return { change: { file: f, label: 'Codex notify', before, after }, original: { line: lines[i], argv: parseTomlStrings(value) } };
  }
  return { change: { file: f, label: 'Codex notify', before, after: `${ours}\n${before}` }, original: { line: null, argv: [] } };
}

export function planInstall(P, { node = stableNode(), bin = BIN, notify = NOTIFY, statusline = false, extras = [] } = {}) {
  if (/[\\/]_npx[\\/]/.test(bin)) return { error: 'bugpatch is running from a temporary npx cache, so hooks would break when it is cleaned. Install it first: npm i -g bugpatch', changes: [] };
  const c = claudePlan(P, node, bin, { statusline }), x = codexPlan(P, node, notify);
  const error = c.error || x.error;
  if (error) return { error, changes: [] };
  const m = planMore(P, node, bin, extras);
  return { changes: [c.change, x.change, ...m.changes].filter(Boolean), codexOriginal: x.original || null, claudeOriginal: c.original || null, notes: [...(c.note ? [c.note] : []), ...(x.skipped ? [x.skipped] : []), ...m.notes] };
}

function writeWithBackup(file, before, after) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (before) fs.writeFileSync(backupName(file), before);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, after); fs.renameSync(tmp, file);
}

export function applyInstall(P, plan) {
  for (const c of plan.changes) {
    fs.mkdirSync(P.state, { recursive: true });
    if (c.label === 'Codex notify' && plan.codexOriginal) fs.writeFileSync(files(P).orig, JSON.stringify(plan.codexOriginal, null, 2));
    if (c.label === 'Claude Code hooks' && plan.claudeOriginal) fs.writeFileSync(files(P).claudeOrig, JSON.stringify({ ...plan.claudeOriginal, installed: c.after }));
    if (c.agent) recordMore(P, c);
    writeWithBackup(c.file, c.before, c.after);
  }
}

export function planRemove(P) {
  const F = files(P), changes = [];
  const before = read(F.settings);
  if (before && before.includes(MARK.replace(/"/g, '\\"'))) {
    let rec = null; try { rec = JSON.parse(fs.readFileSync(F.claudeOrig, 'utf8')); } catch { }
    if (rec && rec.installed === before) {
      // untouched since install: put the original bytes back (or remove the file we created)
      changes.push({ file: F.settings, label: 'Claude Code hooks', before, after: rec.text, deleteFile: rec.text == null });
    } else try {
      const s = JSON.parse(before);
      for (const [ev] of CLAUDE_HOOKS) {
        if (!Array.isArray(s.hooks?.[ev])) continue;
        s.hooks[ev] = s.hooks[ev].filter(e => !JSON.stringify(e).includes(MARK.replace(/"/g, '\\"')));
        if (!s.hooks[ev].length) delete s.hooks[ev];
      }
      if (s.statusLine && JSON.stringify(s.statusLine).includes(MARK.replace(/"/g, '\\"'))) delete s.statusLine;
      if (s.hooks && !Object.keys(s.hooks).length && !(rec && rec.hadHooks)) delete s.hooks;
      changes.push({ file: F.settings, label: 'Claude Code hooks', before, after: stringify(s, styleOf(before)) });
    } catch { }
  }
  const t = read(F.toml);
  if (t) {
    const lines = t.split('\n'), i = topLevelNotify(lines);
    if (i >= 0 && lines[i].includes('codex-notify.mjs')) {
      let orig = { line: null };
      try { orig = JSON.parse(fs.readFileSync(F.orig, 'utf8')); } catch { }
      const rest = orig.line == null ? [...lines.slice(0, i), ...lines.slice(i + 1)] : [...lines.slice(0, i), orig.line, ...lines.slice(i + 1)];
      changes.push({ file: F.toml, label: 'Codex notify', before: t, after: rest.join('\n') });
    }
  }
  changes.push(...planRemoveMore(P));
  return { changes };
}

export function removeHooks(P) {
  const plan = planRemove(P);
  for (const c of plan.changes) {
    if (c.deleteFile) { fs.writeFileSync(backupName(c.file), c.before); fs.unlinkSync(c.file); }
    else writeWithBackup(c.file, c.before, c.after);
  }
  if (plan.changes.some(c => c.label === 'Codex notify')) try { fs.unlinkSync(files(P).orig); } catch { }
  if (plan.changes.some(c => c.label === 'Claude Code hooks')) try { fs.unlinkSync(files(P).claudeOrig); } catch { }
  for (const c of plan.changes) if (c.agent) forgetMore(P, c.agent);
  return plan;
}

export function hooksStatus(P) {
  const F = files(P), s = read(F.settings), t = read(F.toml);
  const claude = s && s.includes(MARK.replace(/"/g, '\\"')) ? 'installed' : 'not installed';
  const codex = t == null ? 'no config' : t.includes('codex-notify.mjs') ? 'installed' : 'not installed';
  return `claude: ${claude} · codex: ${codex} · ${statusMore(P)}`;
}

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
