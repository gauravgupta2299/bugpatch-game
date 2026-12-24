import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { paths } from '../src/paths.mjs';
import { loadConfig, writeConfig } from '../src/store.mjs';
import { planInstall, applyInstall, removeHooks, hooksStatus, parseTomlStrings } from '../src/hooks/install.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOTIFY = path.join(ROOT, 'src', 'hooks', 'codex-notify.mjs');
function setup() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-hooks-'));
  const env = { HOME: d, USERPROFILE: d, BUGPATCH_HOME: path.join(d, 's'), CLAUDE_CONFIG_DIR: path.join(d, 'c'), CODEX_HOME: path.join(d, 'x') };
  const P = paths(env);
  assert.ok(P.antigravity.startsWith(d) && P.aider.startsWith(d) && P.opencode.startsWith(d));
  fs.mkdirSync(P.claude, { recursive: true }); fs.mkdirSync(P.codex, { recursive: true });
  return { d, P, env, settings: path.join(P.claude, 'settings.json'), toml: path.join(P.codex, 'config.toml') };
}
const THEIRS = { matcher: '', hooks: [{ type: 'command', command: 'say done' }] };
const CODEX = 'notify = ["/x/Notify App", "turn-ended"]\nmodel = "y"\n\n[tui]\nnotifications = true\n';
const install = P => { const plan = planInstall(P); assert.equal(plan.error, undefined); applyInstall(P, plan); return plan; };

test('claude: ours are added next to theirs; reinstall is a no-op; remove keeps theirs', () => {
  const { P, settings } = setup();
  fs.writeFileSync(settings, JSON.stringify({ model: 'opus', hooks: { Stop: [THEIRS] } }, null, 2));
  install(P);
  const s = JSON.parse(fs.readFileSync(settings, 'utf8'));
  assert.equal(s.model, 'opus'); assert.equal(s.hooks.Stop.length, 2); assert.deepEqual(s.hooks.Stop[0], THEIRS);
  for (const [ev, kind] of [['UserPromptSubmit', 'prompt'], ['Stop', 'turn_end'], ['Notification', 'needs_input']]) {
    const cmd = s.hooks[ev].at(-1).hooks[0].command;
    assert.match(cmd, /bugpatch\.mjs" emit /); assert.ok(cmd.endsWith(`emit ${kind} --agent claude`), cmd);
  }
  const bytes = fs.readFileSync(settings, 'utf8');
  assert.equal(planInstall(P).changes.length, 0);
  removeHooks(P);
  assert.deepEqual(JSON.parse(fs.readFileSync(settings, 'utf8')), { model: 'opus', hooks: { Stop: [THEIRS] } });
  assert.ok(bytes.length > 0);
});
test('claude: a missing settings file is created; broken JSON is refused untouched', () => {
  const { P, settings } = setup();
  install(P); assert.ok(JSON.parse(fs.readFileSync(settings, 'utf8')).hooks.Stop);
  fs.writeFileSync(settings, '{ not json');
  assert.match(planInstall(P).error, /settings\.json/);
  assert.equal(fs.readFileSync(settings, 'utf8'), '{ not json');
});
test('codex: our notify replaces theirs and remove restores the file byte for byte', async () => {
  const { P, toml } = setup();
  fs.writeFileSync(toml, CODEX);
  install(P);
  const lines = fs.readFileSync(toml, 'utf8').split('\n');
  assert.match(lines[0], /^notify = \[".*", ".*codex-notify\.mjs"\]$/);
  assert.equal(lines.slice(1).join('\n'), CODEX.split('\n').slice(1).join('\n'));
  const { originalNotifier } = await import('../src/hooks/adapters.mjs');
  assert.deepEqual(originalNotifier(P), ['/x/Notify App', 'turn-ended']);
  assert.equal(planInstall(P).changes.length, 0);
  removeHooks(P);
  assert.equal(fs.readFileSync(toml, 'utf8'), CODEX);
});
test('codex: with no notify line ours is inserted, and removed cleanly', () => {
  const { P, toml } = setup();
  fs.writeFileSync(toml, 'model = "y"\n');
  install(P);
  assert.match(fs.readFileSync(toml, 'utf8'), /^notify = /);
  removeHooks(P);
  assert.equal(fs.readFileSync(toml, 'utf8'), 'model = "y"\n');
});
test('codex: a notify inside a table is not top-level; a multi-line notify is refused', () => {
  const { P, toml } = setup();
  fs.writeFileSync(toml, 'model = "y"\n[profiles.x]\nnotify = ["a"]\n');
  install(P);
  const t = fs.readFileSync(toml, 'utf8');
  assert.match(t.split('\n')[0], /^notify = /); assert.match(t, /\[profiles\.x\]\nnotify = \["a"\]/);
  const m = setup();
  const multi = 'notify = [\n  "a",\n  "b",\n]\n';
  fs.writeFileSync(m.toml, multi);
  assert.match(planInstall(m.P).error, /multi-line/);
  assert.equal(fs.readFileSync(m.toml, 'utf8'), multi);
});
test('backups are written before files change', () => {
  const { P, settings, toml } = setup();
  fs.writeFileSync(settings, '{}'); fs.writeFileSync(toml, CODEX);
  install(P);
  const b = f => fs.readdirSync(path.dirname(f)).filter(n => n.startsWith(path.basename(f) + '.bugpatch-backup-'));
  assert.equal(b(settings).length, 1); assert.equal(b(toml).length, 1);
  assert.equal(fs.readFileSync(path.join(P.codex, b(toml)[0]), 'utf8'), CODEX);
});
test('hooksStatus reports each agent', () => {
  const { P, toml } = setup();
  assert.match(hooksStatus(P), /claude \(.*\): not installed/);
  fs.writeFileSync(toml, CODEX); install(P);
  assert.match(hooksStatus(P), /claude \(.*\): installed/); assert.match(hooksStatus(P), /codex \(.*\): installed/);
});
test('TOML string arrays parse both quote styles and escapes', () => {
  assert.deepEqual(parseTomlStrings(`["/a b", 'c\\d', "e\\"f"]`), ['/a b', 'c\\d', 'e"f']);
});
test('codex-notify records turn_end and chains to the original notifier', () => {
  const { d, P, env } = setup();
  const out = path.join(d, 'out.txt');
  fs.mkdirSync(P.state, { recursive: true });
  const argv = [process.execPath, '-e', "require('fs').writeFileSync(process.env.OUT, process.argv.at(-1))"];
  fs.writeFileSync(path.join(P.state, 'hooks-original-codex.json'), JSON.stringify({ text: `notify = [${argv.map(a => JSON.stringify(a)).join(', ')}]\n`, installed: '' }));
  const payload = JSON.stringify({ type: 'agent-turn-complete', cwd: '/tmp/r' });
  const r = spawnSync(process.execPath, [NOTIFY, payload], { env: { ...process.env, ...env, OUT: out, TERM_PROGRAM: 'iTerm.app', __CFBundleIdentifier: 'com.googlecode.iterm2' }, encoding: 'utf8' });
  assert.equal(r.status, 0); assert.equal(r.stdout, '');
  const ev = JSON.parse(fs.readFileSync(P.events, 'utf8').trim());
  assert.equal(ev.kind, 'turn_end'); assert.equal(ev.agent, 'codex'); assert.equal(ev.project, 'r');
  assert.equal(ev.term, 'iTerm.app', 'the terminal Codex runs in'); assert.equal(ev.app, 'com.googlecode.iterm2');
  for (let i = 0; i < 100 && !fs.existsSync(out); i++) spawnSync('sleep', ['0.05']);
  assert.equal(fs.readFileSync(out, 'utf8'), payload);
});
test('codex-notify never fails, even on garbage', () => {
  const { env } = setup();
  const r = spawnSync(process.execPath, [NOTIFY, 'not json'], { env: { ...process.env, ...env }, encoding: 'utf8' });
  assert.equal(r.status, 0);
});
test('hooks use a stable node path from PATH when it is the same binary', { skip: process.platform === 'win32' && 'symlinks need admin rights on Windows' }, async () => {
  const { stableNode } = await import('../src/hooks/install.mjs');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-node-'));
  const real = path.join(d, 'Cellar', 'node', '9.9.9', 'bin', 'node'), stable = path.join(d, 'bin', 'node');
  fs.mkdirSync(path.dirname(real), { recursive: true }); fs.mkdirSync(path.dirname(stable), { recursive: true });
  fs.writeFileSync(real, ''); fs.chmodSync(real, 0o755); fs.symlinkSync(real, stable);
  assert.equal(stableNode(real, [path.join(d, 'nope'), path.dirname(stable)].join(path.delimiter)), stable);
  assert.equal(stableNode(real, '/definitely/not'), real);
});
test('installing from a temporary npx cache is refused', () => {
  const { P, settings } = setup();
  const plan = planInstall(P, { bin: '/Users/me/.npm/_npx/abc123/node_modules/bugpatch/bin/bugpatch.mjs' });
  assert.match(plan.error, /npm i -g bugpatch/);
  assert.equal(fs.existsSync(settings), false);
});
test('claude: a 4-space settings file without a trailing newline round-trips byte for byte', () => {
  const { P, settings } = setup();
  const orig = JSON.stringify({ model: 'opus', hooks: { Stop: [THEIRS] } }, null, 4);
  fs.writeFileSync(settings, orig);
  install(P);
  const after = fs.readFileSync(settings, 'utf8');
  assert.match(after, /\n {4}"model"/); assert.ok(!after.endsWith('\n'));
  removeHooks(P);
  assert.equal(fs.readFileSync(settings, 'utf8'), orig);
});
test('claude: if the user edited settings after install, remove keeps their edit and their empty hooks object', () => {
  const { P, settings } = setup();
  fs.writeFileSync(settings, JSON.stringify({ hooks: {} }, null, 2) + '\n');
  install(P);
  const s = JSON.parse(fs.readFileSync(settings, 'utf8')); s.theme = 'dark';
  fs.writeFileSync(settings, JSON.stringify(s, null, 2) + '\n');
  removeHooks(P);
  assert.deepEqual(JSON.parse(fs.readFileSync(settings, 'utf8')), { hooks: {}, theme: 'dark' });
});
test('claude: a settings file bugpatch created is deleted again on remove', () => {
  const { P, settings } = setup();
  install(P); removeHooks(P);
  assert.equal(fs.existsSync(settings), false);
});
test('backups never overwrite each other, even within one second', () => {
  const { P, settings } = setup();
  fs.writeFileSync(settings, '{"a":1}');
  install(P); removeHooks(P); install(P); removeHooks(P);
  const backups = fs.readdirSync(P.claude).filter(n => n.includes('.bugpatch-backup-'));
  assert.equal(backups.length, 4);
  assert.ok(backups.some(b => fs.readFileSync(path.join(P.claude, b), 'utf8') === '{"a":1}'));
});
test('hooks pointing at an old bugpatch location are updated in place', () => {
  const { P, settings, toml } = setup();
  fs.writeFileSync(toml, CODEX);
  let plan = planInstall(P, { bin: '/old/place/bin/bugpatch.mjs', notify: '/old/place/src/hooks/codex-notify.mjs' }); applyInstall(P, plan);
  plan = planInstall(P);
  assert.equal(plan.changes.length, 2); applyInstall(P, plan);
  const s = fs.readFileSync(settings, 'utf8');
  assert.ok(!s.includes('/old/place')); assert.equal(JSON.parse(s).hooks.Stop.length, 1);
  assert.ok(!fs.readFileSync(toml, 'utf8').includes('/old/place'));
  removeHooks(P); assert.equal(fs.readFileSync(toml, 'utf8'), CODEX);
});

// ── more agents ──
const AG_THEIRS = { 'my-lint': { PostToolUse: [{ matcher: 'run_command', hooks: [{ type: 'command', command: './lint.sh' }] }] } };
test('antigravity: a named bugpatch entry is added to hooks.json and removed again', () => {
  const { P } = setup();
  fs.mkdirSync(P.antigravity, { recursive: true });
  const f = path.join(P.antigravity, 'hooks.json');
  fs.writeFileSync(f, JSON.stringify(AG_THEIRS, null, 2) + '\n');
  install(P);
  const h = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.deepEqual(h['my-lint'], AG_THEIRS['my-lint']);
  for (const tool of ['write_to_file', 'replace_file_content', 'multi_replace_file_content']) // Antigravity's own edit tools
    assert.ok(h.bugpatch.PostToolUse[0].matcher.split('|').includes(tool), tool);
  assert.match(h.bugpatch.PostToolUse[0].hooks[0].command, /emit edit --agent antigravity --json$/);
  assert.match(h.bugpatch.Stop[0].command, /emit turn_end --agent antigravity --json$/);
  assert.equal(planInstall(P).changes.length, 0);
  assert.match(hooksStatus(P), /antigravity: installed/);
  removeHooks(P);
  assert.equal(fs.readFileSync(f, 'utf8'), JSON.stringify(AG_THEIRS, null, 2) + '\n');
});
test('antigravity: skipped when not installed; hooks.json created when its config folder exists', () => {
  const { P } = setup();
  assert.ok(!planInstall(P).changes.some(c => /Antigravity/.test(c.label)));
  fs.mkdirSync(P.antigravity, { recursive: true }); install(P);
  assert.ok(fs.existsSync(path.join(P.antigravity, 'hooks.json')));
  removeHooks(P); assert.equal(fs.existsSync(path.join(P.antigravity, 'hooks.json')), false);
});
test('emit --json prints {} so JSON-reading hook runners are happy', () => {
  const { env } = setup();
  const r = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'bugpatch.mjs'), 'emit', 'edit', '--agent', 'antigravity', '--json'], { env: { ...process.env, ...env }, encoding: 'utf8' });
  assert.equal(r.stdout, '{}\n'); assert.equal(r.status, 0);
});
test('aider: notifications_command is added to .aider.conf.yml and removed again', () => {
  const { P } = setup();
  const orig = 'model: sonnet\nauto-commits: false\n';
  fs.writeFileSync(P.aider, orig); install(P);
  const y = fs.readFileSync(P.aider, 'utf8');
  assert.ok(y.startsWith(orig)); assert.match(y, /^notifications: true$/m);
  assert.match(y, /^notifications_command: '".+" ".+bugpatch\.mjs" emit turn_end --agent aider'$/m);
  assert.equal(planInstall(P).changes.length, 0);
  removeHooks(P); assert.equal(fs.readFileSync(P.aider, 'utf8'), orig);
});
test('aider: an existing notifications_command is never overwritten', () => {
  const { P } = setup();
  fs.writeFileSync(P.aider, 'notifications_command: say done\n');
  const plan = planInstall(P);
  assert.equal(plan.changes.some(c => /Aider/.test(c.label)), false);
  assert.ok(plan.notes.some(n => /aider.*notifications_command/i.test(n)));
});
test('opencode: a plugin file is written to the global plugins folder and removed again', async () => {
  const { P } = setup();
  fs.mkdirSync(P.opencode, { recursive: true }); install(P);
  const f = path.join(P.opencode, 'plugins', 'bugpatch.js'), src = fs.readFileSync(f, 'utf8');
  assert.match(src, /session\.idle/); assert.match(src, /'--agent', 'opencode'/);
  const m = f.replace(/\.js$/, '.test.mjs'); fs.copyFileSync(f, m); // OpenCode runs it with Bun; old Node needs .mjs to see ESM
  const mod = await import(pathToFileURL(m).href); fs.unlinkSync(m);
  const hooks = await Object.values(mod)[0]({});
  assert.equal(typeof hooks.event, 'function');
  removeHooks(P); assert.equal(fs.existsSync(f), false);
});
test('opencode: a plugin file the user changed is left alone on remove', () => {
  const { P } = setup();
  fs.mkdirSync(P.opencode, { recursive: true }); install(P);
  const f = path.join(P.opencode, 'plugins', 'bugpatch.js');
  fs.appendFileSync(f, '\n// mine\n'); removeHooks(P);
  assert.ok(fs.readFileSync(f, 'utf8').includes('// mine'));
});

test('hooks go into every Claude Code folder, and remove takes them out of every one', () => {
  const { d, P } = setup();
  const work = path.join(d, '.claude-work'); fs.mkdirSync(work); fs.writeFileSync(path.join(work, 'settings.json'), '{\n  "model": "x"\n}\n');
  assert.ok(!planInstall(P).changes.some(c => c.file.startsWith(work)), 'only found by looking (could be a backup): not touched until confirmed');
  writeConfig(P.config, { ...loadConfig(P.config), claudeDirs: [work] }); // as setup does when you say yes
  const plan = install(P);
  const files = plan.changes.filter(c => c.agent.startsWith('claude')).map(c => c.file).sort();
  assert.deepEqual(files, [path.join(P.claude, 'settings.json'), path.join(work, 'settings.json')].sort());
  assert.match(fs.readFileSync(path.join(work, 'settings.json'), 'utf8'), /emit turn_end --agent claude/);
  assert.match(hooksStatus(P), /claude \(.*\.claude-work\): installed/);
  removeHooks(P);
  assert.equal(fs.readFileSync(path.join(work, 'settings.json'), 'utf8'), '{\n  "model": "x"\n}\n');
});

test('codex: notify goes into every Codex folder; each chains to its own original notifier', () => {
  const { d, P, env } = setup();
  const work = path.join(d, '.codex-work'); fs.mkdirSync(work);
  fs.writeFileSync(path.join(P.codex, 'config.toml'), CODEX);
  const out = path.join(d, 'work-out.txt');
  const mine = [process.execPath, '-e', "require('fs').writeFileSync(process.env.OUT, 'work')"];
  fs.writeFileSync(path.join(work, 'config.toml'), `notify = [${mine.map(a => JSON.stringify(a)).join(', ')}]\n`);
  writeConfig(P.config, { ...loadConfig(P.config), codexDirs: [work] });
  install(P);
  for (const f of [path.join(P.codex, 'config.toml'), path.join(work, 'config.toml')]) assert.match(fs.readFileSync(f, 'utf8'), /codex-notify\.mjs/);
  const r = spawnSync(process.execPath, [NOTIFY, JSON.stringify({ type: 'agent-turn-complete', cwd: '/tmp/r' })], { env: { ...process.env, ...env, CODEX_HOME: work, OUT: out }, encoding: 'utf8' });
  assert.equal(r.status, 0);
  for (let i = 0; i < 100 && !fs.existsSync(out); i++) spawnSync('sleep', ['0.05']);
  assert.equal(fs.readFileSync(out, 'utf8'), 'work', "the work folder's own notifier ran");
  removeHooks(P);
  assert.equal(fs.readFileSync(path.join(P.codex, 'config.toml'), 'utf8'), CODEX);
  assert.match(fs.readFileSync(path.join(work, 'config.toml'), 'utf8'), /^notify = \[.*writeFileSync/);
});

test('an install from before per-folder records (record named "claude") is still removed byte for byte', () => {
  const { P, settings } = setup();
  fs.writeFileSync(settings, '{ "model": "opus" }\n');
  const plan = install(P);
  const id = plan.changes.find(c => c.file === settings).agent;
  const own = path.join(P.state, `hooks-original-${id}.json`);
  if (id !== 'claude') fs.renameSync(own, path.join(P.state, 'hooks-original-claude.json')); // as an older version left it
  removeHooks(P);
  assert.equal(fs.readFileSync(settings, 'utf8'), '{ "model": "opus" }\n');
});

test('an older bugpatch statusline (no refreshInterval) is brought up to date by setup', () => {
  const { P, settings } = setup();
  fs.writeFileSync(settings, JSON.stringify({ statusLine: { type: 'command', command: '"node" "/x/bugpatch.mjs" status --line --link' } }));
  const c = planInstall(P, { node: 'node', bin: '/x/bugpatch.mjs', step: 'statusline' }).changes.find(x => x.file === settings);
  assert.ok(c, 'a change is planned');
  assert.equal(JSON.parse(c.after).statusLine.refreshInterval, 5);
});

// ── iTerm2: a "bugpatch" profile, so one key binding can split the window and start the game ──
const itermDir = P => path.dirname(P.itermProfile);
test('iTerm2: a dynamic "bugpatch" profile that runs the game is added (only when asked); remove deletes it', () => {
  const { P } = setup();
  fs.mkdirSync(path.dirname(itermDir(P)), { recursive: true }); // ~/Library/Application Support/iTerm2: iTerm2 is used here
  assert.ok(!planInstall(P).changes.some(c => c.file === P.itermProfile), 'not without being asked (it is opt-in)');
  const plan = planInstall(P, { node: 'node', bin: '/x/bugpatch.mjs', step: 'keys' });
  applyInstall(P, plan);
  const prof = JSON.parse(fs.readFileSync(P.itermProfile, 'utf8')).Profiles[0];
  assert.equal(prof.Name, 'bugpatch');
  assert.equal(prof['Custom Command'], 'Yes');
  assert.match(prof.Command, /"node" "\/x\/bugpatch\.mjs"/);
  assert.equal(planInstall(P, { node: 'node', bin: '/x/bugpatch.mjs', step: 'keys' }).changes.length, 0, 'reinstall is a no-op');
  removeHooks(P);
  assert.equal(fs.existsSync(P.itermProfile), false);
});
test('iTerm2: nothing when iTerm2 is not used here', () => {
  const { P } = setup();
  assert.ok(!planInstall(P, { step: 'keys' }).changes.some(c => c.file === P.itermProfile));
});

// ── Antigravity CLI statusline: ~/.gemini/antigravity-cli/settings.json, below Antigravity's own line ──
test('Antigravity statusline: added by the statusline step under the built-in line; remove gives back the file byte for byte', () => {
  const { P } = setup();
  fs.mkdirSync(path.dirname(P.agySettings), { recursive: true });
  const orig = '{\n  "model": "x"\n}\n';
  fs.writeFileSync(P.agySettings, orig);
  assert.ok(!planInstall(P).changes.some(c => c.file === P.agySettings), 'only when the statusline is asked for');
  applyInstall(P, planInstall(P, { node: 'node', bin: '/x/bugpatch.mjs', step: 'statusline' }));
  const s = JSON.parse(fs.readFileSync(P.agySettings, 'utf8'));
  assert.equal(s.model, 'x');
  assert.equal(s.statusLine.type, 'command');
  assert.match(s.statusLine.command, /"\/x\/bugpatch\.mjs" status --line --link --agent antigravity$/);
  assert.equal(s.statusLine.stack_with_default, true, 'below Antigravity\'s own line, not instead of it');
  assert.equal(planInstall(P, { node: 'node', bin: '/x/bugpatch.mjs', step: 'statusline' }).changes.filter(c => c.file === P.agySettings).length, 0);
  removeHooks(P);
  assert.equal(fs.readFileSync(P.agySettings, 'utf8'), orig);
});
test('Antigravity statusline: someone else\'s is left alone, with a note', () => {
  const { P } = setup();
  fs.mkdirSync(path.dirname(P.agySettings), { recursive: true });
  fs.writeFileSync(P.agySettings, JSON.stringify({ statusLine: { type: 'command', command: 'mine.sh' } }));
  const plan = planInstall(P, { step: 'statusline' });
  assert.ok(!plan.changes.some(c => c.file === P.agySettings));
  assert.ok(plan.notes.some(n => /Antigravity/.test(n)));
});
test('Antigravity statusline: nothing when the Antigravity CLI is not used here', () => {
  const { P } = setup();
  assert.ok(!planInstall(P, { step: 'statusline' }).changes.some(c => c.file === P.agySettings));
});

test('Antigravity hooks: PreInvocation reports turns (emit invoke), so its turns start and show as working', () => {
  const { P } = setup();
  fs.mkdirSync(P.antigravity, { recursive: true });
  install(P);
  const h = JSON.parse(fs.readFileSync(path.join(P.antigravity, 'hooks.json'), 'utf8')).bugpatch;
  assert.match(h.PreInvocation[0].command, /emit invoke --agent antigravity --json$/);
});

test('status: hooks from an older bugpatch say they are out of date, and install brings them up to date', () => {
  const { P } = setup();
  fs.mkdirSync(P.antigravity, { recursive: true });
  const f = path.join(P.antigravity, 'hooks.json');
  install(P);
  const h = JSON.parse(fs.readFileSync(f, 'utf8'));
  h.bugpatch.PostToolUse[0].matcher = 'write_file|edit_file'; // what 0.7.0 wrote
  fs.writeFileSync(f, JSON.stringify(h, null, 2));
  assert.match(hooksStatus(P), /antigravity: out of date \(run bugpatch hooks install\)/);
  install(P);
  assert.match(hooksStatus(P), /antigravity: installed(?! ·.*antigravity)/);
  assert.doesNotMatch(hooksStatus(P), /out of date/);
});

test('statuslines name their agent; an older one is flagged by status and refreshed by a plain hooks install', () => {
  const { P, settings } = setup();
  fs.mkdirSync(path.dirname(P.agySettings), { recursive: true });
  fs.writeFileSync(P.agySettings, '{}\n');
  applyInstall(P, planInstall(P, { node: 'node', bin: '/x/bugpatch.mjs' }));
  applyInstall(P, planInstall(P, { node: 'node', bin: '/x/bugpatch.mjs', step: 'statusline' }));
  assert.match(JSON.parse(fs.readFileSync(settings, 'utf8')).statusLine.command, /status --line --link --agent claude$/);
  assert.match(JSON.parse(fs.readFileSync(P.agySettings, 'utf8')).statusLine.command, /status --line --link --agent antigravity$/);
  const opts = { node: 'node', bin: '/x/bugpatch.mjs' };
  assert.doesNotMatch(hooksStatus(P, opts), /out of date/);
  for (const f of [settings, P.agySettings]) { // as 0.7.0 wrote them
    const s = JSON.parse(fs.readFileSync(f, 'utf8')); s.statusLine.command = s.statusLine.command.replace(/ --agent \w+$/, '');
    fs.writeFileSync(f, JSON.stringify(s));
  }
  assert.match(hooksStatus(P, opts), /agy-statusline: out of date/);
  assert.match(hooksStatus(P, opts), /claude[^·]*: out of date/);
  applyInstall(P, planInstall(P, opts)); // plain `hooks install`
  assert.doesNotMatch(hooksStatus(P, opts), /out of date/);
  assert.match(JSON.parse(fs.readFileSync(P.agySettings, 'utf8')).statusLine.command, /--agent antigravity$/);
});

test('hooks without a statusline (declined in setup) are up to date, not out of date', () => {
  const { P, settings } = setup();
  const opts = { node: 'node', bin: '/x/bugpatch.mjs' };
  applyInstall(P, planInstall(P, opts));
  assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).statusLine, undefined);
  assert.doesNotMatch(hooksStatus(P, opts), /out of date/);
});

test('status: a statusline-only install (hooks declined in setup) is installed, not out of date', () => {
  const { P, settings } = setup();
  const opts = { node: 'node', bin: '/x/bugpatch.mjs' };
  applyInstall(P, planInstall(P, { ...opts, step: 'statusline' }));
  assert.match(hooksStatus(P, opts), /claude[^·]*: installed/);
  assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).hooks?.Stop, undefined);
});
