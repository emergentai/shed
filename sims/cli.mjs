#!/usr/bin/env node
// Runs the Shed CLI (this checkout's bin/shed.js) as one sim, with that sim's own saved login (a sims tool for Shed).
//   node sims/cli.mjs <Name> <shed args...>        e.g.  node sims/cli.mjs Pam deploy ./standup
// `login` normally waits until you approve in the browser. Here it prints the sign-in
// link and returns, and keeps waiting in the background, so the sim can open the link.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = process.env.SIM_RUN;
if (!run) { console.error('SIM_RUN is not set.'); process.exit(2); }
const [sim, ...args] = process.argv.slice(2);
if (!sim || !args.length) { console.error('usage: cli.mjs <Name> <shed args...>'); process.exit(2); }
const bin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/shed.js');
const home = path.join(run, 'home', sim.toLowerCase());
fs.mkdirSync(home, { recursive: true });
const env = { ...process.env, SHED_CONFIG: path.join(home, 'config.json') };
const cwd = path.join(run, 'work', sim.toLowerCase());
fs.mkdirSync(cwd, { recursive: true });

if (args[0] === 'login') {
  const log = path.join(home, 'login.log');
  fs.writeFileSync(log, '');
  const fd = fs.openSync(log, 'a');
  spawn(process.execPath, [bin, ...args], { env, cwd, detached: true, stdio: ['ignore', fd, fd] }).unref();
  const until = Date.now() + 15000;
  let out = '';
  while (Date.now() < until) {
    out = fs.readFileSync(log, 'utf8');
    if (/https?:\/\/\S+|Error|error/.test(out)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  console.log(out.trim() || '(no output yet)');
  console.log('\n[sims] The CLI keeps waiting in the background. Open the link with browse.mjs to approve, then run `whoami` to check.');
} else {
  const child = spawn(process.execPath, [bin, ...args], { env, cwd, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 1));
}
