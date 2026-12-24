// bugpatch: the endless flyer. Pure game logic, no drawing, no I/O. Browser-safe.
// All randomness goes through g.rng so a seeded run replays exactly.
import { clamp, hash } from './canvas.mjs';
import { CHARS, ART, POWERS } from './art.mjs';
import { BIOMES, biomeIdx, biomeAt } from './world-draw.mjs';

export { CHARS };
const rnd = (g, a, b) => a + g.rng() * (b - a);

export const TOP = 6; // HUD pixels
export const PX = 8;  // world px per metre
// The bed's pests come along as aphids to catch: the first after APHID_FIRST world px, then one every
// APHID_EVERY. Placed without g.rng, so pests never change a seeded (daily) course.
const APHID_FIRST = 200, APHID_EVERY = 500;
// opts: the bed's pests (aphids to catch, and on its first plants), wilting (its plants droop), the season.
export function newGame(ci, realPlants, bedName, best, rng = Math.random, { pests = 0, wilting = false, season = 'summer' } = {}) {
  const ch = CHARS[ci];
  return {
    rng, ch, bedName, garden: realPlants.map((r, i) => ({ g: Math.max(2, r.g), v: r.v, wilt: wilting, pest: i < pests })),
    pests, season, aphids: 0, aphidsSpawned: 0,
    ents: [], parts: [], pops: [], streaks: [],
    px: 10, py: 0, vx: 0, vy: 0, placed: false, ix: 0, iy: 0, ixT: 0, iyT: 0,
    lives: ch.lives, maxLives: Math.max(ch.lives, 6), inv: 0, cd: 0, dashT: 0, pulseFx: 0, stuck: 0,
    score: 0, distPts: 0, cam: 0, speed: 24, combo: 0, comboT: 0, best: best || 0, caught: 0, nearMiss: 0, smashed: 0, picked: 0, maxCombo: 0,
    biome: 0, nextPat: 40, nextPower: 700, fx: { shield: 0, magnet: 0, golden: 0, boost: 0 }, flash: 0, flashCol: 0xffffff, shake: 0,
    t: 0, over: false, paused: null, msg: 'fly! grab glowing pollen · dodge anything with a stinger', msgT: 4, assistCd: 0, W: 80, gY: 40, banner: null, bannerT: 0,
  };
}
export const charSize = g => [g.ch.frames[0][0].length, g.ch.frames[0].length];
function say(g, s, t = 2.5) { g.msg = s; g.msgT = t; }
function pop(g, x, y, txt, col = 0xffffff, life = 0.9) { g.pops.push({ x, y, txt, col, life }); }
function burst(g, x, y, col, n = 8, sp = 14) { for (let i = 0; i < n; i++) { const a = g.rng() * 6.283, s = rnd(g, sp * 0.4, sp); g.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7, life: rnd(g, 0.25, 0.6), col }); } }
const HAZARDS = new Set(['wasp', 'spider', 'bramble', 'frog', 'moth', 'scorpion', 'hail', 'pigeon']), GOOD = new Set(['pollen', 'nectar', 'star', 'aphid']);
export const isHazard = e => HAZARDS.has(e.type);
export const isGood = e => GOOD.has(e.type);
const HURT_MSG = {
  wasp: 'stung by a wasp', spider: 'bitten by a spider', bramble: 'scratched by thorns', frog: 'caught by a frog',
  moth: 'swarmed by moths', scorpion: 'stung by a scorpion', hail: 'hit by hail', pigeon: 'bumped by a pigeon',
};
export const multiplier = g => Math.min(5, 1 + Math.floor(g.combo / 5)) * (g.fx.golden > 0 ? 2 : 1);
function entSize(e) { if (e.type === 'power') return [7, 7]; if (e.type === 'web') return [11, 9]; const f = ART[e.type].frames[0]; return [f[0].length, f.length]; }
export function addEntity(g, type, x, y, extra = {}) { const e = { type, x, y, t: 't' in extra ? 0 : rnd(g, 0, 1), vx: 0, vy: 0, ...extra }; [e.w, e.h] = entSize(e); g.ents.push(e); return e; }

// spawn patterns: what the world throws at you next
function spawnPattern(g) {
  const W = g.W, gY = g.gY, x0 = W + 4, d = clamp(g.cam / 16000, 0, 1), bm = biomeAt(g.cam + W);
  const midY = () => rnd(g, TOP + 6, gY - 14);
  const pollenLine = (x, y, n, amp = rnd(g, 0, 6), kind = 'pollen') => { const ph = rnd(g, 0, 6); for (let i = 0; i < n; i++) addEntity(g, kind, x + i * 6, y + Math.sin(ph + i * 0.7) * amp); };
  const roll = g.rng();
  let len = 0;
  if (roll < 0.22) { const n = 6 + (g.rng() * 5 | 0); pollenLine(x0, midY(), n); if (g.rng() < 0.3) addEntity(g, 'nectar', x0 + n * 6 + 4, midY()); len = n * 6; }
  else if (roll < 0.40) { // wasp squad
    const n = 1 + (g.rng() * (1 + d * 3) | 0);
    for (let i = 0; i < n; i++) addEntity(g, 'wasp', x0 + i * 14, midY(), { vx: -rnd(g, 8, 18 + d * 20), amp: rnd(g, 2, 6), base: 0 });
    pollenLine(x0 + 6, midY(), 5); len = n * 14;
  } else if (roll < 0.55) { // bramble with pollen arc over it
    const n = 1 + (g.rng() < d ? 1 : 0);
    for (let i = 0; i < n; i++) addEntity(g, 'bramble', x0 + i * 11, gY - 8 + 1);
    for (let i = 0; i < 7; i++) addEntity(g, 'pollen', x0 - 10 + i * 5, gY - 14 - Math.sin(i / 6 * Math.PI) * 10);
    len = 30;
  } else if (roll < 0.68) { // spider on a thread
    addEntity(g, 'spider', x0, TOP, { anchor: TOP, span: rnd(g, 10, gY - TOP - 18), sp: rnd(g, 1.2, 2.2) });
    if (g.rng() < 0.6) addEntity(g, 'star', x0 + 2, gY - 20);
    len = 20;
  } else if (roll < 0.78) { addEntity(g, 'web', x0, rnd(g, TOP + 4, gY - 18)); pollenLine(x0 + 16, midY(), 4); len = 24; }
  else if (roll < 0.88 && bm.water) { addEntity(g, 'frog', x0, gY - 7 + 1, { home: gY - 7 + 1 }); pollenLine(x0 - 4, gY - 22, 5, 2); len = 24; }
  else if (roll < 0.88 && bm.desert) { // scorpions scuttle along the sand
    const n = 1 + (g.rng() < 0.3 + d * 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) addEntity(g, 'scorpion', x0 + i * 16, gY - 6 + 1, { vx: -rnd(g, 6, 14 + d * 10) });
    pollenLine(x0, gY - 16, 5, 2); len = 20 + n * 16;
  } else if (roll < 0.88 && bm.snow) { // hail falls ahead of you
    const n = 3 + (g.rng() * (2 + d * 3) | 0);
    for (let i = 0; i < n; i++) addEntity(g, 'hail', x0 + i * 9, TOP - rnd(g, 0, 14), { vy: rnd(g, 14, 22 + d * 10) });
    pollenLine(x0 + 4, midY(), 6); len = n * 9;
  } else if (roll < 0.88 && bm.roof) { // pigeons swoop in waves
    const n = 1 + (g.rng() * (1 + d * 2) | 0);
    for (let i = 0; i < n; i++) addEntity(g, 'pigeon', x0 + i * 12, 0, { vx: -rnd(g, 14, 24 + d * 12), base: midY(), amp: rnd(g, 6, 12) });
    pollenLine(x0 + 8, midY(), 5); len = n * 12 + 10;
  }
  else if (roll < 0.88 && bm.night) { for (let i = 0; i < 4 + d * 4; i++) addEntity(g, 'moth', x0 + i * 6, midY(), { vx: -rnd(g, 10, 22) }); len = 28; }
  else { // gauntlet: pollen threads the gap between a spider and a bramble
    addEntity(g, 'bramble', x0, gY - 8 + 1); addEntity(g, 'spider', x0 + 22, TOP, { anchor: TOP, span: gY * 0.35, sp: 1.6 });
    pollenLine(x0 - 6, (TOP + gY) / 2, 8, 3); len = 50;
  }
  g.nextPat = len + lerpN(52, 26, d) + rnd(g, 0, 24);
}
const lerpN = (a, b, t) => a + (b - a) * t;
function spawnPower(g, kind) {
  const pool = Object.entries(POWERS).filter(([k]) => !(k === 'heart' && g.lives >= g.maxLives));
  if (!kind) { let r = g.rng() * pool.reduce((a, [, p]) => a + p.w, 0); for (const [k, p] of pool) { r -= p.w; if (r <= 0) { kind = k; break; } } }
  addEntity(g, 'power', g.W + 6, rnd(g, TOP + 6, g.gY - 16), { kind: kind || 'shield' });
}
function addScore(g, base, x, y, col) {
  const mult = multiplier(g);
  g.score += base * mult;
  pop(g, x, y, `+${base * mult}`, col || (mult > 1 ? 0xffd33d : 0xffffff));
}
function hurt(g, why) {
  if (g.inv > 0 || g.dashT > 0 || g.fx.boost > 0) return;
  const [cw, ch] = charSize(g);
  if (g.fx.shield > 0) { g.fx.shield = 0; g.inv = 1; burst(g, g.px + cw / 2, g.py + ch / 2, 0x7cc4ff, 14, 16); say(g, 'shield blocked it!'); return; }
  g.lives--; g.inv = 1.6; g.shake = 0.4; g.flash = 0.25; g.flashCol = 0xff2d2d; g.combo = 0;
  pop(g, g.px + cw / 2, g.py - 2, 'OUCH!', 0xff4d6d, 1.1);
  burst(g, g.px + cw / 2, g.py + ch / 2, 0xff4d6d, 14, 16);
  say(g, g.lives > 0 ? `${why}! ${g.lives} ${g.lives === 1 ? 'heart' : 'hearts'} left` : why);
  if (g.lives <= 0) g.over = true;
}
function smash(g, e, label = 'SMASH') {
  e.dead = true; g.smashed++;
  burst(g, e.x + e.w / 2, e.y + e.h / 2, 0xffffff, 12, 18);
  addScore(g, 50, e.x, e.y - 2, 0x79c0ff); pop(g, e.x, e.y - 5, label, 0x79c0ff, 0.8);
}
function collect(g, e) {
  e.dead = true;
  if (e.type === 'aphid') { // no burst: particles draw on g.rng, and a pest must not change the course
    g.aphids++; addScore(g, 30, e.x, e.y - 2, 0x9be564);
    say(g, g.aphids < g.pests ? `aphid caught! ${g.pests - g.aphids} more on ${g.bedName}` : `${g.bedName} is free of pests!`);
    return;
  }
  g.caught++;
  g.combo = g.comboT > 0 ? g.combo + 1 : 1; g.comboT = 1.6; g.maxCombo = Math.max(g.maxCombo, g.combo);
  if (g.combo % 5 === 0 && g.combo <= 20) pop(g, e.x, e.y - 6, `STREAK x${Math.min(5, 1 + g.combo / 5)}`, 0xff7b9c, 1.2);
  const base = e.type === 'pollen' ? 10 : e.type === 'nectar' ? 25 : 100;
  burst(g, e.x + 1, e.y + 1, ART[e.type].pal[Object.keys(ART[e.type].pal)[0]][0], e.type === 'star' ? 16 : 5, 10);
  addScore(g, base, e.x, e.y - 2);
}
function applyPower(g, k) {
  say(g, POWERS[k].label); g.picked++;
  if (k === 'heart') g.lives = Math.min(g.maxLives, g.lives + 1);
  else if (k === 'shield') g.fx.shield = 15;
  else if (k === 'magnet') g.fx.magnet = 10;
  else if (k === 'golden') g.fx.golden = 12;
  else if (k === 'boost') { g.fx.boost = 3.5; g.flash = 0.2; g.flashCol = 0xffffff; }
}

// ───────────────────────────── input ─────────────────────────────
export function steer(g, dx, dy) {
  if (dx) { g.ix = dx; g.ixT = g.t + 0.2; }
  if (dy) { g.iy = dy; g.iyT = g.t + 0.2; }
}
export function ability(g) {
  if (g.cd > 0 || g.over) return;
  const ch = g.ch, [cw, chh] = charSize(g); g.cd = ch.cd;
  if (ch.ability === 'DASH') { g.dashT = 0.45; g.vx = 70; burst(g, g.px, g.py + chh / 2, ch.trail, 10, 10); }
  else if (ch.ability === 'ZIP') {
    const dir = (g.t < g.iyT ? g.iy : 0) || -1;
    for (let i = 0; i < 6; i++) g.parts.push({ x: g.px + cw / 2, y: g.py + chh / 2 + dir * -i * 2, vx: -10, vy: 0, life: 0.3, col: ch.trail });
    g.py = clamp(g.py + dir * 16, TOP, g.gY - chh); g.inv = Math.max(g.inv, 0.35);
  } else {
    g.pulseFx = 0.35; g.fx.magnet = Math.max(g.fx.magnet, 2);
    const cx = g.px + cw / 2, cy = g.py + chh / 2;
    for (const e of g.ents) if ((isHazard(e) || e.type === 'web') && e.type !== 'bramble' && Math.hypot(e.x + e.w / 2 - cx, (e.y + e.h / 2 - cy) * 1.2) < ch.radius) smash(g, e, 'POP');
  }
}
export function agentAssist(g, e) {
  if (g.over) return;
  const who = e.agent || 'agent';
  if (e.kind === 'edit' && g.assistCd <= 0) {
    g.assistCd = 12;
    for (let i = 0; i < 10; i++) addEntity(g, 'pollen', g.W + 4 + i * 5, (TOP + g.gY) / 2 + Math.sin(i * 0.6) * 8);
    say(g, `${who} edited a file → pollen trail!`, 3);
  }
  else if (e.kind === 'test_pass') { spawnPower(g, 'boost'); say(g, `${who}'s tests passed → DANDELION BOOST incoming!`, 3); }
  else if (e.kind === 'commit') { spawnPower(g, 'golden'); g.score += 250; pop(g, g.W / 2, TOP + 8, '+250 SHIPPED!', 0xffd33d, 2); say(g, `${who} committed → SHIPPED! +250`, 3); }
}

// ───────────────────────────── simulation ─────────────────────────────
export function stepGame(g, W, H2, dt) {
  const gY = H2 - 6; g.W = W; g.gY = gY; g.t += dt;
  const ch = g.ch, [cw, chh] = charSize(g);
  if (!g.placed) { g.px = Math.round(W * 0.15); g.py = (TOP + gY) / 2 - chh / 2; g.placed = true; }
  for (const k of ['inv', 'cd', 'dashT', 'pulseFx', 'flash', 'shake', 'assistCd', 'stuck', 'bannerT']) g[k] = Math.max(0, g[k] - dt);
  for (const k in g.fx) g.fx[k] = Math.max(0, g.fx[k] - dt);
  g.comboT -= dt; if (g.comboT <= 0) g.combo = 0;
  g.msgT -= dt;
  const fade = () => { // particles drift, score pops rise; both expire
    for (const q of g.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
    g.parts = g.parts.filter(q => q.life > 0);
    for (const q of g.pops) { q.y -= 7 * dt; q.life -= dt; }
    g.pops = g.pops.filter(q => q.life > 0);
  };
  if (g.over) return fade();

  // world speed: ramps up over the run, like any good endless runner
  g.speed = (34 + 58 * (1 - Math.exp(-g.t / 110))) * (g.fx.boost > 0 ? 2.2 : 1) * (g.dashT > 0 ? 1.4 : 1);
  const scroll = g.speed * dt;
  g.cam += scroll;
  g.distPts += scroll / PX; while (g.distPts >= 1) { g.distPts -= 1; g.score += g.fx.golden > 0 ? 2 : 1; }
  // biome milestones
  const bi = biomeIdx(g.cam + g.px);
  const nb = BIOMES.length;
  if (bi !== g.biome) { // a new area: banner and a bonus; every full lap of the world says so
    const name = BIOMES[bi % nb].name;
    g.biome = bi; g.banner = name; g.bannerT = 2.6; g.score += 200;
    say(g, `entering ${name.toLowerCase()} · +200`, 2.6);
    if (bi % nb === 0) say(g, `lap ${Math.floor(bi / nb) + 1}: faster! · +200`, 2.6);
  }

  // player
  const ix = g.t < g.ixT ? g.ix : 0, iy = g.t < g.iyT ? g.iy : 0, sp = ch.speed * (g.stuck > 0 ? 0.3 : 1), k = Math.min(1, dt * 10);
  if (g.dashT > 0) { g.vx = 55; g.vy += (iy * sp - g.vy) * k; g.parts.push({ x: g.px, y: g.py + chh / 2, vx: -30, vy: 0, life: 0.3, col: ch.trail }); }
  else { g.vx += (ix * sp - g.vx) * k; g.vy += (iy * sp * 0.9 - g.vy) * k; }
  g.px = clamp(g.px + g.vx * dt, 2, W * 0.55); g.py = clamp(g.py + g.vy * dt, TOP, gY - chh);
  if (g.dashT <= 0 && ix === 0 && g.px > W * 0.15) g.px -= 6 * dt; // drift back to home position
  if (g.fx.boost > 0 && g.rng() < 0.6) g.streaks.push({ x: W, y: rnd(g, TOP, gY), len: rnd(g, 4, 12), life: 0.5 });

  // spawning
  g.nextPat -= scroll; if (g.nextPat <= 0) spawnPattern(g);
  if (g.aphidsSpawned < g.pests && g.cam >= APHID_FIRST + g.aphidsSpawned * APHID_EVERY) {
    const span = gY - 14 - (TOP + 6);
    addEntity(g, 'aphid', W + 4, TOP + 6 + hash(g.aphidsSpawned + 1) % Math.max(1, span), { t: 0 });
    g.aphidsSpawned++;
  }
  g.nextPower -= scroll; if (g.nextPower <= 0) { spawnPower(g); g.nextPower = rnd(g, 900, 1500); }

  // entities
  const hit = { x: g.px + 2, y: g.py + 1, w: cw - 4, h: chh - 2 };
  const pcx = g.px + cw / 2, pcy = g.py + chh / 2;
  for (const e of g.ents) {
    e.t += dt; e.x -= scroll; e.x += e.vx * dt;
    if (e.type === 'wasp') { e.base += dt; e.y += Math.cos(e.base * 3) * e.amp * dt * 3; if (e.x < W * 0.7 && e.x > g.px) e.y += Math.sign(pcy - (e.y + e.h / 2)) * 6 * dt; }
    else if (e.type === 'spider') e.y = e.anchor + (Math.sin(e.t * e.sp) * 0.5 + 0.5) * e.span;
    else if (e.type === 'frog') { if (!e.jump && e.x - g.px < 28 && e.x > g.px) { e.jump = true; e.vy = -46; } if (e.jump) { e.vy += 70 * dt; e.y += e.vy * dt; if (e.y >= e.home) { e.y = e.home; e.vy = 0; } } }
    else if (e.type === 'moth') { e.y += Math.sin(e.t * 9) * 0.8; }
    else if (e.type === 'scorpion') { e.x += Math.sin(e.t * 14) * 0.3; }
    else if (e.type === 'hail') { e.y += e.vy * dt; if (e.y > gY - e.h) { e.dead = true; burst(g, e.x + 2, gY - 1, 0xdff3ff, 5, 8); continue; } }
    else if (e.type === 'pigeon') { e.y = clamp(e.base + Math.sin(e.t * 2.4) * e.amp, TOP, gY - e.h); }
    else if (isGood(e) && g.fx.magnet > 0) { const dx = pcx - e.x, dy = pcy - e.y, n = Math.hypot(dx, dy); if (n < 40) { e.x += dx / n * 60 * dt; e.y += dy / n * 60 * dt; } }
    const ov = e.x < hit.x + hit.w && e.x + e.w > hit.x && e.y < hit.y + hit.h && e.y + e.h > hit.y;
    if (isGood(e)) { if (ov) collect(g, e); }
    else if (e.type === 'power') { if (ov) { e.dead = true; applyPower(g, e.kind); burst(g, e.x + 3, e.y + 3, 0xffffff, 12, 14); } }
    else if (e.type === 'web') {
      if (ov && !e.used) {
        e.used = true;
        if (g.dashT > 0 || g.fx.boost > 0) smash(g, e, 'RIP');
        else { g.stuck = 1.2; g.combo = 0; say(g, 'stuck in a web! wiggle free'); pop(g, e.x, e.y - 2, 'STUCK', 0xc9d1d9); }
      }
    }
    else if (isHazard(e)) {
      if (ov) {
        if (g.dashT > 0 || g.fx.boost > 0) smash(g, e);
        else if (!e.hitDone) { e.hitDone = true; hurt(g, HURT_MSG[e.type]); }
      }
      else if (!e.hitDone && !e.passed) { // near-miss bonus
        const xo = e.x < hit.x + hit.w + 2 && e.x + e.w > hit.x - 2;
        if (xo) { const gap = Math.max(e.y - (hit.y + hit.h), hit.y - (e.y + e.h)); e.minGap = Math.min(e.minGap ?? 99, gap); }
        if (e.x + e.w < hit.x - 2) { e.passed = true; if ((e.minGap ?? 99) <= 3 && g.inv <= 0) { g.nearMiss++; addScore(g, 15, e.x + e.w, e.y - 2, 0x79c0ff); pop(g, e.x + e.w, e.y - 6, 'CLOSE!', 0x79c0ff, 0.7); } }
      }
    }
    if (e.x + e.w < -20) e.dead = true;
  }
  g.ents = g.ents.filter(e => !e.dead);
  for (const s of g.streaks) { s.x -= g.speed * 3 * dt; s.life -= dt; }
  g.streaks = g.streaks.filter(s => s.life > 0 && s.x + s.len > 0);
  fade();
}

// A simple bot (attract mode, the soak test, screenshots): dodge the nearest threat ahead, else head for food.
// Returns the vertical direction to steer (-1, 0 or 1) and the threat it is dodging, if any.
export function autopilot(g) {
  const cy = g.py + 3;
  const danger = g.ents.find(e => (isHazard(e) || e.type === 'web') && e.x > g.px - 4 && e.x < g.px + 32 && Math.abs(e.y + e.h / 2 - cy) < 12);
  if (danger) return { dy: danger.y + danger.h / 2 > cy ? -1 : 1, danger };
  const food = g.ents.find(e => (isGood(e) || e.type === 'power') && e.x > g.px);
  return { dy: food && Math.abs(food.y - cy) > 2 ? Math.sign(food.y - cy) : 0, danger: null };
}

// Pausing. A pause the agent caused must be seen: you're pressing keys to fly when it lands, so it ignores
// every key for a moment, then offers a choice: Enter keeps playing, b goes back to your agent (the caller
// ends the run, keeping its nectar). A pause you made yourself (p) resumes on any key.
export const AGENT_PAUSE_HOLD_MS = 1500;
export function pauseRun(g, msg, now, { agent = false } = {}) {
  g.paused = msg;
  g.pause = { until: agent ? now + AGENT_PAUSE_HOLD_MS : 0, agent };
}
// → 'resume' (and unpauses), 'back', or null (ignored).
export function pauseKey(g, now, { enter = false, back = false } = {}) {
  const p = g.pause || { until: 0, agent: false };
  if (!g.paused || now < p.until) return null;
  if (p.agent && back) return 'back';
  if (p.agent && !enter) return null;
  g.paused = null; g.pause = null;
  return 'resume';
}
export const pauseOptions = g => (g.pause && g.pause.agent
  ? [{ key: 'enter', label: 'keep playing' }, { key: 'b', label: 'back to your agent (ends the run, keeps the nectar)' }]
  : [{ key: 'any key', label: 'resume' }]);
