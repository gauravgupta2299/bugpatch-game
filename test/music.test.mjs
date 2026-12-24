import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TRACKS, trackNotes, trackSeconds, trackFor, noteFreq, nextAudio } from '../src/game/music.mjs';
import { renderNotes, SOUNDS, soundDuration } from '../src/game/sfx.mjs';
import { BIOMES } from '../src/game/world-draw.mjs';
import { createMusic, RATE } from '../src/term/sound.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bp-mus-'));
const fakeSpawn = () => {
  const calls = [];
  const f = (cmd, args) => {
    const ch = { cmd, args, killed: false, lines: [], unref() { }, kill() { ch.killed = true; }, on(ev, cb) { (ch.l ||= {})[ev] = cb; }, stdin: { write: s => ch.lines.push(s), on() { } } };
    calls.push(ch); return ch;
  };
  f.calls = calls; return f;
};
const has = which => cmd => which.includes(cmd);
const peak = a => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

test('notes by name: A4 is 440 Hz, an octave doubles', () => {
  assert.equal(noteFreq('A4'), 440);
  assert.equal(noteFreq('A5'), 880);
  assert.ok(Math.abs(noteFreq('C4') - 261.63) < 0.01);
  assert.ok(Math.abs(noteFreq('F#3') - 185) < 0.01);
});

test('six tracks, every one compiles to notes that end inside its loop', () => {
  assert.deepEqual(Object.keys(TRACKS), ['home', 'day', 'dusk', 'night', 'snow', 'city']);
  for (const name of Object.keys(TRACKS)) {
    const notes = trackNotes(name), len = trackSeconds(name);
    assert.ok(notes.length > 40, name);
    for (const [f, d, , v, , at] of notes) {
      assert.ok(f > 20 && f < RATE / 2 && v > 0, name); // under the WAV's Nyquist (noise uses f as its rate)
      assert.ok(at >= 0 && at + d <= len + 1e-9, `${name}: a note runs past the loop`);
    }
  }
});

test('every area of a run names a track', () => {
  for (const b of BIOMES) assert.ok(TRACKS[b.music], b.name);
});

test('what plays: home in the garden, night while out of tokens, the area in a run, silence when paused or over', () => {
  const g = { biome: BIOMES.findIndex(b => b.snow), paused: null, over: false };
  assert.equal(trackFor({ mode: 'garden' }), 'home');
  assert.equal(trackFor({ mode: 'select' }), 'home');
  assert.equal(trackFor({ mode: 'garden', night: true }), 'night');
  assert.equal(trackFor({ mode: 'game', game: g }), 'snow');
  assert.equal(trackFor({ mode: 'game', game: { ...g, paused: 'paused' } }), null);
  assert.equal(trackFor({ mode: 'game', game: { ...g, over: true } }), null);
  assert.equal(trackFor({ mode: 'over' }), null);
});

test('a rendered loop is exactly the track long, and sits under the effects: on average quieter than the softest', () => {
  const rate = 8000, rms = a => Math.sqrt(a.reduce((t, x) => t + x * x, 0) / a.length);
  const softest = Math.min(...Object.keys(SOUNDS).map(n => rms(renderNotes(SOUNDS[n], soundDuration(n), rate))));
  for (const name of Object.keys(TRACKS)) {
    const pcm = renderNotes(trackNotes(name), trackSeconds(name), rate);
    assert.equal(pcm.length, Math.round(trackSeconds(name) * rate));
    assert.ok(rms(pcm) < softest, `${name}: ${rms(pcm).toFixed(3)} vs ${softest.toFixed(3)}`);
    assert.ok(peak(pcm) > 0.05, `${name} is audible`);
  }
});

test('rendering is deterministic (drums use seeded noise)', () => {
  const a = renderNotes(trackNotes('city'), trackSeconds('city'), 8000), b = renderNotes(trackNotes('city'), trackSeconds('city'), 8000);
  assert.deepEqual(a, b);
});

test('music: writes the loop once and plays it; the same track again changes nothing', () => {
  const dir = tmp(), spawn = fakeSpawn();
  const m = createMusic({ dir, enabled: true, platform: 'darwin', spawn, which: has(['afplay']) });
  m.play('home'); m.play('home');
  assert.equal(spawn.calls.length, 1);
  assert.equal(spawn.calls[0].cmd, 'afplay');
  const f = spawn.calls[0].args.at(-1);
  assert.match(path.basename(f), /^music-home-[0-9a-f]{8}\.wav$/);
  assert.ok(fs.existsSync(f));
  assert.equal(fs.readFileSync(f).readUInt32LE(40), Math.round(trackSeconds('home') * RATE) * 2);
});

test('music: a changed tune (a new version) gets a new file, and the old one is removed', () => {
  const dir = tmp(), spawn = fakeSpawn();
  fs.writeFileSync(path.join(dir, 'music-home-00000000.wav'), 'old');
  fs.writeFileSync(path.join(dir, 'eat.wav'), 'an effect');
  createMusic({ dir, enabled: true, platform: 'darwin', spawn, which: has(['afplay']) }).play('home');
  const files = fs.readdirSync(dir).sort();
  assert.equal(files.length, 2);
  assert.ok(files.includes('eat.wav'));
  assert.notEqual(files.find(f => f.startsWith('music-home')), 'music-home-00000000.wav');
});

test('music: loops by starting the player again when it ends, until stopped', () => {
  let t = 0;
  const spawn = fakeSpawn(), m = createMusic({ dir: tmp(), enabled: true, platform: 'linux', spawn, which: has(['paplay']), clock: () => t });
  m.play('day');
  t += trackSeconds('day') * 1000;
  spawn.calls[0].l.exit();
  assert.equal(spawn.calls.length, 2);
  m.stop();
  assert.ok(spawn.calls[1].killed);
  spawn.calls[1].l.exit();
  assert.equal(spawn.calls.length, 2, 'no restart after stop');
});

test('music: a player that fails at once is not restarted over and over', () => {
  const spawn = fakeSpawn(), m = createMusic({ dir: tmp(), enabled: true, platform: 'linux', spawn, which: has(['paplay']), clock: () => 0 });
  m.play('day');
  spawn.calls[0].l.exit(1);
  assert.equal(spawn.calls.length, 1);
  m.play('snow'); // a new track tries again
  assert.equal(spawn.calls.length, 2);
});

test('music: a new track stops the old one', () => {
  const spawn = fakeSpawn(), m = createMusic({ dir: tmp(), enabled: true, platform: 'darwin', spawn, which: has(['afplay']) });
  m.play('day'); m.play('snow');
  assert.ok(spawn.calls[0].killed);
  spawn.calls[0].l.exit(); // the old player ending must not restart anything
  assert.equal(spawn.calls.length, 2);
  assert.match(path.basename(spawn.calls[1].args.at(-1)), /^music-snow-/);
  m.play(null);
  assert.ok(spawn.calls[1].killed);
});

test('music on windows: its own PowerShell loops the file, so effects still play over it', () => {
  const spawn = fakeSpawn(), m = createMusic({ dir: tmp(), enabled: true, platform: 'win32', spawn, which: has(['powershell.exe']) });
  m.play('dusk'); m.play('night'); m.stop();
  assert.equal(spawn.calls.length, 1);
  assert.match(spawn.calls[0].args.join(' '), /PlayLooping/);
  const [a, b, c] = spawn.calls[0].lines;
  assert.match(path.basename(a.trim()), /^music-dusk-/);
  assert.match(path.basename(b.trim()), /^music-night-/);
  assert.equal(c, '\n', 'an empty line stops it');
});

test('music: off by default, silent over ssh or without a player, and never throws', () => {
  const spawn = fakeSpawn();
  createMusic({ dir: tmp(), platform: 'darwin', spawn, which: has(['afplay']) }).play('home');
  createMusic({ dir: tmp(), enabled: true, ssh: true, platform: 'darwin', spawn, which: has(['afplay']) }).play('home');
  createMusic({ dir: tmp(), enabled: true, platform: 'linux', spawn, which: has([]) }).play('home');
  assert.equal(spawn.calls.length, 0);
  let tries = 0;
  const bad = createMusic({ dir: tmp(), enabled: true, platform: 'darwin', spawn: () => { tries++; throw new Error('no'); }, which: has(['afplay']) });
  assert.doesNotThrow(() => { bad.play('home'); bad.play('home'); bad.stop(); });
  assert.equal(tries, 1, 'the game calls play every frame: a failure is not retried each time');
});

test('the m key cycles: off → effects → effects + music → off', () => {
  assert.deepEqual(nextAudio({ sound: false, music: false }), { sound: true, music: false });
  assert.deepEqual(nextAudio({ sound: true, music: false }), { sound: true, music: true });
  assert.deepEqual(nextAudio({ sound: true, music: true }), { sound: false, music: false });
  assert.deepEqual(nextAudio({ sound: false, music: true }), { sound: true, music: false });
});
