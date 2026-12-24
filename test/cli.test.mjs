import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'bugpatch.mjs');
const FIX = path.join(ROOT, 'test', 'fixtures');

function sandbox() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-cli-'));
  const env = { ...process.env, HOME: d, USERPROFILE: d, XDG_CONFIG_HOME: '', BUGPATCH_HOME: path.join(d, 'state'), CLAUDE_CONFIG_DIR: path.join(d, 'claude'), CODEX_HOME: path.join(d, 'codex'), NO_COLOR: undefined, TMUX: '' };
  delete env.NO_COLOR;
  fs.mkdirSync(path.join(env.CLAUDE_CONFIG_DIR, 'projects', 'p'), { recursive: true });
  fs.copyFileSync(path.join(FIX, 'claude', 'session.jsonl'), path.join(env.CLAUDE_CONFIG_DIR, 'projects', 'p', 's.jsonl'));
  const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { env, encoding: 'utf8', timeout: 20000 });
  return { d, env, run };
}

test('status prints a status line', () => {
  const r = sandbox().run('status', '--line');
  assert.equal(r.status, 0); assert.match(r.stdout, /bugpatch/);
});
test('garden/play without a TTY print the status line and exit 0', () => {
  const { run } = sandbox();
  for (const c of [[], ['play']]) { const r = run(...c); assert.equal(r.status, 0); assert.match(r.stdout, /bugpatch/); }
});
test('emit is silent, appends valid kinds, ignores bogus ones', () => {
  const { env, run } = sandbox(), ev = path.join(env.BUGPATCH_HOME, 'events.jsonl');
  let r = run('emit', 'edit', '--project', 'demo');
  assert.equal(r.status, 0); assert.equal(r.stdout, ''); assert.equal(r.stderr, '');
  const lines = fs.readFileSync(ev, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1); assert.equal(JSON.parse(lines[0]).project, 'demo');
  r = run('emit', 'bogus');
  assert.equal(r.status, 0); assert.equal(fs.readFileSync(ev, 'utf8').trim().split('\n').length, 1);
});
test('emit rate_limited honours --minutes', () => {
  const { env, run } = sandbox();
  run('emit', 'rate_limited', '--minutes', '30', '--agent', 'aider');
  const e = JSON.parse(fs.readFileSync(path.join(env.BUGPATCH_HOME, 'events.jsonl'), 'utf8'));
  assert.equal(e.agent, 'aider'); assert.ok(Math.abs(e.until - e.t - 30 * 60e3) < 5);
});
test('config prints and sets values', () => {
  const { run } = sandbox();
  assert.equal(run('config', 'sound', 'off').status, 0);
  const r = run('config'); assert.match(r.stdout, /sound: off/); assert.match(r.stdout, /ui: terminal/);
  assert.equal(run('config', 'ui', 'web').status, 0); assert.match(run('config').stdout, /ui: web/);
  assert.equal(run('config', 'volume', '11').status, 2);
  assert.equal(run('config', 'hemisphere', 'south').status, 0); assert.match(run('config').stdout, /hemisphere: south/);
  assert.equal(run('config', 'hemisphere', 'east').status, 2);
});
test('snapshots render every screen at normal and tiny sizes', () => {
  const { run } = sandbox();
  const sel = run('snapshot', '--screen=select', '--size=100x30', '--color=none');
  assert.equal(sel.status, 0); assert.match(sel.stdout, /DART/);
  for (const screen of ['garden', 'night', 'play', 'over']) for (const size of ['100x30', '20x8']) {
    const r = run('snapshot', `--screen=${screen}`, `--size=${size}`, '--color=none');
    assert.equal(r.status, 0, `${screen} ${size}: ${r.stderr}`);
  }
  assert.match(run('snapshot', '--screen=night', '--size=100x30', '--color=none').stdout, /dawn at/);
});
test('a snapshot never writes the save', () => {
  const { env, run } = sandbox();
  run('status');
  const f = path.join(env.BUGPATCH_HOME, 'save.json'), before = fs.statSync(f).mtimeMs, text = fs.readFileSync(f, 'utf8');
  run('snapshot', '--screen=over', '--size=60x20', '--color=none');
  assert.equal(fs.statSync(f).mtimeMs, before); assert.equal(fs.readFileSync(f, 'utf8'), text);
});
test('doctor reports logs, sound and hooks', () => {
  const r = sandbox().run('doctor');
  assert.equal(r.status, 0);
  for (const s of ['claude logs', 'sound', 'hooks', 'lock']) assert.match(r.stdout, new RegExp(s));
});
test('unknown command prints usage and exits 2', () => {
  const r = sandbox().run('frobnicate');
  assert.equal(r.status, 2); assert.match(r.stderr, /usage/);
});
test('--mute or config sound off silences the session', async () => {
  const { soundOn } = await import('../src/term/app.mjs');
  assert.equal(soundOn({ sound: true }, {}), true);
  assert.equal(soundOn({ sound: true }, { mute: true }), false);
  assert.equal(soundOn({ sound: false }, {}), false);
});
test('a window that does not own the save refuses to harvest instead of faking it', async () => {
  const { harvestAction } = await import('../src/term/app.mjs');
  const { freshSave } = await import('../src/store.mjs');
  const s = freshSave(); s.beds.p = { plants: [{ g: 4, v: 0 }], seeds: 0, water: 0, sun: 0, compost: 0 };
  assert.match(harvestAction(s, false), /another bugpatch window/); assert.equal(s.nectar, 0);
  assert.match(harvestAction(s, true), /harvested 1/); assert.equal(s.nectar, 5);
});
test('--version, -v and version print the package version', () => {
  const { run } = sandbox();
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  for (const a of ['--version', '-v', 'version']) { const r = run(a); assert.equal(r.status, 0); assert.equal(r.stdout.trim(), `bugpatch ${v}`); }
});
test('help, -h and --help print usage; help <command> explains that command', () => {
  const { run } = sandbox();
  for (const a of [['help'], ['-h'], ['--help']]) { const r = run(...a); assert.equal(r.status, 0); assert.match(r.stdout, /usage:/); }
  for (const c of ['play', 'web', 'pane', 'status', 'emit', 'hooks', 'remind', 'doctor', 'config', 'snapshot']) {
    const a = run('help', c), b = run(c, '--help');
    assert.equal(a.status, 0, c); assert.match(a.stdout, new RegExp(`bugpatch ${c}`)); assert.match(a.stdout, /examples?:/i, c);
    assert.equal(b.stdout, a.stdout, `${c} --help`);
  }
  assert.equal(run('help', 'nope').status, 2);
});
test('emit --help prints help but records nothing', () => {
  const { env, run } = sandbox();
  assert.match(run('emit', '--help').stdout, /bugpatch emit/);
  assert.equal(fs.existsSync(path.join(env.BUGPATCH_HOME, 'events.jsonl')), false);
});
test('the man page is shipped, lint-clean and covers every command', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.files.includes('man')); assert.deepEqual(pkg.man, ['./man/bugpatch.1']); // a list: npm 11 links no man page from a string
  const man = fs.readFileSync(path.join(ROOT, 'man', 'bugpatch.1'), 'utf8');
  assert.match(man, new RegExp(`\\.TH BUGPATCH 1 .*${pkg.version}`));
  for (const c of ['play', 'web', 'pane', 'status', 'emit', 'hooks', 'remind', 'doctor', 'config', 'snapshot', 'help', 'setup', 'greet']) assert.match(man, new RegExp(`^\\.B(?:R)? ${c}\\b`, 'm'), c);
  const lint = spawnSync('mandoc', ['-T', 'lint', '-W', 'warning', path.join(ROOT, 'man', 'bugpatch.1')], { encoding: 'utf8' });
  if (!lint.error) assert.equal(lint.stdout + lint.stderr, '', 'mandoc lint');
});
test('emit loads only what it needs (no renderer, game or web code)', () => {
  const seen = new Set(), walk = f => {
    if (seen.has(f)) return; seen.add(f);
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/^import .* from '(\.[^']+)'/gm)) walk(path.resolve(path.dirname(f), m[1]));
  };
  walk(path.join(ROOT, 'src', 'cli', 'emit.mjs'));
  for (const f of seen) assert.ok(!/[/\\](term|game|web|hooks)[/\\]|commands\.mjs$/.test(f), f);
  assert.match(fs.readFileSync(BIN, 'utf8'), /cmd === 'emit'\) \{[^}]*src\/cli\/emit\.mjs/);
});
test('greet: quiet the first time, then tells you what grew since', () => {
  const { env, run } = sandbox();
  assert.equal(run('greet', '--json').stdout, '{}\n');
  const ev = path.join(env.BUGPATCH_HOME, 'events.jsonl'), t = Date.now();
  fs.appendFileSync(ev, [{ t, agent: 'claude', project: 'app', kind: 'prompt' }, { t: t + 1, agent: 'claude', project: 'app', kind: 'commit' }].map(e => JSON.stringify(e)).join('\n') + '\n');
  const msg = JSON.parse(run('greet', '--json').stdout).systemMessage;
  assert.match(msg, /your garden grew 1 bloom while you were away/);
  assert.equal(run('greet', '--json').stdout, '{}\n');
  assert.match(run('greet').stdout, /^$/);
});
test('setup --dry-run lists hooks, statusline and the tmux key, changing nothing', () => {
  const { d, env, run } = sandbox();
  fs.writeFileSync(path.join(d, '.tmux.conf'), 'set -g mouse on\n');
  const r = run('setup', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Claude Code hooks/); assert.match(r.stdout, /statusLine/); assert.match(r.stdout, /bind-key B split-window/);
  assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'settings.json')), false);
  assert.equal(fs.readFileSync(path.join(d, '.tmux.conf'), 'utf8'), 'set -g mouse on\n');
});
test('setup --yes applies everything; hooks remove takes it all back', () => {
  const { d, env, run } = sandbox();
  fs.writeFileSync(path.join(d, '.tmux.conf'), 'set -g mouse on\n');
  assert.equal(run('setup', '--yes').status, 0);
  const s = JSON.parse(fs.readFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'settings.json'), 'utf8'));
  assert.match(s.statusLine.command, /bugpatch\.mjs" status --line --link --agent claude$/);
  assert.equal(s.statusLine.refreshInterval, 5, 'redrawn every 5 s, so the turn timer and the play link show during long commands');
  assert.match(s.hooks.SessionStart[0].hooks[0].command, /bugpatch\.mjs" greet --json$/);
  assert.match(fs.readFileSync(path.join(d, '.tmux.conf'), 'utf8'), /^bind-key B split-window -h -l 45% '.*bugpatch\.mjs.*' # bugpatch$/m);
  assert.equal(run('hooks', 'remove', '--yes').status, 0);
  assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'settings.json')), false);
  assert.equal(fs.readFileSync(path.join(d, '.tmux.conf'), 'utf8'), 'set -g mouse on\n');
});
test('setup keeps an existing statusline and says how to add bugpatch to it', () => {
  const { env, run } = sandbox();
  fs.writeFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'settings.json'), JSON.stringify({ statusLine: { type: 'command', command: 'mine.sh' } }));
  const r = run('setup', '--yes');
  assert.match(r.stdout, /already have a statusline/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'settings.json'), 'utf8')).statusLine.command, 'mine.sh');
});
test('config: reduceMotion and colorblind can be switched on', () => {
  const { run } = sandbox();
  assert.match(run('config', 'reduceMotion', 'on').stdout, /reduceMotion: on/);
  assert.match(run('config', 'colorblind', 'on').stdout, /colorblind: on/);
  assert.match(run('config').stdout, /reduceMotion: on\ncolorblind: on|colorblind: on/);
});
test('harvest can unlock a trophy; colours refuse in a window that does not save', async () => {
  const { harvestAction, colourAction } = await import('../src/term/app.mjs');
  const { freshSave } = await import('../src/store.mjs');
  const s = freshSave(); s.totals.harvested = 9; s.beds.x = { plants: [{ g: 4, v: 0 }], seeds: 0, water: 0, sun: 0, compost: 0, blooms: 0, lastT: 0 };
  assert.match(harvestAction(s, true), /trophy: Green thumb/);
  s.nectar = 500;
  assert.match(colourAction(s, false, 'dart', 'buy'), /another bugpatch window/); assert.equal(s.nectar, 500);
  assert.match(colourAction(s, true, 'dart', 'buy'), /unlocked meadow/);
  assert.match(colourAction(s, true, 'dart', 'next'), /colour classic/);
});
test('status --line while another window saves leaves the event inbox alone', () => {
  const { env, run } = sandbox(), ev = path.join(env.BUGPATCH_HOME, 'events.jsonl');
  fs.mkdirSync(env.BUGPATCH_HOME, { recursive: true });
  fs.writeFileSync(path.join(env.BUGPATCH_HOME, 'writer.lock'), String(process.pid));
  const line = JSON.stringify({ t: Date.now(), agent: 'm', project: 'x', kind: 'edit' }) + '\n';
  fs.writeFileSync(ev, line.repeat(6000));
  assert.equal(run('status', '--line').status, 0);
  assert.equal(fs.statSync(ev).size, line.length * 6000);
});
test('status rewrites the save only when something changed', async () => {
  const { refreshedSave } = await import('../src/cli/commands.mjs');
  const { paths } = await import('../src/paths.mjs');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-quiet-'));
  const P = paths({ HOME: d, USERPROFILE: d, BUGPATCH_HOME: path.join(d, 's'), CLAUDE_CONFIG_DIR: path.join(d, 'c'), CODEX_HOME: path.join(d, 'x') });
  const { appendEvent } = await import('../src/sensors/manual.mjs');
  appendEvent(P.events, { t: Date.now(), agent: 'claude', project: 'p', kind: 'prompt' });
  refreshedSave(P);
  const long = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(P.save, long, long);
  refreshedSave(P);
  assert.equal(fs.statSync(P.save).mtimeMs, long.getTime(), 'nothing new: no write');
  appendEvent(P.events, { t: Date.now(), agent: 'claude', project: 'p', kind: 'edit' });
  refreshedSave(P);
  assert.ok(fs.statSync(P.save).mtimeMs > long.getTime(), 'a new event: written');
});

test('emit --json (agent hooks) names the project from the cwd the agent sends on stdin, not the hook\'s own folder', () => {
  const { d, env } = sandbox();
  const repo = path.join(d, 'my-repo'); fs.mkdirSync(path.join(repo, '.git'), { recursive: true }); fs.mkdirSync(path.join(repo, 'src'));
  const r = spawnSync(process.execPath, [BIN, 'emit', 'turn_end', '--agent', 'antigravity', '--json'], { env, cwd: os.tmpdir(), input: JSON.stringify({ cwd: path.join(repo, 'src'), hookEventName: 'Stop' }), encoding: 'utf8' });
  assert.equal(r.stdout.trim(), '{}');
  const ev = JSON.parse(fs.readFileSync(path.join(env.BUGPATCH_HOME, 'events.jsonl'), 'utf8').trim().split('\n').pop());
  assert.equal(ev.project, 'my-repo');
  const ws = spawnSync(process.execPath, [BIN, 'emit', 'edit', '--agent', 'antigravity', '--json'], { env, cwd: os.tmpdir(), input: JSON.stringify({ cwd: '', workspacePaths: [repo] }), encoding: 'utf8' });
  assert.equal(ws.status, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.BUGPATCH_HOME, 'events.jsonl'), 'utf8').trim().split('\n').pop()).project, 'my-repo');
});

test('status --line never prints a link or starts a server unless asked (--link, as the Claude Code statusline is set up)', () => {
  const { env } = sandbox();
  const now = Date.now();
  fs.mkdirSync(env.BUGPATCH_HOME, { recursive: true });
  fs.writeFileSync(path.join(env.BUGPATCH_HOME, 'events.jsonl'), JSON.stringify({ t: now - 45e3, agent: 'aider', project: 'demo', kind: 'prompt' }) + '\n');
  const r = spawnSync(process.execPath, [BIN, 'status', '--line'], { env, encoding: 'utf8' });
  assert.match(r.stdout, /aider working/);
  assert.doesNotMatch(r.stdout, /\x1b\]8;;/);
  assert.equal(fs.existsSync(path.join(env.BUGPATCH_HOME, 'web.json.starting')), false);
});

test('emit invoke (Antigravity PreInvocation, before every model call): a new prompt starts a turn, repeats only keep it live', () => {
  const { env } = sandbox();
  const call = (conv, text) => spawnSync(process.execPath, [BIN, 'emit', 'invoke', '--agent', 'antigravity', '--json'], { env, cwd: os.tmpdir(), input: JSON.stringify({ hookEventName: 'PreInvocation', conversationId: conv, lastUserInput: text, cwd: '/r/proj' }), encoding: 'utf8' });
  for (const [c, t] of [['a', 'fix the test'], ['a', 'fix the test'], ['a', 'now ship it'], ['b', 'now ship it']]) assert.equal(call(c, t).stdout.trim(), '{}');
  const kinds = fs.readFileSync(path.join(env.BUGPATCH_HOME, 'events.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l).kind);
  assert.deepEqual(kinds, ['prompt', 'busy', 'prompt', 'prompt'], 'per conversation');
  assert.doesNotMatch(fs.readdirSync(env.BUGPATCH_HOME).map(f => fs.readFileSync(path.join(env.BUGPATCH_HOME, f), 'utf8')).join(''), /fix the test/, 'the prompt text is never stored');
});

test('emit notes the terminal the agent runs in (so the browser can bring that one back)', () => {
  const { env } = sandbox(), ev = path.join(env.BUGPATCH_HOME, 'events.jsonl');
  spawnSync(process.execPath, [BIN, 'emit', 'turn_end', '--agent', 'antigravity'], { env: { ...env, TERM_PROGRAM: 'ghostty' }, encoding: 'utf8' });
  spawnSync(process.execPath, [BIN, 'emit', 'turn_end', '--agent', 'aider'], { env: { ...env, TERM_PROGRAM: '' }, encoding: 'utf8' });
  const [a, b] = fs.readFileSync(ev, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(a.term, 'ghostty');
  assert.equal(b.term, undefined);
});

test('emit notes the agent\'s app too (macOS bundle id: names the exact app, and survives tmux)', () => {
  const { env } = sandbox(), ev = path.join(env.BUGPATCH_HOME, 'events.jsonl');
  spawnSync(process.execPath, [BIN, 'emit', 'turn_end', '--agent', 'claude'], { env: { ...env, TERM_PROGRAM: 'tmux', __CFBundleIdentifier: 'com.mitchellh.ghostty' }, encoding: 'utf8' });
  const e = JSON.parse(fs.readFileSync(ev, 'utf8').trim());
  assert.equal(e.app, 'com.mitchellh.ghostty');
});
