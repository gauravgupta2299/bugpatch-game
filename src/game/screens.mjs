// bugpatch: every screen (game, game over, guardian select, garden). Browser-safe:
// the garden screen takes a plain `view` object, built by whichever front end runs it.
import { lerp, scale, hash, clamp, drawBig, bigTextWidth, HUD_BG, WHITE, MUTED, GOLD, GREEN, PINK, SOIL, SOIL_DK, GRASS, PLANK } from './canvas.mjs';
import { CHARS, ART, POWERS, HEART, PLANT, BASE, SUN, MOON, CLOUD, plantPal, RIPE, MASCOT, MASCOT_MINI, MAX_PLANTS } from './art.mjs';
import { drawWorld, BIOMES } from './world-draw.mjs';
import { TOP, PX, isGood, isHazard, charSize, multiplier, pauseOptions } from './runner.mjs';
import { fmtDur, fmtDurShort, fmtClock, fmtCountdown } from './text.mjs';
import { skinPal, COLOURS } from './progress.mjs';
import { SEASON_LOOK } from './season.mjs';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;


// ───────────────────────────── drawing ─────────────────────────────
// opts: forceNight (garden is resting), reduceMotion (no shake, flash or flicker), colorblind (hazards get a black/white outline)
// The pause card over a run: what happened, and what each key does (see pauseRun in runner.mjs).
export function drawPause(cv, g) {
  const BG = 0x161b22, rows = Math.floor(cv.h / 2), opts = pauseOptions(g);
  const lines = opts.map(o => `${o.key.padEnd(7)} ${o.label}`), title = String(g.paused);
  const w = Math.min(cv.w - 2, Math.max(title.length, ...lines.map(l => l.length)) + 4), h = lines.length + 4;
  const x0 = Math.floor((cv.w - w) / 2), y0 = Math.max(0, Math.floor((rows - h) / 2));
  cv.dim(0.4);
  cv.rect(x0, y0 * 2, w, h * 2, BG);
  cv.rect(x0, y0 * 2, w, 1, GOLD); cv.rect(x0, (y0 + h) * 2 - 1, w, 1, GOLD);
  cv.rect(x0, y0 * 2, 1, h * 2, GOLD); cv.rect(x0 + w - 1, y0 * 2, 1, h * 2, GOLD);
  cv.text(x0 + 2, y0 + 1, title.slice(0, w - 4), GOLD, BG);
  lines.forEach((l, i) => cv.text(x0 + 2, y0 + 3 + i, l.slice(0, w - 4), i === 0 ? WHITE : MUTED, BG));
}

export function drawGame(cv, g, now, { forceNight = false, reduceMotion = false, colorblind = false } = {}) {
  const W = cv.w, H = cv.h >> 1, gY = cv.h - 6, ch = g.ch, [cw, chh] = charSize(g);
  cv.ox = g.shake > 0 && !reduceMotion ? (hash(Math.floor(now / 40)) % 3) - 1 : 0; // deterministic shake
  const sk = drawWorld(cv, g.cam, now, gY, { forceNight, gardenPlants: g.garden, season: g.season });
  for (const s of g.streaks) cv.rect(s.x, s.y, s.len, 1, lerp(sk.bot, 0xffffff, 0.6), '-');
  const fr = Math.floor(now / 140) % 2;
  for (const e of g.ents) {
    if (e.type === 'web') {
      const cx = e.x + 5, cy = e.y + 4, col = lerp(sk.bot, 0xf0f6fc, 0.85);
      for (let a = 0; a < 8; a++) for (let r = 1; r <= 5; r++) cv.px(cx + Math.cos(a * 0.785) * r, cy + Math.sin(a * 0.785) * r * 0.8, col, '#');
      for (const r of [2.5, 4.5]) cv.ring(cx, cy, r, col, '#');
      for (let y = TOP; y < e.y; y++) if (y % 2) cv.px(cx, y, scale(col, 0.7), '|');
      continue;
    }
    if (e.type === 'power') {
      const P = POWERS[e.kind], [pw, ph] = [P.spr[0].length, P.spr.length];
      cv.ring(e.x + 3, e.y + 3, 4.6, Math.floor(now / 150) % 2 ? 0xffffff : 0x9fd4ff, 'o');
      cv.sprite(P.spr, e.x + 3 - pw / 2 + 0.5, e.y + 3 - ph / 2 + 0.5, P.pal);
      continue;
    }
    if (e.type === 'spider') for (let y = e.anchor; y < e.y; y++) cv.px(e.x + 4, y, lerp(sk.bot, 0xffffff, 0.6), '|');
    const A = ART[e.type];
    if (isGood(e) && Math.floor(now / 200 + e.x) % 5 === 0) cv.px(e.x - 1, e.y - 1, 0xffffff, '\''); // sparkle
    const spr = A.frames[(fr + (e.t * 3 | 0)) % A.frames.length];
    if (colorblind && isHazard(e)) cv.outline(spr, e.x, e.y);
    cv.sprite(spr, e.x, e.y, A.pal);
  }
  for (const q of g.parts) cv.px(q.x, q.y, q.col, '*');
  if (g.pulseFx > 0) { const r = ch.radius * (1 - g.pulseFx / 0.35) + 2; cv.ring(g.px + cw / 2, g.py + chh / 2, r, 0xd2b8ff); cv.ring(g.px + cw / 2, g.py + chh / 2, r * 0.75, ch.trail); }
  const blink = g.inv > 0 && g.dashT <= 0 && Math.floor(now / 80) % 2;
  if (!blink || g.over) {
    let pal = ch.pal;
    if (g.fx.boost > 0 && !reduceMotion && Math.floor(now / 70) % 2) { pal = {}; for (const k in ch.pal) pal[k] = [lerp(ch.pal[k][0], 0xffffff, 0.5), ch.pal[k][1]]; }
    if (g.stuck > 0) { pal = {}; for (const k in ch.pal) pal[k] = [lerp(ch.pal[k][0], 0xc9d1d9, 0.5), ch.pal[k][1]]; }
    cv.sprite(ch.frames[Math.floor(now / (g.stuck > 0 ? 300 : 80)) % 2], g.px, g.py, pal);
  }
  if (g.fx.shield > 0 && (g.fx.shield > 2.5 || Math.floor(now / 120) % 2)) cv.ring(g.px + cw / 2, g.py + chh / 2, Math.max(cw, chh) / 2 + 2, 0x7cc4ff, 'o');
  if (g.fx.magnet > 0 && Math.floor(now / 200) % 2) cv.ring(g.px + cw / 2, g.py + chh / 2, Math.max(cw, chh) / 2 + 5, scale(0xff7b7b, 0.8), '.');
  cv.ox = 0;
  if (g.flash > 0 && !reduceMotion) cv.wash(g.flashCol, g.flash / 0.25 * 0.45);
  for (const q of g.pops) if (q.y / 2 >= 3) cv.text(q.x - q.txt.length / 2, q.y / 2, q.txt, q.col);
  if (g.bannerT > 0 && g.banner && !g.over) drawBig(cv, g.banner.replace('YOUR ', ''), W / 2, Math.max(TOP + 4, gY / 2 - 12), BIOMES[g.biome % BIOMES.length].night ? 0xbdf4ff : 0xffe066, W >= 90 ? 2 : 1);
  drawHud(cv, g);
}

function drawHud(cv, g) {
  const W = cv.w, H = cv.h >> 1;
  cv.rect(0, 0, W, TOP, HUD_BG);
  const mult = multiplier(g);
  const left = ` SCORE ${String(g.score).padStart(6, '0')}   ${String(Math.floor(g.cam / PX)).padStart(5, ' ')} m   BEST ${String(Math.max(g.best, g.score)).padStart(6, '0')}`;
  cv.text(0, 0, left.slice(0, W - 1), WHITE, HUD_BG);
  const right = (g.combo > 1 ? `STREAK ${g.combo} x${mult}  ` : '') + `${g.ch.name} ${g.ch.ability} ${g.cd > 0 ? '…' : 'READY'} `;
  if (W - right.length > left.length + 1) cv.text(W - right.length, 0, right, g.combo > 1 ? 0xffd33d : MUTED, HUD_BG);
  const hn = Math.max(g.lives, g.ch.lives);
  for (let i = 0; i < hn; i++) cv.sprite(HEART, 1 + i * 6, 2, { R: [i < g.lives ? 0xff4d6d : 0x30363d, i < g.lives ? '<' : '.'] });
  const fx = [];
  if (g.fx.shield > 0) fx.push(`SHIELD ${Math.ceil(g.fx.shield)}`);
  if (g.fx.magnet > 0) fx.push(`MAGNET ${Math.ceil(g.fx.magnet)}`);
  if (g.fx.golden > 0) fx.push(`x2 ${Math.ceil(g.fx.golden)}`);
  if (g.fx.boost > 0) fx.push('BOOST');
  const fxs = fx.join('  '), info = ` ${BIOMES[g.biome % BIOMES.length].name.toLowerCase()} · ${Math.round(g.speed / PX * 3.6)} km/h `;
  cv.text(6 * hn + 2, 1, info.slice(0, Math.max(0, W - 6 * hn - 4 - fxs.length)), MUTED, HUD_BG);
  if (fxs) cv.text(W - fxs.length - 1, 1, fxs, 0x79c0ff, HUD_BG);
  if (g.msgT > 0 && g.msg) cv.textC(3, ` ${g.msg} `, 0x0d1117, GOLD);
  cv.rect(0, cv.h - 2, W, 2, HUD_BG);
  cv.text(0, H - 1, ` arrows / wasd / hjkl fly · space ${g.ch.ability} · p pause · q quit `.slice(0, W - 1), MUTED, HUD_BG);
}

export function drawGameOver(cv, g, now, info, opts = {}) {
  g.msgT = 0;
  drawGame(cv, g, now, opts);
  cv.dim(0.35);
  const W = cv.w, H = cv.h >> 1, y0 = Math.max(4, Math.floor(H / 2) - 7);
  drawBig(cv, 'GAME OVER', W / 2, y0 * 2, 0xff7b9c, W >= 70 ? 2 : 1);
  const lines = [
    [`score ${g.score}`, WHITE],
    [`${Math.floor(g.cam / PX)} m flown · reached ${BIOMES[g.biome % BIOMES.length].name.toLowerCase()}`, MUTED],
    [`pollen ${g.caught} · close calls ${g.nearMiss} · smashed ${g.smashed}`, MUTED],
    [`+${info.nectar} nectar for your garden`, GREEN],
  ];
  if (info.daily) lines.push([`daily best ${info.daily.best}${info.daily.newBest ? ' (new!)' : ''}`, 0x79c0ff]);
  for (const a of info.unlocked || []) lines.push([`trophy: ${a.name}`, GOLD]);
  lines.unshift(info.newBest && Math.floor(now / 400) % 2 ? [`★ NEW BEST for ${g.ch.name}! ★`, 0xffd33d] : [' ', 0]);
  lines.forEach(([s, c], i) => cv.textC(y0 + 7 + i, ` ${s} `, c, 0x161b22));
  cv.textC(y0 + 8 + lines.length, ' enter play again · c change character · q back ', 0x0d1117, GOLD);
}

// opts: daily (bool), dailyBest, colours {charId: index}, nextCost (nectar for the next colour, or null), nectar,
// pests (on the bed the run flies over), beds (how many a run can fly over: b switches)
export function drawSelect(cv, sel, now, bests, bedName, opts = {}) {
  const colours = opts.colours || {};
  const W = cv.w, H = cv.h >> 1, gY = cv.h - 6;
  drawWorld(cv, now / 30, now, gY, {}); // the world scrolls behind the menu
  const tk = W >= 100 && H >= 40 ? 3 : 2;
  drawBig(cv, 'BUGPATCH', W / 2, 2, 0x7ee787, tk);
  const tY = (2 + 5 * tk + 2 + 1) >> 1;
  cv.textC(tY, ` an endless flight over the garden ${bedName} grew `, 0x0d1117, GOLD);
  if (opts.pests) cv.textC(tY + 1, ` ${plural(opts.pests, 'pest')} in ${bedName}: catch them in flight `, 0x0d1117, 0x9be564);
  const n = CHARS.length, cardW = Math.min(36, Math.floor((W - 4) / n) - 2), one = cardW < 22;
  const cards = one ? [sel] : CHARS.map((_, i) => i), cw = one ? Math.min(W - 4, 36) : cardW;
  const sh = Math.max(...CHARS.map(q => q.frames[0].length)), sw = Math.max(...CHARS.map(q => q.frames[0][0].length));
  const cy = tY + 2, kk = cw >= sw * 2 + 2 && H - cy >= sh + 10 ? 2 : 1, chh = Math.min(Math.ceil(sh * kk / 2) + 9, H - cy - 2);
  const total = cards.length * cw + (cards.length - 1) * 2, x0 = Math.floor((W - total) / 2);
  cards.forEach((ci, k) => {
    const c = CHARS[ci], x = x0 + k * (cw + 2), on = ci === sel;
    cv.rect(x, cy * 2, cw, chh * 2, on ? 0x1c2333 : 0x0d1117);
    if (on) { cv.rect(x, cy * 2, cw, 1, GOLD); cv.rect(x, (cy + chh) * 2 - 1, cw, 1, GOLD); cv.rect(x, cy * 2, 1, chh * 2, GOLD); cv.rect(x + cw - 1, cy * 2, 1, chh * 2, GOLD); }
    const [w0, h0] = [c.frames[0][0].length, c.frames[0].length], bob = on ? Math.round(Math.sin(now / 200) * 1.5) : 0;
    cv.sprite(c.frames[Math.floor(now / (on ? 90 : 300)) % 2], x + cw / 2 - w0 * kk / 2, cy * 2 + 2 + (sh - h0) * kk + bob, skinPal(c.pal, colours[c.id] || 0), false, kk);
    const ty = cy + 1 + Math.ceil(sh * kk / 2) + 1;
    cv.text(x + 2, ty, c.name, on ? 0xffe066 : WHITE, null);
    cv.text(x + 2 + c.name.length + 1, ty, c.species, MUTED, null);
    cv.text(x + cw - c.ability.length - 2, ty, c.ability, 0x79c0ff, null);
    cv.text(x + 2, ty + 1, c.desc.slice(0, cw - 3), MUTED, null);
    [['SPEED', c.stats.speed], ['POWER', c.stats.power], ['LIVES', c.stats.lives]].forEach(([lab, v], j) => {
      const yy = ty + 2 + j; if (yy >= cy + chh - 1) return;
      cv.text(x + 2, yy, lab, MUTED, null);
      for (let s = 0; s < 5; s++) cv.rect(x + 9 + s * 3, yy * 2, 2, 2, s < v ? (on ? 0x56d364 : 0x2ea043) : 0x30363d);
    });
    if (cy + chh - 1 > ty + 5) cv.text(x + 2, cy + chh - 1, `best ${bests[c.id] || 0}`, on ? GOLD : MUTED, null);
  });
  if (opts.daily) cv.textC(H - 3, ` DAILY RUN · the same course for everyone today · today's best ${opts.dailyBest || 0} `, 0x0d1117, 0x79c0ff);
  cv.rect(0, cv.h - 2, W, 2, HUD_BG);
  const cur = COLOURS[colours[CHARS[sel].id] || 0].name, next = opts.nextCost == null ? 'all colours owned' : `u unlock ${opts.nextCost} nectar`;
  const bedKey = opts.beds > 1 ? ' · b bed' : '';
  cv.text(0, H - 1, ` ← → choose · enter fly${bedKey} · tab daily: ${opts.daily ? 'on' : 'off'} · c colour ${cur} · ${next} · q back `.slice(0, W - 1), MUTED, HUD_BG);
}

// A full-screen list page: a title bar, rows, and a footer of keys.
function drawPage(cv, title, rows, foot) {
  const W = cv.w, H = cv.h >> 1;
  cv.rect(0, 0, W, cv.h, 0x0d1117);
  cv.rect(0, 0, W, 2, HUD_BG);
  cv.text(1, 0, title.slice(0, W - 2), GOLD, HUD_BG);
  rows.forEach(([text, fg, x = 2], i) => { const y = 2 + i; if (y < H - 1) cv.text(x, y, text.slice(0, Math.max(0, W - x - 1)), fg, null); });
  cv.rect(0, cv.h - 2, W, 2, HUD_BG);
  cv.text(0, H - 1, foot.slice(0, W - 1), MUTED, HUD_BG);
}

// The trophy shelf (page 0: every achievement, got or not) and the record (page 1: "pressed flowers").
export function drawTrophies(cv, tr, record = null, page = 0) {
  const foot = record ? ' [tab] shelf / pressed flowers · any key: back to the garden ' : ' any key: back to the garden ';
  if (!record || page % 2 === 0) {
    const rows = tr.list.map(a => [`${a.got ? '*' : '.'} ${a.name}`.padEnd(18) + '  ' + a.desc, a.got ? GOLD : MUTED]);
    return drawPage(cv, `trophy shelf · ${tr.got} / ${tr.total}`, rows, foot);
  }
  const r = record;
  drawPage(cv, 'pressed flowers · everything you have grown', [
    [`best streak ${plural(r.bestStreak, 'day')} · ${plural(r.activeDays, 'active day')} · ${plural(r.blooms, 'bloom')} · ${r.harvested} fruit harvested · ${plural(r.pestsCaught, 'pest')} caught`, WHITE],
    ['', MUTED],
    ...r.beds.map(b => [`${b.name.padEnd(24).slice(0, 24)}  ${(b.first && b.first !== b.last ? `${b.first} → ` : '') + (b.last || '').padEnd(10)}  ${plural(b.blooms, 'bloom')} · ${b.harvested} harvested`, WHITE]),
  ], foot);
}

// The nectar shop for one bed: ↑↓ choose, ←→ bed, enter buys (src/living.mjs shopOffers).
export function drawShop(cv, { bed, offers, sel, nectar, msg }) {
  const rows = offers.map((o, i) => [`${i === sel ? '>' : ' '} ${o.label.padEnd(52)} ${String(o.cost || '-').padStart(4)}${o.ok ? '' : `   ${o.why}`}`, o.ok ? (i === sel ? GOLD : WHITE) : MUTED]);
  if (msg) rows.push(['', MUTED], [msg, GREEN]);
  drawPage(cv, `nectar shop · ${nectar} nectar · bed: ${bed}`, rows, ' ↑↓ choose · ←→ bed · enter buy · q back ');
}

// ───────────────────────────── garden ─────────────────────────────
function drawSky(cv, y0, h, night, t, weather) {
  for (let y = y0; y < y0 + h; y++) {
    const f = (y - y0) / Math.max(1, h - 1);
    cv.rect(0, y, cv.w, 1, night ? lerp(0x0b1026, 0x1f2a4d, f) : lerp(0x4aa3df, 0xbfe6ff, f));
  }
  if (night) {
    for (let i = 0; i < cv.w * h / 40; i++) {
      const r = hash(i + 7), x = r % cv.w, y = y0 + (r >>> 8) % h;
      if (Math.floor(t / 700 + i) % 9) cv.px(x, y, (r & 1) ? 0xc9d1d9 : 0x6e7681, '.');
    }
  } else {
    const n = weather == null ? 2 : weather < 50 ? 1 : weather < 80 ? 3 : 5;
    const col = weather != null && weather >= 80 ? 0x9aa4ae : 0xffffff;
    for (let i = 0; i < n; i++) {
      const span = cv.w + 12, x = ((hash(i + 3) % span) + t / (900 + i * 300)) % span - 10;
      cv.sprite(CLOUD, Math.round(x), y0 + 1 + (hash(i + 11) % Math.max(1, h - 4)), { w: [col, '~'] });
    }
  }
}
const PLANT_W = 5; // a plant sprite's width; beds space plants this far apart
const APHID = 0x9be564, WILT = 0xc08a4a;
function drawPlant(cv, p, x, groundY, wilted = false, pest = false) {
  const st = clamp(Math.floor(p.g), 0, RIPE);
  const spr = PLANT[st];
  cv.sprite(spr, x, groundY - spr.length, plantPal(p.v, wilted ? 1 : 0));
  if (pest) for (let k = 0; k < 2; k++) cv.px(x + 1 + 2 * k, groundY - Math.min(spr.length, 3) + k, APHID, '`'); // aphids on the stem
}

// The activity heatmap's shades, none → busiest (levels from src/living.mjs heatmap()).
export const HEAT = [0x1b2430, 0x0e4429, 0x006d32, 0x26a641, 0x39d353]; // on a dark page (the browser panel)
// On the garden's sky: GitHub's light shades, and empty days in a checker of two pale tints so the calendar's
// squares show even before there is any green in it.
export const SKY_HEAT = [0xebedf0, 0x9be9a8, 0x40c463, 0x30a14e, 0x216e39], SKY_HEAT_ALT = 0xd6dbe1;
export const HEATMAP_MIN_W = 40; // narrower panes keep the room for the beds
// One square pixel a day, a column a week (oldest first), on a dark panel.
function drawHeatmap(cv, hm, x, y) {
  const weeks = Math.ceil(hm.days.length / 7);
  hm.days.forEach((d, i) => {
    const wx = Math.floor(i / 7), dy = i % 7;
    cv.px(x + wx, y + dy, d.level || (wx + dy) % 2 === 0 ? SKY_HEAT[d.level] : SKY_HEAT_ALT, '#');
  });
  cv.text(x + weeks + 1, y >> 1, `${weeks} weeks`, HUD_BG);
}
// What the season sends down the sky: a slow drift, the same at the same moment in every window.
function drawSeason(cv, look, y0, h, t) {
  if (!look.particle) return;
  for (let i = 0; i < cv.w * h / 30; i++) {
    const r = hash(i + 101), x = (r % cv.w + Math.sin(t / 2000 + i) * 2 + cv.w) % cv.w, y = y0 + ((r >>> 10) % h + t / (700 + (r & 255) * 4)) % h;
    cv.px(Math.round(x), Math.floor(y), look.particle, look.ch);
  }
}

// The garden's keys, with how soon each is dropped when the pane is narrow (higher goes first; 0 always stays).
const GARDEN_KEYS = (pg, pages) => [
  ['[b] play', 0], ['[h] harvest', 1], ['[$] shop', 2], ['[t] trophies', 3], [`[tab] beds ${pg + 1}/${pages}`, 4],
  ['[n] preview night', 6], ['[m] sound', 1], ['[M] music', 1], ['[q] quit', 0],
];
// As many keys as fit in `w` columns, in their order, dropping the most droppable first.
function fitKeys(w, keys) {
  const line = ks => ` ${ks.map(([k]) => k).join('  ')} `;
  let ks = keys;
  while (line(ks).length > w && ks.some(([, p]) => p > 0)) {
    const worst = Math.max(...ks.map(([, p]) => p));
    ks = ks.filter(([, p], i) => !(p === worst && i === ks.findIndex(([, q]) => q === worst)));
  }
  return line(ks).slice(0, w);
}

// Text wider than `width`: it ticks slowly across (the start, then the rest), or with `still` (reduce motion)
// ends in an ellipsis. `ell` is the ellipsis to use (ASCII panes get '~').
export const TICKER_CPS = 3; // characters per second
const TICKER_GAP = '   ';
const TICKER_MIN = 6; // narrower than this after the status, the whole label ticks instead
export function ticker(text, width, now, { still = false, ell = '…' } = {}) {
  if (text.length <= width) return text;
  if (still || width < 2) return text.slice(0, Math.max(0, width - 1)) + ell;
  const loop = text + TICKER_GAP, i = Math.floor(now / 1000 * TICKER_CPS) % loop.length;
  return (loop + loop).slice(i, i + width);
}

export function drawGarden(cv, view, now, page, banner) {
  const tick = { still: !!view.reduceMotion, ell: view.ascii ? '~' : '…' };
  const W = cv.w, H = cv.h >> 1;
  const night = view.night;
  const cu = view.usage && view.usage.resetsAt > now ? view.usage : null;
  // background: sky over everything, ground band at bottom
  drawSky(cv, 0, cv.h, !!night, now, cu ? cu.pct : null);
  // HUD
  cv.rect(0, 0, W, 2, HUD_BG);
  const tot = view.totals;
  cv.text(1, 0, 'bugpatch', GREEN, HUD_BG);
  const tro = view.trophies ? `trophies ${view.trophies.got}/${view.trophies.total}` : '';
  const hud = `seeds ${tot.seeds} · water ${tot.water} · sun ${tot.sun} · compost ${tot.compost} · nectar ${view.nectar}`;
  const hx = Math.max(11, W - hud.length - 1);
  if (tro && hx >= 11 + tro.length + 2) cv.text(11, 0, tro, GOLD, HUD_BG);
  cv.text(hx, 0, hud.slice(0, Math.max(0, W - hx - 1)), MUTED, HUD_BG);
  // sky band: sun/moon + countdown, the season, the heatmap and streak
  const look = SEASON_LOOK[view.season] || SEASON_LOOK.summer;
  const slots = Math.max(MAX_PLANTS, ...view.beds.map(b => b.slots || 0));
  const PW = Math.max(28, 3 + slots * PLANT_W), PH = 8, gap = 2, RG = 1; // a bed's size in cells; RG: blank rows between bed rows
  const skyRows = clamp(H - 2 - PH, 3, 6), sy = 2, msgRow = Math.min(5, skyRows - 1); // a short pane gives up sky, not beds
  drawSeason(cv, look, 2, (1 + skyRows) * 2 - 2, now);
  if (skyRows >= 4) cv.sprite(MASCOT_MINI, 2, 3, MASCOT.pal); // Patch keeps watch over the garden
  // The heatmap (a column a week, so 16 weeks always fit from HEATMAP_MIN_W up), unless the night's countdown
  // needs the room.
  const heatX = MASCOT_MINI[0].length + 4, hw = Math.ceil(((view.heatmap || {}).days || []).length / 7);
  const clear = !night || heatX + hw + 2 < W / 2 - bigTextWidth(fmtCountdown(night.until - now)) / 2;
  if (view.heatmap && clear && W >= HEATMAP_MIN_W && skyRows >= 5) drawHeatmap(cv, view.heatmap, heatX, 3);
  if (night) {
    cv.sprite(MOON, W - 9, sy + 2, BASE);
    const left = night.until - now;
    drawBig(cv, fmtCountdown(left), W / 2, sy + 2, 0xffe08a, 1, null);
    cv.textC(msgRow, ` night · ${night.agent} is out of tokens · dawn at ${fmtClock(night.until)} (in ${fmtDur(left)}) `, 0xc9d1d9, 0x161b33);
  } else {
    cv.sprite(SUN, W - 9, sy + 2, BASE);
    const st = view.streak, season = view.season ? `${view.season} · ` : '';
    const msg = cu ? ` codex has used ${Math.round(cu.pct)}% · resets ${new Date(cu.resetsAt).toLocaleDateString([], { month: 'short', day: 'numeric' })} `
      : st && st.n ? ` ${season}streak ${plural(st.n, 'day')} · ×${+st.mult.toFixed(2)} · dew ${st.dew} `
        : ` ${season}your agents tend the garden while they work `;
    cv.textC(msgRow, msg, 0x0d1117, null);
  }
  // beds
  const beds = view.beds;
  const perRow = Math.max(1, Math.floor((W - 2 + gap) / (PW + gap)));
  const rowsAvail = Math.max(0, Math.floor((H - 1 - (1 + skyRows) + RG) / (PH + RG)));
  const perPage = Math.max(1, perRow * rowsAvail);
  const pages = Math.max(1, Math.ceil(beds.length / perPage));
  const pg = page % pages;
  const shown = beds.slice(pg * perPage, pg * perPage + perPage);
  const usedW = Math.min(perRow, Math.max(1, shown.length)) * (PW + gap) - gap;
  const x0 = Math.max(0, Math.floor((W - usedW) / 2));
  // centre the beds in the space under the sky (a tall pane shouldn't strand them at the top)
  const bedRows = Math.min(Math.max(1, rowsAvail), Math.ceil(shown.length / perRow));
  const top = 1 + skyRows + Math.max(0, Math.floor((H - 1 - (1 + skyRows) - (bedRows * (PH + RG) - RG)) / 2));
  if (!beds.length) {
    cv.textC(top + 2, ' no agent activity found yet ', WHITE, 0x161b22);
    if (view.lookedIn) cv.textC(top + 3, ` looked in ${view.lookedIn} `, MUTED, 0x161b22);
    cv.textC(top + 4, ' run an agent, or: bugpatch emit prompt ', MUTED, 0x161b22);
  }
  shown.forEach((b, i) => {
    const col = i % perRow, row = Math.floor(i / perRow);
    const x = x0 + col * (PW + gap), y = top + row * (PH + RG); // y in cell rows
    if (y + PH > H - 1) return;
    cv.rect(x, y * 2, PW, 2, PLANK);
    const pests = b.pests ? `${plural(b.pests, 'pest')} ` : ''; // on the name plank: the soil row says wilting
    cv.text(x, y, (' ' + b.name).slice(0, PW - 1 - pests.length).padEnd(PW - pests.length), 0xf0d9b5, PLANK);
    if (pests) cv.text(x + PW - pests.length, y, pests, APHID, PLANK);
    const groundPx = (y + PH - 1) * 2 - 2; // soil occupies last 2px above status row
    cv.rect(x, groundPx, PW, 1, look.grass || GRASS); cv.rect(x, groundPx + 1, PW, 1, SOIL);
    b.plants.forEach((p, j) => drawPlant(cv, p, x + 2 + j * PLANT_W, groundPx, b.wilting > 0, j < (b.pests || 0)));
    if (night) for (let f = 0; f < 3; f++) {
      const r = hash(i * 31 + f), fx = x + (r % PW) + Math.round(Math.sin(now / 900 + f) * 2), fy = y * 2 + 3 + ((r >>> 9) % 8) + Math.round(Math.cos(now / 1100 + f));
      if (Math.floor(now / 400 + f) % 3) cv.px(fx, fy, 0xfff27a, '+');
    }
    const status = b.status;
    const sc = b.wilting ? WILT : status.startsWith('working') ? GREEN : status === 'needs you' ? PINK : status.startsWith('resting') ? 0x79c0ff : MUTED;
    cv.rect(x, (y + PH - 1) * 2, PW, 2, SOIL_DK);
    const right = b.fruit && !b.wilting ? `${b.fruit} ripe ` : ''; // a wilting bed's fruit is rotting
    // the latest agent with its status, then the others that worked here (ticking across when they don't fit)
    const base = ` ${b.agent || '?'} · ${status}`, room = PW - right.length;
    const names = (b.agents || []).filter(a => a !== b.agent).map(a => `+${a}`).join(' ');
    const left = b.wilting ? ` wilting · ${b.wilting} days quiet`
      : !names ? base : room - base.length > TICKER_MIN ? `${base} ${ticker(names, room - base.length - 1, now, tick)}` : ticker(`${base} ${names}`, room, now, tick);
    cv.text(x, y + PH - 1, left.slice(0, PW - right.length).padEnd(PW - right.length) + right, sc, SOIL_DK);
  });
  // footer
  cv.rect(0, (H - 1) * 2, W, 2, HUD_BG);
  cv.text(0, H - 1, fitKeys(W - 1, GARDEN_KEYS(pg, pages)), MUTED, HUD_BG);
  const lt = view.longTurn, many = lt && lt.agents.length > 1;
  const offer = !banner && lt ? `${lt.agents.join(' + ')} ${many ? 'are on long turns' : 'is on a long turn'} (${fmtDurShort(lt.ms)}): press b to play` : null;
  const line = banner || offer || view.harvest || view.update;
  if (line) cv.textC(top - 1, ` ${ticker(line, W - 4, now, tick)} `, 0x0d1117, GOLD);
}


// Panes too small for any screen: one line of text, nothing that could wrap.
export function drawTiny(cv, msg) {
  cv.rect(0, 0, cv.w, cv.h, HUD_BG);
  cv.text(0, 0, msg.slice(0, Math.max(0, cv.w - 1)), GOLD, HUD_BG);
}
