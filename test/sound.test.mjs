import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSound, synthWav, RATE } from '../src/term/sound.mjs';
import { SOUNDS, soundDuration } from '../src/game/sfx.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bp-snd-'));
const fakeSpawn = () => { const calls = []; const f = (cmd, args) => { const ch = { cmd, args, unref() { }, on(ev, cb) { (ch.l ||= {})[ev] = cb; } }; calls.push(ch); return ch; }; f.calls = calls; return f; };
const has = which => cmd => which.includes(cmd);

test('every game sound has a recipe', () => {
  for (const n of ['eat', 'hurt', 'pick', 'area', 'over', 'agent', 'close', 'select']) assert.ok(SOUNDS[n], n);
});
test('WAV is RIFF, 16-bit mono 22050 Hz, with the right data size', () => {
  const b = synthWav('hurt');
  assert.equal(b.toString('ascii', 0, 4), 'RIFF'); assert.equal(b.toString('ascii', 8, 12), 'WAVE');
  assert.equal(b.readUInt16LE(22), 1); assert.equal(b.readUInt32LE(24), RATE); assert.equal(b.readUInt16LE(34), 16);
  assert.equal(b.readUInt32LE(40), Math.round(RATE * soundDuration('hurt')) * 2);
  assert.equal(b.length, 44 + b.readUInt32LE(40));
});
test('play writes the wav once and spawns the platform player', () => {
  const dir = tmp(), spawn = fakeSpawn();
  const s = createSound({ dir, enabled: true, ssh: false, platform: 'darwin', spawn, which: has(['afplay']) });
  s.play('eat');
  assert.ok(fs.existsSync(path.join(dir, 'eat.wav')));
  assert.equal(spawn.calls[0].cmd, 'afplay'); assert.equal(spawn.calls[0].args[0], path.join(dir, 'eat.wav'));
});
test('at most 3 sounds at once; the same sound within 60 ms is dropped', () => {
  const spawn = fakeSpawn();
  const s = createSound({ dir: tmp(), enabled: true, ssh: false, platform: 'linux', spawn, which: has(['paplay']) });
  for (const n of ['eat', 'hurt', 'pick', 'area', 'over']) s.play(n);
  assert.equal(spawn.calls.length, 3);
  spawn.calls[0].l.exit(); s.play('close'); s.play('close');
  assert.equal(spawn.calls.length, 4);
});
test('linux picks the first available player; windows uses PowerShell', () => {
  let spawn = fakeSpawn();
  createSound({ dir: tmp(), enabled: true, ssh: false, platform: 'linux', spawn, which: has(['aplay', 'pw-play']) }).play('eat');
  assert.equal(spawn.calls[0].cmd, 'pw-play');
  spawn = fakeSpawn();
  createSound({ dir: tmp(), enabled: true, ssh: false, platform: 'win32', spawn, which: has(['powershell.exe']) }).play('eat');
  assert.equal(spawn.calls[0].cmd, 'powershell.exe');
});
test('silent over ssh, without a player, or when muted', () => {
  for (const o of [{ ssh: true, which: has(['afplay']) }, { ssh: false, which: has([]) }]) {
    const spawn = fakeSpawn();
    const s = createSound({ dir: tmp(), enabled: true, platform: 'darwin', spawn, ...o });
    s.play('eat'); assert.equal(spawn.calls.length, 0); assert.equal(s.available, false);
  }
  const spawn = fakeSpawn();
  const s = createSound({ dir: tmp(), enabled: true, ssh: false, platform: 'darwin', spawn, which: has(['afplay']) });
  s.setEnabled(false); s.play('eat'); assert.equal(spawn.calls.length, 0); assert.equal(s.enabled, false);
});
test('a spawn that throws never crashes the game', () => {
  const s = createSound({ dir: tmp(), enabled: true, ssh: false, platform: 'darwin', spawn: () => { throw new Error('nope'); }, which: has(['afplay']) });
  s.play('eat');
});
test('windows keeps one PowerShell player alive and feeds it files', () => {
  const calls = [], writes = [];
  const spawn = (cmd, args) => { const ch = { cmd, args, stdin: { write: s => { writes.push(s); return true; }, on() { } }, unref() { }, on() { } }; calls.push(ch); return ch; };
  const s = createSound({ dir: tmp(), enabled: true, ssh: false, platform: 'win32', spawn, which: has(['powershell.exe']) });
  assert.equal(s.available, true);
  for (const n of ['eat', 'hurt', 'pick', 'area']) s.play(n);
  assert.equal(calls.length, 1); assert.equal(calls[0].cmd, 'powershell.exe');
  assert.equal(writes.length, 4); assert.ok(writes[0].endsWith('eat.wav\n'));
  assert.equal(createSound({ dir: tmp(), enabled: true, ssh: false, platform: 'win32', spawn, which: has([]) }).available, false);
});
