import fs from 'node:fs';
import path from 'node:path';

// A project is named after its git root, so one repo = one garden bed.
const memo = new Map();
export function projectName(cwd) {
  if (!cwd) return 'unknown';
  if (memo.has(cwd)) return memo.get(cwd);
  let dir = path.resolve(cwd), name = path.basename(dir) || 'root';
  for (let d = dir; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) { name = path.basename(d) || name; break; }
    if (path.dirname(d) === d) break;
  }
  memo.set(cwd, name);
  return name;
}
