#!/usr/bin/env node
// Prepare a release: `npm run release` suggests the next version from the commits since the last tag;
// `npm run release -- patch|minor|major|X.Y.Z`, run on an up-to-date main, bumps every file that names
// the version, moves the changelog's "Unreleased" notes under the new version, commits that on a
// release/vX.Y.Z branch, pushes it and opens its pull request (needs gh, logged in).
// Merging that pull request into main releases it (.github/workflows/release.yml).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Every file that names the version (test/packaging.test.mjs checks they agree).
export const VERSION_FILES = [
  'package.json',
  'man/bugpatch.1',
  'packaging/homebrew/bugpatch.rb',
  'packaging/scoop/bugpatch.json',
  'packaging/winget/gauravgupta2299.bugpatch.yaml',
  'packaging/winget/gauravgupta2299.bugpatch.installer.yaml',
  'packaging/winget/gauravgupta2299.bugpatch.locale.en-US.yaml',
  'packaging/aur/PKGBUILD',
  'packaging/aur/.SRCINFO',
];

const parse = v => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v); return m && m.slice(1).map(Number); };
const newer = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };

export function nextVersion(current, how) {
  const [x, y, z] = parse(current);
  if (how === 'patch') return `${x}.${y}.${z + 1}`;
  if (how === 'minor') return `${x}.${y + 1}.0`;
  if (how === 'major') return `${x + 1}.0.0`;
  const exact = parse(how || '');
  if (!exact) throw new Error(`say patch, minor, major or an exact version like 1.2.3 (got "${how}")`);
  if (!newer(exact, [x, y, z])) throw new Error(`${how} is not higher than ${current}`);
  return how;
}

// Conventional commits: "feat!:" or "BREAKING CHANGE" → major, "feat:" → minor, anything else → patch.
export function suggestBump(messages) {
  if (!messages.length) return null;
  if (messages.some(m => /^\w+(\([^)]*\))?!:/.test(m) || /^BREAKING[ -]CHANGE:/m.test(m))) return 'major';
  if (messages.some(m => /^feat(\([^)]*\))?:/.test(m))) return 'minor';
  return 'patch';
}

export function applyRelease(root, version, date) {
  const file = f => path.join(root, f);
  const log = fs.readFileSync(file('CHANGELOG.md'), 'utf8');
  const m = /^## Unreleased\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(log);
  if (!m || !m[1].trim()) throw new Error('nothing under "## Unreleased" in CHANGELOG.md: write the release notes first');
  const old = JSON.parse(fs.readFileSync(file('package.json'), 'utf8')).version;
  for (const f of VERSION_FILES) {
    let s = fs.readFileSync(file(f), 'utf8');
    if (f === 'package.json') s = s.replace(`"version": "${old}"`, `"version": "${version}"`);
    else if (f === 'man/bugpatch.1') s = s.replace(/^\.TH BUGPATCH 1 \S+ "bugpatch [^"]*"/m, `.TH BUGPATCH 1 ${date} "bugpatch ${version}"`);
    else s = s.split(old).join(version);
    fs.writeFileSync(file(f), s);
  }
  fs.writeFileSync(file('CHANGELOG.md'), log.replace(m[0], `## Unreleased\n\n## ${version} (${date})\n\n${m[1].trim()}\n\n`));
}

// ── CLI
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

// Notes for the pull request: the new version's section of the changelog.
const notesFor = (root, version) => {
  const log = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const m = new RegExp(`^## ${version.replace(/\./g, '\\.')} .*\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(log);
  return m ? m[1].trim() : '';
};

export function main(arg, { root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), sh = run, log = console.log } = {}) {
  const git = (...a) => sh('git', a);
  const current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  let last = null; try { last = git('describe', '--tags', '--abbrev=0', '--match', 'v*'); } catch { }
  const messages = git('log', '--format=%B%x00', ...(last ? [`${last}..HEAD`] : [])).split('\0').map(s => s.trim()).filter(Boolean);
  if (!arg) {
    const s = suggestBump(messages);
    log(`current version ${current}${last ? ` (last tag ${last})` : ' (never tagged)'} · ${messages.length} commits since`);
    log(s ? `suggested: npm run release -- ${s}   (→ ${nextVersion(current, s)})` : 'nothing to release');
    return 0;
  }
  const version = nextVersion(current, arg), branch = `release/v${version}`;
  // A release is cut from exactly what is on GitHub's main.
  if (git('status', '--porcelain')) throw new Error('commit or stash your changes first');
  if (git('branch', '--show-current') !== 'main') throw new Error('switch to main first (git switch main)');
  git('fetch', '-q', 'origin', 'main');
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) throw new Error('main differs from origin/main: git pull first');

  applyRelease(root, version, new Date().toISOString().slice(0, 10));
  git('switch', '-q', '-c', branch);
  git('commit', '-qam', `release: v${version}`);
  git('push', '-q', '-u', 'origin', branch);
  const body = `${notesFor(root, version)}\n\nMerging this releases v${version}: CI builds and tests it, stages it on npm (approve it on npmjs.com with 2FA) and creates the GitHub release. Then add the Apple-silicon Mac executable (docs/RELEASING.md).`;
  const url = sh('gh', ['pr', 'create', '--base', 'main', '--head', branch, '--title', `release: v${version}`, '--body', body]);
  log(`${url}\nMerge it when CI is green to release v${version}.`);
  return 0;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try { process.exitCode = main(process.argv[2]); } catch (e) { console.error(`release: ${e.message}`); process.exitCode = 1; }
}
