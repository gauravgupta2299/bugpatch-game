import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSave, writeSave, loadConfig, writeConfig, acquireLock, releaseLock } from '../store.mjs';
import { scanAll, listJsonl } from '../sensors/scan.mjs';
import { tick, applyEvents, statusLine } from '../world.mjs';
import { detectCaps } from '../term/caps.mjs';
import { createRenderer } from '../term/render.mjs';
import { createSound } from '../term/sound.mjs';
import { Canvas } from '../game/canvas.mjs';
import { stepGame, steer } from '../game/runner.mjs';
import { mulberry32 } from '../game/rng.mjs';
import { drawGame, drawGameOver, drawSelect, drawGarden } from '../game/screens.mjs';
import { gameFor, gardenView, targetBedName } from '../glue.mjs';

// Load the save and catch up on agent logs. Writes only when no app window holds the lock;
// `edit` changes the save before that write, inside the lock (so no other window's save is overwritten).
export function refreshedSave(P, { write = true, edit = null } = {}) {
  const own = write && acquireLock(P.lock);
  try {
    const save = loadSave(P.save);
    applyEvents(save, scanAll(save, P, new Map(), { rotate: own }));
    tick(save, Date.now());
    if (edit) edit(save);
    if (own) writeSave(P.save, save);
    return save;
  } finally { if (own) releaseLock(P.lock); }
}

export function status(P) { return statusLine(refreshedSave(P), Date.now()); }

// `bugpatch greet`: a one-line "while you were away" for an agent's session start. Quiet when nothing grew.
export function greet(P) {
  let prev = null, now = null;
  refreshedSave(P, {
    edit: save => {
      const all = Object.values(save.beds).flatMap(b => b.plants);
      now = { bloomed: all.filter(p => p.g >= 3).length, fruit: all.filter(p => p.g >= 4).length };
      prev = save.greet;
      save.greet = { t: Date.now(), ...now };
    },
  });
  if (!prev) return null;
  const grew = now.bloomed - prev.bloomed, ripe = now.fruit - prev.fruit;
  if (grew <= 0 && ripe <= 0) return null;
  const parts = [];
  if (grew > 0) parts.push(`grew ${grew} bloom${grew === 1 ? '' : 's'}`);
  if (ripe > 0) parts.push(`ripened ${ripe} fruit`);
  return `🌱 bugpatch: your garden ${parts.join(' and ')} while you were away. Play: bugpatch`;
}

const BOOL_KEYS = ['sound', 'bell', 'autoFocus', 'reduceMotion', 'colorblind'];
export function config(P, pos) {
  const cfg = loadConfig(P.config);
  const show = () => Object.entries(cfg).map(([k, v]) => `${k}: ${v === true ? 'on' : v === false ? 'off' : v}`).join('\n');
  if (!pos.length) return { code: 0, out: show() };
  const [k, v] = pos;
  if (BOOL_KEYS.includes(k) && ['on', 'off'].includes(v)) cfg[k] = v === 'on';
  else if (k === 'ui' && ['terminal', 'web'].includes(v)) cfg.ui = v;
  else return { code: 2, err: 'usage: bugpatch config [sound|bell|autoFocus|reduceMotion|colorblind on|off] [ui terminal|web]' };
  writeConfig(P.config, cfg);
  return { code: 0, out: show() };
}

export async function doctor(P, flags) {
  const caps = detectCaps(process.env, flags);
  const save = refreshedSave(P);
  const snd = createSound({ dir: P.sounds, enabled: true, ssh: caps.ssh });
  let lock = 'free';
  try { const pid = Number(fs.readFileSync(P.lock, 'utf8')); if (pid) lock = `held by pid ${pid}`; } catch { }
  let hooks = 'unknown';
  try { hooks = (await import('../hooks/install.mjs')).hooksStatus(P); } catch { }
  const env = process.env, nf = d => listJsonl(d, 4).length;
  return [
    `platform      ${process.platform} ${os.release()} · node ${process.version}`,
    `terminal      TERM=${env.TERM || '-'} COLORTERM=${env.COLORTERM || '-'} TERM_PROGRAM=${env.TERM_PROGRAM || '-'}${env.WT_SESSION ? ' (Windows Terminal)' : ''}`,
    `color tier    ${caps.tier}    unicode sprites: ${caps.unicode ? 'yes' : 'no (ascii)'}`,
    `multiplexer   ${caps.mux || 'none'}    ssh: ${caps.ssh ? 'yes' : 'no'}`,
    `size          ${process.stdout.columns || '?'}x${process.stdout.rows || '?'}`,
    `sound         ${snd.available ? `on via ${snd.player}` : caps.ssh ? 'off (ssh session)' : 'off (no audio player found)'} · config: ${loadConfig(P.config).sound ? 'on' : 'off'}`,
    `claude logs   ${path.join(P.claude, 'projects')} (${nf(path.join(P.claude, 'projects'))} files)`,
    `codex logs    ${path.join(P.codex, 'sessions')} (${nf(path.join(P.codex, 'sessions'))} files)`,
    `hooks         ${hooks}`,
    `state         ${P.state} · lock ${lock}`,
    `garden        ${Object.keys(save.beds).length} beds · ${statusLine(save, Date.now())}`,
  ].join('\n');
}

// One frame to stdout, for screenshots and tests. Never writes the save.
export function snapshot(P, flags) {
  const caps = detectCaps(process.env, flags);
  const [W, H] = String(flags.size || '100x30').split('x').map(n => Math.max(8, Number(n) || 0));
  const cv = new Canvas(W, H * 2), now = Date.now(), screen = flags.screen || 'garden';
  const save = refreshedSave(P, { write: false });
  const ci = Math.min(2, Math.max(0, Number(flags.char) || 0));
  if (screen === 'select') drawSelect(cv, ci, now, save.bests || {}, targetBedName(save));
  else if (screen === 'play' || screen === 'over') {
    const g = gameFor(save, ci, mulberry32(Number(flags.seed) || 1));
    for (let i = 0; i < 800; i++) { // a crude autopilot so the frame has something in it
      const tg = g.ents.find(e => ['pollen', 'nectar', 'star', 'power'].includes(e.type) && e.x > g.px);
      if (tg) steer(g, 0, Math.sign(tg.y - g.py));
      stepGame(g, W, H * 2, 0.05); g.lives = Math.max(g.lives, 2);
    }
    if (screen === 'over') { g.over = true; drawGameOver(cv, g, now, { nectar: Math.floor(g.score / 25), newBest: true }); }
    else drawGame(cv, g, now);
  } else {
    const demoAt = screen === 'night' ? now - 10 * 60e3 : null;
    drawGarden(cv, gardenView(save, now, { demoAt, ascii: !caps.unicode, lookedIn: `${P.claude} and ${P.codex}` }), now, 0, null);
  }
  if (typeof flags.ppm === 'string') {
    const S = 6, img = Buffer.alloc(W * S * cv.h * S * 3); let i = 0;
    for (let y = 0; y < cv.h * S; y++) for (let x = 0; x < W * S; x++) { const c = cv.c[Math.floor(y / S) * W + Math.floor(x / S)]; img[i++] = (c >> 16) & 255; img[i++] = (c >> 8) & 255; img[i++] = c & 255; }
    fs.writeFileSync(flags.ppm, Buffer.concat([Buffer.from(`P6 ${W * S} ${cv.h * S} 255\n`), img]));
  }
  if (caps.tier !== 'none') return createRenderer(caps).frame(cv, true) + '\x1b[0m\n';
  const rows = Array.from({ length: H }, () => Array(W).fill(' '));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = cv.ov.get(y * W + x), a = cv.a[2 * y * W + x], b = cv.a[(2 * y + 1) * W + x];
    rows[y][x] = t ? t[0] : a !== ' ' ? a : b;
  }
  return rows.map(r => r.join('')).join('\n') + '\n';
}
