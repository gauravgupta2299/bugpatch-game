import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshSave, loadSave, writeSave, loadConfig, writeConfig, acquireLock, releaseLock } from '../src/store.mjs';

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
  assert.deepEqual(loadConfig(f), { sound: true, bell: false, autoFocus: true, ui: 'terminal' });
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
