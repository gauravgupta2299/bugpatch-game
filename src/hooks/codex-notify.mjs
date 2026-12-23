#!/usr/bin/env node
// Codex `notify` wrapper installed by `bugpatch hooks install`.
// Records a turn_end for bugpatch, then calls whatever notifier was configured before. Always exits 0.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { paths } from '../paths.mjs';
import { appendEvent } from '../sensors/manual.mjs';
import { projectName } from '../sensors/project.mjs';

const payload = process.argv.length > 2 ? process.argv.at(-1) : '';
try {
  const P = paths();
  try {
    const d = JSON.parse(payload);
    if (d && d.type === 'agent-turn-complete') appendEvent(P.events, { t: Date.now(), agent: 'codex', project: d.cwd ? projectName(d.cwd) : 'codex', kind: 'turn_end' });
  } catch { }
  try {
    const orig = JSON.parse(fs.readFileSync(path.join(P.state, 'codex-notify-original.json'), 'utf8'));
    const argv = Array.isArray(orig.argv) ? orig.argv.filter(a => typeof a === 'string') : [];
    const self = fileURLToPath(import.meta.url);
    if (argv.length && !argv.some(a => a === self || a.endsWith('codex-notify.mjs'))) {
      const ch = spawn(argv[0], [...argv.slice(1), payload], { stdio: 'ignore', detached: true, windowsHide: true });
      ch.on('error', () => { }); ch.unref();
    }
  } catch { }
} catch { }
process.exitCode = 0;
