import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The CLI entry point: hooks, the reminder and split panes all run `node BIN ...`.
export const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'bugpatch.mjs');

// Where bugpatch keeps its own state, and where it finds each agent's logs.
export function paths(env = process.env, platform = process.platform, home = os.homedir()) {
  home = (platform === 'win32' ? env.USERPROFILE : env.HOME) || home; // Git Bash sets an MSYS-style HOME on Windows
  const xdgConfig = env.XDG_CONFIG_HOME || path.join(home, '.config');
  const state = env.BUGPATCH_HOME
    || (platform === 'win32' && env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'bugpatch') : null)
    || path.join(env.XDG_STATE_HOME || path.join(home, '.local', 'state'), 'bugpatch');
  return {
    home,
    state,
    save: path.join(state, 'save.json'),
    events: path.join(state, 'events.jsonl'),
    config: path.join(state, 'config.json'),
    update: path.join(state, 'update.json'),
    web: path.join(state, 'web.json'), // the background browser server behind the statusline's play link
    lock: path.join(state, 'writer.lock'),
    sounds: path.join(state, 'sounds'),
    claude: env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
    codex: env.CODEX_HOME || path.join(home, '.codex'),
    // config only (bugpatch never reads these agents' logs): see src/hooks/adapters.mjs
    antigravity: path.join(home, '.gemini', 'config'),
    agySettings: path.join(home, '.gemini', 'antigravity-cli', 'settings.json'), // its statusline (setup)
    aider: path.join(home, '.aider.conf.yml'),
    opencode: path.join(xdgConfig, 'opencode'),
    tmux: path.join(home, '.tmux.conf'),
    tmuxXdg: path.join(xdgConfig, 'tmux', 'tmux.conf'), // used when it exists and ~/.tmux.conf does not
    // iTerm2 loads every JSON file in this folder as extra profiles, and watches it (no restart, no prefs edit).
    itermProfile: path.join(home, 'Library', 'Application Support', 'iTerm2', 'DynamicProfiles', 'bugpatch.json'),
  };
}
