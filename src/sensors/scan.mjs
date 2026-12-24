import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { claudeEvents } from './claude.mjs';
import { codexEvents } from './codex.mjs';
import { readManual } from './manual.mjs';
import { claudeDirs, codexDirs } from '../agents.mjs';
import { printable } from '../game/text.mjs';

import { HISTORY_DAYS, LOG_AGENTS, countHistory, noteAgents } from '../world.mjs';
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

const READ_MAX = 64 * 1024 * 1024; // the most one read takes from a log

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
  const len = Math.min(st.size - off, READ_MAX);
  const buf = Buffer.alloc(len);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, len, off); } finally { fs.closeSync(fd); }
  const nl = buf.lastIndexOf(10);
  if (nl < 0) return [];
  cursors[k].o = off + nl + 1;
  return buf.subarray(0, nl).toString('utf8').split('\n');
}

// Every Claude Code folder's projects/, by real path, each once (see src/agents.mjs): a log reached by two
// names must keep one position, or switching shells re-reads (and re-counts) its history.
export function claudeProjectRoots(P) {
  const roots = new Set();
  for (const { real } of claudeDirs(P)) { try { roots.add(fs.realpathSync(path.join(real, 'projects'))); } catch { } }
  return [...roots];
}
const realOr = f => { try { return fs.realpathSync(f); } catch { return f; } };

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

// The lines before a stored position: what an earlier version already read (and counted into the beds). At
// most the last `max` bytes (the recent end is what the history window wants), whole lines only.
export function readBefore(file, c, max = READ_MAX) {
  if (!c || !c.o) return [];
  let st; try { st = fs.statSync(file); } catch { return []; }
  if ((c.i != null && c.i !== st.ino) || st.size < c.o) return []; // not the file that was read
  const len = Math.min(c.o, max), buf = Buffer.alloc(len), fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, len, c.o - len); } finally { fs.closeSync(fd); }
  const lines = buf.toString('utf8').split('\n');
  return len < c.o ? lines.slice(1) : lines; // the first line was cut
}

// Every agent log and the inbox, through `read(file, sinceMs)`. A hook's prompt from an agent whose log is read
// is an echo: the log counts it.
function readLogs(P, since, read, mem) {
  const evs = [];
  // A session's log has a unique file name: the same name in a second folder is a copy (a backup), skipped.
  const sessions = new Set(), fresh = f => { const n = path.basename(f); if (sessions.has(n)) return false; sessions.add(n); return true; };
  for (const root of claudeProjectRoots(P)) for (const f of listJsonl(root, 1)) if (fresh(f)) evs.push(...claudeEvents(f, read(f, since), mem));
  for (const { real } of codexDirs(P)) {
    const dir = path.join(real, 'sessions');
    for (const f of listJsonl(dir, 4, recentDir(dir, new Date(since).toISOString().slice(0, 10)))) if (fresh(f)) evs.push(...codexEvents(f, read(f, since), mem));
  }
  return [...evs, ...markEchoes(readManual(read(P.events, 0)))];
}
const markEchoes = inbox => inbox.map(e => (LOG_AGENTS.has(e.agent) && e.kind === 'prompt' ? { ...e, echo: true } : e));

// rotate: only for the caller that holds the save lock and will persist `save` (others would eat events).
export function scanAll(save, P, mem, { inboxMax = 256 * 1024, rotate = false } = {}) {
  const since = Date.now() - HISTORY_DAYS * 864e5;
  migrate(save.cursors);
  if (save.backfill || save.backfillAgents) { // save v3 / v4: once, from what was read before, before the positions move on
    const history = cleanNames(readLogs(P, since, f => readBefore(f, save.cursors[keyOf(f)]), new Map()));
    if (save.backfill) countHistory(save, history, Date.now());
    if (save.backfillAgents) noteAgents(save, history);
    delete save.backfill; delete save.backfillAgents;
  }
  const seen = new Set([keyOf(P.events)]);
  const evs = readLogs(P, since, (f, s) => { seen.add(keyOf(f)); return readNewLines(f, save.cursors, s); }, mem);
  if (rotate) evs.push(...markEchoes(readManual(rotateInbox(P, save.cursors, inboxMax))));
  // A position not seen this scan may belong to a folder only another shell can see (CLAUDE_CONFIG_DIR):
  // keep it, stamped with the day, and drop it once unseen for the whole history window (its log is gone).
  const today = Math.floor(Date.now() / 864e5);
  for (const [k, c] of Object.entries(save.cursors)) {
    if (seen.has(k)) { if (c.l != null) delete c.l; continue; }
    if (c.l == null) c.l = today; else if (today - c.l > HISTORY_DAYS) delete save.cursors[k];
  }
  return cleanNames(evs).sort((a, b) => a.t - b.t);
}
// Agent and project names as the garden shows them: printable, with a fallback.
function cleanNames(evs) {
  for (const e of evs) { e.agent = label(e.agent, 'manual'); e.project = label(e.project, 'unknown'); }
  return evs;
}

// Agent and project names reach the terminal and the statusline: text only, no control characters, bounded.
const label = (s, fallback) => (typeof s === 'string' && printable(s)) || fallback;
