// One adapter per agent: where its config lives, how bugpatch is added to it, how bugpatch is
// taken out again, and whether bugpatch is in it. Install records the original bytes, so remove
// restores them exactly when nothing else changed since; otherwise only bugpatch's part goes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from '../store.mjs';
import { onPath } from '../proc.mjs';
import { claudeDirs, codexDirs, homeId } from '../agents.mjs';

export const NOTIFY = path.join(path.dirname(fileURLToPath(import.meta.url)), 'codex-notify.mjs');
const NOTIFY_NAME = path.basename(NOTIFY);

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const exists = f => { try { fs.statSync(f); return true; } catch { return false; } };
const withNl = s => (s && !s.endsWith('\n') ? s + '\n' : s);
export const recFile = (P, id) => path.join(P.state, `hooks-original-${id}.json`);
const cmdLine = (node, bin, args) => `"${node}" "${bin}" ${args}`;
const emitCmd = (node, bin, kind, agent, json = false) => cmdLine(node, bin, `emit ${kind} --agent ${agent}${json ? ' --json' : ''}`);
// Re-serialise JSON in the file's own style (indent + trailing newline), so diffs stay small.
const styleOf = text => ({ indent: (text && /\n([ \t]+)"/.exec(text) || [, '  '])[1], nl: text == null || text === '' || text.endsWith('\n') });
const stringify = (obj, st) => JSON.stringify(obj, null, st.indent) + (st.nl ? '\n' : '');
// Parse a JSON config that must be an object; empty or missing is {}.
function parseObject(f, text) {
  if (text == null || !text.trim()) return { obj: {} };
  let obj; try { obj = JSON.parse(text); } catch { return { bad: `${f} is not valid JSON` }; }
  return obj && typeof obj === 'object' && !Array.isArray(obj) ? { obj } : { bad: `${f} is not a JSON object` };
}

// ── Claude Code: settings.json hooks (and, with setup, the statusline).
// Our commands are recognised by the bin path inside a JSON string: …bugpatch.mjs\" …
const CLAUDE_MARK = 'bugpatch.mjs\\" ';
const isOurs = x => JSON.stringify(x).includes(CLAUDE_MARK);
const CLAUDE_HOOKS = [
  ['UserPromptSubmit', 'emit prompt --agent claude'],
  ['Stop', 'emit turn_end --agent claude'],
  ['Notification', 'emit needs_input --agent claude'],
  ['SessionStart', 'greet --json'],
];
// One adapter per Claude Code / Codex folder (src/agents.mjs), each with its own install record (homeId).
const STATUS_REFRESH_S = 5;
const tilde = (P, d) => (d.startsWith(P.home + path.sep) ? '~' + d.slice(P.home.length) : d);
const perHome = (P, agent, base, label, file) => ({ dir, real }) => ({
  ...base,
  id: homeId(P, agent, real),
  legacyId: agent, // installs from before per-folder records kept theirs under the plain name
  label: `${label} (${tilde(P, dir)})`,
  statusName: `${agent} (${tilde(P, dir)})`,
  file: () => path.join(dir, file),
});
const claude = {
  present: () => true, // settings.json is created if missing
  // current: plan only what is installed already (to tell whether it is out of date), nothing new
  plan(P, node, bin, { statusline = false, hooks = true, current = false } = {}) {
    const f = this.file(P), before = read(f);
    const { obj: s, bad } = parseObject(f, before);
    if (bad) return { error: `${bad}; fix it first (nothing was changed)` };
    s.hooks = s.hooks && typeof s.hooks === 'object' ? s.hooks : {};
    if (current) hooks = Object.values(s.hooks).some(l => Array.isArray(l) && l.some(isOurs));
    let added = 0;
    for (const [ev, args] of hooks ? CLAUDE_HOOKS : []) {
      const want = cmdLine(node, bin, args);
      const list = Array.isArray(s.hooks[ev]) ? s.hooks[ev] : [];
      const mine = list.filter(isOurs);
      if (mine.length === 1 && mine[0].hooks?.length === 1 && mine[0].hooks[0].command === want) continue;
      s.hooks[ev] = [...list.filter(e => !isOurs(e)), { hooks: [{ type: 'command', command: want }] }]; // drops stale copies
      added++;
    }
    let note = null;
    if (statusline || (s.statusLine && isOurs(s.statusLine))) { // asked for, or ours already: keep it current
      // refreshInterval (seconds): Claude Code otherwise redraws only on new messages, so the turn timer and the
      // play link would freeze during a long command.
      const want = { type: 'command', command: cmdLine(node, bin, statusCmd('claude')), refreshInterval: STATUS_REFRESH_S };
      const stale = x => x.command !== want.command || x.refreshInterval !== want.refreshInterval;
      if (!s.statusLine || (isOurs(s.statusLine) && stale(s.statusLine))) { s.statusLine = { ...s.statusLine, ...want }; added++; }
      else if (!isOurs(s.statusLine)) note = 'you already have a statusline in Claude Code; to show bugpatch in it, add the output of `bugpatch status --line` to your script';
    }
    if (!added) return { note };
    return { note, change: { file: f, before: before ?? '', after: stringify(s, styleOf(before)) }, text: before };
  },
  strip(text, rec) {
    const s = JSON.parse(text);
    for (const [ev] of CLAUDE_HOOKS) {
      if (!Array.isArray(s.hooks?.[ev])) continue;
      s.hooks[ev] = s.hooks[ev].filter(e => !isOurs(e));
      if (!s.hooks[ev].length) delete s.hooks[ev];
    }
    if (s.statusLine && isOurs(s.statusLine)) delete s.statusLine;
    const hadHooks = typeof rec?.text === 'string' && /"hooks"\s*:/.test(rec.text);
    if (s.hooks && !Object.keys(s.hooks).length && !hadHooks) delete s.hooks;
    return stringify(s, styleOf(text));
  },
  has: text => text.includes(CLAUDE_MARK),
};

// ── Codex: the top-level `notify` in config.toml runs our wrapper, which then runs theirs.
// TOML array of strings → JS strings (basic "..." with JSON-style escapes, literal '...').
export function parseTomlStrings(s) {
  const out = [], re = /"((?:[^"\\]|\\.)*)"|'([^']*)'/g;
  let m;
  while ((m = re.exec(s))) out.push(m[2] !== undefined ? m[2] : JSON.parse(`"${m[1]}"`));
  return out;
}
// Index of the top-level `notify = …` line (before any [table]), or -1.
function topLevelNotify(lines) {
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\[/.test(lines[i])) return -1;
    if (/^\s*notify\s*=/.test(lines[i])) return i;
  }
  return -1;
}
const notifyLine = text => { const lines = text.split('\n'), i = topLevelNotify(lines); return i >= 0 ? lines[i] : null; };
const codex = {
  present() { return exists(this.file()); },
  missing: 'no Codex config found',
  plan(P, node, bin, { notify = NOTIFY } = {}) {
    const f = this.file(P), before = read(f);
    const lines = before.split('\n'), i = topLevelNotify(lines);
    const ours = `notify = [${JSON.stringify(node)}, ${JSON.stringify(notify)}]`;
    if (i >= 0 && lines[i] === ours) return {};
    if (i >= 0 && !lines[i].includes(NOTIFY_NAME)) {
      const value = lines[i].slice(lines[i].indexOf('=') + 1).trim();
      if (value.startsWith('[') && !/\]\s*(#.*)?\r?$/.test(value)) return { error: `${f} has a multi-line notify setting; bugpatch won't edit it. Add bugpatch by hand (see docs/ADAPTERS.md).` };
    }
    const after = i >= 0 ? [...lines.slice(0, i), ours, ...lines.slice(i + 1)].join('\n') : `${ours}\n${before}`;
    return { change: { file: f, before, after }, text: before };
  },
  strip(text, rec) {
    const lines = text.split('\n'), i = topLevelNotify(lines);
    if (i < 0 || !lines[i].includes(NOTIFY_NAME)) return null;
    const theirs = typeof rec?.text === 'string' ? notifyLine(rec.text) : null;
    lines.splice(i, 1, ...(theirs == null ? [] : [theirs]));
    return lines.join('\n');
  },
  has: text => (notifyLine(text) || '').includes(NOTIFY_NAME),
};
// The notifier Codex ran before bugpatch, as argv (for codex-notify.mjs to pass the payload on to).
// Codex runs it with that folder's CODEX_HOME (or none, for ~/.codex), so P.codex names the folder.
export function originalNotifier(P) {
  const rec = readJson(recFile(P, homeId(P, 'codex', fs.realpathSync(P.codex)))) || readJson(recFile(P, 'codex'));
  const line = typeof rec?.text === 'string' ? notifyLine(rec.text) : null;
  return line ? parseTomlStrings(line.slice(line.indexOf('=') + 1)) : [];
}

// The statusline command inside an agent: names the agent, so the line shows only that agent's turn.
const statusCmd = agent => `status --line --link --agent ${agent}`;

// ── Antigravity CLI / IDE (Gemini CLI's successor): ~/.gemini/config/hooks.json, a map of named hooks.
// Its file-editing tools (as its own logs name them), and Gemini CLI's older names.
const AG_EDIT_TOOLS = ['write_to_file', 'replace_file_content', 'multi_replace_file_content', 'write_file', 'edit_file'].join('|');
const antigravity = {
  id: 'antigravity', label: 'Antigravity hooks',
  file: P => path.join(P.antigravity, 'hooks.json'),
  present: P => exists(P.antigravity),
  plan(P, node, bin) {
    const f = this.file(P), before = read(f);
    const { obj: h, bad } = parseObject(f, before);
    if (bad) return { note: `${bad}; skipped Antigravity` };
    const ours = {
      PostToolUse: [{ matcher: AG_EDIT_TOOLS, hooks: [{ type: 'command', command: emitCmd(node, bin, 'edit', 'antigravity', true), timeout: 5 }] }],
      Stop: [{ type: 'command', command: emitCmd(node, bin, 'turn_end', 'antigravity', true), timeout: 5 }],
      PreInvocation: [{ type: 'command', command: emitCmd(node, bin, 'invoke', 'antigravity', true), timeout: 5 }], // turn start + busy (see emit.mjs)
    };
    if (JSON.stringify(h.bugpatch) === JSON.stringify(ours)) return {};
    h.bugpatch = ours;
    return { change: { file: f, before: before ?? '', after: stringify(h, styleOf(before)) }, text: before };
  },
  strip(text) {
    const h = JSON.parse(text);
    if (!h || !h.bugpatch) return null;
    delete h.bugpatch;
    return stringify(h, styleOf(text));
  },
  has: text => { try { return !!JSON.parse(text).bugpatch; } catch { return false; } },
};

// ── Aider: ~/.aider.conf.yml gets notifications + notifications_command (run when a reply is ready).
const AIDER_MARK = '# bugpatch: tells bugpatch when aider is waiting for you (undo: bugpatch hooks remove)';
const AIDER_KEY = /^notifications(_command)?\s*:/;
const yq = s => `'${s.replace(/'/g, "''")}'`;
const aider = {
  id: 'aider', label: 'Aider notifications',
  file: P => P.aider,
  present: P => exists(P.aider),
  plan(P, node, bin) {
    const f = this.file(P), before = read(f) ?? '';
    const block = [AIDER_MARK, 'notifications: true', `notifications_command: ${yq(emitCmd(node, bin, 'turn_end', 'aider'))}`].join('\n') + '\n';
    const mine = this.has(before);
    if (!mine && new RegExp(AIDER_KEY.source, 'm').test(before)) return { note: `${f} already sets notifications / notifications_command; add bugpatch by hand (docs/ADAPTERS.md)` };
    const after = withNl(mine ? this.strip(before) : before) + block;
    return after === before ? {} : { change: { file: f, before, after }, text: before };
  },
  strip(text) {
    const lines = text.split('\n'), i = lines.indexOf(AIDER_MARK);
    if (i < 0) return null;
    let n = 1;
    while (n < 3 && AIDER_KEY.test(lines[i + n] || '')) n++;
    lines.splice(i, n);
    return lines.join('\n');
  },
  has: text => text.includes(AIDER_MARK),
};

// ── OpenCode: a global plugin file in ~/.config/opencode/plugins/.
const OPENCODE_HEAD = '// bugpatch:';
const opencodePlugin = (node, bin) => `${OPENCODE_HEAD} tells bugpatch when OpenCode finishes a turn or edits a file.
// Written by \`bugpatch hooks install\`; remove with \`bugpatch hooks remove\`.
import { spawn } from 'node:child_process';
const NODE = ${JSON.stringify(node)}, BIN = ${JSON.stringify(bin)};
const run = kind => { try { spawn(NODE, [BIN, 'emit', kind, '--agent', 'opencode'], { stdio: 'ignore', detached: true }).unref(); } catch { } };
export const Bugpatch = async () => ({
  event: async ({ event }) => {
    if (!event) return;
    if (event.type === 'session.idle') run('turn_end');
    else if (event.type === 'file.edited') run('edit');
    else if (event.type === 'permission.updated' || event.type === 'permission.asked') run('needs_input');
  },
});
`;
const opencode = {
  id: 'opencode', label: 'OpenCode plugin',
  file: P => path.join(P.opencode, 'plugins', 'bugpatch.js'),
  present: P => exists(P.opencode),
  plan(P, node, bin) {
    const f = this.file(P), before = read(f), after = opencodePlugin(node, bin);
    if (before === after) return {};
    if (before != null && !this.has(before)) return { note: `${f} exists and is not bugpatch's; skipped OpenCode` };
    return { change: { file: f, before: before ?? '', after }, text: before };
  },
  strip: () => null, // the whole file is ours: removed only if unchanged
  has: text => text.startsWith(OPENCODE_HEAD),
};

// ── tmux (only via `bugpatch setup`): prefix + B opens bugpatch in a side pane.
const TMUX_END = ' # bugpatch';
const tmuxConf = P => [P.tmux, P.tmuxXdg].find(f => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || P.tmux;
const tmux = {
  id: 'tmux', label: 'tmux key (prefix + B)', optIn: true,
  file: tmuxConf,
  present: P => exists(tmuxConf(P)) || onPath('tmux'),
  plan(P, node, bin) {
    const f = this.file(P), before = read(f) ?? '';
    if (/'/.test(node + bin)) return { note: 'tmux: the install path has a quote in it; add the key by hand (docs/ADAPTERS.md)' };
    const line = `bind-key B split-window -h -l 45% '${cmdLine(node, bin, '').trimEnd()}'${TMUX_END}`;
    const lines = before.split('\n'), i = lines.findIndex(l => l.endsWith(TMUX_END));
    const text = exists(f) ? before : null;
    if (i >= 0) {
      if (lines[i] === line) return {};
      lines[i] = line;
      return { change: { file: f, before, after: lines.join('\n') }, text };
    }
    if (/^\s*bind(-key)?\s+(-\S+\s+)*B\s/m.test(before)) return { note: `tmux: prefix + B is already bound in ${f}; skipped` };
    return { change: { file: f, before, after: withNl(before) + line + '\n' }, text };
  },
  strip: text => text.split('\n').filter(l => !l.endsWith(TMUX_END)).join('\n'),
  has: text => text.split('\n').some(l => l.endsWith(TMUX_END)),
};

// ── Antigravity CLI statusline (https://antigravity.google/docs/cli/statusline): the same garden line and
// ▶ Play link as in Claude Code, shown below Antigravity's own line (stack_with_default). Only with setup's
// statusline step; it never replaces a statusline you set up yourself.
const agyStatus = {
  id: 'agy-statusline', label: 'Antigravity statusline', optIn: true,
  file: P => P.agySettings,
  present: P => exists(path.dirname(P.agySettings)),
  plan(P, node, bin, { statusline = false } = {}) {
    const f = this.file(P), before = read(f);
    const { obj: s, bad } = parseObject(f, before);
    if (bad) return statusline ? { note: `${bad}; skipped the Antigravity statusline` } : {};
    if (!statusline && !(s.statusLine && isOurs(s.statusLine))) return {}; // not asked for, and not ours to keep current
    if (s.statusLine && !isOurs(s.statusLine)) return { note: 'you already have a statusline in Antigravity; to show bugpatch in it, add the output of `bugpatch status --line` to your script' };
    const want = { type: 'command', command: cmdLine(node, bin, statusCmd('antigravity')), stack_with_default: true };
    if (JSON.stringify(s.statusLine) === JSON.stringify(want)) return {};
    s.statusLine = want;
    return { change: { file: f, before: before ?? '', after: stringify(s, styleOf(before)) }, text: before };
  },
  strip(text) {
    const s = JSON.parse(text);
    if (!s || !s.statusLine || !isOurs(s.statusLine)) return null;
    delete s.statusLine;
    return stringify(s, styleOf(text));
  },
  has: text => { try { return isOurs(JSON.parse(text).statusLine || {}); } catch { return false; } },
};

// ── iTerm2: a "bugpatch" profile in DynamicProfiles/ (a file iTerm2 reads and watches; its own settings are
// never edited). Its command starts the game, so one key binding (Settings → Keys → Key Bindings: "Split
// Vertically with Profile" → bugpatch) opens it beside your agent. iTerm2 keeps key bindings in its own
// preferences, which it overwrites while running, so that one binding is left to you.
const ITERM_GUID = 'bugpatch-game-profile';
const iterm = {
  id: 'iterm', label: 'iTerm2 bugpatch profile', optIn: true,
  file: P => P.itermProfile,
  present: P => exists(path.dirname(path.dirname(P.itermProfile))),
  plan(P, node, bin) {
    const f = this.file(P), before = read(f);
    if (before != null && !this.has(before)) return { note: `iTerm2: ${f} isn't bugpatch's; skipped` };
    const after = JSON.stringify({ Profiles: [{
      Name: 'bugpatch', Guid: ITERM_GUID,
      'Custom Command': 'Yes', Command: cmdLine(node, bin, '').trimEnd(),
      'Close Sessions On End': true, // quitting the game closes its pane
    }] }, null, 2) + '\n';
    return before === after ? {} : { change: { file: f, before: before ?? '', after }, text: before };
  },
  strip: () => null, // the whole file is bugpatch's: removing deletes it
  has: text => text.includes(`"${ITERM_GUID}"`),
};

export const adaptersFor = P => [
  ...claudeDirs(P, { forSetup: true, confirmedOnly: true }).map(perHome(P, 'claude', claude, 'Claude Code hooks', 'settings.json')),
  ...codexDirs(P, { confirmedOnly: true }).map(perHome(P, 'codex', codex, 'Codex notify', 'config.toml')),
  antigravity, agyStatus, aider, opencode, tmux, iterm,
];

// Every change to make, with the original bytes to record for each file. An adapter error stops the install.
// step (setup's wizard asks about each separately): 'hooks' (no statusline, no keys), 'statusline' (only
// that), 'keys' (the tmux key and the iTerm2 profile). Without a step: everything asked for by statusline/extras.
const STEP = {
  hooks: (a, o) => (a.optIn ? null : { ...o, statusline: false }),
  statusline: (a, o) => (a.plan === claude.plan || a.id === 'agy-statusline' ? { ...o, statusline: true, hooks: false } : null),
  keys: (a, o) => (a.id === 'tmux' || a.id === 'iterm' ? o : null),
};
export function planAdapters(P, node, bin, { extras = [], step = null, ...all } = {}) {
  const changes = [], notes = [];
  for (const a of adaptersFor(P)) {
    // An opt-in one is planned when asked for, or when it is installed already (to keep it current).
    const installed = () => { const t = read(a.file(P)); return t != null && a.has(t); };
    const opts = step ? STEP[step](a, all) : (a.optIn && !extras.includes(a.id) && !installed() ? null : all);
    if (!opts) continue;
    if (!a.present(P)) { if (a.missing) notes.push(a.missing); continue; }
    const r = a.plan(P, node, bin, opts);
    if (r.error) return { error: r.error, changes: [], notes };
    if (r.note) notes.push(r.note);
    if (!r.change) continue;
    // Reinstalling over our own earlier install keeps the first recorded original.
    const rec = record(P, a, r.change.before);
    const original = rec && a.has(r.change.before) ? rec.text : r.text;
    changes.push({ ...r.change, label: a.label, agent: a.id, original: original ?? null });
  }
  return { changes, notes };
}

// A folder's install record; an older one under the plain name counts only if it was made for these bytes.
function record(P, a, current = null) {
  const own = readJson(recFile(P, a.id));
  if (own || !a.legacyId || a.legacyId === a.id) return own;
  const old = readJson(recFile(P, a.legacyId));
  return old && (current == null || old.installed === current) ? old : null;
}
export function recordOriginal(P, c) {
  fs.mkdirSync(P.state, { recursive: true });
  fs.writeFileSync(recFile(P, c.agent), JSON.stringify({ text: c.original, installed: c.after }));
}
export const forgetOriginal = (P, id) => { try { fs.unlinkSync(recFile(P, id)); } catch { } };

export function planRemoveAdapters(P) {
  const changes = [];
  for (const a of adaptersFor(P)) {
    const f = a.file(P), before = read(f);
    if (before == null || !a.has(before)) continue;
    const rec = record(P, a, before), base = { file: f, label: a.label, agent: a.id, before };
    // Untouched since install: put the original bytes back (or remove the file we created).
    if (rec && rec.installed === before) { changes.push({ ...base, after: rec.text ?? '', deleteFile: rec.text == null }); continue; }
    let after = null; try { after = a.strip(before, rec); } catch { }
    if (after != null) changes.push({ ...base, after });
  }
  return changes;
}

// `stale`: files an install would change (hooks an older bugpatch wrote, or a moved install).
export function adaptersStatus(P, stale = new Set()) {
  return adaptersFor(P).filter(a => !a.optIn || exists(a.file(P))).map(a => {
    const f = a.file(P), t = read(f);
    const on = t != null && a.has(t) ? (stale.has(f) ? 'out of date (run bugpatch hooks install)' : 'installed') : null;
    return `${a.statusName || a.id}: ${on || (a.present(P) ? 'not installed' : 'not found')}`;
  }).join(' · ');
}
