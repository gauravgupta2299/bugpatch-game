import fs from 'node:fs';
import { projectName } from './project.mjs';
import { TEST_RE, COMMIT_RE } from './claude.mjs';

const HEAD_MAX = 64 * 1024; // enough to reach "cwd", which comes early in session_meta (the whole line is often longer)

// A session's folder, from its first line: Codex writes it only at the start, and a new bugpatch process (the
// statusline runs one every few seconds) reads on from its saved position, past that line.
function cwdFromHead(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(HEAD_MAX), n = fs.readSync(fd, buf, 0, HEAD_MAX, 0);
    const head = buf.toString('utf8', 0, n).split('\n')[0];
    try { const p = JSON.parse(head).payload; return p && typeof p.cwd === 'string' ? p.cwd : null; } catch { }
    const m = /"cwd":("(?:[^"\\]|\\.)*")/.exec(head); // a first line longer than the head: find it in the part read
    return m ? JSON.parse(m[1]) : null;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

// Codex rollout lines → events. `mem` keeps cwd + pending calls per file.
export function codexEvents(file, lines, mem) {
  const evs = [];
  if (!mem.has(file)) mem.set(file, { pending: new Map(), cwd: null, head: false });
  const st = mem.get(file);
  if (lines.length && !st.cwd && !st.head) { st.head = true; st.cwd = cwdFromHead(file); } // only when there is something to place
  for (const line of lines) {
    if (!line) continue;
    let d; try { d = JSON.parse(line); } catch { continue; }
    if (!d || typeof d !== 'object') continue;
    const p = d.payload || {};
    if ((d.type === 'session_meta' || d.type === 'turn_context') && p.cwd) st.cwd = p.cwd;
    const t = Date.parse(d.timestamp);
    if (!t) continue;
    const project = st.cwd ? projectName(st.cwd) : 'codex';
    const ev = (kind, extra) => evs.push({ t, agent: 'codex', project, kind, ...extra });
    if (d.type === 'event_msg') {
      if (p.type === 'user_message') ev('prompt');
      else if (p.type === 'task_complete') ev('turn_end');
      else if (p.type === 'token_count' && p.rate_limits) {
        const rl = p.rate_limits;
        const wins = [rl.primary, rl.secondary].filter(w => w && typeof w.used_percent === 'number');
        if (!wins.length) continue;
        const w = wins.reduce((a, b) => (b.used_percent > a.used_percent ? b : a));
        const resetsAt = w.resets_at ? w.resets_at * 1000 : t + (w.window_minutes || 300) * 60e3;
        ev('usage', { pct: w.used_percent, resetsAt });
        if (rl.rate_limit_reached_type || w.used_percent >= 100) ev('rate_limited', { until: resetsAt });
        else ev('ok');
      }
    } else if (d.type === 'response_item') {
      ev('busy'); // any step of the turn: reasoning, a reply, a tool call
      if ((p.type === 'custom_tool_call' || p.type === 'function_call') && p.name === 'apply_patch') ev('edit');
      else if (p.type === 'function_call' && /^(exec_command|shell|local_shell)$/.test(p.name || '')) {
        let a = {}; try { a = JSON.parse(p.arguments || '{}'); } catch { }
        const c = String(a.cmd || (Array.isArray(a.command) ? a.command.join(' ') : a.command) || '');
        if (TEST_RE.test(c)) st.pending.set(p.call_id, 'test');
        else if (COMMIT_RE.test(c)) st.pending.set(p.call_id, 'commit');
      } else if (p.type === 'function_call_output' && st.pending.has(p.call_id)) {
        const k = st.pending.get(p.call_id); st.pending.delete(p.call_id);
        const out = typeof p.output === 'string' ? p.output : JSON.stringify(p.output || '');
        const m = /(?:exited with code|Exit code:)\s*(\d+)/i.exec(out);
        const okRun = m ? m[1] === '0' : true;
        if (k === 'test') ev(okRun ? 'test_pass' : 'test_fail');
        else if (okRun) ev('commit');
      }
    }
  }
  return evs;
}
