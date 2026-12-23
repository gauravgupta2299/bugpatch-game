import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); // Windows checkouts may use CRLF
const V = JSON.parse(read('package.json')).version;

test('every packaging file names the package.json version', () => {
  assert.match(read('packaging/homebrew/bugpatch.rb'), new RegExp(`bugpatch-${V}\\.tgz`));
  const scoop = JSON.parse(read('packaging/scoop/bugpatch.json'));
  assert.equal(scoop.version, V); assert.match(scoop.url, new RegExp(`/v${V}/`));
  for (const f of fs.readdirSync(path.join(ROOT, 'packaging/winget'))) assert.match(read(`packaging/winget/${f}`), new RegExp(`PackageVersion: ${V}\\n`), f);
  assert.match(read('packaging/winget/gauravgupta2299.bugpatch.installer.yaml'), new RegExp(`/v${V}/bugpatch-windows-x64\\.exe`));
  assert.match(read('packaging/aur/PKGBUILD'), new RegExp(`^pkgver=${V}$`, 'm'));
  assert.match(read('packaging/aur/.SRCINFO'), new RegExp(`pkgver = ${V}\\n`));
  assert.match(read('man/bugpatch.1'), new RegExp(`"bugpatch ${V}"`));
});
test('the release builds the single-executable names the Scoop and winget files point at', () => {
  const rel = read('.github/workflows/release.yml');
  assert.match(rel, /windows-latest/); assert.match(rel, /node scripts\/build-sea\.mjs/);
  assert.match(read('scripts/build-sea.mjs'), /bugpatch-\$\{plat\}-\$\{process\.arch\}/);
});
