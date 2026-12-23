import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isNewer, upgradeCommand, updateMessage, checkForUpdate, DAY_MS } from '../src/update.mjs';
import { paths } from '../src/paths.mjs';
import { Canvas } from '../src/game/canvas.mjs';
import { drawGarden } from '../src/game/screens.mjs';

const P = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-upd-')); return paths({ HOME: d, USERPROFILE: d, BUGPATCH_HOME: d }); };
const T = Date.UTC(2027, 0, 10, 12);
const registry = (version, calls = []) => async (url, opts) => {
  calls.push({ url, opts });
  return { ok: true, json: async () => ({ name: 'bugpatch', version }) };
};
const on = { cfg: { updateCheck: true }, env: {} };

test('versions compare by number, not as text', () => {
  assert.ok(isNewer('0.1.10', '0.1.9'));
  assert.ok(isNewer('1.0.0', '0.9.9'));
  assert.ok(!isNewer('0.1.1', '0.1.1'));
  assert.ok(!isNewer('0.1.0', '0.1.1'));
  assert.ok(!isNewer('garbage', '0.1.0'));
});

test('the upgrade command matches how bugpatch was installed', () => {
  assert.equal(upgradeCommand('/opt/homebrew/lib/node_modules/bugpatch/bin/bugpatch.mjs'), 'npm i -g bugpatch@latest');
  assert.equal(upgradeCommand('/opt/homebrew/Cellar/bugpatch/0.1.1/libexec/lib/node_modules/bugpatch/bin/bugpatch.mjs'), 'brew upgrade bugpatch');
  assert.equal(upgradeCommand('/usr/lib/bugpatch/bin/bugpatch.mjs'), 'sudo apt upgrade bugpatch');
  assert.equal(upgradeCommand('/home/u/.npm/_npx/abc/node_modules/bugpatch/bin/bugpatch.mjs'), 'npx bugpatch@latest');
  assert.equal(upgradeCommand('C:\\Users\\u\\AppData\\Roaming\\npm\\node_modules\\bugpatch\\bin\\bugpatch.mjs'), 'npm i -g bugpatch@latest');
});

test('a check asks npm for the latest version and remembers it; the notice then names it', async () => {
  const p = P(), calls = [];
  assert.equal(updateMessage(p, '0.1.1', { ...on, bin: '/x/bugpatch.mjs' }), null); // nothing known yet
  await checkForUpdate(p, { ...on, now: T, fetch: registry('0.2.0', calls) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://registry.npmjs.org/bugpatch/latest');
  assert.ok(calls[0].opts.signal, 'the request has a timeout');
  assert.equal(updateMessage(p, '0.1.1', { ...on, bin: '/x/bugpatch.mjs' }), 'bugpatch 0.2.0 is out: npm i -g bugpatch@latest');
  assert.equal(updateMessage(p, '0.2.0', { ...on, bin: '/x/bugpatch.mjs' }), null); // already up to date
});

test('npm is asked at most once a day', async () => {
  const p = P(), calls = [];
  await checkForUpdate(p, { ...on, now: T, fetch: registry('0.2.0', calls) });
  await checkForUpdate(p, { ...on, now: T + DAY_MS - 1, fetch: registry('0.2.0', calls) });
  assert.equal(calls.length, 1);
  await checkForUpdate(p, { ...on, now: T + DAY_MS, fetch: registry('0.3.0', calls) });
  assert.equal(calls.length, 2);
  assert.match(updateMessage(p, '0.1.1', on), /^bugpatch 0\.3\.0 is out/);
});

test('offline or a bad answer: no error, no notice, and no retry until tomorrow', async () => {
  const p = P();
  let n = 0;
  const failing = async () => { n++; throw new Error('getaddrinfo ENOTFOUND'); };
  await checkForUpdate(p, { ...on, now: T, fetch: failing });
  await checkForUpdate(p, { ...on, now: T + 1000, fetch: failing });
  assert.equal(n, 1);
  assert.equal(updateMessage(p, '0.1.1', on), null);
  const q = P();
  await checkForUpdate(q, { ...on, now: T, fetch: async () => ({ ok: true, json: async () => ({ version: '<script>' }) }) });
  assert.equal(updateMessage(q, '0.1.1', on), null);
});

test('turned off by config, NO_UPDATE_NOTIFIER or CI: npm is never asked and nothing shows', async () => {
  for (const opts of [{ cfg: { updateCheck: false }, env: {} }, { cfg: { updateCheck: true }, env: { NO_UPDATE_NOTIFIER: '1' } }, { cfg: { updateCheck: true }, env: { CI: 'true' } }]) {
    const p = P(), calls = [];
    await checkForUpdate(p, { ...opts, now: T, fetch: registry('9.0.0', calls) });
    assert.equal(calls.length, 0);
    fs.writeFileSync(p.update, JSON.stringify({ checked: T, latest: '9.0.0' }));
    assert.equal(updateMessage(p, '0.1.1', opts), null);
  }
});

test('the garden shows the notice when nothing more urgent is on screen', () => {
  const view = { beds: [], totals: { seeds: 0, water: 0, sun: 0, compost: 0 }, nectar: 0, night: null, usage: null, lookedIn: '', ascii: false, update: 'bugpatch 0.2.0 is out: npm i -g bugpatch@latest' };
  const text = cv => { const r = Array.from({ length: cv.h / 2 }, () => Array(cv.w).fill(' ')); for (const [i, [ch]] of cv.ov) r[Math.floor(i / cv.w)][i % cv.w] = ch; return r.map(x => x.join('')).join('\n'); };
  const a = new Canvas(100, 60); drawGarden(a, view, T, 0, null);
  assert.match(text(a), /bugpatch 0\.2\.0 is out: npm i -g bugpatch@latest/);
  const b = new Canvas(100, 60); drawGarden(b, view, T, 0, 'harvested 3 fruit');
  assert.doesNotMatch(text(b), /is out/);
});

test('bugpatch upgrade runs the upgrade command for this install', async () => {
  const { upgrade } = await import('../src/update.mjs');
  const ran = [], out = [];
  const code = upgrade({ bin: '/opt/homebrew/Cellar/bugpatch/0.1.1/libexec/lib/node_modules/bugpatch/bin/bugpatch.mjs', run: cmd => { ran.push(cmd); return 0; }, log: s => out.push(s) });
  assert.equal(code, 0);
  assert.deepEqual(ran, ['brew upgrade bugpatch']);
  assert.match(out.join('\n'), /brew upgrade bugpatch/);
  const npx = [];
  assert.equal(upgrade({ bin: '/h/.npm/_npx/a/node_modules/bugpatch/bin/bugpatch.mjs', run: cmd => { npx.push(cmd); return 0; }, log: () => { } }), 0);
  assert.deepEqual(npx, [], 'npx has nothing to upgrade: it says to run npx bugpatch@latest instead');
  assert.equal(upgrade({ bin: '/x/bugpatch.mjs', run: () => 1, log: () => { } }), 1, 'a failed upgrade exits non-zero');
});

test('the garden asks you to harvest ripe fruit, ahead of the update notice', async () => {
  const { gardenView } = await import('../src/glue.mjs');
  const { freshSave } = await import('../src/store.mjs');
  const s = freshSave(); s.beds.p = { plants: [{ g: 4, v: 0 }, { g: 4, v: 1 }, { g: 1, v: 2 }], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: 'claude', lastT: 0, lastKind: '' };
  const v = gardenView(s, T, { update: 'bugpatch 9.0.0 is out: npm i -g bugpatch@latest' });
  const text = cv => { const r = Array.from({ length: cv.h / 2 }, () => Array(cv.w).fill(' ')); for (const [i, [ch]] of cv.ov) r[Math.floor(i / cv.w)][i % cv.w] = ch; return r.map(x => x.join('')).join('\n'); };
  const cv = new Canvas(100, 60); drawGarden(cv, v, T, 0, null);
  assert.match(text(cv), /2 ripe fruit: press h to harvest \(\+10 nectar\)/);
  assert.doesNotMatch(text(cv), /is out/);
});
