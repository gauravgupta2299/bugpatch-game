import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'bugpatch.mjs');
const FIX = path.join(ROOT, 'test', 'fixtures');

function sandbox() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-cli-'));
  const env = { ...process.env, BUGPATCH_HOME: path.join(d, 'state'), CLAUDE_CONFIG_DIR: path.join(d, 'claude'), CODEX_HOME: path.join(d, 'codex'), NO_COLOR: undefined, TMUX: '' };
  delete env.NO_COLOR;
  fs.mkdirSync(path.join(env.CLAUDE_CONFIG_DIR, 'projects', 'p'), { recursive: true });
  fs.copyFileSync(path.join(FIX, 'claude', 'session.jsonl'), path.join(env.CLAUDE_CONFIG_DIR, 'projects', 'p', 's.jsonl'));
  const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { env, encoding: 'utf8', timeout: 20000 });
  return { d, env, run };
}

test('status prints a status line', () => {
  const r = sandbox().run('status', '--line');
  assert.equal(r.status, 0); assert.match(r.stdout, /bugpatch/);
});
test('garden/play without a TTY print the status line and exit 0', () => {
  const { run } = sandbox();
  for (const c of [[], ['play']]) { const r = run(...c); assert.equal(r.status, 0); assert.match(r.stdout, /bugpatch/); }
});
test('emit is silent, appends valid kinds, ignores bogus ones', () => {
  const { env, run } = sandbox(), ev = path.join(env.BUGPATCH_HOME, 'events.jsonl');
  let r = run('emit', 'edit', '--project', 'demo');
  assert.equal(r.status, 0); assert.equal(r.stdout, ''); assert.equal(r.stderr, '');
  const lines = fs.readFileSync(ev, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1); assert.equal(JSON.parse(lines[0]).project, 'demo');
  r = run('emit', 'bogus');
  assert.equal(r.status, 0); assert.equal(fs.readFileSync(ev, 'utf8').trim().split('\n').length, 1);
});
test('emit rate_limited honours --minutes', () => {
  const { env, run } = sandbox();
  run('emit', 'rate_limited', '--minutes', '30', '--agent', 'aider');
  const e = JSON.parse(fs.readFileSync(path.join(env.BUGPATCH_HOME, 'events.jsonl'), 'utf8'));
  assert.equal(e.agent, 'aider'); assert.ok(Math.abs(e.until - e.t - 30 * 60e3) < 5);
});
test('config prints and sets values', () => {
  const { run } = sandbox();
  assert.equal(run('config', 'sound', 'off').status, 0);
  const r = run('config'); assert.match(r.stdout, /sound: off/); assert.match(r.stdout, /ui: terminal/);
  assert.equal(run('config', 'ui', 'web').status, 0); assert.match(run('config').stdout, /ui: web/);
  assert.equal(run('config', 'volume', '11').status, 2);
});
test('snapshots render every screen at normal and tiny sizes', () => {
  const { run } = sandbox();
  const sel = run('snapshot', '--screen=select', '--size=100x30', '--color=none');
  assert.equal(sel.status, 0); assert.match(sel.stdout, /DART/);
  for (const screen of ['garden', 'night', 'play', 'over']) for (const size of ['100x30', '20x8']) {
    const r = run('snapshot', `--screen=${screen}`, `--size=${size}`, '--color=none');
    assert.equal(r.status, 0, `${screen} ${size}: ${r.stderr}`);
  }
  assert.match(run('snapshot', '--screen=night', '--size=100x30', '--color=none').stdout, /dawn at/);
});
test('a snapshot never writes the save', () => {
  const { env, run } = sandbox();
  run('status');
  const f = path.join(env.BUGPATCH_HOME, 'save.json'), before = fs.statSync(f).mtimeMs, text = fs.readFileSync(f, 'utf8');
  run('snapshot', '--screen=over', '--size=60x20', '--color=none');
  assert.equal(fs.statSync(f).mtimeMs, before); assert.equal(fs.readFileSync(f, 'utf8'), text);
});
test('doctor reports logs, sound and hooks', () => {
  const r = sandbox().run('doctor');
  assert.equal(r.status, 0);
  for (const s of ['claude logs', 'sound', 'hooks', 'lock']) assert.match(r.stdout, new RegExp(s));
});
test('unknown command prints usage and exits 2', () => {
  const r = sandbox().run('frobnicate');
  assert.equal(r.status, 2); assert.match(r.stderr, /usage/);
});
test('--mute or config sound off silences the session', async () => {
  const { soundOn } = await import('../src/term/app.mjs');
  assert.equal(soundOn({ sound: true }, {}), true);
  assert.equal(soundOn({ sound: true }, { mute: true }), false);
  assert.equal(soundOn({ sound: false }, {}), false);
});
test('a window that does not own the save refuses to harvest instead of faking it', async () => {
  const { harvestAction } = await import('../src/term/app.mjs');
  const { freshSave } = await import('../src/store.mjs');
  const s = freshSave(); s.beds.p = { plants: [{ g: 4, v: 0 }], seeds: 0, water: 0, sun: 0, compost: 0 };
  assert.match(harvestAction(s, false), /another bugpatch window/); assert.equal(s.nectar, 0);
  assert.match(harvestAction(s, true), /harvested 1/); assert.equal(s.nectar, 5);
});
