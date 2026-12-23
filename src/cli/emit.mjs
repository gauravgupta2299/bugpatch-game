// `bugpatch emit`: must be tiny and never fail (agent hooks call it), so it imports almost nothing.
import { appendEvent, KINDS } from '../sensors/manual.mjs';
import { projectName } from '../sensors/project.mjs';

export function emit(P, pos, flags) {
  try {
    const kind = pos[0];
    if (!KINDS.includes(kind)) return;
    const t = Date.now();
    const e = { t, agent: String(flags.agent || 'manual'), project: String(flags.project || projectName(process.cwd())), kind };
    if (kind === 'rate_limited') e.until = t + (Number(flags.minutes) || 120) * 60e3;
    appendEvent(P.events, e);
  } catch { /* never break the agent */ }
}
