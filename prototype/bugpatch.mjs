#!/usr/bin/env node
// Bugpatch — THROWAWAY PROTOTYPE (spike). Not the v1 codebase. Zero dependencies.
// A terminal garden grown by your coding agents' real activity.
//
//   node prototype/bugpatch.mjs             open the garden
//   node prototype/bugpatch.mjs play        jump into Bug Catch
//   node prototype/bugpatch.mjs emit <kind> [--agent a] [--project p]
//   node prototype/bugpatch.mjs status      one-line status (statuslines, tmux, p10k)
//   node prototype/bugpatch.mjs doctor      what was detected
//   node prototype/bugpatch.mjs web         play in the browser (local server, same save)
//   flags: --ascii  --color=truecolor|256|16|none  --demo-night  --reset  --bell
//          --snapshot=garden|night|play  --size=COLSxROWS   (render one frame to stdout)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Canvas, lerp, scale, hash, VARIETIES, BASE, PLANT, SUN, MOON, CLOUD, FONT, SOIL, SOIL_DK, GRASS, PLANK, HUD_BG, WHITE, MUTED, GOLD, GREEN, PINK, MAX_PLANTS, plantPal, CHARS, newGame, stepGame, steer, ability, agentAssist, drawGame, drawGameOver, drawSelect } from './game.mjs';

// ───────────────────────────── args & environment ─────────────────────────────
const argv = process.argv.slice(2);
const flags = {};
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const [k, v] = a.slice(2).split('=');
    if (v !== undefined) flags[k] = v;
    else if (argv[i + 1] && !argv[i + 1].startsWith('--') && ['agent', 'project'].includes(k)) flags[k] = argv[++i];
    else flags[k] = true;
  } else pos.push(a);
}
const cmd = pos[0] || 'garden';
const env = process.env;

const STATE_DIR = env.BUGPATCH_HOME
  || (process.platform === 'win32' && env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'bugpatch') : null)
  || path.join(env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'bugpatch');
const SAVE = path.join(STATE_DIR, 'save.json');
const EVENTS = path.join(STATE_DIR, 'events.jsonl');
const CLAUDE_DIR = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const CODEX_DIR = env.CODEX_HOME || path.join(os.homedir(), '.codex');

function detectColor() {
  if (typeof flags.color === 'string') return flags.color;
  if ('NO_COLOR' in env) return 'none';
  const ct = (env.COLORTERM || '').toLowerCase();
  if (ct.includes('truecolor') || ct.includes('24bit') || env.WT_SESSION) return 'truecolor';
  const t = env.TERM || '';
  if (t === 'dumb') return 'none';
  if (/256/.test(t) || env.TERM_PROGRAM === 'Apple_Terminal') return '256';
  return '16';
}
const TIER = detectColor();
const UNI = !flags.ascii && TIER !== 'none' &&
  (/utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '') || !!env.WT_SESSION || !!env.TERM_PROGRAM);

// ───────────────────────────── emit (must be tiny & never fail) ─────────────────────────────
const KINDS = ['prompt', 'edit', 'test_pass', 'test_fail', 'commit', 'turn_end', 'needs_input', 'rate_limited'];
if (cmd === 'emit') {
  try {
    const kind = pos[1];
    if (KINDS.includes(kind)) {
      fs.mkdirSync(STATE_DIR, { recursive: true });
      const e = { t: Date.now(), agent: flags.agent || 'manual', project: flags.project || path.basename(process.cwd()), kind };
      if (kind === 'rate_limited') e.until = Date.now() + (Number(flags.minutes) || 120) * 60e3;
      fs.appendFileSync(EVENTS, JSON.stringify(e) + '\n');
    }
  } catch { /* never break the agent */ }
  process.exit(0);
}

// ───────────────────────────── save ─────────────────────────────
function freshSave() {
  return { v: 1, created: Date.now(), lastTick: Date.now(), nectar: 0, beds: {}, limits: {}, usage: {}, caps: {}, cursors: {}, totals: { caught: 0, harvested: 0 }, bests: {}, lastChar: 0 };
}
function loadSave() {
  if (flags.reset) return freshSave();
  try { return Object.assign(freshSave(), JSON.parse(fs.readFileSync(SAVE, 'utf8'))); } catch { return freshSave(); }
}
function writeSave(s) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const tmp = SAVE + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(s));
    fs.renameSync(tmp, SAVE);
  } catch { /* prototype: ignore */ }
}

// ───────────────────────────── sensors (log adapters) ─────────────────────────────
const TEST_RE = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\bpytest\b|\bgo\s+test\b|\bcargo\s+test\b|\b(?:jest|vitest|mocha|rspec|phpunit)\b|\bpython3?\s+-m\s+(?:pytest|unittest)\b|\bmake\s+test\b|\b(?:mvn|gradlew?)\b.*\btest\b/;
const COMMIT_RE = /\bgit\s+(?:-C\s+\S+\s+)?commit\b/;
const HISTORY_DAYS = 30;
const pendingByFile = new Map();

function listJsonl(root, depth) {
  const out = [];
  const walk = (d, n) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && n > 0) walk(p, n - 1);
      else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(p);
    }
  };
  walk(root, depth);
  return out;
}

function readNewLines(file, cursors, sinceMs) {
  let st; try { st = fs.statSync(file); } catch { return []; }
  if (!(file in cursors)) {
    if (st.mtimeMs < sinceMs) { cursors[file] = st.size; return []; }
    cursors[file] = 0;
  }
  let off = cursors[file];
  if (st.size < off) off = 0; // truncated / rotated
  if (st.size === off) return [];
  const len = Math.min(st.size - off, 64 * 1024 * 1024);
  const buf = Buffer.alloc(len);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, len, off); } finally { fs.closeSync(fd); }
  const nl = buf.lastIndexOf(10);
  if (nl < 0) return [];
  cursors[file] = off + nl + 1;
  return buf.subarray(0, nl).toString('utf8').split('\n');
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.filter(b => b && b.type === 'text').map(b => b.text).join(' ');
  return '';
}

function claudeEvents(file, lines) {
  const evs = [];
  const pending = pendingByFile.get(file) || new Map();
  pendingByFile.set(file, pending);
  const fallbackProj = path.basename(path.dirname(file)).split('-').filter(Boolean).pop() || 'claude';
  for (const line of lines) {
    if (!line) continue;
    let d; try { d = JSON.parse(line); } catch { continue; }
    const t = Date.parse(d.timestamp);
    if (!t) continue;
    const project = d.cwd ? path.basename(d.cwd) : fallbackProj;
    const ev = (kind, extra) => evs.push({ t, agent: 'claude', project, kind, ...extra });
    const msg = d.message || {};
    if (d.type === 'assistant') {
      if (d.error === 'rate_limit') { ev('rate_limited', { until: parseReset(textOf(msg.content), t) }); continue; }
      if (msg.model && msg.model !== '<synthetic>') ev('ok');
      if (Array.isArray(msg.content)) for (const b of msg.content) {
        if (!b || b.type !== 'tool_use') continue;
        if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name)) ev('edit');
        else if (b.name === 'Bash') {
          const c = (b.input && b.input.command) || '';
          if (TEST_RE.test(c)) pending.set(b.id, 'test');
          else if (COMMIT_RE.test(c)) pending.set(b.id, 'commit');
        }
      }
      if (msg.stop_reason === 'end_turn' && !d.isSidechain) ev('turn_end');
    } else if (d.type === 'user') {
      const c = msg.content;
      let hasResult = false;
      if (Array.isArray(c)) for (const b of c) {
        if (!b || b.type !== 'tool_result') continue;
        hasResult = true;
        const k = pending.get(b.tool_use_id);
        if (!k) continue;
        pending.delete(b.tool_use_id);
        if (k === 'test') ev(b.is_error ? 'test_fail' : 'test_pass');
        else if (!b.is_error) ev('commit');
      }
      const txt = textOf(c).trim();
      if (!hasResult && !d.isMeta && !d.isSidechain && txt && !txt.startsWith('<')) ev('prompt');
    }
  }
  return evs;
}

function codexEvents(file, lines) {
  const evs = [];
  const st = pendingByFile.get(file) || { pending: new Map(), cwd: null };
  pendingByFile.set(file, st);
  for (const line of lines) {
    if (!line) continue;
    let d; try { d = JSON.parse(line); } catch { continue; }
    const t = Date.parse(d.timestamp);
    const p = d.payload || {};
    if ((d.type === 'session_meta' || d.type === 'turn_context') && p.cwd) st.cwd = p.cwd;
    if (!t) continue;
    const project = st.cwd ? path.basename(st.cwd) : 'codex';
    const ev = (kind, extra) => evs.push({ t, agent: 'codex', project, kind, ...extra });
    if (d.type === 'event_msg') {
      if (p.type === 'user_message') ev('prompt');
      else if (p.type === 'task_complete') ev('turn_end');
      else if (p.type === 'token_count' && p.rate_limits) {
        const rl = p.rate_limits;
        const wins = [rl.primary, rl.secondary].filter(w => w && typeof w.used_percent === 'number');
        if (!wins.length) continue;
        const w = wins.reduce((a, b) => (b.used_percent > a.used_percent ? b : a));
        const resetsAt = w.resets_at ? w.resets_at * 1000 : t + (w.window_minutes || 300) * 60e3;
        ev('usage', { pct: w.used_percent, resetsAt });
        if (rl.rate_limit_reached_type || w.used_percent >= 100) ev('rate_limited', { until: resetsAt });
        else ev('ok');
      }
    } else if (d.type === 'response_item') {
      if ((p.type === 'custom_tool_call' || p.type === 'function_call') && p.name === 'apply_patch') ev('edit');
      else if (p.type === 'function_call' && /^(exec_command|shell|local_shell)$/.test(p.name || '')) {
        let a = {}; try { a = JSON.parse(p.arguments || '{}'); } catch { }
        const c = a.cmd || (Array.isArray(a.command) ? a.command.join(' ') : a.command) || '';
        if (TEST_RE.test(c)) st.pending.set(p.call_id, 'test');
        else if (COMMIT_RE.test(c)) st.pending.set(p.call_id, 'commit');
      } else if (p.type === 'function_call_output' && st.pending.has(p.call_id)) {
        const k = st.pending.get(p.call_id); st.pending.delete(p.call_id);
        const out = typeof p.output === 'string' ? p.output : JSON.stringify(p.output || '');
        const m = /(?:exited with code|Exit code:)\s*(\d+)/i.exec(out);
        const okRun = m ? m[1] === '0' : true;
        if (k === 'test') ev(okRun ? 'test_pass' : 'test_fail');
        else if (okRun) ev('commit');
      }
    }
  }
  return evs;
}

function manualEvents(lines) {
  const evs = [];
  for (const l of lines) { try { const e = JSON.parse(l); if (e && e.kind && e.t) evs.push(e); } catch { } }
  return evs;
}

function scanAll(save) {
  const since = Date.now() - HISTORY_DAYS * 864e5;
  const evs = [];
  for (const f of listJsonl(path.join(CLAUDE_DIR, 'projects'), 1)) evs.push(...claudeEvents(f, readNewLines(f, save.cursors, since)));
  for (const f of listJsonl(path.join(CODEX_DIR, 'sessions'), 4)) evs.push(...codexEvents(f, readNewLines(f, save.cursors, since)));
  evs.push(...manualEvents(readNewLines(EVENTS, save.cursors, 0)));
  evs.sort((a, b) => a.t - b.t);
  applyEvents(save, evs);
  return evs;
}

// ───────────────────────────── rate-limit reset parsing ─────────────────────────────
function partsIn(ts, tz) {
  const o = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ts))
    if (p.type !== 'literal') o[p.type] = +p.value;
  return o;
}
function tzOffset(ts, tz) { const p = partsIn(ts, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000; }
function zonedToUtc(y, mo, d, h, mi, tz) { const base = Date.UTC(y, mo - 1, d, h, mi); let g = base - tzOffset(base, tz); return base - tzOffset(g, tz); }
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// e.g. "You've hit your 5-hour limit · resets 8:10pm (Asia/Calcutta)"  /  "resets Dec 18, 3pm (UTC)"
function parseReset(text, t) {
  const m = /resets\s+(?:([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:\(([^)]+)\))?/i.exec(text || '');
  if (!m) return t + 5 * 3600e3;
  const [, mon, day, hh, mm, ap, tzRaw] = m;
  let h = +hh;
  if (ap) h = (h % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0);
  const mi = mm ? +mm : 0;
  const tz = tzRaw || Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    const p = partsIn(t, tz);
    if (mon) {
      const mo = MONTHS.indexOf(mon.slice(0, 3).toLowerCase()) + 1;
      let r = zonedToUtc(p.year, mo, +day, h, mi, tz);
      if (r < t - 864e5) r = zonedToUtc(p.year + 1, mo, +day, h, mi, tz);
      return r;
    }
    let r = zonedToUtc(p.year, p.month, p.day, h, mi, tz);
    if (r <= t) r = zonedToUtc(p.year, p.month, p.day + 1, h, mi, tz);
    return r;
  } catch { return t + 5 * 3600e3; }
}

// ───────────────────────────── world sim ─────────────────────────────
const STAGES = ['seed', 'sprout', 'bud', 'bloom', 'fruit'];
const CAPS = { prompt: 10, edit: 30, test_pass: 12, test_fail: 12, commit: 6 };

function bed(save, name) {
  if (!save.beds[name]) save.beds[name] = { plants: [], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, agent: '', lastT: 0, lastKind: '' };
  return save.beds[name];
}
function capOk(save, e) {
  if (!CAPS[e.kind]) return true;
  const k = `${e.project}|${e.kind}|${Math.floor(e.t / 3600e3)}`;
  save.caps[k] = (save.caps[k] || 0) + 1;
  return save.caps[k] <= CAPS[e.kind];
}
function plant(b, name) {
  const variety = (name.length * 7 + b.plants.length * 3 + b.blooms) % VARIETIES.length;
  b.plants.push({ g: 0, v: variety });
}
function applyEvents(save, evs) {
  for (const e of evs) {
    if (e.kind === 'rate_limited') { save.limits[e.agent] = { at: e.t, until: e.until || e.t + 5 * 3600e3 }; continue; }
    if (e.kind === 'ok') { const l = save.limits[e.agent]; if (l && e.t > l.at + 1000) delete save.limits[e.agent]; continue; }
    if (e.kind === 'usage') { const u = save.usage[e.agent]; if (!u || e.t >= u.t) save.usage[e.agent] = { t: e.t, pct: e.pct, resetsAt: e.resetsAt }; continue; }
    const b = bed(save, e.project);
    if (e.t >= b.lastT) { b.lastT = e.t; b.lastKind = e.kind; b.agent = e.agent; }
    if (!capOk(save, e)) continue;
    const ps = b.plants;
    const pick = () => ps.length ? ps[(b.water + b.sun + b.compost) % ps.length] : null;
    switch (e.kind) {
      case 'prompt': if (ps.length < MAX_PLANTS) plant(b, e.project); else b.seeds++; break;
      case 'edit': { b.water++; const p = pick(); if (p) p.g = Math.min(4, p.g + 0.25); break; }
      case 'test_pass': b.sun++; for (const p of ps) p.g = Math.min(4, p.g + 0.3); break;
      case 'test_fail': { b.compost++; const p = pick(); if (p) p.g = Math.min(4, p.g + 0.08); break; }
      case 'commit': {
        b.blooms++;
        const cand = ps.filter(p => p.g < 3).sort((a, z) => z.g - a.g)[0];
        if (cand) cand.g = Math.max(3, cand.g + 1); break;
      }
    }
  }
  const keepHour = Math.floor(Date.now() / 3600e3) - 48;
  for (const k of Object.keys(save.caps)) if (+k.split('|').pop() < keepHour) delete save.caps[k];
}
function activeNight(save, now) {
  if (flags['demo-night']) return { agent: 'demo', at: demoNightAt, until: demoNightAt + 90 * 60e3 };
  let best = null;
  for (const [agent, l] of Object.entries(save.limits)) if (l.until > now && (!best || l.until > best.until)) best = { agent, ...l };
  return best;
}
const demoNightAt = Date.now();
function tick(save, now) {
  const dt = Math.max(0, Math.min(now - save.lastTick, 12 * 3600e3)); // clock went back → 0; long sleep → capped
  const hours = dt / 3600e3;
  const night = activeNight(save, now);
  const nightBoost = night ? dt / Math.max(3600e3, night.until - night.at) : 0;
  for (const b of Object.values(save.beds)) for (const p of b.plants) p.g = Math.min(4, p.g + 0.03 * hours + nightBoost);
  save.lastTick = now;
}
function harvest(save) {
  let n = 0;
  for (const b of Object.values(save.beds)) for (const p of b.plants) if (p.g >= 4) { p.g = 2; n++; }
  save.nectar += n * 5; save.totals.harvested += n;
  return n;
}
function bedsByRecency(save) { return Object.entries(save.beds).sort((a, b) => b[1].lastT - a[1].lastT); }
function bedStatus(b, save, now) {
  if (save.limits[b.agent] && save.limits[b.agent].until > now) return 'resting (limit)';
  if (b.lastKind === 'needs_input') return 'needs you';
  if (now - b.lastT < 120e3 && b.lastKind !== 'turn_end') return 'working…';
  return 'idle';
}

// ───────────────────────────── terminal renderer ─────────────────────────────
const ANSI16 = [[0, 0, 0], [205, 49, 49], [13, 188, 121], [229, 229, 16], [36, 114, 200], [188, 63, 188], [17, 168, 205], [229, 229, 229], [102, 102, 102], [241, 76, 76], [35, 209, 139], [245, 245, 67], [59, 142, 234], [214, 112, 214], [41, 184, 219], [255, 255, 255]];
const codeCache = new Map();
function colorCode(rgb, bg) {
  if (rgb < 0) return bg ? '49' : '39';
  const key = rgb * 2 + (bg ? 1 : 0);
  let c = codeCache.get(key);
  if (c) return c;
  const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
  if (TIER === 'truecolor') c = `${bg ? 48 : 38};2;${r};${g};${b}`;
  else if (TIER === '256') c = `${bg ? 48 : 38};5;${16 + 36 * Math.round(r / 51) + 6 * Math.round(g / 51) + Math.round(b / 51)}`;
  else {
    let bi = 0, bd = Infinity;
    ANSI16.forEach(([R, G, B], i) => { const d = (R - r) ** 2 + (G - g) ** 2 + (B - b) ** 2; if (d < bd) { bd = d; bi = i; } });
    c = String(bi < 8 ? (bg ? 40 : 30) + bi : (bg ? 100 : 90) + bi - 8);
  }
  codeCache.set(key, c);
  return c;
}
const sgr = (fg, bg) => TIER === 'none' ? '' : `\x1b[0;${colorCode(fg, false)};${colorCode(bg, true)}m`;

let prev = [];
function render(cv, write, full = false) {
  const W = cv.w, H = cv.h >> 1;
  let o = full ? '\x1b[0m\x1b[2J' : '';
  if (full || prev.length !== W * H) prev = new Array(W * H);
  let lf = null, lb = null, cx = -1, cy = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (y === H - 1 && x === W - 1) continue; // never write the last cell (avoids scroll)
    const k = y * W + x, top = (2 * y) * W + x, bot = top + W;
    let ch, fg, bg;
    const t = cv.ov.get(k);
    if (t) { ch = t[0]; fg = t[1]; bg = t[2] != null ? t[2] : (UNI ? cv.c[top] : -1); }
    else if (UNI) { const a = cv.c[top], b = cv.c[bot]; if (a === b) { ch = ' '; fg = a; bg = a; } else { ch = '▀'; fg = a; bg = b; } }
    else {
      if (cv.a[top] !== ' ') { ch = cv.a[top]; fg = cv.c[top]; } else if (cv.a[bot] !== ' ') { ch = cv.a[bot]; fg = cv.c[bot]; } else { ch = ' '; fg = -1; }
      bg = -1;
    }
    if (ch === ' ' && UNI && !t) fg = bg;
    const key = ch + fg + ',' + bg;
    if (prev[k] === key) continue;
    prev[k] = key;
    if (cy !== y || cx !== x) o += `\x1b[${y + 1};${x + 1}H`;
    if (fg !== lf || bg !== lb) { o += sgr(fg, bg); lf = fg; lb = bg; }
    o += ch; cx = x + 1; cy = y;
  }
  if (o) write(o);
}

// ───────────────────────────── scenes ─────────────────────────────
const fmtDur = ms => { ms = Math.max(0, ms); const h = Math.floor(ms / 3600e3), m = Math.floor(ms / 60e3) % 60, s = Math.floor(ms / 1000) % 60; return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s).padStart(2, '0')}s`; };
const fmtClock = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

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
function drawBigText(cv, s, cx, y, col) {
  let w = 0; for (const ch of s) w += (FONT[ch] ? FONT[ch][0].length : 3) + 1;
  let x = Math.round(cx - w / 2);
  for (const ch of s) { const g = FONT[ch]; if (!g) { x += 4; continue; } cv.sprite(g, x, y, { '#': [col, '#'] }); x += g[0].length + 1; }
}
function drawPlant(cv, p, x, groundY, wilted = false) {
  const st = Math.max(0, Math.min(4, Math.floor(p.g)));
  const spr = PLANT[st];
  cv.sprite(spr, x, groundY - spr.length, plantPal(p.v, wilted ? 1 : 0));
}

function drawGarden(cv, save, now, page, banner) {
  const W = cv.w, H = cv.h >> 1;
  const night = activeNight(save, now);
  const cu = save.usage.codex && save.usage.codex.resetsAt > now ? save.usage.codex : null;
  // background: sky over everything, ground band at bottom
  drawSky(cv, 0, cv.h, !!night, now, cu ? cu.pct : null);
  // HUD
  cv.rect(0, 0, W, 2, HUD_BG);
  const tot = Object.values(save.beds).reduce((a, b) => ({ s: a.s + b.seeds, w: a.w + b.water, u: a.u + b.sun, c: a.c + b.compost }), { s: 0, w: 0, u: 0, c: 0 });
  cv.text(1, 0, 'bugpatch', GREEN, HUD_BG);
  const hud = `seeds ${tot.s} · water ${tot.w} · sun ${tot.u} · compost ${tot.c} · nectar ${save.nectar}`;
  cv.text(Math.max(11, W - hud.length - 1), 0, hud, MUTED, HUD_BG);
  // sky band: sun/moon + countdown
  const skyRows = 6, sy = 2;
  if (night) {
    cv.sprite(MOON, W - 9, sy + 2, BASE);
    const left = night.until - now;
    const big = left >= 3600e3 ? `${Math.floor(left / 3600e3)}:${String(Math.floor(left / 60e3) % 60).padStart(2, '0')}` : `${Math.floor(left / 60e3)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
    drawBigText(cv, big, W / 2, sy + 2, 0xffe08a);
    cv.textC(5, ` night · ${night.agent} is out of tokens · dawn at ${fmtClock(night.until)} (in ${fmtDur(left)}) `, 0xc9d1d9, 0x161b33);
  } else {
    cv.sprite(SUN, W - 9, sy + 2, BASE);
    const msg = cu ? ` codex has used ${Math.round(cu.pct)}% · resets ${new Date(cu.resetsAt).toLocaleDateString([], { month: 'short', day: 'numeric' })} ` : ' day · your agents tend the garden while they work ';
    cv.textC(5, msg, 0x0d1117, null);
  }
  // beds
  const beds = bedsByRecency(save);
  const PW = 28, PH = 8, gap = 2, RG = 1; // RG: blank rows between bed rows
  const perRow = Math.max(1, Math.floor((W - 2 + gap) / (PW + gap)));
  const rowsAvail = Math.max(0, Math.floor((H - 1 - (1 + skyRows) + RG) / (PH + RG)));
  const perPage = Math.max(1, perRow * rowsAvail);
  const pages = Math.max(1, Math.ceil(beds.length / perPage));
  const pg = page % pages;
  const shown = beds.slice(pg * perPage, pg * perPage + perPage);
  const usedW = Math.min(perRow, Math.max(1, shown.length)) * (PW + gap) - gap;
  const x0 = Math.max(0, Math.floor((W - usedW) / 2));
  const top = 1 + skyRows;
  if (!beds.length) {
    cv.textC(top + 2, ' no agent activity found yet ', WHITE, 0x161b22);
    cv.textC(top + 3, ` looked in ${CLAUDE_DIR} and ${CODEX_DIR} `, MUTED, 0x161b22);
    cv.textC(top + 4, ' run an agent, or: bugpatch emit prompt ', MUTED, 0x161b22);
  }
  shown.forEach(([name, b], i) => {
    const col = i % perRow, row = Math.floor(i / perRow);
    const x = x0 + col * (PW + gap), y = top + row * (PH + RG); // y in cell rows
    if (y + PH > H - 1) return;
    cv.rect(x, y * 2, PW, 2, PLANK);
    cv.text(x, y, (' ' + name).slice(0, PW - 1).padEnd(PW), 0xf0d9b5, PLANK);
    const groundPx = (y + PH - 1) * 2 - 2; // soil occupies last 2px above status row
    cv.rect(x, groundPx, PW, 1, GRASS); cv.rect(x, groundPx + 1, PW, 1, SOIL);
    b.plants.forEach((p, j) => drawPlant(cv, p, x + 2 + j * 5, groundPx));
    if (night) for (let f = 0; f < 3; f++) {
      const r = hash(i * 31 + f), fx = x + (r % PW) + Math.round(Math.sin(now / 900 + f) * 2), fy = y * 2 + 3 + ((r >>> 9) % 8) + Math.round(Math.cos(now / 1100 + f));
      if (Math.floor(now / 400 + f) % 3) cv.px(fx, fy, 0xfff27a, '+');
    }
    const status = bedStatus(b, save, now);
    const sc = status.startsWith('working') ? GREEN : status === 'needs you' ? PINK : status.startsWith('resting') ? 0x79c0ff : MUTED;
    cv.rect(x, (y + PH - 1) * 2, PW, 2, SOIL_DK);
    const left = ` ${b.agent || '?'} · ${status}`;
    const right = `${b.plants.filter(p => p.g >= 4).length}✿ `.replace('✿', UNI ? '✿' : '*');
    cv.text(x, y + PH - 1, left.slice(0, PW - right.length).padEnd(PW - right.length) + right, sc, SOIL_DK);
  });
  // footer
  cv.rect(0, (H - 1) * 2, W, 2, HUD_BG);
  const foot = ` [b] play  [h] harvest  [tab] beds ${pg + 1}/${pages}  [n] preview night  [q] quit `;
  cv.text(0, H - 1, foot.slice(0, W - 1), MUTED, HUD_BG);
  if (banner) cv.textC(top - 1, ` ${banner} `, 0x0d1117, GOLD);
}

// Bug Catch round
// ───────────────────────────── non-interactive commands ─────────────────────────────
function statusLine(save, now) {
  const night = activeNight(save, now);
  const fruit = Object.values(save.beds).reduce((a, b) => a + b.plants.filter(p => p.g >= 4).length, 0);
  const blooms = Object.values(save.beds).reduce((a, b) => a + b.plants.filter(p => p.g >= 3 && p.g < 4).length, 0);
  let s = `🌱 bugpatch · ${blooms} blooms · ${fruit} fruit · ${save.nectar} nectar`;
  if (night) s += ` · 🌙 dawn ${fmtClock(night.until)} (${fmtDur(night.until - now)})`;
  const cu = save.usage.codex;
  if (cu && cu.resetsAt > now) s += ` · codex ${Math.round(cu.pct)}%`;
  return s;
}

const save = loadSave();
const firstRun = !Object.keys(save.cursors).length;
if (firstRun && process.stderr.isTTY && !flags.snapshot) process.stderr.write('bugpatch: reading your agents\' recent history (first run only)…\n');
scanAll(save);
tick(save, Date.now());
writeSave(save);

if (cmd === 'status') { console.log(statusLine(save, Date.now())); process.exit(0); }
if (cmd === 'doctor') {
  const nf = d => listJsonl(d, 4).length;
  console.log([
    `platform      ${process.platform} ${os.release()} · node ${process.version}`,
    `terminal      TERM=${env.TERM || '-'} COLORTERM=${env.COLORTERM || '-'} TERM_PROGRAM=${env.TERM_PROGRAM || '-'}${env.WT_SESSION ? ' (Windows Terminal)' : ''}`,
    `color tier    ${TIER}    unicode sprites: ${UNI ? 'yes' : 'no (ascii)'}`,
    `multiplexer   ${env.TMUX ? 'tmux' : env.ZELLIJ ? 'zellij' : env.STY ? 'screen' : 'none'}    ssh: ${env.SSH_CONNECTION ? 'yes' : 'no'}`,
    `size          ${process.stdout.columns || '?'}x${process.stdout.rows || '?'}`,
    `claude logs   ${path.join(CLAUDE_DIR, 'projects')} (${nf(path.join(CLAUDE_DIR, 'projects'))} files)`,
    `codex logs    ${path.join(CODEX_DIR, 'sessions')} (${nf(path.join(CODEX_DIR, 'sessions'))} files)`,
    `state         ${STATE_DIR}`,
    `garden        ${Object.keys(save.beds).length} beds · ${statusLine(save, Date.now())}`,
  ].join('\n'));
  process.exit(0);
}


// ───────────────────────────── game ↔ garden glue ─────────────────────────────
function gameFor(save, ci) {
  const target = bedsByRecency(save).find(([, b]) => b.plants.length);
  return newGame(ci, target ? target[1].plants : [], target ? target[0] : 'practice bed', (save.bests || {})[CHARS[ci].id]);
}
function finishGame(g, save) {
  if (g.result) return g.result;
  const nectar = Math.floor(g.score / 25);
  save.nectar += nectar; save.totals.caught += g.caught;
  save.bests = save.bests || {};
  const newBest = g.score > (save.bests[g.ch.id] || 0);
  if (newBest) save.bests[g.ch.id] = g.score;
  for (const p of g.plants) if (p.real) p.real.g = p.dead ? Math.max(0, p.real.g - 0.5) : Math.min(4, p.real.g + 0.3);
  writeSave(save);
  g.result = { nectar, newBest };
  return g.result;
}

// ───────────────────────────── snapshot (for testing without a TTY) ─────────────────────────────
function dumpSnapshot(cv, W, H) {
  if (typeof flags.ppm === 'string') { // debug: pixels only (no text), 6x6 per pixel
    const S = 6, img = Buffer.alloc(W * S * cv.h * S * 3); let i = 0;
    for (let y = 0; y < cv.h * S; y++) for (let x = 0; x < W * S; x++) { const c = cv.c[((y / S) | 0) * W + ((x / S) | 0)]; img[i++] = (c >> 16) & 255; img[i++] = (c >> 8) & 255; img[i++] = c & 255; }
    fs.writeFileSync(flags.ppm, Buffer.concat([Buffer.from(`P6 ${W * S} ${cv.h * S} 255\n`), img]));
  }
  if (TIER !== 'none') { let o = ''; render(cv, s => { o += s; }, true); process.stdout.write(o + '\x1b[0m\n'); return; }
  const rows = Array.from({ length: H }, () => Array(W).fill(' '));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = cv.ov.get(y * W + x), a = cv.a[2 * y * W + x], b = cv.a[(2 * y + 1) * W + x];
    rows[y][x] = t ? t[0] : a !== ' ' ? a : b;
  }
  process.stdout.write(rows.map(r => r.join('')).join('\n') + '\n');
}
if (flags.snapshot) {
  const [W, H] = String(flags.size || '100x30').split('x').map(Number);
  const cv = new Canvas(W, H * 2);
  const now = Date.now(), mode = flags.snapshot;
  if (mode === 'night') save.limits.snapshot = { at: now - 3600e3, until: now + 5245e3 };
  if (mode === 'select') drawSelect(cv, Number(flags.char || 0), now, save.bests || {}, 'terminal-game');
  else if (mode === 'play' || mode === 'over') {
    const g = gameFor(save, Number(flags.char || 0));
    const secs = Number(flags.secs || 40);
    for (let i = 0; i < secs * 20; i++) { // a crude autopilot so the frame has something in it
      const tg = g.ents.find(e => ['pollen', 'nectar', 'star', 'power'].includes(e.type) && e.x > g.px);
      if (tg) steer(g, 0, Math.sign(tg.y - g.py)); stepGame(g, W, H * 2, 0.05); g.lives = Math.max(g.lives, 2);
    }
    g.fx.shield = 5; g.combo = 7; g.comboT = 1; g.pops.push({ x: W / 2, y: 30, txt: '+20', col: 0xffd33d, life: 1 });
    if (mode === 'over') { g.over = true; drawGameOver(cv, g, now, { nectar: Math.floor(g.score / 25), newBest: true }); }
    else drawGame(cv, g, now);
  } else drawGarden(cv, save, now, 0, null);
  dumpSnapshot(cv, W, H);
  process.exit(0);
}

// ───────────────────────────── browser mode: `bugpatch web` ─────────────────────────────
// A local-only server (127.0.0.1 + one-time token). Serves the page and the shared game.mjs,
// streams agent events over SSE, saves results, and can bring the terminal back to the front.
if (cmd === 'web') {
  const http = await import('node:http');
  const crypto = await import('node:crypto');
  const { execFile } = await import('node:child_process');
  const HERE = path.dirname(new URL(import.meta.url).pathname);
  const token = crypto.randomBytes(12).toString('hex');
  const local = !env.SSH_CONNECTION && !env.SSH_TTY;
  const TERM_APPS = { 'iTerm.app': 'iTerm', Apple_Terminal: 'Terminal', ghostty: 'Ghostty', vscode: 'Visual Studio Code', WezTerm: 'WezTerm', WarpTerminal: 'Warp' };
  const termApp = typeof flags['terminal-app'] === 'string' ? flags['terminal-app'] : TERM_APPS[env.TERM_PROGRAM] || null;
  const clients = new Set();
  const focusTerminal = () => {
    if (!local || !termApp || process.platform !== 'darwin') return false;
    execFile('osascript', ['-e', `tell application "${termApp.replace(/"/g, '')}" to activate`], () => { });
    return true;
  };
  const statusPayload = () => {
    const now = Date.now();
    return {
      type: 'status', now, nectar: save.nectar, termApp: local && process.platform === 'darwin' ? termApp : null,
      night: activeNight(save, now), usage: save.usage.codex && save.usage.codex.resetsAt > now ? save.usage.codex : null,
      beds: bedsByRecency(save).slice(0, 8).map(([name, b]) => ({ name, agent: b.agent, status: bedStatus(b, save, now), plants: b.plants.length, fruit: b.plants.filter(p => p.g >= 4).length, lastT: b.lastT })),
    };
  };
  const send = obj => { const s = `data: ${JSON.stringify(obj)}\n\n`; for (const r of clients) r.write(s); };
  setInterval(() => {
    const evs = scanAll(save); tick(save, Date.now());
    for (const e of evs) if (Date.now() - e.t < 60e3 && e.kind !== 'ok' && e.kind !== 'usage') send({ type: 'event', e: { t: e.t, agent: e.agent, project: e.project, kind: e.kind } });
    send(statusPayload());
  }, 1500);
  setInterval(() => writeSave(save), 15000);
  const target = () => bedsByRecency(save).find(([, b]) => b.plants.length);
  const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const body = req => new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) { res.writeHead(403); return res.end('forbidden'); } // DNS-rebinding guard
    if (u.pathname === '/' || u.pathname === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(fs.readFileSync(path.join(HERE, 'web', 'index.html'))); }
    if (u.pathname === '/game.mjs') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); return res.end(fs.readFileSync(path.join(HERE, 'game.mjs'))); }
    if (u.searchParams.get('t') !== token) return json(res, 401, { error: 'bad token: open the URL bugpatch printed' });
    if (u.pathname === '/state') { const t = target(); return json(res, 200, { bests: save.bests || {}, lastChar: save.lastChar || 0, bedName: t ? t[0] : 'practice bed', plants: t ? t[1].plants.slice(0, MAX_PLANTS) : [], ...statusPayload() }); }
    if (u.pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(statusPayload())}\n\n`);
      clients.add(res); req.on('close', () => clients.delete(res)); return;
    }
    if (req.method === 'POST' && u.pathname === '/result') {
      const b = await body(req), score = Math.max(0, Math.min(1e7, Number(b.score) || 0)), id = String(b.char || '');
      const nectar = Math.floor(score / 25);
      save.nectar += nectar; save.totals.caught += Number(b.caught) || 0; save.bests = save.bests || {};
      const newBest = !!id && score > (save.bests[id] || 0);
      if (newBest) save.bests[id] = score;
      const t = target();
      if (t && Array.isArray(b.dead)) t[1].plants.slice(0, MAX_PLANTS).forEach((p, i) => { p.g = b.dead[i] ? Math.max(0, p.g - 0.5) : Math.min(4, p.g + 0.3); });
      writeSave(save);
      return json(res, 200, { nectar, newBest });
    }
    if (req.method === 'POST' && u.pathname === '/char') { const b = await body(req); save.lastChar = Number(b.i) || 0; return json(res, 200, {}); }
    if (req.method === 'POST' && u.pathname === '/focus') return json(res, 200, { ok: focusTerminal() });
    res.writeHead(404); res.end('not found');
  });
  const listen = p => new Promise((ok, bad) => { server.once('error', bad); server.listen(p, '127.0.0.1', () => ok(server.address().port)); });
  let port;
  try { port = await listen(Number(flags.port) || 7777); } catch { port = await listen(0); }
  const url = `http://127.0.0.1:${port}/?t=${token}`;
  console.log(`bugpatch web is running (local only). Ctrl-C to stop.\n\n  ${url}\n`);
  if (!local) console.log(`You're on SSH. On your own machine run:\n  ssh -L ${port}:127.0.0.1:${port} <this-host>\nthen open the URL above.\n`);
  else if (!flags['no-open']) {
    const [c, a] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
    execFile(c, a, () => { });
  }
  if (termApp && local) console.log(`When your agent finishes, the page can bring ${termApp} back to the front.`);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { writeSave(save); process.exit(0); });
  await new Promise(() => { }); // serve forever (stops the terminal UI below from starting)
}

// ───────────────────────────── interactive app ─────────────────────────────
if (!process.stdout.isTTY || !process.stdin.isTTY) { console.log(statusLine(save, Date.now())); process.exit(0); }

const out = s => process.stdout.write(s);
let restored = false;
function restore() {
  if (restored) return; restored = true;
  try { out('\x1b[0m\x1b[?25h\x1b[?1049l'); } catch { }
  try { process.stdin.setRawMode(false); } catch { }
  writeSave(save);
}
process.on('exit', restore);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { restore(); process.exit(0); });
process.on('uncaughtException', e => { restore(); console.error(e); process.exit(1); });

function notify(msg) {
  let s = `\x1b]9;${msg}\x07`;
  if (env.TMUX) s = `\x1bPtmux;${s.replace(/\x1b/g, '\x1b\x1b')}\x1b\\`;
  out(s);
  if (flags.bell) out('\x07');
}

out('\x1b[?1049h\x1b[?25l');
process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.setEncoding('utf8');

// modes: garden → select → game → over
let mode = cmd === 'play' ? 'select' : 'garden';
let sel = save.lastChar || 0;
let game = null, gameStartWall = 0;
let page = 0;
let banner = null, bannerUntil = 0;
let full = true;
let wasNight = !!activeNight(save, Date.now());
let lastFrame = Date.now(), lastScan = Date.now(), lastSave = Date.now(), lastGardenDraw = 0;

function setBanner(s, ms = 6000) { banner = s; bannerUntil = Date.now() + ms; }
function size() { return [Math.max(20, process.stdout.columns || 80), Math.max(8, process.stdout.rows || 24)]; }
process.stdout.on('resize', () => { full = true; });
function go(m) { mode = m; full = true; lastGardenDraw = 0; }
function startGame() { save.lastChar = sel; game = gameFor(save, sel); gameStartWall = Date.now(); go('game'); }
function quit() { restore(); process.exit(0); }

function onKey(k) {
  if (k === '\x03') quit();
  const left = k === '\x1b[D' || k === 'a' || k === 'h', right = k === '\x1b[C' || k === 'd' || k === 'l';
  const up = k === '\x1b[A' || k === 'w' || k === 'k', down = k === '\x1b[B' || k === 's' || k === 'j';
  const enter = k === '\r' || k === '\n' || k === ' ';
  if (mode === 'garden') {
    if (k === 'q' || k === '\x1b') quit();
    if (k === 'b' || k === '\r') go('select');
    else if (k === 'h') { const n = harvest(save); setBanner(n ? `harvested ${n} fruit · +${n * 5} nectar` : 'nothing ripe yet: fruit comes after bloom'); }
    else if (k === '\t') page++;
    else if (k === 'n') { flags['demo-night'] = !flags['demo-night']; full = true; }
    lastGardenDraw = 0;
  } else if (mode === 'select') {
    if (k === 'q' || k === '\x1b') go('garden');
    else if (left) sel = (sel + CHARS.length - 1) % CHARS.length;
    else if (right) sel = (sel + 1) % CHARS.length;
    else if (enter) startGame();
  } else if (mode === 'over') {
    if (k === 'q' || k === '\x1b') { setBanner(`last run: ${game.score} points · +${game.result.nectar} nectar`); go('garden'); }
    else if (k === 'c') go('select');
    else if (enter) startGame();
  } else if (mode === 'game') {
    const g = game;
    if (k === 'q' || k === '\x1b') { g.over = true; finishGame(g, save); go('over'); return; }
    if (g.paused) { g.paused = null; return; }
    if (left) steer(g, -1, 0); else if (right) steer(g, 1, 0);
    else if (up) steer(g, 0, -1); else if (down) steer(g, 0, 1);
    else if (k === ' ') ability(g);
    else if (k === 'p') g.paused = 'paused';
  }
}
process.stdin.on('data', data => {
  const re = /\x1b\[[0-9;]*[A-Za-z]|\x1bO[A-Za-z]|\x1b|[\s\S]/g;
  let m; while ((m = re.exec(data))) onKey(m[0].replace('\x1bO', '\x1b['));
});

function frame() {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  if (now - lastScan > 1500) {
    lastScan = now;
    const evs = scanAll(save);
    tick(save, now);
    if (mode === 'game' && game && !game.over) {
      for (const e of evs) if (e.t >= gameStartWall - 2000) agentAssist(game, e);
      const e = evs.find(e => (e.kind === 'turn_end' || e.kind === 'needs_input') && e.t >= gameStartWall - 2000);
      if (e && !game.paused) { game.paused = `${e.agent} ${e.kind === 'needs_input' ? 'needs your input' : 'finished'} · ${e.project}`; if (flags.bell) out('\x07'); }
    }
    const isNight = !!activeNight(save, now);
    if (wasNight && !isNight) { notify('bugpatch: dawn, your tokens are back'); setBanner('dawn: your tokens are back', 15000); full = true; }
    if (!wasNight && isNight) full = true;
    wasNight = isNight;
  }
  if (now - lastSave > 15000) { lastSave = now; writeSave(save); }
  if (banner && now > bannerUntil) { banner = null; lastGardenDraw = 0; }
  const [W, H] = size();
  const cv = new Canvas(W, H * 2);
  if ((mode === 'game' || mode === 'select' || mode === 'over') && (W < 50 || H < 18)) {
    cv.rect(0, 0, W, H * 2, HUD_BG);
    cv.text(0, 0, 'bugpatch needs at least 50x18'.slice(0, W - 1), GOLD, HUD_BG);
    cv.text(0, 1, `this pane is ${W}x${H} · enlarge it · q back`.slice(0, W - 1), MUTED, HUD_BG);
    if (mode === 'game' && game) game.paused = game.paused || 'pane too small';
  } else if (mode === 'select') drawSelect(cv, sel, now, save.bests || {}, (bedsByRecency(save).find(([, b]) => b.plants.length) || ['practice bed'])[0]);
  else if (mode === 'game') {
    const g = game;
    if (!g.paused) stepGame(g, W, H * 2, dt);
    if (g.over) { finishGame(g, save); go('over'); return; }
    drawGame(cv, g, now, { forceNight: !!activeNight(save, now) });
    if (g.paused) {
      cv.dim(0.4);
      cv.textC(Math.floor(H / 2) - 1, `  ${g.paused}  `, 0x0d1117, GOLD);
      cv.textC(Math.floor(H / 2) + 1, '  any key to resume · q to end run  ', WHITE, 0x161b22);
    }
  } else if (mode === 'over') drawGameOver(cv, game, now, game.result);
  else {
    if (now - lastGardenDraw < 250 && !full) return; // calm garden: ~4 fps
    lastGardenDraw = now;
    if (W < 32 || H < 12) { cv.rect(0, 0, W, H * 2, HUD_BG); cv.text(0, 0, statusLine(save, now).slice(0, W - 1), GREEN, HUD_BG); cv.text(0, 1, 'enlarge pane for the garden · q quit'.slice(0, W - 1), MUTED, HUD_BG); }
    else drawGarden(cv, save, now, page, banner);
  }
  render(cv, out, full); full = false;
}
setInterval(frame, 50);
frame();
