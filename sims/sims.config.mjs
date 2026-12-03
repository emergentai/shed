// Shed's sims config. Run with: npm run sims   (tool: https://github.com/emergentai/sims)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

export default {
  product: 'Shed',
  description: 'a product that hosts small web apps for teams and shares them like a doc',
  personas: 'personas',
  runs: 'runs',
  minutes: 25,

  // A fresh Shed for every cycle: dev mode shows sign-in links on screen instead of emailing them.
  async start({ run, log }) {
    const port = await freePort();
    const url = `http://localhost:${port}`;
    const out = fs.openSync(log, 'a');
    const proc = spawn(process.execPath, [path.join(here, '../bin/shed.js'), 'serve', '--dev', '--port', String(port),
      '--data', path.join(run, 'data'), '--base-url', url, '--org-domain', 'acme.test', '--allow', '@acme.test'], { stdio: ['ignore', out, out] });
    for (let i = 0; i < 50; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
    return { url, port, stop: () => proc.kill() };
  },

  scenario: ({ port }) => `Apps live at http://<app>.localhost:${port}. Sign-in emails are not sent: in this dev server the "check your email" page shows the link itself.
The company is Acme (acme.test). Only acme.test addresses may publish apps.
Scenario: Pam has an agent-built tool and wants her team using it today. Charles decides whether Acme should adopt Shed. Desi reviews every screen. Evelyn plays everyone else.`,

  rules: 'Use addresses ending in .test for email; there is no real inbox, the sign-in page shows the link.',

  // Shed has a CLI, so each sim gets its own signed-in copy of it.
  tools: ({ run }) => [{
    usage: ({ sim }) => `Shed CLI as you: node ${path.join(here, 'cli.mjs')} ${sim.name} <shed command...>   (start with: node ${path.join(here, 'cli.mjs')} ${sim.name} help). It runs in your work folder ${path.join(run, 'work', sim.id)}; put app folders there with the Write tool.`,
    allow: `Bash(node ${path.join(here, 'cli.mjs')}:*)`,
  }],
};
