import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSave, writeSave, loadConfig, writeConfig, acquireLock, releaseLock, BOOL_KEYS, CHOICE_KEYS, isSouth } from '../store.mjs';
import { scanAll, listJsonl, claudeProjectRoots } from '../sensors/scan.mjs';
import { codexDirs, rememberHomes } from '../agents.mjs';
import { tick, applyEvents, statusLine, plantCounts, totalBlooms, longTurn, activeNight } from '../world.mjs';
import { detectCaps } from '../term/caps.mjs';
// status, greet and config run from agent hooks and statuslines: they load only the garden code.
// doctor and snapshot import the game and terminal code when they run.

// Load the save and catch up on agent logs. Writes only when no app window holds the lock;
// `edit` changes the save before that write, inside the lock (so no other window's save is overwritten).
export function refreshedSave(P, { write = true, edit = null } = {}) {
  try { rememberHomes(P); } catch { }
  const own = write && acquireLock(P.lock);
  try {
    const save = loadSave(P.save), cursors = JSON.stringify(save.cursors);
    const evs = scanAll(save, P, new Map(), { rotate: own });
    applyEvents(save, evs);
    tick(save, Date.now(), null, { south: isSouth(loadConfig(P.config)) }); // growth since lastTick: skipping a write only defers it
    if (edit) edit(save);
    if (own && (edit || evs.length || JSON.stringify(save.cursors) !== cursors)) writeSave(P.save, save);
    return save;
  } finally { if (own) releaseLock(P.lock); }
}

// During a long agent turn the statusline offers the game as a link (see src/play-link.mjs).
export async function status(P, { link = false, agent = null } = {}) {
  const save = refreshedSave(P), now = Date.now();
  let play = null;
  if (link && loadConfig(P.config).playLink) {
    const { playLink } = await import('../play-link.mjs');
    play = label => playLink(P, {}, label);
  }
  return statusLine(save, now, null, { play, agent });
}

// `bugpatch greet`: a one-line "while you were away" for an agent's session start. Quiet when nothing grew.
export function greet(P) {
  let prev = null, now = null;
  refreshedSave(P, {
    edit: save => {
      now = { bloomed: totalBlooms(save), fruit: plantCounts(save).fruit };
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

export function config(P, pos) {
  const cfg = loadConfig(P.config);
  const show = () => Object.entries(cfg).map(([k, v]) => `${k}: ${v === true ? 'on' : v === false ? 'off' : v}`).join('\n');
  if (!pos.length) return { code: 0, out: show() };
  const [k, v] = pos;
  if (BOOL_KEYS.includes(k) && ['on', 'off'].includes(v)) cfg[k] = v === 'on';
  else if (Object.hasOwn(CHOICE_KEYS, k) && CHOICE_KEYS[k].includes(v)) cfg[k] = v;
  else {
    const choices = Object.entries(CHOICE_KEYS).map(([key, vs]) => ` [${key} ${vs.join('|')}]`).join('');
    return { code: 2, err: `usage: bugpatch config [${BOOL_KEYS.join('|')} on|off]${choices}` };
  }
  writeConfig(P.config, cfg);
  return { code: 0, out: show() };
}

export async function doctor(P, flags) {
  const { createSound } = await import('../term/sound.mjs');
  const caps = detectCaps(process.env, flags);
  const save = refreshedSave(P);
  const snd = createSound({ dir: P.sounds, enabled: true, ssh: caps.ssh });
  let lock = 'free';
  try { const pid = Number(fs.readFileSync(P.lock, 'utf8')); if (pid) lock = `held by pid ${pid}`; } catch { }
  let hooks = 'unknown';
  try { hooks = (await import('../hooks/install.mjs')).hooksStatus(P); } catch { }
  const env = process.env, nf = d => listJsonl(d, 4).length, roots = claudeProjectRoots(P);
  return [
    `platform      ${process.platform} ${os.release()} · node ${process.version}`,
    `terminal      TERM=${env.TERM || '-'} COLORTERM=${env.COLORTERM || '-'} TERM_PROGRAM=${env.TERM_PROGRAM || '-'}${env.WT_SESSION ? ' (Windows Terminal)' : ''}`,
    `color tier    ${caps.tier}    unicode sprites: ${caps.unicode ? 'yes' : 'no (ascii)'}`,
    `multiplexer   ${caps.mux || 'none'}    ssh: ${caps.ssh ? 'yes' : 'no'}`,
    `size          ${process.stdout.columns || '?'}x${process.stdout.rows || '?'}`,
    `sound         ${snd.available ? `on via ${snd.player}` : caps.ssh ? 'off (ssh session)' : 'off (no audio player found)'} · config: ${loadConfig(P.config).sound ? 'on' : 'off'}`,
    ...(roots.length ? roots.map(r => `claude logs   ${r} (${nf(r)} files)`) : [`claude logs   none found (looked in ${P.claude} and ~/.claude-*)`]),
    ...(codexDirs(P).map(({ real }) => `codex logs    ${path.join(real, 'sessions')} (${nf(path.join(real, 'sessions'))} files)`).concat(codexDirs(P).length ? [] : [`codex logs    none found (looked in ${P.codex} and ~/.codex-*)`])),
    `hooks         ${hooks}`,
    `state         ${P.state} · lock ${lock}`,
    `garden        ${Object.keys(save.beds).length} beds · ${statusLine(save, Date.now())}`,
  ].join('\n');
}

// One frame to stdout, for screenshots and tests. Never writes the save.
export async function snapshot(P, flags) {
  const { createRenderer } = await import('../term/render.mjs');
  const { Canvas } = await import('../game/canvas.mjs');
  const { CHARS, stepGame, steer, autopilot } = await import('../game/runner.mjs');
  const { mulberry32 } = await import('../game/rng.mjs');
  const { drawGame, drawGameOver, drawSelect, drawGarden, drawShop, drawTrophies } = await import('../game/screens.mjs');
  const { shopOffers, recordView } = await import('../living.mjs');
  const { trophies } = await import('../game/progress.mjs');
  const { gameFor, gardenView, targetBed, runBeds, lookedIn } = await import('../glue.mjs');
  const { nectarFor } = await import('../game/progress.mjs');
  const { rasterize } = await import('../game/raster.mjs');
  const caps = detectCaps(process.env, flags);
  const [W, H] = String(flags.size || '100x30').split('x').map(n => Math.max(8, Number(n) || 0));
  const cv = new Canvas(W, H * 2), now = Date.now(), screen = flags.screen || 'garden';
  const save = refreshedSave(P, { write: false });
  const ci = Math.min(CHARS.length - 1, Math.max(0, Number(flags.char) || 0));
  const t = targetBed(save), bed = t ? t[0] : 'practice bed', south = isSouth(loadConfig(P.config));
  if (screen === 'select') drawSelect(cv, ci, now, save.bests, bed, { pests: t ? t[1].pests || 0 : 0, beds: runBeds(save).length });
  else if (screen === 'shop') drawShop(cv, { bed, offers: shopOffers(save, bed, now), sel: 0, nectar: save.nectar, msg: '' });
  else if (screen === 'record') drawTrophies(cv, trophies(save), recordView(save, now), 1);
  else if (screen === 'play' || screen === 'over') {
    const g = gameFor(save, ci, mulberry32(Number(flags.seed) || 1), { south, now });
    for (let i = 0; i < 800; i++) { // fly a little so the frame has something in it
      const { dy } = autopilot(g);
      if (dy) steer(g, 0, dy);
      stepGame(g, W, H * 2, 0.05); g.lives = Math.max(g.lives, 2);
    }
    if (screen === 'over') { g.over = true; drawGameOver(cv, g, now, { nectar: nectarFor(g.score), newBest: true }); }
    else drawGame(cv, g, now);
  } else {
    const demoAt = screen === 'night' ? now - 10 * 60e3 : null;
    drawGarden(cv, gardenView(save, now, { demoAt, ascii: !caps.unicode, lookedIn: lookedIn(P), south }), now, 0, null);
  }
  if (typeof flags.ppm === 'string') {
    const { w, h, px } = rasterize(cv, 6), img = Buffer.alloc(w * h * 3);
    px.forEach((c, i) => { img[3 * i] = (c >> 16) & 255; img[3 * i + 1] = (c >> 8) & 255; img[3 * i + 2] = c & 255; });
    fs.writeFileSync(flags.ppm, Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), img]));
  }
  if (caps.tier !== 'none') return createRenderer(caps).frame(cv, true) + '\x1b[0m\n';
  const rows = Array.from({ length: H }, () => Array(W).fill(' '));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = cv.ov.get(y * W + x), a = cv.a[2 * y * W + x], b = cv.a[(2 * y + 1) * W + x];
    rows[y][x] = t ? t[0] : a !== ' ' ? a : b;
  }
  return rows.map(r => r.join('')).join('\n') + '\n';
}
