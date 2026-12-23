import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('every command in the usage text is in the README commands table', () => {
  const usage = read('src/cli/help.mjs');
  const cmds = [...usage.matchAll(/^ {2}bugpatch ([a-z]+(?: [a-z]+)?)/gm)].map(m => m[1].split(' ')[0]);
  assert.ok(cmds.length >= 10, String(cmds));
  const readme = read('README.md');
  for (const c of new Set(cmds)) assert.match(readme, new RegExp(`\\| \`bugpatch ${c}`), c);
});
test('the docs set exists and links resolve', () => {
  for (const f of ['README.md', 'CHANGELOG.md', 'docs/ARCHITECTURE.md', 'docs/ADAPTERS.md', 'docs/TROUBLESHOOTING.md']) assert.ok(read(f).length > 200, f);
  for (const m of read('README.md').matchAll(/\]\((docs\/[^)#]+)\)/g)) assert.ok(fs.existsSync(path.join(ROOT, m[1])), m[1]);
});
