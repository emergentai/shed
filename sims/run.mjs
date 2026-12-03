#!/usr/bin/env node
// One sims cycle against a fresh local Shed.
//   node sims/run.mjs [--sims pam,charles,desi,evelyn] [--model sonnet] [--turns 60] [--minutes 30] [--brief path.md]
//
// Felix, the facilitator, is this script: he starts a clean server, opens the forum,
// launches each sim as its own Claude Code agent, closes the cycle and has the
// findings written up into report.md. Divya, the developer, is whoever reads the report
// and turns it into issues and pull requests between cycles.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : dflt; };
const sims = opt('sims', 'pam,charles,desi,evelyn').split(',').map((s) => s.trim().toLowerCase());
const model = opt('model', 'sonnet');
const turns = opt('turns', '60');
const minutes = +opt('minutes', '30');
const brief = opt('brief') ? fs.readFileSync(opt('brief'), 'utf8') : '';

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
const run = path.join(here, 'runs', stamp);
for (const d of ['shots', 'notes', 'journal', 'work', 'home', 'browsers']) fs.mkdirSync(path.join(run, d), { recursive: true });
process.env.SIM_RUN = run;
const { post, posts } = await import('./lib/forum.mjs');

const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const port = await freePort();
const server = `http://localhost:${port}`;
const shed = spawn(process.execPath, [path.join(repo, 'bin/shed.js'), 'serve', '--dev', '--port', String(port), '--data', path.join(run, 'data'),
  '--base-url', server, '--org-domain', 'acme.test', '--allow', '@acme.test'], { stdio: ['ignore', fs.openSync(path.join(run, 'server.log'), 'a'), fs.openSync(path.join(run, 'server.log'), 'a')] });
for (let i = 0; i < 50; i++) { try { await fetch(server); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

const people = { pam: 'Pam', charles: 'Charles', desi: 'Desi', evelyn: 'Evelyn' };
const name = (s) => people[s] || s[0].toUpperCase() + s.slice(1);

post('Felix', 'KICKOFF', `Cycle ${stamp}. Shed is running at ${server} (apps live at http://<app>.localhost:${port}). Sign-in emails are not sent: in this dev server the "check your email" page shows the link itself.
The company is Acme (acme.test). Only acme.test addresses may publish apps.
Scenario: Pam has an agent-built tool and wants her team using it today. Charles decides whether Acme should adopt Shed. Desi reviews every screen. Evelyn plays everyone else.
Post FINDING for each problem (one per post: what you did, what happened, what you expected, screenshot path). ${sims.map((s) => '@' + name(s)).join(' ')}${brief ? '\nThis cycle also tests last cycle\'s experiments (see your brief): post VOTE keep/drop for each with one line why.' : ''}`);

const preamble = (s) => `You are a "sim": a simulated user of Shed, a product that hosts small web apps for teams. You are taking part in a test cycle with other sims. Stay in character the whole time. Your persona is below.

Tools you have (run them with Bash from ${repo}; SIM_RUN is already set):
- Browser: node sims/lib/browse.mjs ${name(s)} [--as <alias>] [--mobile] [--dark] "<step>" ["<step>" ...]
  Steps: "goto <url>", "click <visible text>", "fill <label>=<value>", "select <label>=<option>", "check <label>", "press Enter", "wait <ms>", "look".
  Each call keeps your cookies and last page, prints the visible text and controls, and saves a screenshot. Read the screenshot when how it looks matters.
- Shed CLI as you: node sims/lib/cli.mjs ${name(s)} <shed command...>   (start with: node sims/lib/cli.mjs ${name(s)} help). Your CLI working folder is ${path.join(run, 'work', s)}; put app folders there with the Write tool.
- Forum: node sims/lib/forum.mjs post ${name(s)} <TAG> "<message>"   |   node sims/lib/forum.mjs read [--since N]   |   node sims/lib/forum.mjs wait --mention ${name(s)} --timeout 240
  Tags: HELLO, FINDING, QUESTION, DONE, VERDICT, SUMMARY, EXPERIMENTS, VOTE.
- Private notes (only the humans read these): append to ${path.join(run, 'notes', s + '.md')} with the Write tool.

Rules:
- Use Shed only as a customer would. Do not read Shed's source code or the repository; only the run folder ${run}.
- Shed is at ${server}. Use addresses ending in .test for email; there is no real inbox, the sign-in page shows the link.
- A FINDING is one problem: what you did, what you saw, what you expected, and how bad it is (blocker / major / minor / polish), with the screenshot path. Do not post praise as findings.
- When you are waiting on someone, use forum wait instead of stopping. Do not wait more than about 4 minutes at a time; if nothing comes, carry on with what you can do.
- You have roughly ${minutes} minutes. When you are done, post DONE with a one-line summary, then stop.
${brief ? `\nBrief from the last cycle (experiments now built; check each and VOTE keep or drop):\n${brief}\n` : ''}
--- Persona ---
${fs.readFileSync(path.join(here, 'personas', s + '.md'), 'utf8')}`;

const claude = (s, prompt, label = s) => new Promise((resolve) => {
  const journal = fs.openSync(path.join(run, 'journal', label + '.jsonl'), 'a');
  const allowed = ['Bash(node sims/lib/browse.mjs:*)', 'Bash(node sims/lib/cli.mjs:*)', 'Bash(node sims/lib/forum.mjs:*)',
    `Read(${run}/**)`, `Write(${run}/**)`, `Edit(${run}/**)`];
  const child = spawn('claude', ['-p', prompt, '--model', model, '--max-turns', turns, '--output-format', 'stream-json', '--verbose',
    '--allowedTools', allowed.join(','), '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}'],
  { cwd: repo, env: { ...process.env, SIM_RUN: run }, stdio: ['ignore', journal, journal] });
  const kill = setTimeout(() => child.kill('SIGTERM'), (minutes + 5) * 60e3);
  child.on('exit', (code) => { clearTimeout(kill); console.log(`  ${name(s)} finished (${code})`); resolve(code); });
});

console.log(`Run ${run}\nShed ${server}\nSims: ${sims.map(name).join(', ')} on ${model}`);
await Promise.all(sims.map((s, i) => new Promise((r) => setTimeout(r, i * 4000)).then(() => claude(s, preamble(s)))));

post('Felix', 'WRAP', 'Time. Thank you all. Writing up the report.');
await claude('report', `You are Felix, the facilitator of a "sims" test cycle of Shed (a host for small team web apps). The sims have finished.
Read the forum at ${path.join(run, 'forum.md')} and the private notes in ${path.join(run, 'notes')}/ . Look at screenshots in ${path.join(run, 'shots')}/ when a finding refers to one.
Write ${path.join(run, 'report.md')}:
1. A one-paragraph summary of how the cycle went and the overall verdicts.
2. "Findings": merge duplicates. For each: an id (F1, F2...), a short title, severity (blocker/major/minor/polish), who reported it (forum post numbers), steps to reproduce, expected vs actual, and screenshot paths. Order by severity, then by how many sims hit it. Leave out anything that is praise, a question that was answered, or a sim's own mistake (say so in a short "Discarded" list instead).
3. "Experiments": Pam's proposals, each linked to the findings it answers, plus the votes on any previous experiments.
Be factual. Only include what the sims actually saw.`, 'report');

shed.kill();
const count = posts().filter((p) => p.tag === 'FINDING').length;
console.log(`\nDone. ${count} findings posted. Report: ${path.join(run, 'report.md')}`);
