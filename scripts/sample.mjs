// A sample garden for screenshots and the demo GIF, built from made-up events in a temp folder
// (never your own logs or save). Each bed: [project, agent, prompts, work events, commits].
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paths } from '../src/paths.mjs';
import { appendEvent } from '../src/sensors/manual.mjs';
import { loadSave } from '../src/store.mjs';
import { scanAll } from '../src/sensors/scan.mjs';
import { applyEvents } from '../src/world.mjs';

export function sampleGarden(now, beds, { workEvery = 4 } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-sample-'));
  const P = paths({ HOME: d, BUGPATCH_HOME: d, CLAUDE_CONFIG_DIR: path.join(d, 'none'), CODEX_HOME: path.join(d, 'none') });
  beds.forEach(([project, agent, prompts, work, commits], b) => {
    for (let i = 0; i < prompts; i++) appendEvent(P.events, { t: now - 3600e3 + b * 1000 + i, agent, project, kind: 'prompt' });
    for (let i = 0; i < work; i++) appendEvent(P.events, { t: now - 1800e3 + i, agent, project, kind: i % workEvery ? 'edit' : 'test_pass' });
    for (let i = 0; i < commits; i++) appendEvent(P.events, { t: now - 600e3 + i, agent, project, kind: 'commit' });
  });
  const save = loadSave(P.save);
  applyEvents(save, scanAll(save, P, new Map()));
  return { save, cleanup: () => fs.rmSync(d, { recursive: true, force: true }) };
}
