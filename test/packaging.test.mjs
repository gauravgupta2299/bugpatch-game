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
  assert.match(read('packaging/aur/PKGBUILD'), new RegExp(`^pkgver=${V}$`, 'm'));
  assert.match(read('packaging/aur/.SRCINFO'), new RegExp(`pkgver = ${V}\\n`));
  assert.match(read('man/bugpatch.1'), new RegExp(`"bugpatch ${V}"`));
});
