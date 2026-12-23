import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { paths } from '../src/paths.mjs';
import { parseArgs } from '../src/args.mjs';

test('BUGPATCH_HOME overrides the state dir', () => {
  assert.equal(paths({ BUGPATCH_HOME: '/x' }, 'darwin', '/h').state, '/x');
});
test('windows uses LOCALAPPDATA', () => {
  assert.equal(paths({ LOCALAPPDATA: 'C:\\L' }, 'win32', 'C:\\h').state, path.join('C:\\L', 'bugpatch'));
});
test('XDG_STATE_HOME is respected, else ~/.local/state', () => {
  assert.equal(paths({ XDG_STATE_HOME: '/xdg' }, 'linux', '/h').state, path.join('/xdg', 'bugpatch'));
  assert.equal(paths({}, 'linux', '/h').state, path.join('/h', '.local', 'state', 'bugpatch'));
});
test('agent dirs honor CLAUDE_CONFIG_DIR and CODEX_HOME', () => {
  const p = paths({ CLAUDE_CONFIG_DIR: '/c', CODEX_HOME: '/o' }, 'darwin', '/h');
  assert.equal(p.claude, '/c'); assert.equal(p.codex, '/o');
  const d = paths({}, 'darwin', '/h');
  assert.equal(d.claude, path.join('/h', '.claude')); assert.equal(d.codex, path.join('/h', '.codex'));
});
test('state files live in the state dir', () => {
  const p = paths({ BUGPATCH_HOME: '/x' }, 'darwin', '/h');
  for (const k of ['save', 'events', 'config', 'lock', 'sounds']) assert.ok(p[k].startsWith(path.join('/x')), k);
});
test('parseArgs handles commands, positionals and flags', () => {
  assert.deepEqual(parseArgs(['emit', 'edit', '--agent', 'codex', '--color=16', '--ascii']),
    { cmd: 'emit', pos: ['edit'], flags: { agent: 'codex', color: '16', ascii: true } });
  assert.equal(parseArgs([]).cmd, 'garden');
  assert.deepEqual(parseArgs(['--demo-night']).flags, { 'demo-night': true });
  assert.equal(parseArgs(['--demo-night']).cmd, 'garden');
});
test('home: HOME on unix, USERPROFILE on Windows (Git Bash may set an MSYS-style HOME)', () => {
  assert.ok(paths({ HOME: '/h' }, 'linux', '/x').aider.startsWith(path.join('/h')));
  assert.ok(paths({ HOME: '/c/Users/me', USERPROFILE: 'C:\\Users\\me' }, 'win32', 'C:\\x').aider.startsWith('C:\\Users\\me'));
});
