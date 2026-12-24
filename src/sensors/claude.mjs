import path from 'node:path';
import { parseReset } from '../reset-time.mjs';
import { projectName } from './project.mjs';

export const TEST_RE = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\bpytest\b|\bgo\s+test\b|\bcargo\s+test\b|\b(?:jest|vitest|mocha|rspec|phpunit)\b|\bpython3?\s+-m\s+(?:pytest|unittest)\b|\bmake\s+test\b|\b(?:mvn|gradlew?)\b.*\btest\b/;
export const COMMIT_RE = /\bgit\s+(?:-C\s+\S+\s+)?commit\b/;

export function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.filter(b => b && b.type === 'text').map(b => b.text).join(' ');
  return '';
}

// Claude Code session transcript lines → events. `mem` keeps pending tool calls per file.
export function claudeEvents(file, lines, mem) {
  const evs = [];
  if (!mem.has(file)) mem.set(file, new Map());
  const pending = mem.get(file);
  const fallback = path.basename(path.dirname(file)).split('-').filter(Boolean).pop() || 'claude';
  for (const line of lines) {
    if (!line) continue;
    let d; try { d = JSON.parse(line); } catch { continue; }
    if (!d || typeof d !== 'object') continue;
    const t = Date.parse(d.timestamp);
    if (!t) continue;
    const project = d.cwd ? projectName(d.cwd) : fallback;
    const ev = (kind, extra) => evs.push({ t, agent: 'claude', project, kind, ...extra });
    const msg = d.message || {};
    if (d.type === 'assistant') {
      if (d.error === 'rate_limit') { ev('rate_limited', { until: parseReset(textOf(msg.content), t) }); continue; }
      if (msg.model && msg.model !== '<synthetic>') { ev('ok'); ev('busy'); } // busy: the turn is still going (see world.mjs)
      if (Array.isArray(msg.content)) for (const b of msg.content) {
        if (!b || b.type !== 'tool_use') continue;
        if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name)) ev('edit');
        else if (b.name === 'Bash') {
          const c = String((b.input && b.input.command) || '');
          if (TEST_RE.test(c)) pending.set(b.id, 'test');
          else if (COMMIT_RE.test(c)) pending.set(b.id, 'commit');
        }
      }
      if (msg.stop_reason === 'end_turn' && !d.isSidechain) ev('turn_end');
    } else if (d.type === 'user') {
      const c = msg.content;
      let hasResult = false;
      if (Array.isArray(c)) for (const b of c) {
        if (!b || b.type !== 'tool_result') continue;
        hasResult = true;
        const k = pending.get(b.tool_use_id);
        if (!k) continue;
        pending.delete(b.tool_use_id);
        if (k === 'test') ev(b.is_error ? 'test_fail' : 'test_pass');
        else if (!b.is_error) ev('commit');
      }
      const txt = textOf(c).trim();
      if (!hasResult && !d.isMeta && !d.isSidechain && txt && !txt.startsWith('<')) ev('prompt');
    }
  }
  return evs;
}
