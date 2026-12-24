import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paths } from '../src/paths.mjs';
import { runRemind, startRemind } from '../src/remind.mjs';
import { paneCommand } from '../src/pane.mjs';

const setup = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-rem-')); return paths({ HOME: d, USERPROFILE: d, BUGPATCH_HOME: path.join(d, 's'), CLAUDE_CONFIG_DIR: path.join(d, 'c'), CODEX_HOME: path.join(d, 'x') }); };

test('remind notifies once when the wall clock passes dawn', async () => {
  let t = 1000; const sent = [];
  const r = await runRemind(setup(), { now: () => t, sleep: async () => { t += 30e3; }, notifyFn: m => sent.push(m), nightAt: () => ({ agent: 'claude', until: 100e3 }) });
  assert.equal(r, 'notified'); assert.equal(sent.length, 1); assert.match(sent[0], /dawn/);
});
test('remind stops quietly when the limit clears early', async () => {
  let t = 0, calls = 0; const sent = [];
  const r = await runRemind(setup(), { now: () => t, sleep: async () => { t += 30e3; }, notifyFn: m => sent.push(m), nightAt: () => (++calls < 3 ? { agent: 'codex', until: 10e6 } : null) });
  assert.equal(r, 'cleared'); assert.equal(sent.length, 0);
});
test('remind follows a limit that gets extended', async () => {
  let t = 0, n = 0; const sent = [];
  await runRemind(setup(), { now: () => t, sleep: async () => { t += 30e3; }, notifyFn: m => sent.push(m), nightAt: () => ({ agent: 'claude', until: ++n < 2 ? 60e3 : 200e3 }) });
  assert.ok(t >= 200e3, String(t)); assert.equal(sent.length, 1);
});
test('a second reminder is refused while the first is alive', () => {
  const P = setup(); fs.mkdirSync(P.state, { recursive: true });
  fs.writeFileSync(path.join(P.state, 'remind.pid'), String(process.pid));
  const spawned = [];
  assert.equal(startRemind(P, { ssh: false, spawn: (...a) => { spawned.push(a); return { unref() { }, pid: 1 }; }, nightAt: () => ({ until: Date.now() + 60e3 }) }).status, 'already running');
  assert.equal(spawned.length, 0);
});
test('no limit means nothing to wait for', () => {
  assert.equal(startRemind(setup(), { ssh: false, spawn: () => { throw new Error('no'); }, nightAt: () => null }).status, 'no limit');
});
test('a reminder starts detached and records its pid', () => {
  const P = setup(), spawned = [];
  const r = startRemind(P, { ssh: false, spawn: (cmd, args, opts) => { spawned.push({ cmd, args, opts }); return { on() { }, unref() { }, pid: 424242 }; }, nightAt: () => ({ until: Date.now() + 60e3 }) });
  assert.equal(r.status, 'started'); assert.ok(spawned[0].args.includes('--run')); assert.equal(spawned[0].opts.detached, true);
  assert.equal(fs.readFileSync(path.join(P.state, 'remind.pid'), 'utf8'), '424242');
});
test('pane: tmux and zellij splits, otherwise null', () => {
  const t = paneCommand({ TMUX: 'x' }, ['/n', '/b']);
  assert.equal(t.cmd, 'tmux'); assert.ok(t.args.includes('split-window'));
  const z = paneCommand({ ZELLIJ: '0' }, ['/n', '/b']);
  assert.equal(z.cmd, 'zellij'); assert.deepEqual(z.args.slice(-2), ['/n', '/b']);
  assert.equal(paneCommand({}, ['/n']), null);
});
test('remind refuses over ssh (it would notify the remote machine)', () => {
  assert.equal(startRemind(setup(), { ssh: true, spawn: () => { throw new Error('no'); }, nightAt: () => ({ until: Date.now() + 60e3 }) }).status, 'ssh');
});
test('windows gets a native toast through PowerShell', async () => {
  const { notify } = await import('../src/term/notify.mjs');
  const calls = [];
  notify('dawn', { local: true, platform: 'win32', spawn: (c, a) => { calls.push([c, a]); return { on() { }, unref() { } }; } });
  assert.equal(calls[0][0], 'powershell'); assert.match(calls[0][1].join(' '), /ToastNotification/);
});
test('notification text never becomes part of a script (quotes cannot break out)', async () => {
  const { notify } = await import('../src/term/notify.mjs');
  const evil = `x' ; calc ; ‘ ’ " \\ $(whoami)`;
  for (const platform of ['win32', 'darwin']) {
    const calls = [];
    notify(evil, { local: true, platform, spawn: (c, a, o) => { calls.push([c, a, o]); return { on() { }, unref() { } }; } });
    const [, args, opts] = calls[0];
    const script = platform === 'win32' ? args.at(-1) : args.filter((_, i) => args[i - 1] === '-e').join('\n');
    assert.ok(!script.includes('calc') && !script.includes('whoami'), `${platform}: message leaked into the script`);
    if (platform === 'win32') assert.equal(opts.env.BUGPATCH_NOTIFY, evil);
    else assert.equal(args.at(-1), evil);
  }
});
test('a message that looks like an option is still just text (after --)', async () => {
  const { notify } = await import('../src/term/notify.mjs');
  for (const platform of ['darwin', 'linux']) {
    const calls = [];
    notify('-e do shell script "calc"', { local: true, platform, spawn: (c, a) => { calls.push(a); return { on() { }, unref() { } }; } });
    const args = calls[0];
    assert.equal(args.at(-1), '-e do shell script "calc"');
    assert.ok(args.indexOf('--') >= 0 && args.indexOf('--') < args.length - 1, `${platform}: no -- before the message`);
  }
});
