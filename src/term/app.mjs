// The interactive terminal app: garden → select → game → over.
import { loadSave, writeSave, writeConfig, acquireLock, releaseLock, waitLock, isSouth } from '../store.mjs';
import { scanAll } from '../sensors/scan.mjs';
import { applyEvents, tick, harvest, activeNight, statusLine, bedsByRecency } from '../world.mjs';
import { buy, shopOffers, recordView } from '../living.mjs';
import { createRenderer } from './render.mjs';
import { createKeyReader } from './input.mjs';
import { createSound, createMusic } from './sound.mjs';
import { trackFor, toggleAudio } from '../game/music.mjs';
import { notify } from './notify.mjs';
import { Canvas, HUD_BG, GOLD, MUTED, WHITE, GREEN } from '../game/canvas.mjs';
import { CHARS, stepGame, steer, ability, agentAssist, pauseRun, pauseKey } from '../game/runner.mjs';
import { drawGame, drawGameOver, drawSelect, drawGarden, drawTiny, drawTrophies, drawPause, drawShop } from '../game/screens.mjs';
import { checkAchievements, buyColour, nextColour, coloursOf, nextCost, dayKey, dailyBest, trophies } from '../game/progress.mjs';
import { stepSound } from '../game/sfx.mjs';
import { agentPauseMsg } from '../game/text.mjs';
import { gameFor, finishGame, gardenView, targetBed, runBeds, lookedIn } from '../glue.mjs';
import { VERSION, updateMessage, checkForUpdate } from '../update.mjs';

export const HOOKS_TIP = 'tip: run "bugpatch setup" to connect your agents (instant pause, statusline play link)';
const MIN_W = 50, MIN_H = 18;
export const soundOn = (cfg, flags) => !!cfg.sound && !flags.mute;
// Only the window that saves the garden may harvest; otherwise the nectar would vanish on the next reload.
export function harvestAction(save, writer) {
  if (!writer) return 'another bugpatch window owns the garden · harvest there';
  const before = save.nectar, n = harvest(save);
  if (!n) return 'nothing ripe yet: fruit comes after bloom';
  const got = checkAchievements(save, null);
  return `harvested ${n} fruit · +${save.nectar - before} nectar${got.length ? ` · trophy: ${got.map(a => a.name).join(', ')}` : ''}`;
}
export function shopAction(save, writer, id, bed, now = Date.now()) {
  if (!writer) return 'another bugpatch window owns the garden · shop there';
  return buy(save, id, bed, now);
}
export function colourAction(save, writer, id, action) {
  if (!writer) return 'another bugpatch window owns the garden · change colours there';
  return action === 'buy' ? buyColour(save, id) : `colour ${nextColour(save, id)}`;
}

export function runApp({ mode: startMode, P, caps, cfg, flags }) {
  const out = s => { try { process.stdout.write(s); } catch { } };
  const stdin = process.stdin;
  let save = loadSave(P.save);
  let writer = waitLock(P.lock);
  let readCursors = JSON.parse(JSON.stringify(save.cursors)); // non-writers track logs privately
  let mem = new Map();
  const scan = () => {
    if (writer) { const evs = scanAll(save, P, mem, { rotate: true }); applyEvents(save, evs); return evs; }
    return scanAll({ cursors: readCursors }, P, mem);
  };
  const tickNow = (now = Date.now()) => tick(save, now, null, { south: isSouth(cfg) });
  scan(); tickNow();
  const persist = () => { if (writer) try { writeSave(P.save, save); } catch { } };

  const sound = createSound({ dir: P.sounds, enabled: soundOn(cfg, flags), ssh: caps.ssh });
  const music = createMusic({ dir: P.sounds, enabled: !!cfg.music && !flags.mute, ssh: caps.ssh });
  const renderer = createRenderer(caps);
  let mode = startMode, sel = Math.min(CHARS.length - 1, save.lastChar || 0), game = null, gameStartWall = 0, page = 0, dailyOn = !!flags.daily;
  const shop = { sel: 0, bed: 0, msg: '' }; let shelfPage = 0, runBed = null; // runBed: the bed picked on the select screen
  const shopBed = () => { const names = bedsByRecency(save).map(([n]) => n); return names.length ? names[shop.bed % names.length] : ''; };
  let banner = null, bannerUntil = 0, full = true, lastGardenDraw = 0, prevSnd = null;
  let demoAt = flags['demo-night'] ? Date.now() : null;
  let wasNight = !!activeNight(save, Date.now(), demoAt);
  let lastFrame = Date.now(), lastScan = Date.now(), lastSave = Date.now(), lastReload = Date.now();
  const setBanner = (s, ms = 6000) => { banner = s; bannerUntil = Date.now() + ms; lastGardenDraw = 0; };
  if (!save.hintedHooks) { setBanner(HOOKS_TIP, 15000); save.hintedHooks = true; persist(); }
  if (!writer) setBanner('another bugpatch window is saving the garden · runs here are not saved', 8000);
  let update = updateMessage(P, VERSION, { cfg });
  checkForUpdate(P, { cfg }).then(() => { update = updateMessage(P, VERSION, { cfg }); lastGardenDraw = 0; });

  let restored = false;
  const restore = () => {
    if (restored) return; restored = true;
    out('\x1b[0m\x1b[?25h\x1b[?1049l');
    try { stdin.setRawMode(false); } catch { }
    music.stop();
    persist();
    if (writer) releaseLock(P.lock);
  };
  const quit = (code = 0) => { restore(); process.exit(code); };
  process.on('exit', restore);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => quit(0));
  process.on('SIGCONT', () => { try { stdin.setRawMode(true); } catch { } out('\x1b[?1049h\x1b[?25l'); full = true; });
  process.on('uncaughtException', e => { restore(); console.error(e); process.exit(1); });
  process.stdout.on('error', () => quit(0));
  process.stdout.on('resize', () => { full = true; });

  out('\x1b[?1049h\x1b[?25l');
  stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');

  const size = () => [Math.max(1, process.stdout.columns || 80), Math.max(1, process.stdout.rows || 24)];
  const go = m => { mode = m; full = true; lastGardenDraw = 0; };
  const startGame = () => { save.lastChar = sel; game = gameFor(save, sel, undefined, { daily: dailyOn ? dayKey() : null, bed: runBed, south: isSouth(cfg) }); gameStartWall = Date.now(); prevSnd = null; go('game'); };
  const endRun = () => { finishGame(game, save); persist(); sound.play('over'); go('over'); };
  // b on the agent's pause card: bank the run and leave (a tmux popup or pane closes, back onto the agent).
  const backToAgent = () => {
    const msg = game.paused; finishGame(game, save); restore();
    console.log(`bugpatch: run saved (${game.score} points, +${game.result.nectar} nectar). ${msg}`);
    process.exit(0);
  };
  const toggleAudioKey = key => {
    if (!sound.available) { setBanner(caps.ssh ? 'no sound over ssh' : 'no audio player found (see bugpatch doctor)'); return; }
    const before = { sound: sound.enabled, music: music.enabled }, next = toggleAudio(before, key);
    sound.setEnabled(next.sound); music.setEnabled(next.music);
    Object.assign(cfg, next);
    try { writeConfig(P.config, cfg); } catch { }
    const what = next.sound !== before.sound ? 'sound' : 'music', msg = `${what} ${next[what] ? 'on' : 'off'}`;
    if (game && mode === 'game') { game.msg = msg; game.msgT = 1.5; } else setBanner(msg, 2000);
  };

  function onKey(k) {
    if (k === '\x03') quit(0);
    if (toggleAudio({}, k)) { toggleAudioKey(k); return; }
    const left = k === '\x1b[D' || k === 'a' || k === 'h', right = k === '\x1b[C' || k === 'd' || k === 'l';
    const up = k === '\x1b[A' || k === 'w' || k === 'k', down = k === '\x1b[B' || k === 's' || k === 'j';
    const enter = k === '\r' || k === '\n' || k === ' ';
    if (mode === 'garden') {
      if (k === 'q' || k === '\x1b') quit(0);
      else if (k === 'b' || k === '\r') go('select');
      else if (k === 't') { shelfPage = 0; go('trophies'); }
      else if (k === '$') { Object.assign(shop, { sel: 0, bed: 0, msg: '' }); go('shop'); }
      else if (k === 'h') { setBanner(harvestAction(save, writer)); persist(); }
      else if (k === '\t') page++;
      else if (k === 'n') { demoAt = demoAt ? null : Date.now(); full = true; }
      lastGardenDraw = 0;
    } else if (mode === 'select') {
      if (k === 'q' || k === '\x1b') go('garden');
      else if (left) { sel = (sel + CHARS.length - 1) % CHARS.length; sound.play('select'); }
      else if (right) { sel = (sel + 1) % CHARS.length; sound.play('select'); }
      else if (k === '\t') { dailyOn = !dailyOn; sound.play('select'); }
      else if (k === 'b') { const names = runBeds(save), t = targetBed(save, runBed); if (names.length) runBed = names[(names.indexOf(t[0]) + 1) % names.length]; sound.play('select'); }
      else if (k === 'c' || k === 'u') { setBanner(colourAction(save, writer, CHARS[sel].id, k === 'u' ? 'buy' : 'next'), 2500); persist(); }
      else if (enter) startGame();
    } else if (mode === 'shop') {
      const n = shopOffers(save, shopBed(), Date.now()).length;
      if (k === 'q' || k === '\x1b') go('garden');
      else if (up) shop.sel = (shop.sel + n - 1) % n;
      else if (down) shop.sel = (shop.sel + 1) % n;
      else if (left || right) { const nb = Math.max(1, Object.keys(save.beds).length); shop.bed = (shop.bed + (left ? nb - 1 : 1)) % nb; shop.msg = ''; }
      else if (enter) { shop.msg = shopAction(save, writer, shopOffers(save, shopBed(), Date.now())[shop.sel].id, shopBed()); persist(); }
      full = true;
    } else if (mode === 'trophies') { if (k === '\t' || left || right) shelfPage++; else go('garden');
    } else if (mode === 'over') {
      if (k === 'q' || k === '\x1b') { setBanner(`last run: ${game.score} points · +${game.result.nectar} nectar`); go('garden'); }
      else if (k === 'c') go('select');
      else if (enter) startGame();
    } else if (mode === 'game') {
      const g = game;
      if (k === 'q' || k === '\x1b') { g.over = true; endRun(); return; }
      if (g.paused) { if (pauseKey(g, Date.now(), { enter: k === '\r' || k === '\n', back: k === 'b' }) === 'back') backToAgent(); return; }
      if (left) steer(g, -1, 0); else if (right) steer(g, 1, 0);
      else if (up) steer(g, 0, -1); else if (down) steer(g, 0, 1);
      else if (k === ' ') ability(g);
      else if (k === 'p') pauseRun(g, 'paused', Date.now());
    }
  }
  const keys = createKeyReader(onKey);
  stdin.on('data', d => keys.feed(d));

  function gameSounds(g) {
    const [name, snap] = stepSound(prevSnd, g);
    prevSnd = snap;
    if (name) sound.play(name);
  }

  function frame() {
    const now = Date.now();
    const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
    if (!writer && now - lastReload > 5000) {
      lastReload = now;
      if (acquireLock(P.lock)) { writer = true; save = loadSave(P.save); mem = new Map(); setBanner('this window now saves the garden', 4000); }
      else { const fresh = loadSave(P.save); save = fresh; }
    }
    if (now - lastScan > 1500) {
      lastScan = now;
      const evs = scan();
      tickNow(now);
      if (mode === 'game' && game && !game.over) {
        const mine = evs.filter(e => e.t >= gameStartWall - 2000); // events from this run (plus a little slack)
        for (const e of mine) agentAssist(game, e);
        const e = mine.find(e => e.kind === 'turn_end' || e.kind === 'needs_input');
        if (e && !(game.pause && game.pause.agent)) { // replaces a pause you made with p
          pauseRun(game, agentPauseMsg(e), now, { agent: true });
          sound.play('agent');
          if (cfg.bell) out('\x07');
        }
      }
      const isNight = !!activeNight(save, now, demoAt);
      if (wasNight && !isNight) { out(notify('bugpatch: dawn, your tokens are back', { tmux: caps.mux === 'tmux', bell: cfg.bell, local: !caps.ssh })); setBanner('dawn: your tokens are back', 15000); full = true; }
      if (wasNight !== isNight) full = true;
      wasNight = isNight;
    }
    if (now - lastSave > 15000) { lastSave = now; persist(); }
    music.play(trackFor({ mode, game, night: !!activeNight(save, now, demoAt) }));
    if (banner && now > bannerUntil) { banner = null; lastGardenDraw = 0; }
    const [W, H] = size();
    cv = cv && cv.w === W && cv.h === H * 2 ? cv.clear() : new Canvas(W, H * 2); // one canvas, reused every frame
    if (W < 20 || H < 8) {
      drawTiny(cv, 'bugpatch: enlarge pane · q quits'); // a run waits here: it only steps when drawn below
    } else if ((mode === 'game' || mode === 'select' || mode === 'over') && (W < MIN_W || H < MIN_H)) {
      cv.rect(0, 0, W, H * 2, HUD_BG);
      cv.text(0, 0, `bugpatch needs at least ${MIN_W}x${MIN_H}`.slice(0, W - 1), GOLD, HUD_BG);
      cv.text(0, 1, `this pane is ${W}x${H} · enlarge it · q back`.slice(0, W - 1), MUTED, HUD_BG);
    } else if (mode === 'select') {
      const today = dayKey(now), id = CHARS[sel].id;
      const t = targetBed(save, runBed);
      drawSelect(cv, sel, now, save.bests || {}, t ? t[0] : 'practice bed', { pests: t ? t[1].pests || 0 : 0, beds: runBeds(save).length, daily: dailyOn, dailyBest: dailyBest(save, today), colours: coloursOf(save), nextCost: nextCost(save, id), nectar: save.nectar });
      if (banner) cv.textC(Math.max(1, H - 4), ` ${banner} `, 0x0d1117, GOLD);
    } else if (mode === 'trophies') drawTrophies(cv, trophies(save), recordView(save, now), shelfPage);
    else if (mode === 'shop') drawShop(cv, { bed: shopBed() || 'no bed yet', offers: shopOffers(save, shopBed(), now), sel: shop.sel, nectar: save.nectar, msg: shop.msg });
    else if (mode === 'game') {
      const g = game;
      if (!g.paused) { stepGame(g, W, H * 2, dt); gameSounds(g); }
      if (g.over) { endRun(); return; }
      drawGame(cv, g, now, { forceNight: !!activeNight(save, now, demoAt), reduceMotion: !!cfg.reduceMotion, colorblind: !!cfg.colorblind });
      if (g.paused) drawPause(cv, g);
    } else if (mode === 'over') drawGameOver(cv, game, now, game.result, { reduceMotion: !!cfg.reduceMotion, colorblind: !!cfg.colorblind });
    else {
      if (now - lastGardenDraw < 250 && !full) return; // a calm garden: ~4 fps
      lastGardenDraw = now;
      if (W < 32 || H < 12) {
        cv.rect(0, 0, W, H * 2, HUD_BG);
        cv.text(0, 0, statusLine(save, now, demoAt).slice(0, W - 1), GREEN, HUD_BG);
        cv.text(0, 1, 'enlarge pane for the garden · q quit'.slice(0, W - 1), MUTED, HUD_BG);
      } else drawGarden(cv, gardenView(save, now, { demoAt, ascii: !caps.unicode, lookedIn: lookedIn(P), update, south: isSouth(cfg), reduceMotion: !!cfg.reduceMotion }), now, page, banner);
    }
    out(renderer.frame(cv, full)); full = false;
  }
  let cv = null;
  setInterval(frame, 50);
  frame();
}
