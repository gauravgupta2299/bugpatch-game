import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { paths } from '../src/paths.mjs';
import { loadSave, loadConfig } from '../src/store.mjs';
import { appendEvent } from '../src/sensors/manual.mjs';
import { startWeb } from '../src/web/server.mjs';

function setup() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-web-'));
  const P = paths({ HOME: d, USERPROFILE: d, BUGPATCH_HOME: path.join(d, 's'), CLAUDE_CONFIG_DIR: path.join(d, 'c'), CODEX_HOME: path.join(d, 'x') });
  return { P, d };
}
function req(port, p, { method = 'GET', host = `127.0.0.1:${port}`, body } = {}) {
  return new Promise((ok, bad) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host, 'content-type': 'application/json' } }, res => {
      let d = ''; res.on('data', c => { d += c; }); res.on('end', () => ok({ status: res.statusCode, type: res.headers['content-type'] || '', body: d }));
    });
    r.on('error', bad); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
const start = P => startWeb({ P, save: loadSave(P.save), cfg: loadConfig(P.config), port: 0, open: false, termProgram: null, ssh: false });

test('token and host are enforced', async () => {
  const { P } = setup(), w = await start(P);
  try {
    assert.match(w.token, /^[0-9a-f]{24}$/);
    assert.equal((await req(w.port, '/state')).status, 401);
    assert.equal((await req(w.port, `/state?t=${w.token}`, { host: 'evil.com' })).status, 403);
    const ok = await req(w.port, `/state?t=${w.token}`);
    assert.equal(ok.status, 200); assert.equal(JSON.parse(ok.body).bedName, 'practice bed');
  } finally { await w.close(); }
});
test('serves the page and only real game modules', async () => {
  const { P } = setup(), w = await start(P);
  try {
    const page = await req(w.port, '/');
    assert.equal(page.status, 200); assert.match(page.body, /<canvas/);
    const m = await req(w.port, '/game/runner.mjs');
    assert.equal(m.status, 200); assert.match(m.type, /text\/javascript/);
    assert.equal((await req(w.port, '/game/../store.mjs')).status, 404);
    assert.equal((await req(w.port, '/game/%2e%2e%2fstore.mjs')).status, 404);
    assert.equal((await req(w.port, '/game/nope.mjs')).status, 404);
  } finally { await w.close(); }
});
test('SSE sends status at once and agent events as they happen', async () => {
  const { P } = setup(), w = await start(P);
  try {
    const got = await new Promise((ok, bad) => {
      const seen = [];
      const r = http.get({ host: '127.0.0.1', port: w.port, path: `/events?t=${w.token}` }, res => {
        res.setEncoding('utf8');
        res.on('data', chunk => {
          for (const m of chunk.split('\n\n')) if (m.startsWith('data: ')) seen.push(JSON.parse(m.slice(6)).type);
          if (seen.length === 1) appendEvent(P.events, { t: Date.now(), agent: 'claude', project: 'p', kind: 'commit' });
          if (seen.includes('event')) { r.destroy(); ok(seen); }
        });
      });
      r.on('error', () => { }); setTimeout(() => bad(new Error('timeout: ' + seen)), 5000);
    });
    assert.equal(got[0], 'status'); assert.ok(got.includes('event'));
  } finally { await w.close(); }
});
test('results pay nectar, track bests and persist', async () => {
  const { P } = setup(), w = await start(P);
  try {
    let r = JSON.parse((await req(w.port, `/result?t=${w.token}`, { method: 'POST', body: { char: 'hum', score: 5000, caught: 9 } })).body);
    assert.deepEqual([r.nectar, r.newBest], [200, true]);
    assert.equal(loadSave(P.save).bests.hum, 5000);
    r = JSON.parse((await req(w.port, `/result?t=${w.token}`, { method: 'POST', body: { char: 'hum', score: 100 } })).body);
    assert.equal(r.newBest, false);
    assert.equal((await req(w.port, `/result?t=${w.token}`, { method: 'POST', body: { char: 'zzz', score: 100 } })).status, 400);
  } finally { await w.close(); }
});
test('the mute switch is saved to config', async () => {
  const { P } = setup(), w = await start(P);
  try {
    await req(w.port, `/config?t=${w.token}`, { method: 'POST', body: { key: 'sound', on: false } });
    assert.equal(loadConfig(P.config).sound, false);
    await req(w.port, `/config?t=${w.token}`, { method: 'POST', body: { key: 'colorblind', on: true } });
    assert.equal(loadConfig(P.config).colorblind, true);
    assert.equal((await req(w.port, `/config?t=${w.token}`, { method: 'POST', body: { key: 'ui', on: true } })).status, 400);
  } finally { await w.close(); }
});
test('music: off at first, and the page switch is saved', async () => {
  const { P } = setup(), w = await start(P);
  try {
    assert.equal((await jreq(w.port, `/state?t=${w.token}`)).music, false);
    await req(w.port, `/config?t=${w.token}`, { method: 'POST', body: { key: 'music', on: true } });
    assert.equal(loadConfig(P.config).music, true);
    assert.equal((await jreq(w.port, `/state?t=${w.token}`)).music, true);
  } finally { await w.close(); }
});
test('close() frees the port', async () => {
  const { P } = setup(), w = await start(P), port = w.port;
  await w.close();
  await new Promise((ok, bad) => { const s = net.createServer().once('error', bad).listen(port, '127.0.0.1', () => s.close(ok)); });
});
test('a browser that does not own the save takes over when the lock frees up', async () => {
  const { P } = setup();
  fs.mkdirSync(P.state, { recursive: true }); fs.writeFileSync(P.lock, String(process.ppid));
  const w = await startWeb({ P, save: loadSave(P.save), cfg: loadConfig(P.config), port: 0, open: false, ssh: false, writer: false, lockFile: P.lock, retryMs: 40 });
  try {
    await new Promise(r => setTimeout(r, 120)); assert.equal(w.writer(), false);
    fs.unlinkSync(P.lock); await new Promise(r => setTimeout(r, 150));
    assert.equal(w.writer(), true);
    await req(w.port, `/result?t=${w.token}`, { method: 'POST', body: { char: 'dart', score: 250 } });
    assert.equal(loadSave(P.save).bests.dart, 250);
  } finally { await w.close(); }
});
test('the browser page: q / Q / Esc is handled first, on every screen, paused or not (src/game/keys.mjs)', () => {
  const page = fs.readFileSync(new URL('../src/web/index.html', import.meta.url), 'utf8');
  const quit = page.indexOf('if (isQuit(e.key)');
  assert.ok(quit > 0, 'the page uses isQuit');
  assert.ok(quit < page.indexOf("if (mode === 'select')") && quit < page.indexOf('if (game.paused)'), 'before any screen-specific key');
  assert.doesNotMatch(page, /e\.key === 'q'/, 'no second, lowercase-only check left');
});
const jreq = async (...a) => JSON.parse((await req(...a)).body);
test('web: results carry run stats (daily best, trophies); colours can be bought', async () => {
  const { P } = setup(); const w = await start(P);
  try {
    const r = await jreq(w.port, `/result?t=${w.token}`, { method: 'POST', body: { char: 'dart', score: 2000, caught: 3, stats: { m: 1200, smashed: 2, nearMiss: 1, maxCombo: 4, biome: 1, daily: '2026-12-23' } } });
    assert.equal(r.daily.best, 2000); assert.ok(r.unlocked.some(a => a.id === 'km1'));
    const bad = await jreq(w.port, `/result?t=${w.token}`, { method: 'POST', body: { char: 'dart', score: 1, stats: { m: 'x', daily: '<script>' } } });
    assert.equal(bad.daily, null);
    const c = await jreq(w.port, `/colour?t=${w.token}`, { method: 'POST', body: { char: 'dart', action: 'buy' } });
    assert.match(c.msg, /unlocked meadow/);
    const st = await jreq(w.port, `/state?t=${w.token}`);
    assert.equal(st.colours.dart, 1); assert.ok(st.trophies.got >= 2); assert.equal(st.daily.best, 2000);
  } finally { await w.close(); }
});
test('token check: wrong, short, long and missing tokens are all refused', async () => {
  const { P } = setup(); const w = await start(P);
  try {
    for (const t of ['', 'x', w.token.slice(1), w.token + 'a', w.token.replace(/.$/, c => c === '0' ? '1' : '0')]) assert.equal((await req(w.port, `/state?t=${t}`)).status, 401, t);
    assert.equal((await req(w.port, '/state')).status, 401);
    assert.equal((await req(w.port, `/state?t=${w.token}`)).status, 200);
  } finally { await w.close(); }
});

// ── the background server behind the statusline's "play" link ──
const openEvents = (port, token) => new Promise(ok => {
  const r = http.request({ host: '127.0.0.1', port, path: `/events?t=${token}`, headers: { host: `127.0.0.1:${port}` } }, res => { res.once('data', () => ok(r)); });
  r.end();
});
const wait = ms => new Promise(r => setTimeout(r, ms));

test('background server: saves the garden only while a page is open, then hands the save back', async () => {
  const { P } = setup();
  const w = await startWeb({ P, save: loadSave(P.save), cfg: loadConfig(P.config), port: 0, open: false, ssh: false, writer: false, lockFile: P.lock, retryMs: 30, lazyLock: true, releaseMs: 60 });
  try {
    await wait(120);
    assert.equal(w.writer(), false, 'no page yet: a terminal window can save');
    assert.equal(fs.existsSync(P.lock), false);
    const page = await openEvents(w.port, w.token);
    await wait(120);
    assert.equal(w.writer(), true, 'a page is open: its results are saved');
    page.destroy();
    await wait(250);
    assert.equal(w.writer(), false, 'page closed: the save is handed back');
    assert.equal(fs.existsSync(P.lock), false);
  } finally { await w.close(); }
});

test('background server: stops by itself after sitting idle', async () => {
  const { P } = setup();
  let idle = 0;
  const w = await startWeb({ P, save: loadSave(P.save), cfg: loadConfig(P.config), port: 0, open: false, ssh: false, writer: false, lockFile: P.lock, retryMs: 30, lazyLock: true, idleMs: 80, onIdle: () => { idle++; } });
  try { await wait(250); assert.ok(idle >= 1); } finally { await w.close(); }
});

// ── the living garden in the browser ──
const { writeSave, freshSave } = await import('../src/store.mjs');
const withBeds = (P, edit) => { // a save with two beds, prepared before the server starts
  const s = freshSave();
  s.beds.proj = { plants: [{ g: 3, v: 0 }], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: 'claude', lastT: Date.now(), lastKind: '', lastDay: '', pests: 0, slots: 5 };
  s.beds.buggy = { plants: [{ g: 2, v: 1 }, { g: 2, v: 2 }], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: 'claude', lastT: Date.now() - 1e3, lastKind: '', lastDay: '', pests: 3, slots: 5 };
  s.nectar = 500;
  edit?.(s);
  writeSave(P.save, s);
};

test('web: /state carries the heatmap, streak, season, the beds a run can fly over, and shop offers', async () => {
  const { P } = setup(); withBeds(P);
  const w = await start(P);
  try {
    const st = await jreq(w.port, `/state?t=${w.token}`);
    assert.equal(st.heatmap.days.length, 112);
    assert.deepEqual(Object.keys(st.streak).sort(), ['dew', 'mult', 'n']);
    assert.match(st.season, /^(spring|summer|autumn|winter)$/);
    assert.deepEqual(st.runBeds.map(b => [b.name, b.pests]), [['buggy', 3], ['proj', 0]]);
    assert.equal(st.runBeds[0].plants.length, 2);
    assert.deepEqual(st.bedNames, ['proj', 'buggy']);
    assert.equal(st.offers, undefined, 'offers come from /shop, for the bed chosen there');
    assert.equal(st.beds.find(b => b.name === 'buggy').pests, 3);
  } finally { await w.close(); }
});

test('web: the shop buys for the bed you name, and says why when it cannot', async () => {
  const { P } = setup(); withBeds(P);
  const w = await start(P);
  try {
    const r = await jreq(w.port, `/shop?t=${w.token}`, { method: 'POST', body: { id: 'dew', bed: 'proj' } });
    assert.match(r.msg, /bought/); assert.equal(r.nectar, 460);
    assert.equal(loadSave(P.save).dew, 1);
    const slot = await jreq(w.port, `/shop?t=${w.token}`, { method: 'POST', body: { id: 'slot', bed: 'buggy' } });
    assert.match(slot.msg, /bought/); assert.equal(loadSave(P.save).beds.buggy.slots, 6);
    const preview = await jreq(w.port, `/shop?t=${w.token}`, { method: 'POST', body: { bed: 'proj' } });
    assert.equal(preview.msg, ''); assert.equal(preview.offers.length, 4);
    const bad = await jreq(w.port, `/shop?t=${w.token}`, { method: 'POST', body: { id: 'revive', bed: 'proj' } });
    assert.match(bad.msg, /healthy/);
    assert.equal((await req(w.port, `/shop`, { method: 'POST', body: { id: 'dew', bed: 'proj' } })).status, 401);
  } finally { await w.close(); }
});

test('web: a result names its bed and the aphids caught; that bed loses those pests', async () => {
  const { P } = setup(); withBeds(P);
  const w = await start(P);
  try {
    await jreq(w.port, `/result?t=${w.token}`, { method: 'POST', body: { char: 'dart', score: 100, stats: { bed: 'buggy', aphids: 2 } } });
    assert.equal(loadSave(P.save).beds.buggy.pests, 1);
    await jreq(w.port, `/result?t=${w.token}`, { method: 'POST', body: { char: 'dart', score: 100, stats: { bed: { x: 1 }, aphids: 'lots' } } });
    assert.equal(loadSave(P.save).beds.buggy.pests, 1, 'junk names and counts change nothing');
  } finally { await w.close(); }
});

test('web: the shop can name every bed, not only the 8 the panel lists', async () => {
  const { P } = setup();
  withBeds(P, s => { for (let i = 0; i < 12; i++) s.beds[`b${i}`] = { ...s.beds.proj, lastT: i }; });
  const w = await start(P);
  try {
    const st = await jreq(w.port, `/state?t=${w.token}`);
    assert.equal(st.beds.length, 8);
    assert.equal(st.bedNames.length, 14);
  } finally { await w.close(); }
});

test('web: the agents panel gets every agent of each bed', async () => {
  const { P } = setup();
  withBeds(P, s => { s.beds.proj.agents = { claude: 2, codex: 1 }; });
  const w = await start(P);
  try { assert.deepEqual((await jreq(w.port, `/state?t=${w.token}`)).beds.find(b => b.name === 'proj').agents, ['claude', 'codex']); }
  finally { await w.close(); }
});

test('web: "bring the terminal back" brings the one the finishing agent runs in; anything else, the one bugpatch started from', async () => {
  const { P } = setup(), calls = [];
  const w = await startWeb({ P, save: loadSave(P.save), cfg: loadConfig(P.config), port: 0, open: false, termProgram: 'iTerm.app', ssh: false, platform: 'darwin', activate: app => calls.push(app) });
  try {
    for (const term of ['ghostty', 'Apple_Terminal', 'not-a-terminal"; do shell script "x', undefined, '__proto__']) await req(w.port, `/focus?t=${w.token}`, { method: 'POST', body: { term } });
    assert.deepEqual(calls, ['Ghostty', 'Terminal', 'iTerm', 'iTerm', 'iTerm'].map(a => `application "${a}"`));
  } finally { await w.close(); }
  const none = [], v = await startWeb({ P, save: loadSave(P.save), cfg: loadConfig(P.config), port: 0, open: false, termProgram: null, ssh: false, platform: 'darwin', activate: app => none.push(app) });
  try { // started from an unknown terminal (the statusline link): the agent's own still comes back
    await req(v.port, `/focus?t=${v.token}`, { method: 'POST', body: { term: "WezTerm" } });
    assert.deepEqual(none, ['application "WezTerm"']);
    assert.equal((await jreq(v.port, `/state?t=${v.token}`)).canFocus, true);
  } finally { await v.close(); }
});

test('web: agent events tell the page which terminal the agent runs in (known terminals only)', async () => {
  const { P } = setup(), w = await start(P);
  try {
    const got = await new Promise((ok, bad) => {
      const r = http.get({ host: '127.0.0.1', port: w.port, path: `/events?t=${w.token}` }, res => {
        res.setEncoding('utf8'); let sent = false; const evs = [];
        res.on('data', chunk => {
          if (!sent) { sent = true; for (const term of ['ghostty', 'evil']) appendEvent(P.events, { t: Date.now(), agent: 'codex', project: 'p', kind: 'turn_end', term }); }
          for (const m of chunk.split('\n\n')) if (m.startsWith('data: ')) { const d = JSON.parse(m.slice(6)); if (d.type === 'event') evs.push(d.e); }
          if (evs.length === 2) { r.destroy(); ok(evs); }
        });
      });
      r.on('error', () => { }); setTimeout(() => bad(new Error('timeout')), 5000);
    });
    assert.deepEqual(got.map(e => e.term), ['ghostty', undefined]);
  } finally { await w.close(); }
});

test('the browser page: beds use the shared label (status · agents) and names that overflow tick, or end in … with reduce motion', () => {
  const page = fs.readFileSync(new URL('../src/web/index.html', import.meta.url), 'utf8');
  assert.match(page, /agentList\(/, 'the same "a & b" list as the terminal');
  assert.match(page, /@keyframes tick/);
  assert.match(page, /prefers-reduced-motion: reduce/);
  assert.match(page, /text-overflow: *ellipsis/);
  });

test('web: the finishing agent\'s app (macOS bundle id) comes first, then its terminal name, then the start terminal', async () => {
  const { P } = setup(), calls = [];
  const w = await startWeb({ P, save: loadSave(P.save), cfg: loadConfig(P.config), port: 0, open: false, termProgram: 'iTerm.app', ssh: false, platform: 'darwin', activate: s => calls.push(s) });
  try {
    for (const b of [{ app: 'com.todesktop.cursor', term: 'vscode' }, { app: 'com.x" to quit', term: 'ghostty' }, { app: 'a'.repeat(300) }, { app: 42 }])
      await req(w.port, `/focus?t=${w.token}`, { method: 'POST', body: b });
    assert.deepEqual(calls, ['application id "com.todesktop.cursor"', 'application "Ghostty"', 'application "iTerm"', 'application "iTerm"']);
  } finally { await w.close(); }
});
test('the browser page: a reconnect redraws the panel; every "back" button brings the finishing agent\'s terminal; the ticker re-measures on resize', () => {
  const page = fs.readFileSync(new URL('../src/web/index.html', import.meta.url), 'utf8');
  assert.match(page, /es\.onerror = \(\) => \{ bedsHtml = '';/);
  assert.doesNotMatch(page, /api\('\/focus', \{\}\)/, 'no button without the agent\'s terminal');
  assert.match(page, /ResizeObserver/);
  assert.match(page, /finishes\(/, 'one finish, even when the log and the hook both report it');
});

test('the browser page script declares each name once (a clash stops the whole page)', async () => {
  const page = fs.readFileSync(new URL('../src/web/index.html', import.meta.url), 'utf8');
  const js = page.slice(page.indexOf('<script type="module">') + 22, page.lastIndexOf('</script>'));
  const top = [...js.matchAll(/^(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*))/gm)].map(m => m[1] || m[2]);
  const imported = [...js.matchAll(/^import \{([^}]*)\}/gm)].flatMap(m => m[1].split(',').map(s => s.trim().split(/\s+as\s+/).pop()));
  const all = [...top, ...imported], dup = all.filter((n, i) => all.indexOf(n) !== i);
  assert.deepEqual(dup, []);
});
