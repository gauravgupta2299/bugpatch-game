import fs from 'node:fs';
import path from 'node:path';

export const KINDS = ['prompt', 'edit', 'test_pass', 'test_fail', 'commit', 'turn_end', 'needs_input', 'rate_limited', 'busy'];

export function appendEvent(file, e) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(e) + '\n');
}
export function readManual(lines) {
  const evs = [];
  for (const l of lines) {
    try {
      const e = JSON.parse(l);
      if (e && typeof e.t === 'number' && KINDS.includes(e.kind)) evs.push(e);
    } catch { }
  }
  return evs;
}
