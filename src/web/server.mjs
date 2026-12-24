// `bugpatch web`: a local-only server (127.0.0.1 + one-time token) for the browser version.
// Serves the page and the shared game modules, streams agent events (SSE), saves results.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeSave, writeConfig, acquireLock, releaseLock, loadSave, waitLock, BOOL_KEYS, isSouth } from '../store.mjs';
import { scanAll } from '../sensors/scan.mjs';
import { applyEvents, tick, bedsByRecency } from '../world.mjs';
import { CHARS } from '../game/art.mjs';
import { clamp } from '../game/canvas.mjs';
import { payout, gardenView, targetBedName, targetPlants, runBeds } from '../glue.mjs';
import { shopOffers, buy, isWilting, localDay, MAX_SLOTS } from '../living.mjs';
import { buyColour, nextColour, colourOf, coloursOf, nextCost, trophies } from '../game/progress.mjs';
import { detectCaps } from '../term/caps.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(HERE, '..', 'game');
const PAGE = path.join(HERE, 'index.html');
export const TERM_APPS = { 'iTerm.app': 'iTerm', Apple_Terminal: 'Terminal', ghostty: 'Ghostty', vscode: 'Visual Studio Code', WezTerm: 'WezTerm', WarpTerminal: 'Warp' };
const CHAR_IDS = new Set(CHARS.map(c => c.id));
const BUNDLE_MAX = 128;
const bundleOk = id => typeof id === 'string' && id.length <= BUNDLE_MAX && /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(id);
const DEFAULT_PORT = 7777, SCAN_MS = 1500, SAVE_MS = 15000;
const int = (v, max) => clamp(Math.floor(Number(v) || 0), 0, max); // untrusted number → 0..max

// lazyLock (the background server): save the garden only while a page is open, and hand the save back
// `releaseMs` after the last page closes, so a terminal window opened meanwhile can save its results.
// idleMs/onIdle: called once nothing has connected for that long.
export function startWeb({ P, save, cfg, port = DEFAULT_PORT, open = true, termProgram = null, ssh = false, writer = true, platform = process.platform, lockFile = null, retryMs = 5000, lazyLock = false, releaseMs = 10e3, idleMs = 0, onIdle = null, activate = spec => execFile('osascript', ['-e', `tell ${spec} to activate`], () => { }) }) {
  const token = crypto.randomBytes(12).toString('hex'), tokenBuf = Buffer.from(token);
  const tokenOk = t => { const b = Buffer.from(String(t || '')); return b.length === tokenBuf.length && crypto.timingSafeEqual(b, tokenBuf); };
  // Bringing a terminal back to the front: macOS, on this machine. The one bugpatch started from, unless the
  // finishing agent said which it runs in.
  const canFocus = !ssh && platform === 'darwin';
  const appOf = term => (typeof term === 'string' && Object.hasOwn(TERM_APPS, term) ? TERM_APPS[term] : null);
  const termApp = canFocus ? appOf(termProgram) : null;
  // the app as AppleScript names it: by bundle id (exact; letters, digits, dots and dashes only), or by name
  const specOf = ({ app, term } = {}) => (bundleOk(app) ? `application id "${app}"` : appOf(term) ? `application "${appOf(term)}"` : termApp ? `application "${termApp}"` : null);
  const clients = new Set(), mem = new Map();
  let lastActive = Date.now();
  const takeSave = () => { if (!writer && lockFile && acquireLock(lockFile)) { writer = true; Object.assign(save, loadSave(P.save)); } };
  const persist = () => { if (writer) try { writeSave(P.save, save); } catch { } };
  const tickNow = () => tick(save, Date.now(), null, { south: isSouth(cfg) });
  applyEvents(save, scanAll(save, P, mem)); tickNow();

  const statusPayload = () => {
    const now = Date.now(), v = gardenView(save, now, { south: isSouth(cfg) });
    return {
      type: 'status', now, nectar: save.nectar, termApp, canFocus, night: v.night, usage: v.usage,
      beds: v.beds.slice(0, 8).map(b => ({ name: b.name, agent: b.agent, agents: b.agents, status: b.status, fruit: b.fruit, wilting: b.wilting, pests: b.pests })),
      heatmap: v.heatmap, streak: v.streak, season: v.season,
    };
  };
  // Everything the page needs on load (and after a result): the status plus settings and progress.
  const statePayload = () => ({
    ...statusPayload(),
    bests: save.bests, lastChar: save.lastChar || 0,
    bedName: targetBedName(save), plants: targetPlants(save),
    // the beds a run can fly over (b on the select screen), with what the run needs to draw each
    runBeds: runBeds(save).map(name => ({ name, plants: targetPlants(save, name), pests: save.beds[name].pests || 0, wilting: isWilting(save, save.beds[name], localDay(Date.now())) })),
    bedNames: bedsByRecency(save).map(([n]) => n), // every bed, for the shop (the panel lists 8)
    sound: cfg.sound, music: !!cfg.music, autoFocus: cfg.autoFocus, reduceMotion: !!cfg.reduceMotion, colorblind: !!cfg.colorblind,
    colours: coloursOf(save), nextCost: Object.fromEntries(CHARS.map(c => [c.id, nextCost(save, c.id)])),
    daily: save.daily || null, trophies: trophies(save),
  });
  const send = obj => { const s = `data: ${JSON.stringify(obj)}\n\n`; for (const r of clients) r.write(s); };
  const timers = [
    setInterval(() => {
      const evs = scanAll(save, P, mem, { rotate: writer }); applyEvents(save, evs); tickNow();
      if (!clients.size) return;
      for (const e of evs) if (Date.now() - e.t < 60e3 && e.kind !== 'ok' && e.kind !== 'usage') send({ type: 'event', e: { t: e.t, agent: e.agent, project: e.project, kind: e.kind, ...(appOf(e.term) ? { term: e.term } : {}), ...(bundleOk(e.app) ? { app: e.app } : {}) } });
      send(statusPayload());
    }, SCAN_MS),
    setInterval(persist, SAVE_MS),
    // not the saving window? take over once the other one exits (as the terminal app does)
    setInterval(() => {
      const now = Date.now();
      if (lazyLock && writer && !clients.size && now - lastActive > releaseMs) { persist(); releaseLock(lockFile); writer = false; }
      else if (!lazyLock || clients.size) takeSave();
      if (idleMs && onIdle && !clients.size && now - lastActive > idleMs) onIdle();
    }, retryMs),
  ];

  const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const body = req => new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(d || '{}') || {}); } catch { r({}); } }); });
  const focusTerminal = where => {
    const spec = canFocus && specOf(where);
    if (!spec) return false;
    activate(spec);
    return true;
  };

  const server = http.createServer(async (req, res) => {
    lastActive = Date.now();
    let u; try { u = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) { res.writeHead(403); return res.end('forbidden'); } // DNS-rebinding guard
    if (u.pathname === '/' || u.pathname === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(fs.readFileSync(PAGE)); }
    const gm = /^\/game\/([a-z-]+\.mjs)$/.exec(u.pathname);
    if (gm && fs.existsSync(path.join(GAME_DIR, gm[1]))) { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); return res.end(fs.readFileSync(path.join(GAME_DIR, gm[1]))); }
    if (req.url.startsWith('/game/') || u.pathname.startsWith('/game/')) { res.writeHead(404); return res.end('not found'); }
    if (!tokenOk(u.searchParams.get('t'))) return json(res, 401, { error: 'bad token: open the URL bugpatch printed' });
    if (u.pathname === '/state') return json(res, 200, statePayload());
    if (u.pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(statusPayload())}\n\n`);
      if (lazyLock) takeSave();
      clients.add(res); req.on('close', () => { clients.delete(res); lastActive = Date.now(); }); return;
    }
    if (req.method !== 'POST') return json(res, 404, { error: 'not found' });
    const b = await body(req);
    if (u.pathname === '/result') {
      const id = String(b.char || ''), score = int(b.score, 1e7), caught = int(b.caught, 1e5);
      if (!CHAR_IDS.has(id)) return json(res, 400, { error: 'unknown guardian' });
      const st = b.stats && typeof b.stats === 'object' ? b.stats : {};
      const stats = {
        char: id, score, caught, m: int(st.m, 1e7), smashed: int(st.smashed, 1e5), nearMiss: int(st.nearMiss, 1e5),
        maxCombo: int(st.maxCombo, 1e5), biome: int(st.biome, 1e4), daily: /^\d{4}-\d{2}-\d{2}$/.test(st.daily) ? st.daily : null,
        bed: typeof st.bed === 'string' ? st.bed : null, aphids: int(st.aphids, MAX_SLOTS), // a bed name payout checks against the save
      };
      const r = payout(save, id, score, caught, stats);
      persist();
      return json(res, 200, r);
    }
    if (u.pathname === '/shop') { // {bed} shows that bed's offers; {bed, id} buys
      const bed = typeof b.bed === 'string' ? b.bed : '', now = Date.now();
      const msg = typeof b.id === 'string' ? (writer ? buy(save, b.id, bed, now) : 'another bugpatch window owns the garden · shop there') : '';
      if (msg) persist();
      return json(res, 200, { msg, nectar: save.nectar, dew: save.dew, offers: shopOffers(save, bed, now) });
    }
    if (u.pathname === '/colour') {
      const id = String(b.char || '');
      if (!CHAR_IDS.has(id)) return json(res, 400, { error: 'unknown guardian' });
      const msg = b.action === 'buy' ? buyColour(save, id) : nextColour(save, id);
      persist();
      return json(res, 200, { msg, colour: colourOf(save, id), nectar: save.nectar });
    }
    if (u.pathname === '/char') { save.lastChar = int(b.i, CHARS.length - 1); return json(res, 200, {}); }
    if (u.pathname === '/config') {
      if (!BOOL_KEYS.includes(b.key)) return json(res, 400, { error: 'unknown setting' });
      cfg[b.key] = !!b.on;
      try { writeConfig(P.config, cfg); } catch { }
      return json(res, 200, { ok: true });
    }
    if (u.pathname === '/focus') return json(res, 200, { ok: focusTerminal({ app: b.app, term: b.term }) });
    return json(res, 404, { error: 'not found' });
  });

  const listen = p => new Promise((ok, bad) => { server.once('error', bad); server.listen(p, '127.0.0.1', () => { server.removeListener('error', bad); ok(server.address().port); }); });
  return (async () => {
    let actual;
    try { actual = await listen(port); } catch { actual = await listen(0); }
    const url = `http://127.0.0.1:${actual}/?t=${token}`;
    if (open && !ssh) {
      const [c, a] = platform === 'darwin' ? ['open', [url]] : platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
      execFile(c, a, () => { });
    }
    return {
      url, port: actual, token, termApp, writer: () => writer,
      close: () => new Promise(ok => {
        timers.forEach(clearInterval);
        for (const r of clients) r.end();
        clients.clear();
        persist();
        server.close(() => ok());
        server.closeAllConnections?.();
      }),
    };
  })();
}

export const BACKGROUND_IDLE_MS = 20 * 60e3;
// `bugpatch web --background`: started by the statusline's play link (src/play-link.mjs). Silent, never opens
// a browser, records its address in P.web (owner-only), and stops after BACKGROUND_IDLE_MS without a page.
async function runBackground({ P, cfg }) {
  const { runningWeb } = await import('../play-link.mjs');
  if (runningWeb(P)) return 0; // another statusline refresh started one already
  const w = await startWeb({ P, save: loadSave(P.save), cfg, open: false, termProgram: process.env.TERM_PROGRAM, ssh: !!(process.env.SSH_CONNECTION || process.env.SSH_TTY), writer: false, lockFile: P.lock, lazyLock: true, idleMs: BACKGROUND_IDLE_MS, onIdle: () => stop() });
  fs.mkdirSync(P.state, { recursive: true });
  const tmp = `${P.web}.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, port: w.port, token: w.token }), { mode: 0o600 });
  fs.renameSync(tmp, P.web);
  try { fs.unlinkSync(`${P.web}.starting`); } catch { } // see claimStart in play-link.mjs
  let stopping = false;
  async function stop() {
    if (stopping) return; stopping = true;
    await w.close();
    if (w.writer()) releaseLock(P.lock);
    try { if (JSON.parse(fs.readFileSync(P.web, 'utf8')).pid === process.pid) fs.unlinkSync(P.web); } catch { }
    process.exit(0);
  }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, stop);
  return null; // keep serving
}

// CLI entry: `bugpatch web [--port N] [--no-open] [--background]`
export async function runWeb({ P, cfg, flags }) {
  if (flags.background) return runBackground({ P, cfg });
  const caps = detectCaps(process.env, flags);
  const writer = waitLock(P.lock);
  const w = await startWeb({ P, save: loadSave(P.save), cfg, port: Number(flags.port) || DEFAULT_PORT, open: !flags['no-open'], termProgram: process.env.TERM_PROGRAM, ssh: caps.ssh, writer, lockFile: P.lock });
  console.log(`bugpatch web is running (local only). Ctrl-C to stop.\n\n  ${w.url}\n`);
  if (caps.ssh) console.log(`You're on SSH. On your own machine run:\n  ssh -L ${w.port}:127.0.0.1:${w.port} <this-host>\nthen open the URL above.\n`);
  if (w.termApp) console.log(`When your agent finishes, the page can bring ${w.termApp} back to the front.`);
  if (!writer) console.log('Another bugpatch window is saving the garden: results from this browser are not saved.');
  const stop = async () => { await w.close(); if (w.writer()) releaseLock(P.lock); process.exit(0); };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, stop);
  return null; // keep serving
}
