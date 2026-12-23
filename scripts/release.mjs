#!/usr/bin/env node
// Prepare a release: `npm run release` suggests the next version from the commits since the last tag;
// `npm run release -- patch|minor|major|X.Y.Z` bumps every file that names the version, moves the
// changelog's "Unreleased" notes under the new version, and commits that on a release/vX.Y.Z branch.
// Merging that branch's pull request into main tags it, and the tag publishes (.github/workflows/tag.yml).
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
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function main(arg) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  let last = null; try { last = git('describe', '--tags', '--abbrev=0', '--match', 'v*'); } catch { }
  const messages = git('log', '--format=%B%x00', ...(last ? [`${last}..HEAD`] : [])).split('\0').map(s => s.trim()).filter(Boolean);
  if (!arg) {
    const s = suggestBump(messages);
    console.log(`current version ${current}${last ? ` (last tag ${last})` : ' (never tagged)'} · ${messages.length} commits since`);
    console.log(s ? `suggested: npm run release -- ${s}   (→ ${nextVersion(current, s)})` : 'nothing to release');
    return 0;
  }
  if (git('status', '--porcelain')) { console.error('commit or stash your changes first'); return 1; }
  const version = nextVersion(current, arg), date = new Date().toISOString().slice(0, 10);
  applyRelease(root, version, date);
  git('switch', '-c', `release/v${version}`);
  git('commit', '-qam', `release: v${version}`);
  console.log(`release/v${version} is ready. Push it and open a pull request into main:\n  git push -u origin release/v${version} && gh pr create --fill\nMerging it tags v${version}, and the tag publishes.`);
  return 0;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try { process.exitCode = main(process.argv[2]); } catch (e) { console.error(`release: ${e.message}`); process.exitCode = 1; }
}
