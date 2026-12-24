import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paths } from '../src/paths.mjs';
import { setupWizard } from '../src/hooks/setup.mjs';
import { loadConfig } from '../src/store.mjs';

function sandbox() {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-setup-'));
  const P = paths({ HOME: h, USERPROFILE: h, XDG_CONFIG_HOME: path.join(h, '.config'), BUGPATCH_HOME: path.join(h, 'state'), CODEX_HOME: path.join(h, '.codex') });
  fs.mkdirSync(path.join(h, '.claude', 'projects'), { recursive: true });
  fs.mkdirSync(P.codex, { recursive: true }); fs.writeFileSync(path.join(P.codex, 'config.toml'), 'model = "y"\n');
  return { h, P };
}
const scripted = answers => { const asked = []; return { asked, ask: async q => { asked.push(q); return answers.shift() ?? ''; } }; };
const quiet = () => { const out = []; return { out, log: s => out.push(String(s)) }; };

test('setup wizard: lists what it found, takes a folder it missed, then asks step by step', async () => {
  const { h, P } = sandbox();
  const alt = path.join(h, 'work-claude'); fs.mkdirSync(alt); fs.writeFileSync(path.join(alt, 'settings.json'), '{}\n');
  const { ask, asked } = scripted([path.join(h, 'nope'), alt, '', 'y', 'n']);
  const { out, log } = quiet();
  assert.equal(await setupWizard(P, {}, { ask, log, tty: true }), 0);
  const text = out.join('\n');
  assert.match(text, /✓ Claude Code\s+~?.*\.claude/);
  assert.match(text, /✓ Codex/);
  assert.match(text, /· Aider\s+not found/);
  assert.match(text, /not a Claude Code or Codex folder/);
  assert.deepEqual(loadConfig(P.config).claudeDirs, [alt]);
  for (const f of [path.join(h, '.claude', 'settings.json'), path.join(alt, 'settings.json')]) assert.match(fs.readFileSync(f, 'utf8'), /emit turn_end/, f);
  assert.match(fs.readFileSync(path.join(P.codex, 'config.toml'), 'utf8'), /codex-notify/);
  assert.doesNotMatch(fs.readFileSync(path.join(h, '.claude', 'settings.json'), 'utf8'), /statusLine/, 'statusline was declined');
  assert.match(text, /3\/4  the statusline \(Claude Code, Antigravity\)/);
  assert.ok(asked.filter(q => /apply\?/.test(q)).length >= 2);
});

test('setup --yes takes everything it found without asking; --dry-run changes nothing', async () => {
  const { h, P } = sandbox();
  const { ask, asked } = scripted([]);
  await setupWizard(P, { 'dry-run': true }, { ask, log: () => { }, tty: true });
  assert.equal(fs.existsSync(path.join(h, '.claude', 'settings.json')), false);
  await setupWizard(P, { yes: true }, { ask, log: () => { }, tty: true });
  assert.equal(asked.length, 0);
  assert.match(fs.readFileSync(path.join(h, '.claude', 'settings.json'), 'utf8'), /statusLine/);
});

test('setup wizard: a step you decline stays declined (the next step adds only its own change)', async () => {
  const { h, P } = sandbox();
  const { ask } = scripted(['', 'n', 'y', 'y']);
  await setupWizard(P, {}, { ask, log: () => { }, tty: true });
  const s = fs.readFileSync(path.join(h, '.claude', 'settings.json'), 'utf8');
  assert.match(s, /statusLine/);
  assert.doesNotMatch(s, /emit turn_end/, 'hooks were declined');
  assert.doesNotMatch(fs.readFileSync(path.join(P.codex, 'config.toml'), 'utf8'), /codex-notify/);
});

test('setup wizard: a folder only found by looking (maybe a backup) is connected only if you say so', async () => {
  const { h, P } = sandbox();
  for (const n of ['.claude-work', '.claude-backup']) { fs.mkdirSync(path.join(h, n)); fs.writeFileSync(path.join(h, n, 'settings.json'), '{}\n'); }
  const { ask, asked } = scripted(['n', 'y', '', 'y', 'n', 'n']); // backup: no · work: yes · no extra path · hooks · no statusline · no tmux
  const { out, log } = quiet();
  await setupWizard(P, {}, { ask, log, tty: true });
  assert.match(out.join("\n"), /\? Claude Code\s+~[\\/]\.claude-backup/);
  assert.equal(asked.filter(q => /Connect/.test(q)).length, 2);
  assert.match(fs.readFileSync(path.join(h, '.claude-work', 'settings.json'), 'utf8'), /emit turn_end/);
  assert.equal(fs.readFileSync(path.join(h, '.claude-backup', 'settings.json'), 'utf8'), '{}\n', 'the backup was left alone');
});

test('setup wizard, step 4: with iTerm2, adds the bugpatch profile and says how to bind the key', async () => {
  const { h, P } = sandbox();
  fs.mkdirSync(path.join(h, 'Library', 'Application Support', 'iTerm2'), { recursive: true });
  const { ask } = scripted(['', 'n', 'n', 'y']);
  const { out, log } = quiet();
  await setupWizard(P, {}, { ask, log, tty: true });
  assert.ok(fs.existsSync(P.itermProfile));
  assert.match(out.join('\n'), /Key Bindings.*Split Vertically with Profile.*bugpatch/s);
});

// ── first run: `bugpatch` offers setup once, when nothing is connected yet ──
test('first run: offers setup once; yes runs the wizard, and it is never asked again', async () => {
  const { offerSetup } = await import('../src/hooks/first-run.mjs');
  const { P } = sandbox(), q = quiet();
  const s = scripted(['y', 'n', 'n', 'n']); // offer, then each wizard step declined
  assert.equal(await offerSetup(P, { ask: s.ask, log: q.log, tty: true, env: {} }), true);
  assert.match(s.asked[0], /set it up now\? \[Y\/n\]/i);
  assert.ok(q.out.some(l => /bugpatch setup · 1\/4/.test(l)), 'the wizard ran');
  const again = scripted([]);
  assert.equal(await offerSetup(P, { ask: again.ask, log: q.log, tty: true, env: {} }), false);
  assert.equal(again.asked.length, 0);
});

test('first run: no says how to do it later; nothing is offered when hooks are in, or without a terminal', async () => {
  const { offerSetup } = await import('../src/hooks/first-run.mjs');
  const { applyInstall, planInstall } = await import('../src/hooks/install.mjs');
  let { P } = sandbox(); let q = quiet();
  assert.equal(await offerSetup(P, { ask: scripted(['n']).ask, log: q.log, tty: true, env: {} }), false);
  assert.ok(q.out.some(l => /bugpatch setup/.test(l) && /later/i.test(l)));
  ({ P } = sandbox()); applyInstall(P, planInstall(P, { node: 'node', bin: '/x/bugpatch.mjs' }));
  const s = scripted([]);
  assert.equal(await offerSetup(P, { ask: s.ask, log: quiet().log, tty: true, env: {} }), false);
  assert.equal(s.asked.length, 0, 'already connected');
  ({ P } = sandbox()); const t = scripted([]);
  assert.equal(await offerSetup(P, { ask: t.ask, log: quiet().log, tty: false }), false);
  assert.equal(t.asked.length, 0, 'not in a pipe');
  assert.equal(await offerSetup(P, { ask: t.ask, log: quiet().log, tty: true, env: { CI: '1' } }), false, 'not in CI');
  assert.equal(t.asked.length, 0);
});
