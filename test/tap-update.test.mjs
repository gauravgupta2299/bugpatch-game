import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { formulaVersion, newer, updateFormula, checkedSha256 } from '../scripts/tap-update.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const formula = fs.readFileSync(path.join(ROOT, 'packaging', 'homebrew', 'bugpatch.rb'), 'utf8');

test('tap-update reads the version from the formula url', () => {
  assert.match(formulaVersion(formula), /^\d+\.\d+\.\d+$/);
  assert.equal(formulaVersion('class X; end'), null);
});

test('tap-update: newer compares versions as numbers', () => {
  assert.ok(newer('0.10.0', '0.9.9'));
  assert.ok(newer('0.3.0', null));
  assert.ok(!newer('0.3.0', '0.3.0'));
  assert.ok(!newer('0.2.9', '0.3.0'));
});

test('tap-update rewrites only the url and sha256 lines', () => {
  const sha = 'a'.repeat(64), url = 'https://registry.npmjs.org/bugpatch/-/bugpatch-9.9.9.tgz';
  const out = updateFormula(formula, { url, sha256: sha });
  assert.equal(formulaVersion(out), '9.9.9');
  assert.match(out, new RegExp(`sha256 "${sha}"`));
  const changed = out.split('\n').filter((l, i) => l !== formula.split('\n')[i]);
  assert.equal(changed.length, 2);
  assert.throws(() => updateFormula(formula, { url, sha256: 'nope' }));
});

test('tap-update refuses a tarball that does not match npm\'s integrity hash', () => {
  const bytes = Buffer.from('tarball');
  const integrity = 'sha512-' + crypto.createHash('sha512').update(bytes).digest('base64');
  assert.equal(checkedSha256(bytes, integrity), crypto.createHash('sha256').update(bytes).digest('hex'));
  assert.throws(() => checkedSha256(Buffer.from('tampered'), integrity), /does not match/);
  assert.throws(() => checkedSha256(bytes, 'sha1-abc'), /unexpected integrity/);
});
