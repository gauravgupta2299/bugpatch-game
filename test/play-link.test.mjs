import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paths } from '../src/paths.mjs';
import { playLink, hyperlink } from '../src/play-link.mjs';

const setup = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-link-')); const P = paths({ HOME: d, BUGPATCH_HOME: d }); fs.mkdirSync(P.state, { recursive: true }); return P; };
const running = (P, pid = process.pid) => fs.writeFileSync(P.web, JSON.stringify({ pid, port: 7777, token: 'a'.repeat(24) }));

test('hyperlink is an OSC 8 link (Cmd/Ctrl+click in Claude Code)', () => {
  assert.equal(hyperlink('http://x/', 'play'), '\x1b]8;;http://x/\x07play\x1b]8;;\x07');
});

test('with the server running, the link points at it and nothing is started', () => {
  const P = setup(); running(P); let spawned = 0;
  const l = playLink(P, { spawn: () => { spawned++; }, waitMs: 0 });
  assert.equal(spawned, 0);
  assert.ok(l.includes(`http://127.0.0.1:7777/?t=${'a'.repeat(24)}`));
  assert.ok(l.includes('▶ Play'));
});

test('without a server (or with a dead one) it starts one, once, and links to it when it is up', () => {
  const P = setup(); running(P, 2 ** 22 + 12345); let spawned = 0;
  const l = playLink(P, { spawn: () => { spawned++; running(P); }, waitMs: 200 });
  assert.equal(spawned, 1);
  assert.ok(l && l.includes('127.0.0.1:7777'));
});

test('a server that is slow to start gives no link yet (the next refresh will)', () => {
  const P = setup();
  assert.equal(playLink(P, { spawn: () => { }, waitMs: 30 }), null);
});

test('in a terminal without clickable links, it says how to play instead', () => {
  const P = setup(); running(P);
  assert.equal(playLink(P, { spawn: () => { }, env: { TERM_PROGRAM: 'Apple_Terminal' } }, '▶ Play'), '▶ Play: run bugpatch web');
});

test('two refreshes at once start one server: the second sees the start under way and waits for nothing', () => {
  const P = setup(); let spawned = 0;
  assert.equal(playLink(P, { spawn: () => { spawned++; }, waitMs: 50 }), null);
  const t1 = Date.now();
  assert.equal(playLink(P, { spawn: () => { spawned++; }, waitMs: 5000 }), null);
  assert.equal(spawned, 1);
  assert.ok(Date.now() - t1 < 2500, 'the second refresh did not wait for a server');
});
