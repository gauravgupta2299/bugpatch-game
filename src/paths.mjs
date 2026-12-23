import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

// Where bugpatch keeps its own state, and where it finds each agent's logs.
export function paths(env = process.env, platform = process.platform, home = os.homedir()) {
  home = (platform === 'win32' ? env.USERPROFILE : env.HOME) || home; // Git Bash sets an MSYS-style HOME on Windows
  const xdgConfig = env.XDG_CONFIG_HOME || path.join(home, '.config');
  const state = env.BUGPATCH_HOME
    || (platform === 'win32' && env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'bugpatch') : null)
    || path.join(env.XDG_STATE_HOME || path.join(home, '.local', 'state'), 'bugpatch');
  return {
    state,
    save: path.join(state, 'save.json'),
    events: path.join(state, 'events.jsonl'),
    config: path.join(state, 'config.json'),
    lock: path.join(state, 'writer.lock'),
    sounds: path.join(state, 'sounds'),
    claude: env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
    codex: env.CODEX_HOME || path.join(home, '.codex'),
    // config only (bugpatch never reads these agents' logs): see src/hooks/more.mjs
    antigravity: path.join(home, '.gemini', 'config'),
    aider: path.join(home, '.aider.conf.yml'),
    opencode: path.join(xdgConfig, 'opencode'),
    tmux: [path.join(home, '.tmux.conf'), path.join(xdgConfig, 'tmux', 'tmux.conf')].find(f => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || path.join(home, '.tmux.conf'),
  };
}
