#!/usr/bin/env node
import { parseArgs } from '../src/args.mjs';

const USAGE = `bugpatch: an endless garden flyer your coding agent grows

usage: bugpatch [command] [flags]
`;
const { cmd, flags } = parseArgs(process.argv.slice(2));
if (flags.help || cmd === 'help') { process.stdout.write(USAGE); process.exit(0); }
process.stdout.write(USAGE);
