#!/usr/bin/env node
import { parseArgs } from '../src/args.mjs';
import { paths } from '../src/paths.mjs';

const USAGE = `bugpatch: an endless garden flyer your coding agent grows

usage:
  bugpatch                 open the garden (default)
  bugpatch play            jump straight into a run
  bugpatch web             play in your browser (local server, same save)
  bugpatch pane            open in a split pane (tmux / Zellij)
  bugpatch status --line   one-line status for statuslines and prompts
  bugpatch emit <kind>     record an event: prompt edit test_pass test_fail commit
                           turn_end needs_input rate_limited [--agent a] [--project p] [--minutes n]
  bugpatch hooks install   add live hooks (Claude Code, Codex) with backup + diff [--yes] [--dry-run]
  bugpatch hooks remove    restore exactly what was there
  bugpatch remind          wait for dawn (tokens back), notify, exit
  bugpatch doctor          what bugpatch detected about your setup
  bugpatch config [k v]    sound|bell|autoFocus on|off · ui terminal|web
  bugpatch snapshot        print one frame (--screen=garden|night|select|play|over --size=WxH)

flags: --color=truecolor|256|16|none  --ascii  --mute  --demo-night  --terminal  --help
`;

const { cmd, pos, flags } = parseArgs(process.argv.slice(2));
const P = paths();

async function main() {
  if (flags.help || cmd === 'help') { process.stdout.write(USAGE); return 0; }
  if (cmd === 'emit') { (await import('../src/cli/commands.mjs')).emit(P, pos, flags); return 0; }
  const C = await import('../src/cli/commands.mjs');
  switch (cmd) {
    case 'garden': case 'play': {
      const { loadConfig } = await import('../src/store.mjs');
      const cfg = loadConfig(P.config);
      if (!process.stdout.isTTY || !process.stdin.isTTY) { console.log(C.status(P)); return 0; }
      if (cmd === 'garden' && cfg.ui === 'web' && !flags.terminal) return (await import('../src/web/server.mjs')).runWeb({ P, cfg, flags });
      const { detectCaps } = await import('../src/term/caps.mjs');
      (await import('../src/term/app.mjs')).runApp({ mode: cmd === 'play' ? 'select' : 'garden', P, caps: detectCaps(process.env, flags), cfg, flags });
      return null; // keeps running
    }
    case 'status': console.log(C.status(P)); return 0;
    case 'doctor': console.log(await C.doctor(P, flags)); return 0;
    case 'snapshot': process.stdout.write(C.snapshot(P, flags)); return 0;
    case 'config': { const r = C.config(P, pos); if (r.out) console.log(r.out); if (r.err) console.error(r.err); return r.code; }
    case 'web': { const { loadConfig } = await import('../src/store.mjs'); return (await import('../src/web/server.mjs')).runWeb({ P, cfg: loadConfig(P.config), flags }); }
    case 'hooks': return (await import('../src/hooks/install.mjs')).hooksCommand(P, pos, flags);
    case 'remind': return (await import('../src/remind.mjs')).runRemindCli(P, flags);
    case 'pane': return (await import('../src/pane.mjs')).runPane(flags);
    default: process.stderr.write(`bugpatch: unknown command "${cmd}"\n\n${USAGE}`); return 2;
  }
}
main().then(code => { if (typeof code === 'number') process.exitCode = code; }, e => { console.error(`bugpatch: ${e && e.message || e}`); process.exitCode = 1; });
