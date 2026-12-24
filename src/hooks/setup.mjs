// `bugpatch setup`: a short guided setup. 1) shows the coding agents it found (and takes a Claude Code
// folder it missed), then asks before each change: 2) live hooks, 3) the Claude Code statusline, 4) a tmux
// key. Every change is shown as a diff first, backed up, and undone by `bugpatch hooks remove`.
// --yes takes everything found without asking; --dry-run shows it all and changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { agentDirs, isHomeOf, AGENT_HOMES } from '../agents.mjs';
import { loadConfig, writeConfig } from '../store.mjs';
import { onPath } from '../proc.mjs';
import { planInstall, applyInstall, diff } from './install.mjs';

export const askLine = q => new Promise(ok => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); ok(a); }); });
const exists = f => { try { fs.statSync(f); return true; } catch { return false; } };
const hasTmux = P => exists(P.tmux) || exists(P.tmuxXdg) || onPath('tmux');
const hasIterm = P => exists(path.dirname(path.dirname(P.itermProfile)));
const countDirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).length; } catch { return 0; } };

const tilde = (P, d) => (d.startsWith(P.home + path.sep) ? '~' + d.slice(P.home.length) : d);
function found(P) {
  const t = d => (d.startsWith(P.home + path.sep) ? '~' + d.slice(P.home.length) : d);
  const rows = [];
  for (const [agent, A] of Object.entries(AGENT_HOMES)) {
    const dirs = agentDirs(P, agent);
    for (const { dir, real, aliases, confirmed } of dirs) {
      const n = agent === 'claude' ? countDirs(path.join(real, 'projects')) : null;
      const what = n == null ? '' : n ? `${n} project${n > 1 ? 's' : ''}` : 'no projects yet';
      rows.push([confirmed ? '✓' : '?', A.label, t(dir), [what, aliases.length ? `also reached as ${aliases.map(t).join(', ')}` : ''].filter(Boolean).join(' · ')]);
    }
    if (!dirs.length) rows.push(['·', A.label, 'not found', `(looked for ${t(A.env(P))} and ~/${A.base}-*)`]);
  }
  for (const [name, f] of [['Antigravity', P.antigravity], ['Aider', P.aider], ['OpenCode', P.opencode]]) {
    rows.push(exists(f) ? ['✓', name, t(f), ''] : ['·', name, 'not found', `(looked for ${t(f)})`]);
  }
  rows.push(hasTmux(P) ? ['✓', 'tmux', '', ''] : ['·', 'tmux', 'not found', '']);
  if (hasIterm(P)) rows.push(['✓', 'iTerm2', '', '']);
  return rows.map(([m, n, w, x]) => `  ${m} ${n.padEnd(12)} ${w.padEnd(w.length > 24 ? w.length : 24)} ${x}`.trimEnd());
}

// A folder named by hand: kept in config (claudeDirs / codexDirs) so logs are read from it and hooks go in it.
function addAgentDir(P, input) {
  const dir = path.resolve(input.replace(/^~(?=$|[\\/])/, P.home));
  const agent = Object.keys(AGENT_HOMES).find(a => isHomeOf(a, dir));
  if (!agent) return `  ✗ ${dir} is not a Claude Code or Codex folder (no ${Object.values(AGENT_HOMES).flatMap(A => A.marks).join(', ')} in it)`;
  const key = AGENT_HOMES[agent].configKey, cfg = loadConfig(P.config), list = Array.isArray(cfg[key]) ? cfg[key] : [];
  if (!list.includes(dir)) writeConfig(P.config, { ...cfg, [key]: [...list, dir] });
  return `  ✓ added ${dir} (${AGENT_HOMES[agent].label})`;
}

// iTerm2 keeps key bindings in preferences it overwrites while running, so this one step is yours.
const ITERM_KEY = `  iTerm2: one last step, once (iTerm2 doesn't let other programs add keys):
    Settings → Keys → Key Bindings → +  → press a shortcut (say ⌘⇧B)
    → Action: "Split Vertically with Profile" → Profile: bugpatch → OK.
    That key now opens the game beside your agent; quitting the game closes the pane.`;
export async function setupWizard(P, flags = {}, { ask = askLine, log = console.log, tty = !!process.stdin.isTTY } = {}) {
  const dry = !!flags['dry-run'], yes = !!flags.yes;
  if (!tty && !yes && !dry) { log('bugpatch setup asks before each change: run it in a terminal, or with --yes (or --dry-run to look first).'); return 1; }
  log('bugpatch setup · 1/4  your coding agents');
  for (const l of found(P)) log(l);
  if (!yes && !dry) {
    // ? rows: found only by looking. A backup or copy would also match, so ask before connecting each.
    for (const [agent, A] of Object.entries(AGENT_HOMES)) {
      for (const d of agentDirs(P, agent).filter(x => !x.confirmed)) {
        const a = String(await ask(`  Connect ${tilde(P, d.dir)} too? It looks like a ${A.label} folder (say n for a backup or copy). [Y/n] `)).trim();
        if (/^(y(es)?)?$/i.test(a)) log(addAgentDir(P, d.dir));
      }
    }
    for (;;) {
      const a = String(await ask('  A Claude Code or Codex folder I missed? Type its path, or press Enter to go on: ')).trim();
      if (!a) break;
      log(addAgentDir(P, a));
    }
  }
  const steps = [
    ['2/4  live hooks: your run pauses the moment an agent finishes', { step: 'hooks' }],
    ['3/4  the statusline (Claude Code, Antigravity): garden stats and a ▶ Play link', { step: 'statusline' }],
    ['4/4  a key that opens bugpatch beside your agent (tmux: prefix + B · iTerm2: a key you pick)', { step: 'keys' }],
  ];
  if (dry) steps.splice(0, 3, ['everything setup would change', { statusline: true, extras: ['tmux', 'iterm', 'agy-statusline'] }]);
  for (const [title, opts] of steps) {
    log(`\n${dry ? '' : 'bugpatch setup · '}${title}`);
    const plan = planInstall(P, opts);
    if (plan.error) { log(`  bugpatch: ${plan.error}`); return 1; }
    for (const n of plan.notes || []) log(`  (${n})`);
    if (!plan.changes.length) { log(opts.step === 'keys' && !hasTmux(P) && !hasIterm(P) ? '  no tmux or iTerm2 here: nothing to do (in a split pane, run: bugpatch).' : '  already set up.'); continue; }
    for (const c of plan.changes) log(`\n  ${c.label}: ${c.file}\n${diff(c.before, c.after).replace(/^/gm, '    ')}`);
    if (dry) continue;
    if (!yes && !/^(y(es)?)?$/i.test(String(await ask('\n  apply? backups are written next to each file. [Y/n] ')).trim())) { log('  skipped.'); continue; }
    applyInstall(P, plan);
    log('  done.');
    const tm = plan.changes.find(c => c.agent === 'tmux');
    if (tm) log(`  tmux: reload with  tmux source-file ${tm.file}  then press prefix + B.`);
    if (plan.changes.some(c => c.agent === 'iterm')) log(ITERM_KEY);
  }
  if (dry) { log('\n(dry run: nothing was changed)'); return 0; }
  log('\nUndo any of it: bugpatch hooks remove   ·   run this again any time: bugpatch setup');
  log('play now: bugpatch   ·   in a side pane: bugpatch pane   ·   in a browser: bugpatch web');
  return 0;
}
