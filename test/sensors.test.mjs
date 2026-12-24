import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readNewLines, listJsonl, scanAll } from '../src/sensors/scan.mjs';
import { claudeEvents } from '../src/sensors/claude.mjs';
import { codexEvents } from '../src/sensors/codex.mjs';
import { appendEvent, readManual } from '../src/sensors/manual.mjs';
import { projectName } from '../src/sensors/project.mjs';
import { paths } from '../src/paths.mjs';
import { freshSave } from '../src/store.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const lines = f => fs.readFileSync(path.join(FIX, f), 'utf8').trim().split('\n');
const kinds = evs => evs.filter(e => e.kind !== 'ok' && e.kind !== 'busy').map(e => e.kind);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bp-sens-'));

test('claude adapter turns a session into events', () => {
  const evs = claudeEvents('x.jsonl', lines('claude/session.jsonl'), new Map());
  assert.deepEqual(kinds(evs), ['prompt', 'edit', 'test_pass', 'test_fail', 'commit', 'turn_end', 'rate_limited']);
  assert.ok(evs.every(e => e.agent === 'claude' && e.project === 'proj'));
  assert.equal(evs.at(-1).until, Date.parse('2026-12-16T14:40:00Z'));
});
test('claude events never carry prompt text, paths or commands', () => {
  const evs = claudeEvents('x.jsonl', lines('claude/session.jsonl'), new Map());
  const s = JSON.stringify(evs);
  for (const secret of ['fix the bug', '/secret/a.js', 'npm test', 'git commit']) assert.ok(!s.includes(secret), secret);
});
test('codex adapter turns a rollout into events', () => {
  const evs = codexEvents('r.jsonl', lines('codex/rollout.jsonl'), new Map());
  assert.deepEqual(kinds(evs), ['prompt', 'edit', 'test_fail', 'usage', 'usage', 'rate_limited', 'turn_end']);
  const u = evs.find(e => e.kind === 'usage');
  assert.equal(u.pct, 94); assert.equal(u.resetsAt, 1784377262000);
  assert.equal(evs.find(e => e.kind === 'rate_limited').until, 1784377262000);
  assert.ok(evs.every(e => e.agent === 'codex' && e.project === 'cproj'));
});
test('cursor: partial lines wait, completed lines are read once', () => {
  const d = tmp(), f = path.join(d, 'a.jsonl'), cur = {};
  fs.writeFileSync(f, '{"a":1}\n{"b":');
  assert.deepEqual(readNewLines(f, cur, 0), ['{"a":1}']);
  assert.deepEqual(readNewLines(f, cur, 0), []);
  fs.appendFileSync(f, '2}\n');
  assert.deepEqual(readNewLines(f, cur, 0), ['{"b":2}']);
  assert.deepEqual(readNewLines(f, cur, 0), []);
});
test('cursor: a truncated file is re-read from the start', () => {
  const d = tmp(), f = path.join(d, 'a.jsonl'), cur = {};
  fs.writeFileSync(f, '{"a":1}\n{"a":2}\n');
  readNewLines(f, cur, 0);
  fs.writeFileSync(f, '{"z":9}\n');
  assert.deepEqual(readNewLines(f, cur, 0), ['{"z":9}']);
});
test('cursor: files older than the history window start at the end', () => {
  const d = tmp(), f = path.join(d, 'old.jsonl'), cur = {};
  fs.writeFileSync(f, '{"a":1}\n');
  assert.deepEqual(readNewLines(f, cur, Date.now() + 60e3), []);
  fs.appendFileSync(f, '{"a":2}\n');
  assert.deepEqual(readNewLines(f, cur, Date.now() + 60e3), ['{"a":2}']);
});
test('garbage lines are skipped', () => {
  const l = lines('claude/session.jsonl');
  const evs = claudeEvents('g.jsonl', [l[0], 'not json {', '', l[3]], new Map());
  assert.deepEqual(kinds(evs), ['prompt', 'edit']);
});
test('manual events round-trip and invalid lines are ignored', () => {
  const d = tmp(), f = path.join(d, 'events.jsonl');
  appendEvent(f, { t: 1, agent: 'aider', project: 'p', kind: 'edit' });
  fs.appendFileSync(f, 'junk\n{"t":2}\n');
  assert.deepEqual(readManual(fs.readFileSync(f, 'utf8').trim().split('\n')), [{ t: 1, agent: 'aider', project: 'p', kind: 'edit' }]);
});
test('projectName uses the git root, else the folder name', () => {
  const d = tmp(), root = path.join(d, 'myrepo');
  fs.mkdirSync(path.join(root, 'a', 'b'), { recursive: true });
  fs.mkdirSync(path.join(root, '.git'));
  assert.equal(projectName(path.join(root, 'a', 'b')), 'myrepo');
  assert.equal(projectName('/definitely/not/here/proj'), 'proj');
});
test('listJsonl respects depth', () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'a', 'b'), { recursive: true });
  fs.writeFileSync(path.join(d, 'a', 'x.jsonl'), ''); fs.writeFileSync(path.join(d, 'a', 'b', 'y.jsonl'), '');
  assert.equal(listJsonl(d, 1).length, 1); assert.equal(listJsonl(d, 2).length, 2);
});
test('scanAll merges every source, sorted, and only reads new data next time', () => {
  const d = tmp();
  const P = paths({ HOME: d, USERPROFILE: d, BUGPATCH_HOME: path.join(d, 'state'), CLAUDE_CONFIG_DIR: path.join(d, 'claude'), CODEX_HOME: path.join(d, 'codex') });
  fs.mkdirSync(path.join(P.claude, 'projects', 'p'), { recursive: true });
  fs.copyFileSync(path.join(FIX, 'claude/session.jsonl'), path.join(P.claude, 'projects', 'p', 's.jsonl'));
  fs.mkdirSync(path.join(P.codex, 'sessions', '2026', '12', '16'), { recursive: true });
  fs.copyFileSync(path.join(FIX, 'codex/rollout.jsonl'), path.join(P.codex, 'sessions', '2026', '12', '16', 'r.jsonl'));
  appendEvent(P.events, { t: 5, agent: 'manual', project: 'm', kind: 'commit' });
  const save = freshSave(), mem = new Map();
  const evs = scanAll(save, P, mem);
  assert.ok(evs.some(e => e.agent === 'claude') && evs.some(e => e.agent === 'codex') && evs.some(e => e.agent === 'manual'));
  for (let i = 1; i < evs.length; i++) assert.ok(evs[i].t >= evs[i - 1].t);
  assert.deepEqual(scanAll(save, P, mem), []);
});

// ── known-issue fixes ──
const P4 = () => { const d = tmp(); return paths({ HOME: d, USERPROFILE: d, BUGPATCH_HOME: path.join(d, 'state'), CLAUDE_CONFIG_DIR: path.join(d, 'claude'), CODEX_HOME: path.join(d, 'codex') }); };
const claudeLog = (P, name = 's.jsonl') => { const dir = path.join(P.claude, 'projects', 'p'); fs.mkdirSync(dir, { recursive: true }); return path.join(dir, name); };

test('saved log positions are keyed by a hash, never by a path', () => {
  const P = P4(), f = claudeLog(P);
  fs.copyFileSync(path.join(FIX, 'claude/session.jsonl'), f);
  appendEvent(P.events, { t: 1, agent: 'm', project: 'x', kind: 'edit' });
  const save = freshSave(); scanAll(save, P, new Map());
  const keys = Object.keys(save.cursors);
  assert.ok(keys.length >= 2); for (const k of keys) assert.match(k, /^[0-9a-f]{16}$/);
  assert.ok(!JSON.stringify(save.cursors).includes(P.claude));
});
test('old path-keyed positions are migrated without re-reading', () => {
  const P = P4(), f = claudeLog(P);
  fs.copyFileSync(path.join(FIX, 'claude/session.jsonl'), f);
  const save = freshSave(); save.cursors[f] = fs.statSync(f).size;
  assert.deepEqual(scanAll(save, P, new Map()).filter(e => e.agent === 'claude'), []);
  assert.ok(!(f in save.cursors));
});
test('positions for deleted logs are kept a while (another shell may see that folder), then pruned', () => {
  const P = P4(), a = claudeLog(P, 'a.jsonl'), b = claudeLog(P, 'b.jsonl');
  fs.writeFileSync(a, '{}\n'); fs.writeFileSync(b, '{}\n');
  const save = freshSave(); scanAll(save, P, new Map());
  const n = Object.keys(save.cursors).length;
  fs.unlinkSync(b); scanAll(save, P, new Map());
  assert.equal(Object.keys(save.cursors).length, n, 'kept, stamped');
  for (const c of Object.values(save.cursors)) if (c.l != null) c.l -= 31; // unseen for longer than the history window
  scanAll(save, P, new Map());
  assert.equal(Object.keys(save.cursors).length, n - 1);
});
test('a log replaced by a different, larger file is read from the start', () => {
  const P = P4(), f = claudeLog(P), lines = fs.readFileSync(path.join(FIX, 'claude/session.jsonl'), 'utf8').split('\n');
  fs.writeFileSync(f, lines[0] + '\n');
  const save = freshSave(), mem = new Map(); scanAll(save, P, mem);
  fs.writeFileSync(f + '.new', lines.slice(0, 4).join('\n') + '\n'); fs.renameSync(f + '.new', f);
  assert.deepEqual(kinds(scanAll(save, P, mem)), ['prompt', 'edit']);
});
test('the event inbox is rotated once read, and nothing is lost', () => {
  const P = P4(), save = freshSave();
  for (let i = 0; i < 50; i++) appendEvent(P.events, { t: i, agent: 'm', project: 'x', kind: 'edit' });
  assert.equal(scanAll(save, P, new Map(), { inboxMax: 1000, rotate: true }).length, 50);
  assert.equal(fs.existsSync(P.events), false);
  appendEvent(P.events, { t: 99, agent: 'm', project: 'x', kind: 'commit' });
  assert.deepEqual(scanAll(save, P, new Map(), { inboxMax: 1000, rotate: true }).map(e => e.kind), ['commit']);
  assert.deepEqual(fs.readdirSync(P.state).filter(n => n.includes('events.jsonl.')), []);
});
test('only a caller that saves may rotate the inbox (status lines must not eat events)', () => {
  const P = P4(), save = freshSave();
  for (let i = 0; i < 50; i++) appendEvent(P.events, { t: i, agent: 'm', project: 'x', kind: 'edit' });
  scanAll(save, P, new Map(), { inboxMax: 1000 });
  assert.equal(fs.existsSync(P.events), true);
});
test('scanAll: agent and project names are plain text (no escape sequences), with fallbacks', () => {
  const d = tmp();
  const P = paths({ HOME: d, USERPROFILE: d, BUGPATCH_HOME: path.join(d, 'state'), CLAUDE_CONFIG_DIR: path.join(d, 'claude'), CODEX_HOME: path.join(d, 'codex') });
  appendEvent(P.events, { t: 5, agent: 'x\x1b]52;c;Zm9v\x07', project: 'p\x1b[2J', kind: 'commit' });
  appendEvent(P.events, { t: 6, project: { a: 1 }, kind: 'edit' });
  const [a, b] = scanAll(freshSave(), P, new Map());
  assert.equal(a.agent, 'x]52;c;Zm9v'); assert.equal(a.project, 'p[2J');
  assert.equal(b.agent, 'manual'); assert.equal(b.project, 'unknown');
});
test('codex date folders older than the history window are not walked, and their positions are dropped', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-old-'));
  const P = paths({ HOME: d, USERPROFILE: d, BUGPATCH_HOME: path.join(d, 's'), CLAUDE_CONFIG_DIR: path.join(d, 'c'), CODEX_HOME: path.join(d, 'x') });
  const day = t => new Date(t).toISOString().slice(0, 10).split('-');
  const old = path.join(P.codex, 'sessions', ...day(Date.now() - 90 * 864e5)), recent = path.join(P.codex, 'sessions', ...day(Date.now()));
  for (const dir of [old, recent]) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'rollout.jsonl'), '{}\n'); }
  const save = freshSave();
  save.cursors.deadbeefdeadbeef = { o: 1, i: 1, l: 0 }; // unseen since long ago
  scanAll(save, P, new Map());
  const { keyOf } = await import('../src/sensors/scan.mjs');
  assert.deepEqual(Object.keys(save.cursors), [keyOf(fs.realpathSync(path.join(recent, 'rollout.jsonl')))]); // nothing for the old folder
  assert.ok(!('deadbeefdeadbeef' in save.cursors));
});

// ── one set of logs, however bugpatch is started ──
const homeWith = () => { const h = tmp(); return { h, P: dir => paths({ HOME: h, USERPROFILE: h, BUGPATCH_HOME: path.join(h, 'state'), CODEX_HOME: path.join(h, 'codex'), ...(dir ? { CLAUDE_CONFIG_DIR: path.join(h, dir) } : {}) }) }; };
const sessionIn = (root, name = 's.jsonl') => { const d = path.join(root, 'projects', 'p'); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(path.join(FIX, 'claude/session.jsonl'), path.join(d, name)); };

test('logs reached by two names (~/.claude is a link to ~/.claude-personal) are read once, whichever name bugpatch starts under', () => {
  const { h, P } = homeWith();
  sessionIn(path.join(h, '.claude-personal'));
  fs.symlinkSync(path.join(h, '.claude-personal'), path.join(h, '.claude'), process.platform === 'win32' ? 'junction' : 'dir');
  const save = freshSave();
  const first = scanAll(save, P('.claude-personal'), new Map()).filter(e => e.agent === 'claude');
  assert.ok(first.length > 0);
  assert.deepEqual(scanAll(save, P(), new Map()), [], 'started from a plain shell: nothing is read again');
  assert.deepEqual(scanAll(save, P('.claude-personal'), new Map()), [], 'and back again: still nothing');
});

test('every Claude Code folder in the home is read (~/.claude and ~/.claude-*), each once', () => {
  const { h, P } = homeWith();
  sessionIn(path.join(h, '.claude'), 'a.jsonl');
  sessionIn(path.join(h, '.claude-work'), 'b.jsonl');
  const per = scanAll(freshSave(), P(), new Map()).filter(e => e.agent === 'claude' && e.kind === 'prompt').length;
  const both = scanAll(freshSave(), P('.claude-work'), new Map()).filter(e => e.agent === 'claude' && e.kind === 'prompt').length;
  assert.equal(per, both);
  assert.equal(per, 2 * kinds(claudeEvents('x', lines('claude/session.jsonl'), new Map())).filter(k => k === 'prompt').length);
});

test("a prompt the Claude hook reports only times the turn: the log already counts it", () => {
  const P = P4();
  appendEvent(P.events, { t: 5, agent: 'claude', project: 'm', kind: 'prompt' });
  appendEvent(P.events, { t: 6, agent: 'aider', project: 'm', kind: 'prompt' });
  const evs = scanAll(freshSave(), P, new Map());
  assert.equal(evs.find(e => e.agent === 'claude').echo, true);
  assert.equal(evs.find(e => e.agent === 'aider').echo, undefined);
});

test("a Claude folder only the agent's own shell names (CLAUDE_CONFIG_DIR elsewhere) is not re-counted when a plain shell scans", () => {
  const { h, P } = homeWith();
  const cc = path.join(h, 'work', 'cc'); sessionIn(cc);
  const inAgent = paths({ HOME: h, USERPROFILE: h, BUGPATCH_HOME: path.join(h, 'state'), CODEX_HOME: path.join(h, 'codex'), CLAUDE_CONFIG_DIR: cc });
  const save = freshSave();
  assert.ok(scanAll(save, inAgent, new Map()).some(e => e.agent === 'claude'));
  scanAll(save, P(), new Map()); // the garden, started from a plain shell, can't see /work/cc
  assert.deepEqual(scanAll(save, inAgent, new Map()), [], 'the statusline does not read it all again');
});

test('rememberHomes: a CLAUDE_CONFIG_DIR / CODEX_HOME outside the usual places is kept in config, once', async () => {
  const { rememberHomes } = await import('../src/agents.mjs');
  const { loadConfig } = await import('../src/store.mjs');
  const { h } = homeWith();
  const cc = path.join(h, 'work', 'cc'); sessionIn(cc);
  const inAgent = paths({ HOME: h, USERPROFILE: h, BUGPATCH_HOME: path.join(h, 'state'), CODEX_HOME: path.join(h, 'codex'), CLAUDE_CONFIG_DIR: cc });
  fs.mkdirSync(inAgent.state, { recursive: true });
  rememberHomes(inAgent); rememberHomes(inAgent);
  assert.deepEqual(loadConfig(inAgent.config).claudeDirs, [cc]);
  assert.equal(loadConfig(inAgent.config).codexDirs, undefined, 'a CODEX_HOME that is not a Codex folder is ignored');
});

test('a backup copy of a Claude folder (~/.claude-backup) adds nothing: each session log counts once', () => {
  const { h, P } = homeWith();
  sessionIn(path.join(h, '.claude'));
  fs.cpSync(path.join(h, '.claude'), path.join(h, '.claude-backup'), { recursive: true });
  const prompts = scanAll(freshSave(), P(), new Map()).filter(e => e.agent === 'claude' && e.kind === 'prompt').length;
  assert.equal(prompts, kinds(claudeEvents('x', lines('claude/session.jsonl'), new Map())).filter(k => k === 'prompt').length);
});

test('claude: every assistant step (reading, thinking, any tool) is a busy tick, so a long read-only turn stays live', () => {
  const at = s => `2026-12-24T05:0${s}:00.000Z`;
  const log = [
    { type: 'user', timestamp: at(0), cwd: '/r/p', message: { content: 'look around' } },
    { type: 'assistant', timestamp: at(1), cwd: '/r/p', message: { model: 'm', content: [{ type: 'tool_use', id: 'a', name: 'Read', input: {} }] } },
    { type: 'assistant', timestamp: at(4), cwd: '/r/p', message: { model: 'm', content: [{ type: 'text', text: 'thinking' }] } },
  ].map(x => JSON.stringify(x));
  const evs = claudeEvents('x', log, new Map());
  assert.deepEqual(evs.filter(e => e.kind === 'busy').map(e => e.t), [Date.parse(at(1)), Date.parse(at(4))]);
});

test('codex: tool calls and replies are busy ticks', () => {
  const log = [
    { type: 'turn_context', timestamp: '2026-12-24T05:00:00.000Z', payload: { cwd: '/r/p' } },
    { type: 'response_item', timestamp: '2026-12-24T05:03:00.000Z', payload: { type: 'function_call', name: 'exec_command', arguments: '{"cmd":["ls"]}' } },
    { type: 'response_item', timestamp: '2026-12-24T05:04:00.000Z', payload: { type: 'reasoning' } },
  ].map(x => JSON.stringify(x));
  assert.equal(codexEvents('x', log, new Map()).filter(e => e.kind === 'busy').length, 2);
});

// ── save v3: the heatmap is filled once from the history earlier versions already read ──
const { localDay } = await import('../src/living.mjs');
const { agentsOf, applyEvents } = await import('../src/world.mjs');
test('backfill: days already read before the upgrade fill the heatmap once; beds and positions stay as they are', () => {
  const P = P4(), now = Date.now(), D = 864e5;
  for (const [ago, n] of [[3, 2], [1, 1]]) for (let i = 0; i < n; i++) appendEvent(P.events, { t: now - ago * D + i, agent: 'aider', project: 'm', kind: 'edit' });
  const save = freshSave();
  scanAll(save, P, new Map()); // what the old version read (and counted into its beds)
  appendEvent(P.events, { t: now, agent: 'aider', project: 'm', kind: 'edit' }); // new since: the scan itself brings it
  const cursors = JSON.stringify(save.cursors);
  save.backfill = true;
  const evs = scanAll(save, P, new Map());
  assert.equal(evs.length, 1, 'only the new line comes back as an event');
  assert.deepEqual(save.days, { [localDay(now - 3 * D)]: 2, [localDay(now - D)]: 1 });
  assert.deepEqual(save.beds, {});
  assert.equal(save.backfill, undefined);
  assert.notEqual(JSON.stringify(save.cursors), cursors, 'the normal scan still moved on');
  scanAll(save, P, new Map());
  assert.deepEqual(save.days, { [localDay(now - 3 * D)]: 2, [localDay(now - D)]: 1 }, 'once');
});

test('backfill keeps the hourly caps and skips prompts the agent log already counts', () => {
  const P = P4(), t0 = Date.now() - 2 * 864e5;
  for (let i = 0; i < 40; i++) appendEvent(P.events, { t: t0 + i, agent: 'aider', project: 'm', kind: 'edit' });
  appendEvent(P.events, { t: t0, agent: 'claude', project: 'm', kind: 'prompt' });
  const save = freshSave();
  scanAll(save, P, new Map());
  save.backfill = true;
  scanAll(save, P, new Map());
  assert.equal(save.days[localDay(t0)], 30);
});

test('backfill reads at most the last READ_MAX bytes before a position, whole lines only', async () => {
  const { readBefore } = await import('../src/sensors/scan.mjs');
  const d = tmp(), f = path.join(d, 'a.jsonl');
  fs.writeFileSync(f, 'aaaa\nbbbb\ncccc\n');
  const st = fs.statSync(f);
  assert.deepEqual(readBefore(f, { o: st.size, i: st.ino }).filter(Boolean), ['aaaa', 'bbbb', 'cccc']);
  assert.deepEqual(readBefore(f, { o: st.size, i: st.ino }, 8).filter(Boolean), ['cccc'], 'a cut line is dropped');
});

test('countHistory counts only the history window before the time it is given', async () => {
  const { countHistory } = await import('../src/world.mjs');
  const now = Date.parse('2026-12-24T12:00:00Z'), D = 864e5, s = freshSave();
  countHistory(s, [{ t: now - 40 * D, agent: 'aider', project: 'm', kind: 'edit' }, { t: now - 2 * D, agent: 'aider', project: 'm', kind: 'edit' }], now);
  assert.deepEqual(Object.values(s.days), [1]);
});

test('backfill: the agents that worked in each bed before the upgrade are filled in once, beds untouched otherwise', () => {
  const P = P4(), now = Date.now();
  appendEvent(P.events, { t: now - 3e5, agent: 'aider', project: 'm', kind: 'edit' });
  appendEvent(P.events, { t: now - 2e5, agent: 'opencode', project: 'm', kind: 'edit' });
  appendEvent(P.events, { t: now - 1e5, agent: 'aider', project: 'gone', kind: 'edit' });
  const save = freshSave();
  applyEvents(save, scanAll(save, P, new Map()));
  for (const b of Object.values(save.beds)) delete b.agents; // as an older version left them
  delete save.beds.gone;
  const before = JSON.stringify(save.beds.m.plants);
  save.backfillAgents = true;
  scanAll(save, P, new Map());
  assert.deepEqual(agentsOf(save.beds.m), ['opencode', 'aider']);
  assert.equal(save.beds.gone, undefined, 'no bed is made');
  assert.equal(JSON.stringify(save.beds.m.plants), before);
  assert.equal(save.backfillAgents, undefined);
});

test('codex: lines read after the session start still find the project (a new process starts mid-file)', () => {
  const d = tmp(), f = path.join(d, 'rollout.jsonl');
  const meta = { type: 'session_meta', timestamp: '2026-12-24T05:00:00.000Z', payload: { cwd: path.join(d, 'my-app') } };
  const later = { type: 'event_msg', timestamp: '2026-12-24T05:01:00.000Z', payload: { type: 'user_message' } };
  fs.mkdirSync(path.join(d, 'my-app'));
  fs.writeFileSync(f, [meta, later].map(x => JSON.stringify(x)).join('\n') + '\n');
  const evs = codexEvents(f, [JSON.stringify(later)], new Map()); // only the new line, fresh memory
  assert.deepEqual(evs.map(e => e.project), ['my-app']);
  assert.deepEqual(codexEvents(path.join(d, 'missing.jsonl'), [JSON.stringify(later)], new Map()).map(e => e.project), ['codex'], 'no file: the old fallback');
});

test('codex: a session_meta line too long to parse from the head still gives its folder; no new lines, no head read', () => {
  const d = tmp(), f = path.join(d, 'rollout.jsonl');
  fs.mkdirSync(path.join(d, 'big-app'));
  const meta = { type: 'session_meta', timestamp: '2026-12-24T05:00:00.000Z', payload: { id: 'x', cwd: path.join(d, 'big-app'), base_instructions: 'x'.repeat(200e3) } };
  const later = { type: 'event_msg', timestamp: '2026-12-24T05:01:00.000Z', payload: { type: 'user_message' } };
  fs.writeFileSync(f, [meta, later].map(x => JSON.stringify(x)).join('\n') + '\n');
  assert.deepEqual(codexEvents(f, [JSON.stringify(later)], new Map()).map(e => e.project), ['big-app']);
  const mem = new Map(); codexEvents(f, [], mem);
  fs.rmSync(f); // gone before any new line: had the head been read already, cwd would be set
  assert.equal(mem.get(f).cwd, null);
});
