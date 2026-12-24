import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { yieldsTo } from '../src/game/tabs.mjs';

test('one game tab: an older tab gives way to the one you just opened, never the other way round', () => {
  const old = { t: 1000, id: 'a' }, fresh = { t: 2000, id: 'b' };
  assert.ok(yieldsTo(old, fresh));
  assert.ok(!yieldsTo(fresh, old));
  assert.ok(!yieldsTo(old, old), 'a tab never closes for its own message');
});

test('two tabs opened in the same millisecond: exactly one of them gives way', () => {
  const a = { t: 5, id: 'a' }, b = { t: 5, id: 'b' };
  assert.notEqual(yieldsTo(a, b), yieldsTo(b, a));
});

test('the browser page announces itself and, when a newer tab appears, saves its run and closes', () => {
  const page = fs.readFileSync(new URL('../src/web/index.html', import.meta.url), 'utf8');
  assert.match(page, /new BroadcastChannel\('bugpatch'\)/);
  assert.match(page, /yieldsTo\(me, m\)/);
  assert.match(page, /await finish\(\)/, 'a run in progress is saved before the tab goes');
  assert.match(page, /window\.close\(\)/);
});
