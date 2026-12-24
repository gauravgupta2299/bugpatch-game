import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { claudeEvents } from './claude.mjs';
import { codexEvents } from './codex.mjs';
import { readManual } from './manual.mjs';
import { printable } from '../game/text.mjs';

import { HISTORY_DAYS } from '../world.mjs';
export { HISTORY_DAYS };

// keepDir(path) lets a caller skip whole folders (e.g. Codex's dated folders older than the history window).
export function listJsonl(root, depth, keepDir = () => true) {
  const out = [];
  const walk = (d, n) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (n > 0 && keepDir(p)) walk(p, n - 1); }
      else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(p);
    }
  };
  walk(root, depth);
  return out;
}

// Positions are stored under a short hash of the path (save.json holds no paths) as { o: offset, i: inode }.
const keys = new Map(); // the app and web server rescan the same paths every 1.5 s
export const keyOf = file => {
  let k = keys.get(file);
  if (!k) { k = crypto.createHash('sha1').update(file).digest('hex').slice(0, 16); keys.set(file, k); }
  return k;
};

// Codex files live in sessions/YYYY/MM/DD/: a folder wholly before `sinceDay` holds nothing recent.
// (Its files' positions are dropped, which keeps the save small; such old sessions are not followed.)
const recentDir = (root, sinceDay) => dir => {
  const rel = path.relative(root, dir).split(path.sep).join('-');
  return !/^\d{4}(-\d{2}){0,2}$/.test(rel) || rel >= sinceDay.slice(0, rel.length);
};

// Returns complete new lines since the stored position. Never consumes a partial last line.
// A file that shrank, or was replaced by another file (new inode), is read from the start.
export function readNewLines(file, cursors, sinceMs) {
  let st; try { st = fs.statSync(file); } catch { return []; }
  const k = keyOf(file);
  let c = cursors[k];
  if (typeof c === 'number') c = { o: c, i: null };
  if (!c) {
    if (st.mtimeMs < sinceMs) { cursors[k] = { o: st.size, i: st.ino }; return []; }
    c = { o: 0, i: st.ino };
  }
  let off = c.o;
  if (st.size < off || (c.i != null && c.i !== st.ino)) off = 0;
  cursors[k] = { o: off, i: st.ino };
  if (st.size === off) return [];
  const len = Math.min(st.size - off, 64 * 1024 * 1024);
  const buf = Buffer.alloc(len);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, len, off); } finally { fs.closeSync(fd); }
  const nl = buf.lastIndexOf(10);
  if (nl < 0) return [];
  cursors[k].o = off + nl + 1;
  return buf.subarray(0, nl).toString('utf8').split('\n');
}

// Every Claude Code config folder: the one this shell names (CLAUDE_CONFIG_DIR), ~/.claude, and ~/.claude-*
// (one per account). Read by their real paths, each once: ~/.claude is often a link to one of the others, and
// a log reached by two names must keep one position, or switching shells re-reads (and re-counts) its history.
export function claudeProjectRoots(P) {
  const dirs = [P.claude, path.join(P.home, '.claude')];
  try { for (const n of fs.readdirSync(P.home)) if (/^\.claude-[\w.-]+$/.test(n)) dirs.push(path.join(P.home, n)); } catch { }
  const roots = new Set();
  for (const d of dirs) { try { roots.add(fs.realpathSync(path.join(d, 'projects'))); } catch { } }
  return [...roots];
}
const realOr = f => { try { return fs.realpathSync(f); } catch { return f; } };
// Agents whose logs bugpatch reads: their hooks' events only time a turn (the log already counts the work).
const LOGGED = new Set(['claude', 'codex']);

// Older saves keyed positions by absolute path with a bare offset: re-key them, keep the offset.
function migrate(cursors) {
  for (const key of Object.keys(cursors)) {
    if (/^[0-9a-f]{16}$/.test(key)) continue;
    const v = cursors[key];
    delete cursors[key];
    cursors[keyOf(realOr(key))] = typeof v === 'number' ? { o: v, i: null } : v;
  }
}

// Once the inbox (events.jsonl) has been fully read and is big, move it aside, read anything appended
// in the meantime, then delete it. Writers that append later simply create a fresh file.
function rotateInbox(P, cursors, max) {
  const k = keyOf(P.events), c = cursors[k];
  let st; try { st = fs.statSync(P.events); } catch { return []; }
  if (!c || c.o !== st.size || st.size < max) return [];
  const aside = `${P.events}.${process.pid}.${Date.now()}`;
  try { fs.renameSync(P.events, aside); } catch { return []; }
  let rest = [];
  try {
    const buf = fs.readFileSync(aside);
    rest = buf.subarray(c.o).toString('utf8').split('\n').filter(Boolean);
  } catch { }
  try { fs.unlinkSync(aside); } catch { }
  delete cursors[k];
  return rest;
}

// rotate: only for the caller that holds the save lock and will persist `save` (others would eat events).
export function scanAll(save, P, mem, { inboxMax = 256 * 1024, rotate = false } = {}) {
  const since = Date.now() - HISTORY_DAYS * 864e5;
  migrate(save.cursors);
  const evs = [], seen = new Set([keyOf(P.events)]);
  const read = (f, s) => { seen.add(keyOf(f)); return readNewLines(f, save.cursors, s); };
  for (const root of claudeProjectRoots(P)) for (const f of listJsonl(root, 1)) evs.push(...claudeEvents(f, read(f, since), mem));
  const sessions = path.join(P.codex, 'sessions');
  for (const f of listJsonl(sessions, 4, recentDir(sessions, new Date(since).toISOString().slice(0, 10)))) evs.push(...codexEvents(f, read(f, since), mem));
  const inbox = [...readManual(read(P.events, 0)), ...(rotate ? readManual(rotateInbox(P, save.cursors, inboxMax)) : [])];
  for (const e of inbox) evs.push(LOGGED.has(e.agent) && e.kind === 'prompt' ? { ...e, echo: true } : e);
  for (const k of Object.keys(save.cursors)) if (!seen.has(k)) delete save.cursors[k];
  for (const e of evs) { e.agent = label(e.agent, 'manual'); e.project = label(e.project, 'unknown'); }
  evs.sort((a, b) => a.t - b.t);
  return evs;
}

// Agent and project names reach the terminal and the statusline: text only, no control characters, bounded.
const label = (s, fallback) => (typeof s === 'string' && printable(s)) || fallback;
