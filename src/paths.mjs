import os from 'node:os';
import path from 'node:path';

// Where bugpatch keeps its own state, and where it finds each agent's logs.
export function paths(env = process.env, platform = process.platform, home = os.homedir()) {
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
  };
}
