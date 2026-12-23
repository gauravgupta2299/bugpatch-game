import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectCaps } from '../src/term/caps.mjs';
import { createRenderer } from '../src/term/render.mjs';
import { parseKeys } from '../src/term/input.mjs';
import { notify } from '../src/term/notify.mjs';
import { Canvas } from '../src/game/canvas.mjs';

test('colour tier detection', () => {
  assert.equal(detectCaps({ COLORTERM: 'truecolor' }, {}).tier, 'truecolor');
  assert.equal(detectCaps({ TERM: 'xterm-256color' }, {}).tier, '256');
  assert.equal(detectCaps({ TERM: 'xterm' }, {}).tier, '16');
  assert.equal(detectCaps({ COLORTERM: 'truecolor' }, { color: '16' }).tier, '16');
  const n = detectCaps({ NO_COLOR: '', LANG: 'en_US.UTF-8' }, {});
  assert.equal(n.tier, 'none'); assert.equal(n.unicode, false);
});
test('unicode needs a UTF-8 locale or a known terminal, and --ascii turns it off', () => {
  assert.equal(detectCaps({ LANG: 'en_US.UTF-8', COLORTERM: 'truecolor' }, {}).unicode, true);
  assert.equal(detectCaps({ LANG: 'C', TERM: 'xterm' }, {}).unicode, false);
  assert.equal(detectCaps({ LANG: 'en_US.UTF-8' }, { ascii: true }).unicode, false);
});
test('multiplexer and ssh detection', () => {
  assert.equal(detectCaps({ TMUX: '1' }, {}).mux, 'tmux');
  assert.equal(detectCaps({ ZELLIJ: '0' }, {}).mux, 'zellij');
  assert.equal(detectCaps({ STY: 'x' }, {}).mux, 'screen');
  assert.equal(detectCaps({}, {}).mux, null);
  assert.equal(detectCaps({ SSH_CONNECTION: 'x' }, {}).ssh, true);
  assert.equal(detectCaps({}, {}).ssh, false);
});
test('renderer only redraws what changed', () => {
  const r = createRenderer({ tier: 'truecolor', unicode: true });
  const cv = new Canvas(10, 6); cv.rect(0, 0, 10, 6, 0x112233);
  assert.ok(r.frame(cv, true).length > 0);
  assert.equal(r.frame(cv), '');
  cv.px(4, 2, 0xffffff);
  const out = r.frame(cv);
  assert.equal((out.match(/\x1b\[\d+;\d+H/g) || []).length, 1);
});
test('renderer never writes the bottom-right cell and works without colour', () => {
  const r = createRenderer({ tier: 'none', unicode: false });
  const cv = new Canvas(4, 4); cv.rect(0, 0, 4, 4, 0xffffff, '#');
  const out = r.frame(cv, true);
  assert.ok(!out.includes('\x1b[2;4H')); assert.ok(!/\x1b\[0;3/.test(out));
});
test('keys: arrows in both forms, plain chars, lone escape', () => {
  assert.deepEqual(parseKeys('\x1b[Aab\x1bOC'), ['\x1b[A', 'a', 'b', '\x1b[C']);
  assert.deepEqual(parseKeys('\x1b'), ['\x1b']);
  assert.deepEqual(parseKeys('\t '), ['\t', ' ']);
});
test('notify: OSC 9, tmux passthrough, bell', () => {
  assert.equal(notify('hi', {}), '\x1b]9;hi\x07');
  assert.ok(notify('hi', { tmux: true }).startsWith('\x1bPtmux;'));
  assert.ok(notify('hi', { bell: true }).endsWith('\x07\x07'));
});
test('notify strips control characters from the message', () => {
  assert.equal(notify('a\x1b]b\x07c', {}), '\x1b]9;a]bc\x07');
});
test('local notify fires a native notifier without waiting', () => {
  const calls = [];
  const fake = (cmd, args) => { calls.push([cmd, args]); return { unref() { }, on() { } }; };
  notify('done', { local: true, platform: 'darwin', spawn: fake });
  notify('done', { local: true, platform: 'linux', spawn: fake });
  assert.equal(calls[0][0], 'osascript'); assert.equal(calls[1][0], 'notify-send');
});
