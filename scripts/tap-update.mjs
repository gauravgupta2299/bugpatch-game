#!/usr/bin/env node
// Brings a Homebrew formula up to the newest bugpatch on npm (used by .github/workflows/homebrew.yml).
//   node scripts/tap-update.mjs <path to Formula/bugpatch.rb>
// Prints the new version and rewrites the file when npm is ahead; prints nothing and leaves it alone otherwise.
// The tarball is downloaded and checked against npm's own integrity hash before its sha256 goes in the formula.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const URL_RE = /^(\s*url\s+")(https:\/\/registry\.npmjs\.org\/bugpatch\/-\/bugpatch-([^"]+)\.tgz)(")/m;
const SHA_RE = /^(\s*sha256\s+")([^"]*)(")/m;

export const formulaVersion = text => (text.match(URL_RE) || [])[3] || null;

// a > b for plain x.y.z versions.
export const newer = (a, b) => {
  const pa = a.split('.').map(Number), pb = String(b || '0').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};

export function updateFormula(text, { url, sha256 }) {
  if (!URL_RE.test(text) || !SHA_RE.test(text)) throw new Error('the formula has no bugpatch url / sha256 line');
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error(`not a sha256: ${sha256}`);
  return text.replace(URL_RE, (_, a, _u, _v, d) => a + url + d).replace(SHA_RE, (_, a, _s, c) => a + sha256 + c);
}

// The tarball's sha256, after checking its bytes against npm's integrity string (sha512-<base64>).
export function checkedSha256(bytes, integrity) {
  const [algo, want] = String(integrity).split('-');
  if (algo !== 'sha512' || !want) throw new Error(`unexpected integrity: ${integrity}`);
  const got = crypto.createHash('sha512').update(bytes).digest('base64');
  if (got !== want) throw new Error('the downloaded tarball does not match npm\'s integrity hash');
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

async function main(file) {
  const text = fs.readFileSync(file, 'utf8');
  const meta = JSON.parse(execFileSync('npm', ['view', 'bugpatch', 'version', 'dist.tarball', 'dist.integrity', '--json'], { encoding: 'utf8' }));
  const version = meta.version, url = meta['dist.tarball'];
  if (!newer(version, formulaVersion(text))) return;
  if (url !== `https://registry.npmjs.org/bugpatch/-/bugpatch-${version}.tgz`) throw new Error(`unexpected tarball url: ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  const sha256 = checkedSha256(Buffer.from(await res.arrayBuffer()), meta['dist.integrity']);
  fs.writeFileSync(file, updateFormula(text, { url, sha256 }));
  console.log(version);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv[2]).catch(e => { console.error(`tap-update: ${e.message}`); process.exit(1); });
}
