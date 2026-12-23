import fs from 'node:fs';
import path from 'node:path';
import { claudeEvents } from './claude.mjs';
import { codexEvents } from './codex.mjs';
import { readManual } from './manual.mjs';

export const HISTORY_DAYS = 30;

export function listJsonl(root, depth) {
  const out = [];
  const walk = (d, n) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (n > 0) walk(p, n - 1); }
      else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(p);
    }
  };
  walk(root, depth);
  return out;
}

// Returns complete new lines since the stored byte cursor. Never consumes a partial last line.
export function readNewLines(file, cursors, sinceMs) {
  let st; try { st = fs.statSync(file); } catch { return []; }
  if (!(file in cursors)) {
    if (st.mtimeMs < sinceMs) { cursors[file] = st.size; return []; }
    cursors[file] = 0;
  }
  let off = cursors[file];
  if (st.size < off) off = 0;
  if (st.size === off) { cursors[file] = off; return []; }
  const len = Math.min(st.size - off, 64 * 1024 * 1024);
  const buf = Buffer.alloc(len);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, len, off); } finally { fs.closeSync(fd); }
  const nl = buf.lastIndexOf(10);
  if (nl < 0) { cursors[file] = off; return []; }
  cursors[file] = off + nl + 1;
  return buf.subarray(0, nl).toString('utf8').split('\n');
}

export function scanAll(save, P, mem) {
  const since = Date.now() - HISTORY_DAYS * 864e5;
  const evs = [];
  for (const f of listJsonl(path.join(P.claude, 'projects'), 1)) evs.push(...claudeEvents(f, readNewLines(f, save.cursors, since), mem));
  for (const f of listJsonl(path.join(P.codex, 'sessions'), 4)) evs.push(...codexEvents(f, readNewLines(f, save.cursors, since), mem));
  evs.push(...readManual(readNewLines(P.events, save.cursors, 0)));
  evs.sort((a, b) => a.t - b.t);
  return evs;
}
