#!/usr/bin/env node
import { parseArgs } from '../src/args.mjs';
import { paths } from '../src/paths.mjs';
import { USAGE, HELP } from '../src/cli/help.mjs';
import { readFileSync } from 'node:fs';


const argv = process.argv.slice(2);
const { cmd, pos, flags } = parseArgs(argv.map(a => (a === '-h' ? '--help' : a === '-v' ? '--version' : a)));
const P = paths();

async function main() {
  if (flags.version || cmd === 'version') {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    console.log(`bugpatch ${version}`); return 0;
  }
  if (cmd === 'help' || flags.help) {
    const topic = cmd === 'help' ? pos[0] : cmd;
    if (!topic || topic === 'garden') { process.stdout.write(USAGE); return 0; }
    if (HELP[topic]) { process.stdout.write(HELP[topic]); return 0; }
    process.stderr.write(`bugpatch: no help for "${topic}"\n\n${USAGE}`); return 2;
  }
  if (cmd === 'emit') { (await import('../src/cli/emit.mjs')).emit(P, pos, flags); if (flags.json) process.stdout.write('{}\n'); return 0; }
  const C = await import('../src/cli/commands.mjs');
  switch (cmd) {
    case 'garden': case 'play': {
      const { loadConfig } = await import('../src/store.mjs');
      const cfg = loadConfig(P.config);
      if (!process.stdout.isTTY || !process.stdin.isTTY) { console.log(await C.status(P)); return 0; }
      if (!flags.yes) await (await import('../src/hooks/first-run.mjs')).offerSetup(P); // once, the first time
      if (cmd === 'garden' && cfg.ui === 'web' && !flags.terminal) return (await import('../src/web/server.mjs')).runWeb({ P, cfg, flags });
      const { detectCaps } = await import('../src/term/caps.mjs');
      (await import('../src/term/app.mjs')).runApp({ mode: cmd === 'play' ? 'select' : 'garden', P, caps: detectCaps(process.env, flags), cfg, flags });
      return null; // keeps running
    }
    case 'status': console.log(await C.status(P, { link: !!flags.link, agent: typeof flags.agent === 'string' ? flags.agent : null })); return 0;
    case 'greet': {
      let msg = null; try { msg = C.greet(P); } catch { }
      if (flags.json) process.stdout.write(JSON.stringify(msg ? { systemMessage: msg } : {}) + '\n'); else if (msg) console.log(msg);
      return 0;
    }
    case 'setup': return (await import('../src/hooks/setup.mjs')).setupWizard(P, flags);
    case 'doctor': console.log(await C.doctor(P, flags)); return 0;
    case 'upgrade': return (await import('../src/update.mjs')).upgrade();
    case 'snapshot': process.stdout.write(await C.snapshot(P, flags)); return 0;
    case 'config': { const r = C.config(P, pos); if (r.out) console.log(r.out); if (r.err) console.error(r.err); return r.code; }
    case 'web': { const { loadConfig } = await import('../src/store.mjs'); return (await import('../src/web/server.mjs')).runWeb({ P, cfg: loadConfig(P.config), flags }); }
    case 'hooks': return (await import('../src/hooks/install.mjs')).hooksCommand(P, pos, flags);
    case 'remind': return (await import('../src/remind.mjs')).runRemindCli(P, flags);
    case 'pane': return (await import('../src/pane.mjs')).runPane(flags);
    default: process.stderr.write(`bugpatch: unknown command "${cmd}"\n\n${USAGE}`); return 2;
  }
}
main().then(code => { if (typeof code === 'number') process.exitCode = code; }, e => { console.error(`bugpatch: ${e && e.message || e}`); process.exitCode = 1; });
