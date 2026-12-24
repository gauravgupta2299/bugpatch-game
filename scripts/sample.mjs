// A sample garden for screenshots and the demo GIF, built from made-up events (never your own logs or save).
// Each bed: [project, agent, prompts, work events, commits]. `historyDays` fills the heatmap with made-up
// earlier days of work for the first bed (the last STREAK of them in a row).
// The events are applied directly: Claude Code and Codex prompts sent through the inbox would count as hook
// echoes (their logs count them), and these agents have no logs here.
import { freshSave } from '../src/store.mjs';
import { applyEvents } from '../src/world.mjs';

const DAY = 864e5, STREAK = 12;

export function sampleGarden(now, beds, { workEvery = 4, historyDays = 0 } = {}) {
  const events = [];
  beds.forEach(([project, agent, prompts, work, commits], b) => {
    for (let i = 0; i < prompts; i++) events.push({ t: now - 3600e3 + b * 1000 + i, agent, project, kind: 'prompt' });
    for (let i = 0; i < work; i++) events.push({ t: now - 1800e3 + i, agent, project, kind: i % workEvery ? 'edit' : 'test_pass' });
    for (let i = 0; i < commits; i++) events.push({ t: now - 600e3 + i, agent, project, kind: 'commit' });
  });
  const [project, agent] = beds[0] || [];
  for (let day = historyDays; day >= 1; day--) {
    const busy = (Math.imul(day, 2654435761) >>> 0) % 7; // a made-up but fixed pattern
    if (day > STREAK && busy < 2) continue;
    for (let i = 0; i <= busy; i++) events.push({ t: now - day * DAY + i * 60e3, agent, project, kind: 'edit' });
  }
  const save = freshSave();
  applyEvents(save, events.sort((a, b) => a.t - b.t));
  return { save, cleanup: () => { } };
}
