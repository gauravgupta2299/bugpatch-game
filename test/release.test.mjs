import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { nextVersion, suggestBump, applyRelease, VERSION_FILES, main } from '../scripts/release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('versions bump by semver: patch, minor, major, or an exact version', () => {
  assert.equal(nextVersion('0.1.0', 'patch'), '0.1.1');
  assert.equal(nextVersion('0.1.9', 'minor'), '0.2.0');
  assert.equal(nextVersion('0.4.2', 'major'), '1.0.0');
  assert.equal(nextVersion('0.4.2', '0.5.0'), '0.5.0');
  assert.throws(() => nextVersion('0.4.2', 'huge'), /patch, minor, major/);
  assert.throws(() => nextVersion('0.4.2', '0.4.1'), /higher/);
});

test('the suggested bump follows the commit messages since the last release', () => {
  assert.equal(suggestBump(['fix: a crash', 'chore: tidy', 'docs: typo']), 'patch');
  assert.equal(suggestBump(['fix: a crash', 'feat(web): gamepad']), 'minor');
  assert.equal(suggestBump(['feat!: new save format']), 'major');
  assert.equal(suggestBump(['refactor: x\n\nBREAKING CHANGE: hooks move']), 'major');
  assert.equal(suggestBump([]), null);
});

test('a release updates every file that names the version, and the changelog', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-rel-'));
  for (const f of [...VERSION_FILES, 'CHANGELOG.md']) {
    fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(d, f));
  }
  const old = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).version;
  fs.writeFileSync(path.join(d, 'CHANGELOG.md'), `# Changelog\n\n## Unreleased\n\n- a new thing: the \`$\` shop, $& and $1 stay as written\n\n## ${old} (2026-01-01)\n\n- older\n`);
  applyRelease(d, '9.8.7', '2027-02-03');
  for (const f of VERSION_FILES) {
    const s = fs.readFileSync(path.join(d, f), 'utf8');
    assert.ok(s.includes('9.8.7'), `${f} names the new version`);
    assert.ok(!s.includes(old), `${f} still names ${old}`);
  }
  assert.match(fs.readFileSync(path.join(d, 'man/bugpatch.1'), 'utf8'), /^\.TH BUGPATCH 1 2027-02-03 "bugpatch 9\.8\.7"/);
  assert.equal(fs.readFileSync(path.join(d, 'CHANGELOG.md'), 'utf8'),
    `# Changelog\n\n## Unreleased\n\n## 9.8.7 (2027-02-03)\n\n- a new thing: the \`$\` shop, $& and $1 stay as written\n\n## ${old} (2026-01-01)\n\n- older\n`);
});

test('a release with nothing under Unreleased is refused', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-rel-'));
  fs.writeFileSync(path.join(d, 'CHANGELOG.md'), '# Changelog\n\n## Unreleased\n\n## 0.1.0 (2026-01-01)\n\n- older\n');
  assert.throws(() => applyRelease(d, '0.2.0', '2027-02-03'), /Unreleased/);
});

// A throwaway repo whose "origin" is a local bare repo; gh is faked and records what it was asked.
function sandbox() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-relcli-'));
  const repo = path.join(d, 'repo'), origin = path.join(d, 'origin.git');
  const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  fs.mkdirSync(repo);
  for (const f of [...VERSION_FILES, 'CHANGELOG.md']) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(repo, f));
  }
  fs.writeFileSync(path.join(repo, 'CHANGELOG.md'), '# Changelog\n\n## Unreleased\n\n- a fix\n\n## 0.0.1 (2026-01-01)\n\n- older\n');
  g(d, 'init', '-q', '--bare', '-b', 'main', origin);
  g(repo, 'init', '-q', '-b', 'main'); g(repo, 'config', 'user.email', 't@example.com'); g(repo, 'config', 'user.name', 't');
  g(repo, 'add', '-A'); g(repo, 'commit', '-qm', 'fix: a fix');
  g(repo, 'remote', 'add', 'origin', origin); g(repo, 'push', '-q', '-u', 'origin', 'main');
  const calls = [];
  const sh = (cmd, args) => {
    if (cmd === 'gh') { calls.push(args); return 'https://github.com/o/r/pull/9'; }
    return execFileSync(cmd, args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  };
  return { repo, origin, g, calls, sh };
}

test('release pushes the version bump and opens its pull request', () => {
  const { repo, origin, g, calls, sh } = sandbox();
  const old = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version;
  const v = nextVersion(old, 'patch');
  assert.equal(main('patch', { root: repo, sh, log: () => { } }), 0);
  assert.match(g(origin, 'log', '-1', '--format=%s', `release/v${v}`), new RegExp(`^release: v${v.replace(/\./g, '\\.')}$`));
  assert.equal(calls.length, 1);
  const a = calls[0];
  assert.deepEqual(a.slice(0, 2), ['pr', 'create']);
  assert.equal(a[a.indexOf('--base') + 1], 'main');
  assert.equal(a[a.indexOf('--head') + 1], `release/v${v}`);
  assert.equal(a[a.indexOf('--title') + 1], `release: v${v}`);
  assert.match(a[a.indexOf('--body') + 1], /- a fix/);
});

test('release starts only from an up-to-date main', () => {
  const { repo, g, calls, sh } = sandbox();
  g(repo, 'switch', '-q', '-c', 'other');
  assert.throws(() => main('patch', { root: repo, sh, log: () => { } }), /main/);
  g(repo, 'switch', '-q', 'main');
  g(repo, 'commit', '-q', '--allow-empty', '-m', 'local only');
  assert.throws(() => main('patch', { root: repo, sh, log: () => { } }), /origin\/main/);
  assert.equal(calls.length, 0);
});
