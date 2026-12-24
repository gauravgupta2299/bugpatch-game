import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshSave, loadSave, writeSave, loadConfig, writeConfig, acquireLock, releaseLock, SAVE_VERSION } from '../src/store.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bp-store-'));

test('missing or corrupt save gives a fresh save', () => {
  const d = tmp();
  assert.deepEqual(Object.keys(loadSave(path.join(d, 'nope.json'))).sort(), Object.keys(freshSave()).sort());
  fs.writeFileSync(path.join(d, 's.json'), '{oops');
  assert.equal(loadSave(path.join(d, 's.json')).nectar, 0);
});
test('save round-trips and fills new defaults', () => {
  const d = tmp(), f = path.join(d, 's.json');
  const s = freshSave(); s.nectar = 42; writeSave(f, s);
  assert.equal(loadSave(f).nectar, 42);
  fs.writeFileSync(f, JSON.stringify({ nectar: 7 }));
  const l = loadSave(f); assert.equal(l.nectar, 7); assert.deepEqual(l.bests, {}); assert.equal(l.hintedHooks, false);
});
test('an interrupted write (tmp only) leaves the old save intact', () => {
  const d = tmp(), f = path.join(d, 's.json');
  const s = freshSave(); s.nectar = 5; writeSave(f, s);
  fs.writeFileSync(f + '.123.tmp', '{"nectar": 999');
  assert.equal(loadSave(f).nectar, 5);
});
test('config has defaults and persists', () => {
  const d = tmp(), f = path.join(d, 'c.json');
  assert.deepEqual(loadConfig(f), { sound: true, music: false, bell: false, autoFocus: true, ui: 'terminal', hemisphere: 'north', reduceMotion: false, colorblind: false, updateCheck: true, playLink: true });
  writeConfig(f, { ...loadConfig(f), sound: false });
  assert.equal(loadConfig(f).sound, false);
});
test('lock: first caller wins, second loses, stale lock is taken over', () => {
  const d = tmp(), f = path.join(d, 'lock');
  assert.equal(acquireLock(f), true);
  assert.equal(acquireLock(f, 999998), false);
  releaseLock(f);
  fs.writeFileSync(f, '999999');
  assert.equal(acquireLock(f), true);
});
test('lock: processes racing at the same moment get exactly one writer', async () => {
  const { spawn } = await import('node:child_process');
  const f = path.join(tmp(), 'lock');
  const url = new URL('../src/store.mjs', import.meta.url).href;
  const code = `import(${JSON.stringify(url)}).then(m => { const go = ${Date.now() + 400}; while (Date.now() < go); const ok = m.acquireLock(${JSON.stringify(f)}); process.stdout.write(String(ok)); setTimeout(() => {}, 600); })`;
  const outs = await Promise.all(Array.from({ length: 6 }, () => new Promise(ok => { let o = ''; const c = spawn(process.execPath, ['-e', code]); c.stdout.on('data', d => { o += d; }); c.on('exit', () => ok(o)); })));
  assert.equal(outs.filter(o => o === 'true').length, 1, outs.join(','));
});
test('waitLock: a window opening while a short command holds the lock still becomes the writer', async () => {
  const { waitLock } = await import('../src/store.mjs');
  const { spawn } = await import('node:child_process');
  const d = tmp(), f = path.join(d, 'lock');
  const holder = spawn(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(f)}, String(process.pid)); setTimeout(() => require('fs').unlinkSync(${JSON.stringify(f)}), 300)`]);
  while (!fs.existsSync(f)) await new Promise(r => setTimeout(r, 10));
  assert.equal(waitLock(f, 3000), true);
  releaseLock(f); holder.kill();
  fs.writeFileSync(f, String(process.ppid)); // a live process that never lets go
  const t0 = Date.now(); assert.equal(waitLock(f, 200), false); assert.ok(Date.now() - t0 >= 200);
});

test('a save from before the counting fix recounts its history once, keeping plants, fruit and nectar', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-recount-')), f = path.join(d, 'save.json');
  const old = { ...freshSave(), v: 1, nectar: 383, cursors: { abc: { o: 9, i: 1 } }, caps: { x: 1 },
    beds: { p: { plants: [{ g: 4, v: 0 }], blooms: 413, seeds: 640, water: 900, sun: 80, compost: 20, lastT: 5 } } };
  fs.writeFileSync(f, JSON.stringify(old));
  const s = loadSave(f);
  assert.equal(s.v, SAVE_VERSION);
  assert.equal(s.backfill, undefined, "a recount fills the heatmap itself");
  assert.equal(s.recount, true);
  assert.deepEqual(s.cursors, {});
  assert.deepEqual(s.caps, {});
  assert.deepEqual([s.beds.p.blooms, s.beds.p.seeds, s.beds.p.water, s.beds.p.sun, s.beds.p.compost], [0, 0, 0, 0, 0]);
  assert.deepEqual(s.beds.p.plants, [{ g: 4, v: 0 }]);
  assert.equal(s.nectar, 383);
  assert.equal(freshSave().v, SAVE_VERSION);
});

test('a v2 save upgrades to v3: plants, fruit, nectar, colours and trophies stay; the heatmap fills once', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-v3-')), f = path.join(d, 'save.json');
  const old = { v: 2, nectar: 681, colours: { dart: 'ember' }, achievements: { first: 1 }, cursors: { abc: { o: 9, i: 1 } },
    beds: { p: { plants: [{ g: 4, v: 1 }], blooms: 73, seeds: 2, water: 9, sun: 3, compost: 1, lastT: 5 } } };
  fs.writeFileSync(f, JSON.stringify(old));
  const s = loadSave(f);
  assert.equal(s.v, SAVE_VERSION);
  assert.equal(s.backfill, true);
  assert.equal(s.recount, undefined);
  assert.deepEqual(s.cursors, old.cursors, 'positions kept: nothing is recounted');
  assert.deepEqual(s.beds.p, old.beds.p);
  assert.deepEqual([s.nectar, s.colours, s.achievements], [681, { dart: 'ember' }, { first: 1 }]);
  assert.deepEqual(s.days, {});
  assert.equal(s.record.bestStreak, 0);
  assert.equal(s.dew, 0);
});

test('a v3 save upgrades to v4: the agents of each bed are filled in once from history', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-v4-')), f = path.join(d, 'save.json');
  fs.writeFileSync(f, JSON.stringify({ ...freshSave(), v: 3, nectar: 9 }));
  const s = loadSave(f);
  assert.equal(s.v, SAVE_VERSION);
  assert.equal(s.backfillAgents, true);
  assert.equal(s.backfill, undefined);
  assert.equal(s.nectar, 9);
  assert.equal(freshSave().backfillAgents, undefined);
});

test('v4 drops a bed made only by steps of an unknown project (no agent, no work), and keeps real ones', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-v4b-')), f = path.join(d, 'save.json');
  const empty = { plants: [], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: '', lastT: 5, lastKind: '', lastDay: '', pests: 0, slots: 5 };
  fs.writeFileSync(f, JSON.stringify({ ...freshSave(), v: 3, beds: { codex: empty, real: { ...empty, agent: 'claude', lastKind: 'edit', plants: [{ g: 1, v: 0 }] } } }));
  const s = loadSave(f);
  assert.deepEqual(Object.keys(s.beds), ['real']);
});

test('v4 keeps an empty bed with a bought slot', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-v4c-')), f = path.join(d, 'save.json');
  const empty = { plants: [], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: '', lastT: 5, lastKind: '', lastDay: '', pests: 0, slots: 6 };
  fs.writeFileSync(f, JSON.stringify({ ...freshSave(), v: 3, beds: { paid: empty } }));
  assert.deepEqual(Object.keys(loadSave(f).beds), ['paid']);
});
