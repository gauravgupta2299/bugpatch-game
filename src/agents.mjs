// Where the agents whose logs bugpatch reads keep their files. Claude Code and Codex can each have several
// folders (one per account, picked with CLAUDE_CONFIG_DIR / CODEX_HOME): the one this shell names, the
// default (~/.claude, ~/.codex), every ~/.claude-* / ~/.codex-* that holds that agent's files, and any added in
// `bugpatch setup` (config: claudeDirs / codexDirs). Each real folder counts once, under its own name rather
// than a link's. Logs are read, and hooks installed, in every one.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { loadConfig, writeConfig } from './store.mjs';

const isLink = d => { try { return fs.lstatSync(d).isSymbolicLink(); } catch { return false; } };
const isDir = d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
const realOr = d => { try { return fs.realpathSync(d); } catch { return path.resolve(d); } };

export const AGENT_HOMES = {
  claude: { label: 'Claude Code', base: '.claude', env: P => P.claude, configKey: 'claudeDirs', marks: ['projects/', 'settings.json'] },
  codex: { label: 'Codex', base: '.codex', env: P => P.codex, configKey: 'codexDirs', marks: ['sessions/', 'config.toml'] },
};
// A folder holds an agent's files when one of its marks is there (other tools' ~/.claude-x folders don't).
export const isHomeOf = (agent, d) => isDir(d) && AGENT_HOMES[agent].marks.some(m => (m.endsWith('/') ? isDir(path.join(d, m)) : fs.existsSync(path.join(d, m))));

// → [{ dir, real, aliases, confirmed }]. confirmed: the folder this shell names, the default, or one listed in
// config; a ~/.claude-* / ~/.codex-* only found by looking (it could be a backup) is not, until setup asks.
// Logs are read from all of them (copies are skipped by session file name); hooks go only into confirmed ones.
// forSetup: on a machine with none yet, offer the folder this shell names.
export function agentDirs(P, agent, { forSetup = false, confirmedOnly = false } = {}) {
  const A = AGENT_HOMES[agent], names = [[A.env(P), true], [path.join(P.home, A.base), true]];
  const extra = loadConfig(P.config)[A.configKey];
  if (Array.isArray(extra)) for (const d of extra) if (typeof d === 'string' && path.isAbsolute(d)) names.push([d, true]);
  const pattern = new RegExp(`^\\${A.base}-[\\w.-]+$`);
  try { for (const n of fs.readdirSync(P.home).sort()) if (pattern.test(n) && isHomeOf(agent, path.join(P.home, n))) names.push([path.join(P.home, n), false]); } catch { }
  const byReal = new Map();
  for (const [dir, confirmed] of names) {
    if (!isDir(dir)) continue;
    const real = fs.realpathSync(dir), seen = byReal.get(real);
    if (!seen) { byReal.set(real, { dir, real, aliases: [], confirmed }); continue; }
    seen.confirmed ||= confirmed;
    if (dir === seen.dir || seen.aliases.includes(dir)) continue;
    if (isLink(seen.dir) && !isLink(dir)) { seen.aliases.push(seen.dir); seen.dir = dir; } else seen.aliases.push(dir);
  }
  const out = [...byReal.values()].filter(d => !confirmedOnly || d.confirmed);
  return out.length || !forSetup ? out : [{ dir: A.env(P), real: realOr(A.env(P)), aliases: [] }];
}
export const claudeDirs = (P, opts) => agentDirs(P, 'claude', opts);
export const codexDirs = (P, opts) => agentDirs(P, 'codex', opts);
export const isClaudeDir = d => isHomeOf('claude', d);

// A folder named by CLAUDE_CONFIG_DIR / CODEX_HOME (often set only inside the agent, so seen by its statusline
// and hooks but not by a plain shell) is remembered in config, so every bugpatch process reads it.
export function rememberHomes(P) {
  let cfg = null, changed = false;
  for (const [agent, A] of Object.entries(AGENT_HOMES)) {
    const d = A.env(P);
    if (realOr(d) === realOr(path.join(P.home, A.base)) || !isHomeOf(agent, d)) continue;
    cfg ||= loadConfig(P.config);
    const list = Array.isArray(cfg[A.configKey]) ? cfg[A.configKey] : [];
    if (!list.some(x => realOr(x) === realOr(d))) { cfg = { ...cfg, [A.configKey]: [...list, path.resolve(d)] }; changed = true; }
  }
  if (changed) writeConfig(P.config, cfg);
}

// A stable name for one folder's install record, the same from every shell: the default folder keeps the
// plain name its record has always had ('claude', 'codex'); any other is told apart by its real path.
export const homeId = (P, agent, real) =>
  real === realOr(path.join(P.home, AGENT_HOMES[agent].base)) ? agent : `${agent}-${crypto.createHash('sha1').update(real).digest('hex').slice(0, 8)}`;
