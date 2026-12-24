import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paths } from '../src/paths.mjs';
import { claudeDirs } from '../src/agents.mjs';
import { writeConfig, loadConfig } from '../src/store.mjs';

const home = () => { const h = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-agents-')); fs.mkdirSync(path.join(h, 'state')); return h; };
const P = (h, extra = {}) => paths({ HOME: h, USERPROFILE: h, BUGPATCH_HOME: path.join(h, 'state'), ...extra });
const claudeDir = (d, what = 'settings.json') => { fs.mkdirSync(d, { recursive: true }); if (what === 'projects') fs.mkdirSync(path.join(d, 'projects')); else fs.writeFileSync(path.join(d, what), '{}'); };

test('claudeDirs: ~/.claude, every ~/.claude-* that is a Claude Code folder, and CLAUDE_CONFIG_DIR, each real folder once', () => {
  const h = home();
  claudeDir(path.join(h, '.claude-personal'), 'projects');
  claudeDir(path.join(h, '.claude-work'));
  fs.mkdirSync(path.join(h, '.claude-code-router')); // some other tool's folder: not Claude Code's
  fs.symlinkSync(path.join(h, '.claude-personal'), path.join(h, '.claude'), process.platform === 'win32' ? 'junction' : 'dir');
  const ds = claudeDirs(P(h, { CLAUDE_CONFIG_DIR: path.join(h, '.claude-personal') }));
  assert.deepEqual(ds.map(d => path.basename(d.dir)), ['.claude-personal', '.claude-work']);
  assert.deepEqual(ds[0].aliases.map(a => path.basename(a)), ['.claude']);
  assert.deepEqual(claudeDirs(P(h)).map(d => d.real).sort(), ds.map(d => d.real).sort(), 'the same set, whichever shell asks');
});

test('claudeDirs: folders added in setup (config claudeDirs) are included; missing ones are skipped', () => {
  const h = home(), p = P(h), alt = path.join(h, 'elsewhere', 'claude');
  claudeDir(alt);
  writeConfig(p.config, { ...loadConfig(p.config), claudeDirs: [alt, path.join(h, 'gone')] });
  assert.deepEqual(claudeDirs(p).map(d => d.dir), [alt]);
});

test('claudeDirs: a fresh machine still gets ~/.claude as the place to set up', () => {
  const h = home();
  assert.deepEqual(claudeDirs(P(h), { forSetup: true }).map(d => d.dir), [path.join(h, '.claude')]);
  assert.deepEqual(claudeDirs(P(h)), []);
});

test('claudeDirs: a folder reached through a link is shown by its own name', () => {
  const h = home();
  claudeDir(path.join(h, '.claude-personal'), 'projects');
  fs.symlinkSync(path.join(h, '.claude-personal'), path.join(h, '.claude'), process.platform === 'win32' ? 'junction' : 'dir');
  const [d] = claudeDirs(P(h));
  assert.equal(path.basename(d.dir), '.claude-personal');
  assert.deepEqual(d.aliases.map(a => path.basename(a)), ['.claude']);
});

test('codexDirs: CODEX_HOME, ~/.codex and every ~/.codex-* holding Codex files (not ~/.codexbar), each once', async () => {
  const { codexDirs } = await import('../src/agents.mjs');
  const h = home();
  for (const n of ['.codex', '.codex-work']) { fs.mkdirSync(path.join(h, n, 'sessions'), { recursive: true }); }
  fs.mkdirSync(path.join(h, '.codexbar')); fs.mkdirSync(path.join(h, '.codex-empty'));
  const names = dirs => dirs.map(d => path.basename(d.dir));
  assert.deepEqual(names(codexDirs(P(h))), ['.codex', '.codex-work']);
  assert.deepEqual(names(codexDirs(P(h, { CODEX_HOME: path.join(h, '.codex-work') }))).sort(), ['.codex', '.codex-work']);
});

test('homeId: the same name for a folder from every shell', async () => {
  const { homeId } = await import('../src/agents.mjs');
  const h = home(); claudeDir(path.join(h, '.claude')); claudeDir(path.join(h, '.claude-work'));
  const real = d => fs.realpathSync(path.join(h, d));
  for (const env of [{}, { CLAUDE_CONFIG_DIR: path.join(h, '.claude-work') }]) {
    assert.equal(homeId(P(h, env), 'claude', real('.claude')), 'claude');
    assert.match(homeId(P(h, env), 'claude', real('.claude-work')), /^claude-[0-9a-f]{8}$/);
  }
});
