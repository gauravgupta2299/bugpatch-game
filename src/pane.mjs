// `bugpatch pane`: open bugpatch beside your agent in a split (tmux / Zellij).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const q = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
export function paneCommand(env, argv) {
  if (env.TMUX) return { cmd: 'tmux', args: ['split-window', '-h', '-l', '40%', argv.map(q).join(' ')] };
  if (env.ZELLIJ !== undefined) return { cmd: 'zellij', args: ['run', '-d', 'right', '--', ...argv] };
  return null;
}

export function runPane() {
  const bin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'bugpatch.mjs');
  const c = paneCommand(process.env, [process.execPath, bin]);
  if (c) { const r = spawnSync(c.cmd, c.args, { stdio: 'inherit' }); return r.status === 0 ? 0 : 1; }
  console.log(`No tmux or Zellij here. Open a second pane and run: bugpatch
  iTerm2: Cmd+D · Ghostty: Cmd+D (macOS) / Ctrl+Shift+O (Linux) · WezTerm: Ctrl+Shift+Alt+% · Windows Terminal: Alt+Shift+D
  VS Code / Cursor terminal: the split button · tmux: Ctrl-b %`);
  return 0;
}
