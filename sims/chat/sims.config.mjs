// Experiment: people who make things in Claude or ChatGPT (not developers) getting them online and
// shared with Shed: the connector (/connect, sign-in window, chat tools) and paste-it-in (/new).
// Run: npx sims run --config sims/chat/sims.config.mjs   (about $2-3 on sonnet)
//
// Sims can't drive the real Claude, so assistant.mjs plays the chat app's half of a custom connector
// (discovery, registration, the sign-in window, tool calls) against Shed's real /mcp and OAuth endpoints.
// Each sim plays both the person and their AI assistant.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const assistant = path.join(here, 'assistant.mjs');
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

// The chat app's OAuth callback: where Shed's "Allow" sends the browser. Swaps the code for tokens.
function callbackServer(run, port) {
  const dir = path.join(run, 'assistant');
  fs.mkdirSync(dir, { recursive: true });
  const url = `http://localhost:${port}/api/mcp/auth_callback`;
  fs.writeFileSync(path.join(dir, 'callback.json'), JSON.stringify({ url }));
  const page = (title, body) => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font:18px/1.5 system-ui;max-width:520px;margin:60px auto;padding:0 20px;color:#222"><p style="color:#c96442;font-weight:600">Claude (simulated)</p><h1 style="font-size:26px">${title}</h1><p>${body}</p></body></html>`;
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, url);
    const send = (s, t, b) => { res.writeHead(s, { 'content-type': 'text/html' }); res.end(page(t, b)); };
    if (u.pathname !== '/api/mcp/auth_callback') return send(404, 'Not found', '');
    const file = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'callback.json').map((f) => path.join(dir, f))
      .find((f) => JSON.parse(fs.readFileSync(f, 'utf8')).state === u.searchParams.get('state'));
    if (!file) return send(400, 'Something went wrong', 'This sign-in window is out of date. Close it and click Connect again.');
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (u.searchParams.get('error')) { fs.writeFileSync(file, JSON.stringify({ ...s, pending: false })); return send(200, 'Shed was not connected', 'You cancelled. You can connect it any time from Settings → Connectors.'); }
    if (u.searchParams.get('iss') && u.searchParams.get('iss') !== s.as.issuer) return send(400, 'Something went wrong', 'The sign-in came back from an unexpected server.');
    const t = await fetch(s.as.token_endpoint, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: u.searchParams.get('code'), redirect_uri: url, client_id: s.client_id, code_verifier: s.verifier, resource: s.mcp }) });
    const tokens = await t.json();
    if (!t.ok) return send(400, 'Something went wrong', 'Shed refused the sign-in: ' + (tokens.error_description || tokens.error));
    fs.writeFileSync(file, JSON.stringify({ ...s, pending: false, tokens }, null, 2));
    send(200, 'Shed is connected', 'You can close this window and go back to your chat.');
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}

export default {
  product: 'Shed',
  description: 'a cloud for small apps: things people make with AI get a link with sign-in, saved data and a share button. This cycle tests the path for people who make things in Claude or ChatGPT, not developers',
  personas: 'personas',
  runs: '../runs',
  minutes: 20,
  turns: 60,

  async start({ run, log }) {
    const port = await freePort();
    const url = `http://localhost:${port}`;
    const out = fs.openSync(log, 'a');
    const proc = spawn(process.execPath, [path.join(here, '../../bin/shed.js'), 'serve', '--dev', '--port', String(port),
      '--data', path.join(run, 'data'), '--base-url', url, '--free-plan', 'on'], { stdio: ['ignore', out, out] });
    for (let i = 0; i < 50; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
    const cb = await callbackServer(run, await freePort());
    return { url, port, stop: () => { proc.kill(); cb.close(); } };
  },

  scenario: ({ port, url }) => `This is Shed Cloud with the free plan. Apps live at http://<app>.localhost:${port}.
Everyone here is NOT a developer: you make things by chatting with Claude or ChatGPT. Start from ${url}/ like a newcomer and follow what the product tells you.
Sign-in emails are not sent: on this test server the "check your email" page shows the link itself (in real life it would be in your inbox; open it in the same browser).
Each of you: when you finish (or give up), post a STEPS message: every step from the landing page to "someone else opened my app", minutes taken, and every moment you were unsure or would have given up.`,

  rules: ({ url }) => `Use email addresses ending in .test; there is no real inbox.
You can't open the real Claude or ChatGPT. The assistant tool stands in for the chat app's connector feature. When your persona "adds a custom connector" in Claude, run the tool's connect command with the address Shed gives you, then open the sign-in window it prints in your browser and finish it there as the person would.
You play two roles: the person (you decide what to ask, in plain words, and judge everything you see) and their AI assistant (it acts only through the assistant tool's "call", following what "tools" says, and answers the person in plain words). Write each exchange in your notes as "Me: ..." / "Claude: ...". Judge the assistant's replies as the person: were they clear without technical knowledge?
Never read Shed's source or ${url}/start.md-style developer docs unless the product sends you there.`,

  tools: () => [{
    usage: ({ sim }) => `Your chat app's connector (a stand-in for Claude's "Add custom connector"): node ${assistant} ${sim.name} connect <connector address> | status | tools | call <tool> '<json args>' (or @file.json for long code, written in your work folder).`,
    allow: `Bash(node ${assistant}:*)`,
  }],
};
