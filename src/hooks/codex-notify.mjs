#!/usr/bin/env node
// Codex `notify` wrapper installed by `bugpatch hooks install`.
// Records a turn_end for bugpatch, then calls whatever notifier was configured before. Always exits 0.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { paths } from '../paths.mjs';
import { spawnDetached } from '../proc.mjs';
import { NOTIFY, originalNotifier } from './adapters.mjs';
import { appendEvent } from '../sensors/manual.mjs';
import { projectName } from '../sensors/project.mjs';

// the terminal Codex runs in (see bugpatch emit)
const where = env => ({ ...(env.TERM_PROGRAM ? { term: env.TERM_PROGRAM } : {}), ...(env.__CFBundleIdentifier ? { app: env.__CFBundleIdentifier } : {}) });

const payload = process.argv.length > 2 ? process.argv.at(-1) : '';
try {
  const P = paths();
  try {
    const d = JSON.parse(payload);
    if (d && d.type === 'agent-turn-complete') appendEvent(P.events, { t: Date.now(), agent: 'codex', project: d.cwd ? projectName(d.cwd) : 'codex', kind: 'turn_end', ...where(process.env) });
  } catch { }
  try {
    const argv = originalNotifier(P), self = fileURLToPath(import.meta.url);
    if (argv.length && !argv.some(a => a === self || a.endsWith(path.basename(NOTIFY)))) spawnDetached(argv[0], [...argv.slice(1), payload]);
  } catch { }
} catch { }
process.exitCode = 0;
