// `bugpatch web`: a local-only server (127.0.0.1 + one-time token) for the browser version.
// Serves the page and the shared game modules, streams agent events (SSE), saves results.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeSave, writeConfig, acquireLock, releaseLock, loadSave, waitLock } from '../store.mjs';
import { scanAll } from '../sensors/scan.mjs';
import { applyEvents, tick } from '../world.mjs';
import { CHARS } from '../game/art.mjs';
import { MAX_PLANTS } from '../game/art.mjs';
import { payout, gardenView, targetBedName } from '../glue.mjs';
import { buyColour, nextColour, colourOf, nextCost, trophies } from '../game/progress.mjs';
import { bedsByRecency } from '../world.mjs';
import { detectCaps } from '../term/caps.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(HERE, '..', 'game');
const PAGE = path.join(HERE, 'index.html');
export const TERM_APPS = { 'iTerm.app': 'iTerm', Apple_Terminal: 'Terminal', ghostty: 'Ghostty', vscode: 'Visual Studio Code', WezTerm: 'WezTerm', WarpTerminal: 'Warp' };
const CHAR_IDS = new Set(CHARS.map(c => c.id));

export function startWeb({ P, save, cfg, port = 7777, open = true, termProgram = null, ssh = false, writer = true, platform = process.platform, lockFile = null, retryMs = 5000 }) {
  const token = crypto.randomBytes(12).toString('hex'), tokenBuf = Buffer.from(token);
  const tokenOk = t => { const b = Buffer.from(String(t || '')); return b.length === tokenBuf.length && crypto.timingSafeEqual(b, tokenBuf); };
  const termApp = !ssh && platform === 'darwin' ? TERM_APPS[termProgram] || null : null;
  const clients = new Set(), mem = new Map();
  const persist = () => { if (writer) try { writeSave(P.save, save); } catch { } };
  applyEvents(save, scanAll(save, P, mem)); tick(save, Date.now());

  const statusPayload = () => {
    const now = Date.now(), v = gardenView(save, now);
    return { type: 'status', now, nectar: save.nectar, termApp, night: v.night, usage: v.usage, beds: v.beds.slice(0, 8).map(b => ({ name: b.name, agent: b.agent, status: b.status, fruit: b.fruit })) };
  };
  const send = obj => { const s = `data: ${JSON.stringify(obj)}\n\n`; for (const r of clients) r.write(s); };
  const timers = [
    setInterval(() => {
      const evs = scanAll(save, P, mem, { rotate: writer }); applyEvents(save, evs); tick(save, Date.now());
      for (const e of evs) if (Date.now() - e.t < 60e3 && e.kind !== 'ok' && e.kind !== 'usage') send({ type: 'event', e: { t: e.t, agent: e.agent, project: e.project, kind: e.kind } });
      send(statusPayload());
    }, 1500),
    setInterval(persist, 15000),
    // not the saving window? take over once the other one exits (as the terminal app does)
    setInterval(() => { if (!writer && lockFile && acquireLock(lockFile)) { writer = true; const fresh = loadSave(P.save); Object.assign(save, fresh); } }, retryMs),
  ];

  const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const body = req => new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(d || '{}') || {}); } catch { r({}); } }); });
  const focusTerminal = () => {
    if (!termApp) return false;
    execFile('osascript', ['-e', `tell application "${termApp}" to activate`], () => { });
    return true;
  };

  const server = http.createServer(async (req, res) => {
    let u; try { u = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) { res.writeHead(403); return res.end('forbidden'); } // DNS-rebinding guard
    if (u.pathname === '/' || u.pathname === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(fs.readFileSync(PAGE)); }
    const gm = /^\/game\/([a-z-]+\.mjs)$/.exec(u.pathname);
    if (gm && fs.existsSync(path.join(GAME_DIR, gm[1]))) { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); return res.end(fs.readFileSync(path.join(GAME_DIR, gm[1]))); }
    if (req.url.startsWith('/game/') || u.pathname.startsWith('/game/')) { res.writeHead(404); return res.end('not found'); }
    if (!tokenOk(u.searchParams.get('t'))) return json(res, 401, { error: 'bad token: open the URL bugpatch printed' });
    if (u.pathname === '/state') {
      const t = bedsByRecency(save).find(([, b]) => b.plants.length);
      return json(res, 200, { ...statusPayload(), bests: save.bests || {}, lastChar: save.lastChar || 0, bedName: targetBedName(save), plants: t ? t[1].plants.slice(0, MAX_PLANTS).map(p => ({ g: p.g, v: p.v })) : [], sound: cfg.sound, autoFocus: cfg.autoFocus, reduceMotion: !!cfg.reduceMotion, colorblind: !!cfg.colorblind, nectar: save.nectar, colours: Object.fromEntries(CHARS.map(c => [c.id, colourOf(save, c.id)])), nextCost: Object.fromEntries(CHARS.map(c => [c.id, nextCost(save, c.id)])), daily: save.daily || null, trophies: trophies(save) });
    }
    if (u.pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(statusPayload())}\n\n`);
      clients.add(res); req.on('close', () => clients.delete(res)); return;
    }
    if (req.method !== 'POST') return json(res, 404, { error: 'not found' });
    const b = await body(req);
    if (u.pathname === '/result') {
      const id = String(b.char || ''), score = Math.max(0, Math.min(1e7, Math.floor(Number(b.score) || 0)));
      if (!CHAR_IDS.has(id)) return json(res, 400, { error: 'unknown guardian' });
      const caught = Math.max(0, Math.min(1e5, Number(b.caught) || 0)), st = b.stats && typeof b.stats === 'object' ? b.stats : {};
      const n = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
      const stats = { char: id, score, caught, m: n(st.m, 1e7), smashed: n(st.smashed, 1e5), nearMiss: n(st.nearMiss, 1e5), maxCombo: n(st.maxCombo, 1e5), biome: n(st.biome, 1e4), daily: /^\d{4}-\d{2}-\d{2}$/.test(st.daily) ? st.daily : null };
      const r = payout(save, id, score, caught, stats);
      persist();
      return json(res, 200, r);
    }
    if (u.pathname === '/colour') {
      const id = String(b.char || '');
      if (!CHAR_IDS.has(id)) return json(res, 400, { error: 'unknown guardian' });
      const msg = b.action === 'buy' ? buyColour(save, id) : nextColour(save, id);
      persist();
      return json(res, 200, { msg, colour: colourOf(save, id), nectar: save.nectar });
    }
    if (u.pathname === '/char') { save.lastChar = Math.max(0, Math.min(CHARS.length - 1, Number(b.i) || 0)); return json(res, 200, {}); }
    if (u.pathname === '/sound' || u.pathname === '/autofocus') {
      cfg[u.pathname === '/sound' ? 'sound' : 'autoFocus'] = !!b.on;
      try { writeConfig(P.config, cfg); } catch { }
      return json(res, 200, { ok: true });
    }
    if (u.pathname === '/focus') return json(res, 200, { ok: focusTerminal() });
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

// CLI entry: `bugpatch web [--port N] [--no-open]`
export async function runWeb({ P, cfg, flags }) {
  const caps = detectCaps(process.env, flags);
  const writer = waitLock(P.lock);
  const w = await startWeb({ P, save: loadSave(P.save), cfg, port: Number(flags.port) || 7777, open: !flags['no-open'], termProgram: process.env.TERM_PROGRAM, ssh: caps.ssh, writer, lockFile: P.lock });
  console.log(`bugpatch web is running (local only). Ctrl-C to stop.\n\n  ${w.url}\n`);
  if (caps.ssh) console.log(`You're on SSH. On your own machine run:\n  ssh -L ${w.port}:127.0.0.1:${w.port} <this-host>\nthen open the URL above.\n`);
  if (w.termApp) console.log(`When your agent finishes, the page can bring ${w.termApp} back to the front.`);
  if (!writer) console.log('Another bugpatch window is saving the garden: results from this browser are not saved.');
  const stop = async () => { await w.close(); if (w.writer()) releaseLock(P.lock); process.exit(0); };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, stop);
  return null; // keep serving
}
