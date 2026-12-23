import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPad } from '../src/game/pad.mjs';

const pad = ({ axes = [0, 0], down = [] } = {}) => ({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })) });

test('gamepad: stick and d-pad steer, with a dead zone', () => {
  assert.deepEqual(readPad(pad({ axes: [0.2, -0.1] }), null).dir, { x: 0, y: 0 });
  assert.deepEqual(readPad(pad({ axes: [-0.9, 0.6] }), null).dir, { x: -1, y: 1 });
  assert.deepEqual(readPad(pad({ down: [12, 15] }), null).dir, { x: 1, y: -1 });
});
test('gamepad: buttons fire once per press (A ability, B back, Start pause, X daily, Y colour)', () => {
  let st = readPad(pad({ down: [0, 9] }), null);
  assert.deepEqual([...st.pressed].sort(), ['a', 'start']);
  st = readPad(pad({ down: [0, 9] }), st); assert.deepEqual([...st.pressed], []);
  st = readPad(pad({ down: [1, 2, 3] }), st); assert.deepEqual([...st.pressed].sort(), ['b', 'x', 'y']);
});
test('gamepad: menu left/right is edge-triggered too', () => {
  let st = readPad(pad({ axes: [1, 0] }), null); assert.ok(st.pressed.has('right'));
  st = readPad(pad({ axes: [1, 0] }), st); assert.ok(!st.pressed.has('right'));
  st = readPad(pad({ axes: [0, 0] }), st); st = readPad(pad({ down: [14] }), st); assert.ok(st.pressed.has('left'));
  assert.equal(readPad(null, st).dir.x, 0);
});
