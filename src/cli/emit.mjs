// `bugpatch emit`: must be tiny and never fail (agent hooks call it), so it imports almost nothing.
import fs from 'node:fs';
import { appendEvent, KINDS } from '../sensors/manual.mjs';
import { projectName } from '../sensors/project.mjs';

// Hooks that pass --json get the agent's event as JSON on stdin; its cwd (or first workspace) is the project
// (Antigravity doesn't promise to run hooks in the project folder). Only read when piped, never from a terminal.
function hookCwd(flags) {
  if (!flags.json || process.stdin.isTTY) return null;
  try {
    const d = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
    const c = d.cwd || (Array.isArray(d.workspacePaths) && d.workspacePaths[0]);
    return typeof c === 'string' && c ? c : null;
  } catch { return null; }
}

export function emit(P, pos, flags) {
  try {
    const kind = pos[0];
    if (!KINDS.includes(kind)) return;
    const t = Date.now();
    const e = { t, agent: String(flags.agent || 'manual'), project: String(flags.project || projectName(hookCwd(flags) || process.cwd())), kind };
    if (kind === 'rate_limited') e.until = t + (Number(flags.minutes) || 120) * 60e3;
    appendEvent(P.events, e);
  } catch { /* never break the agent */ }
}
