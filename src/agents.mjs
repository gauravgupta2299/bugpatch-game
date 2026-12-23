// Where Claude Code keeps its config. There can be several folders (one per account, picked with
// CLAUDE_CONFIG_DIR): the one this shell names, ~/.claude, every ~/.claude-* that holds Claude Code's files,
// and any added in `bugpatch setup` (config: claudeDirs). Each real folder counts once, under its first name:
// ~/.claude is often a link to one of the others. Logs are read, and hooks installed, in every one.
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './store.mjs';

const isLink = d => { try { return fs.lstatSync(d).isSymbolicLink(); } catch { return false; } };
const isDir = d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
const isClaude = d => isDir(path.join(d, 'projects')) || fs.existsSync(path.join(d, 'settings.json'));

// → [{ dir, real, aliases }]. forSetup: on a machine with none yet, offer ~/.claude (or CLAUDE_CONFIG_DIR).
export function claudeDirs(P, { forSetup = false } = {}) {
  const names = [P.claude, path.join(P.home, '.claude')];
  try { for (const n of fs.readdirSync(P.home).sort()) if (/^\.claude-[\w.-]+$/.test(n) && isClaude(path.join(P.home, n))) names.push(path.join(P.home, n)); } catch { }
  const extra = loadConfig(P.config).claudeDirs;
  if (Array.isArray(extra)) for (const d of extra) if (typeof d === 'string' && path.isAbsolute(d)) names.push(d);
  const byReal = new Map();
  for (const dir of names) {
    if (!isDir(dir)) continue;
    const real = fs.realpathSync(dir), seen = byReal.get(real);
    if (!seen) { byReal.set(real, { dir, real, aliases: [] }); continue; }
    if (dir === seen.dir || seen.aliases.includes(dir)) continue;
    // show a folder by its own name, not by a link to it
    if (isLink(seen.dir) && !isLink(dir)) { seen.aliases.push(seen.dir); seen.dir = dir; } else seen.aliases.push(dir);
  }
  const out = [...byReal.values()];
  return out.length || !forSetup ? out : [{ dir: P.claude, real: P.claude, aliases: [] }];
}

export const isClaudeDir = d => isDir(d) && isClaude(d);
