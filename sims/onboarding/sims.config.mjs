// Experiment: how different newcomers get through Shed's getting-started flow on Cloud Free.
// Run: npx sims run --config sims/onboarding/sims.config.mjs   (about $2–3 on sonnet)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'cli.mjs');
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

export default {
  product: 'Shed',
  description: 'a cloud for the small apps people build with coding agents: deploy a folder, get a link with sign-in and a shared database, share it like a doc',
  personas: 'personas',
  runs: '../runs',
  minutes: 18,
  turns: 45,

  // A fresh Shed in Cloud Free mode, like shed.emergentai.ca: open sign-up, 3 free apps, no company domain.
  // Dev mode shows sign-in links on screen instead of emailing them.
  async start({ run, log }) {
    const port = await freePort();
    const url = `http://localhost:${port}`;
    const out = fs.openSync(log, 'a');
    const proc = spawn(process.execPath, [path.join(here, '../../bin/shed.js'), 'serve', '--dev', '--port', String(port),
      '--data', path.join(run, 'data'), '--base-url', url, '--free-plan', 'on'], { stdio: ['ignore', out, out] });
    for (let i = 0; i < 50; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
    return { url, port, stop: () => proc.kill() };
  },

  scenario: ({ port, url }) => `This is Shed Cloud with the free plan: anyone can sign up. Apps live at http://<app>.localhost:${port}.
Sign-in emails are not sent: on this test server the "check your email" page, and the CLI, show the sign-in link itself.
Everyone starts as a newcomer at ${url}/ and tries to get something online and shared, the way the product tells them to.
Each of you: when you finish (or give up), post a STEPS message: every step you took from the landing page to "someone else opened my app", with a rough count of minutes and the moments you were unsure.`,

  rules: ({ port, url }) => `Use email addresses ending in .test; there is no real inbox.
"npx shedcloud <args>" in Shed's instructions means: node ${cli} <YourName> <args> --server ${url} for login, and node ${cli} <YourName> <args> for everything else. Anything that says to paste a sentence into a coding agent: you are that agent too, so read ${url}/start.md with the browser ("goto ${url}/start.md") and do what it says, playing both roles.`,

  tools: ({ run }) => [{
    usage: ({ sim }) => `Shed CLI as you: node ${cli} ${sim.name} <shed command...>. It runs in your work folder ${path.join(run, 'work', sim.id)}; write app folders there with the Write tool.`,
    allow: `Bash(node ${cli}:*)`,
  }],
};
