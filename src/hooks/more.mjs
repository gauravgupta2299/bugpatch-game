// Hooks for agents beyond Claude Code and Codex. Each one only tells bugpatch "a turn ended" (and,
// where the agent says so, "a file was edited"). Each is planned only if that agent's config exists.
// Every file change records the original bytes, so remove restores them exactly when nothing else
// changed; otherwise only the bugpatch part is taken out.
import fs from 'node:fs';
import path from 'node:path';

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const exists = f => { try { fs.statSync(f); return true; } catch { return false; } };
const recFile = (P, id) => path.join(P.state, `hooks-original-${id}.json`);
const emitCmd = (node, bin, kind, agent, json = false) => `"${node}" "${bin}" emit ${kind} --agent ${agent}${json ? ' --json' : ''}`;
const styleOf = text => ({ indent: (text && /\n([ \t]+)"/.exec(text) || [, '  '])[1], nl: text == null || text === '' || text.endsWith('\n') });
const stringify = (obj, st) => JSON.stringify(obj, null, st.indent) + (st.nl ? '\n' : '');

// ── Antigravity CLI / IDE (Gemini CLI's successor): ~/.gemini/config/hooks.json, a map of named hooks.
const antigravity = {
  id: 'antigravity', label: 'Antigravity hooks',
  file: P => path.join(P.antigravity, 'hooks.json'),
  present: P => exists(P.antigravity),
  plan(P, node, bin) {
    const f = this.file(P), before = read(f);
    let h = {};
    if (before && before.trim()) {
      try { h = JSON.parse(before); } catch { return { note: `${f} is not valid JSON; skipped Antigravity` }; }
      if (!h || typeof h !== 'object' || Array.isArray(h)) return { note: `${f} is not a JSON object; skipped Antigravity` };
    }
    const ours = {
      PostToolUse: [{ matcher: 'write_file|edit_file', hooks: [{ type: 'command', command: emitCmd(node, bin, 'edit', 'antigravity', true), timeout: 5 }] }],
      Stop: [{ type: 'command', command: emitCmd(node, bin, 'turn_end', 'antigravity', true), timeout: 5 }],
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
const yq = s => `'${s.replace(/'/g, "''")}'`;
const aider = {
  id: 'aider', label: 'Aider notifications',
  file: P => P.aider,
  present: P => exists(P.aider),
  plan(P, node, bin) {
    const f = this.file(P), before = read(f) ?? '';
    const block = [AIDER_MARK, 'notifications: true', `notifications_command: ${yq(emitCmd(node, bin, 'turn_end', 'aider'))}`];
    if (before.includes(AIDER_MARK)) {
      const now = this.strip(before);
      const after = (now.endsWith('\n') || !now ? now : now + '\n') + block.join('\n') + '\n';
      return after === before ? {} : { change: { file: f, before, after }, keepRecord: true };
    }
    if (/^notifications(_command)?\s*:/m.test(before)) return { note: `${f} already sets notifications / notifications_command; add bugpatch by hand (docs/ADAPTERS.md)` };
    const after = (before && !before.endsWith('\n') ? before + '\n' : before) + block.join('\n') + '\n';
    return { change: { file: f, before, after }, text: before };
  },
  strip(text) {
    const lines = text.split('\n'), i = lines.indexOf(AIDER_MARK);
    if (i < 0) return null;
    let n = 1;
    while (n < 3 && /^notifications(_command)?\s*:/.test(lines[i + n] || '')) n++;
    lines.splice(i, n);
    return lines.join('\n');
  },
  has: text => text.includes(AIDER_MARK),
};

// ── OpenCode: a global plugin file in ~/.config/opencode/plugins/.
const opencodePlugin = (node, bin) => `// bugpatch: tells bugpatch when OpenCode finishes a turn or edits a file.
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
    if (before != null && !before.startsWith('// bugpatch:')) return { note: `${f} exists and is not bugpatch's; skipped OpenCode` };
    return { change: { file: f, before: before ?? '', after }, text: before };
  },
  strip: () => null, // the whole file is ours: removed only if unchanged
  has: text => text.startsWith('// bugpatch:'),
};

// ── tmux (only via `bugpatch setup`): prefix + B opens bugpatch in a side pane.
const onPath = cmd => (process.env.PATH || '').split(path.delimiter).some(d => d && exists(path.join(d, cmd)));
const TMUX_END = ' # bugpatch';
const tmux = {
  id: 'tmux', label: 'tmux key (prefix + B)', optIn: true,
  file: P => P.tmux,
  present: P => exists(P.tmux) || onPath('tmux'),
  plan(P, node, bin) {
    const f = this.file(P), before = read(f) ?? '';
    if (/'/.test(node + bin)) return { note: 'tmux: the install path has a quote in it; add the key by hand (docs/ADAPTERS.md)' };
    const line = `bind-key B split-window -h -l 45% '"${node}" "${bin}"'${TMUX_END}`;
    const lines = before.split('\n'), i = lines.findIndex(l => l.endsWith(TMUX_END));
    if (i >= 0) {
      if (lines[i] === line) return {};
      lines[i] = line;
      return { change: { file: f, before, after: lines.join('\n') }, keepRecord: true };
    }
    if (/^\s*bind(-key)?\s+(-\S+\s+)*B\s/m.test(before)) return { note: `tmux: prefix + B is already bound in ${f}; skipped` };
    return { change: { file: f, before, after: (before && !before.endsWith('\n') ? before + '\n' : before) + line + '\n' }, text: exists(f) ? before : null };
  },
  strip(text) { const lines = text.split('\n').filter(l => !l.endsWith(TMUX_END)); return lines.join('\n'); },
  has: text => text.split('\n').some(l => l.endsWith(TMUX_END)),
};

export const MORE = [antigravity, aider, opencode, tmux];

export function planMore(P, node, bin, extras = []) {
  const changes = [], notes = [];
  for (const a of MORE) {
    if (a.optIn && !extras.includes(a.id)) continue;
    if (!a.present(P)) continue;
    const r = a.plan(P, node, bin);
    if (r.note) notes.push(r.note);
    if (!r.change) continue;
    let rec = null; try { rec = JSON.parse(fs.readFileSync(recFile(P, a.id), 'utf8')); } catch { }
    const original = r.keepRecord || (rec && a.has(r.change.before)) ? (rec ? rec.text : r.change.before) : r.text;
    changes.push({ ...r.change, label: a.label, agent: a.id, original });
  }
  return { changes, notes };
}

export function recordMore(P, c) {
  fs.mkdirSync(P.state, { recursive: true });
  fs.writeFileSync(recFile(P, c.agent), JSON.stringify({ text: c.original ?? null, installed: c.after }));
}

export function planRemoveMore(P) {
  const changes = [];
  for (const a of MORE) {
    const f = a.file(P), before = read(f);
    if (before == null || !a.has(before)) continue;
    let rec = null; try { rec = JSON.parse(fs.readFileSync(recFile(P, a.id), 'utf8')); } catch { }
    if (rec && rec.installed === before) { changes.push({ file: f, label: a.label, agent: a.id, before, after: rec.text ?? '', deleteFile: rec.text == null }); continue; }
    let after = null; try { after = a.strip(before); } catch { }
    if (after != null) changes.push({ file: f, label: a.label, agent: a.id, before, after });
  }
  return changes;
}

export const forgetMore = (P, id) => { try { fs.unlinkSync(recFile(P, id)); } catch { } };

export function statusMore(P) {
  return MORE.filter(a => !a.optIn || exists(a.file(P))).map(a => {
    const t = read(a.file(P));
    return `${a.id}: ${t != null && a.has(t) ? 'installed' : a.present(P) ? 'not installed' : 'not found'}`;
  }).join(' · ');
}
