import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isQuit, quitAction } from '../src/game/keys.mjs';

test('q, Q (shift or caps lock) and Esc all quit', () => {
  for (const k of ['q', 'Q', 'Escape']) assert.ok(isQuit(k), k);
  for (const k of ['w', 'Enter', ' ']) assert.ok(!isQuit(k), k);
});

test('quit means one step back on every screen: run → its result, result → choose, choose → leave the game', () => {
  assert.equal(quitAction('game'), 'end');
  assert.equal(quitAction('over'), 'choose');
  assert.equal(quitAction('select'), 'leave');
});
