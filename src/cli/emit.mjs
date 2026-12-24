// `bugpatch emit`: must be tiny and never fail (agent hooks call it), so it imports almost nothing.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { appendEvent, KINDS } from '../sensors/manual.mjs';
import { projectName } from '../sensors/project.mjs';

// Hooks that pass --json get the agent's event as JSON on stdin; its cwd (or first workspace) is the project
// (Antigravity doesn't promise to run hooks in the project folder). Only read when piped, never from a terminal.
function hookInput(flags) {
  if (!flags.json || process.stdin.isTTY) return {};
  try { const d = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); return d && typeof d === 'object' ? d : {}; } catch { return {}; }
}
function hookCwd(d) {
  const c = d.cwd || (Array.isArray(d.workspacePaths) && d.workspacePaths[0]);
  return typeof c === 'string' && c ? c : null;
}

// `invoke`: Antigravity's PreInvocation runs before every model call and carries the latest prompt. A prompt
// that changed (per conversation) starts a turn; the same one again is a step inside it (busy). Only a short
// hash of the prompt is kept, never its text.
const MAX_CONVS = 50;
function invokeKind(P, d) {
  const f = path.join(P.state, 'invoke-prompts.json');
  let seen = {};
  try { seen = JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch { }
  const conv = String(d.conversationId || d.rootConversationId || '-');
  const h = crypto.createHash('sha1').update(String(d.lastUserInput ?? '')).digest('hex').slice(0, 16);
  if (seen[conv] === h) return 'busy';
  delete seen[conv]; seen[conv] = h; // newest last
  const keys = Object.keys(seen);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_CONVS))) delete seen[k];
  try { fs.mkdirSync(P.state, { recursive: true }); fs.writeFileSync(f, JSON.stringify(seen)); } catch { }
  return 'prompt';
}

export function emit(P, pos, flags) {
  try {
    if (pos[0] !== 'invoke' && !KINDS.includes(pos[0])) return;
    const d = hookInput(flags);
    const kind = pos[0] === 'invoke' ? invokeKind(P, d) : pos[0];
    const t = Date.now();
    const e = { t, agent: String(flags.agent || 'manual'), project: String(flags.project || projectName(hookCwd(d) || process.cwd())), kind };
    // the terminal the agent runs in, so the browser brings that one back: its macOS app (exact, and kept
    // through tmux) and its name
    const { TERM_PROGRAM: term, __CFBundleIdentifier: app } = process.env;
    if (term) e.term = String(term);
    if (app) e.app = String(app);
    if (kind === 'rate_limited') e.until = t + (Number(flags.minutes) || 120) * 60e3;
    appendEvent(P.events, e);
  } catch { /* never break the agent */ }
}
