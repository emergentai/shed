// /migrate: one click opens ChatGPT or Claude with the steps to move an app here, and a Claude artifact's
// window.storage data comes over by key.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createShed } from '../src/server.js';
import { chatgptPrompt, claudePrompt, chatgptUrl, claudeUrl } from '../src/migrate.js';

let shed, port, base, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-migrate-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, log: () => {}, requestLog: false, sendEmail: async () => {} });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: base, ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}), ...headers } }, (res) => {
      let text = ''; res.on('data', (c) => (text += c));
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, text, json }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const escAttr = (u) => u.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

test('/migrate opens ChatGPT or Claude with the move written out, for this server', async () => {
  const r = await req('GET', '/migrate');
  assert.equal(r.status, 200);
  assert.match(r.text, /Bring your app over from ChatGPT or Claude/);
  const cfg = { proto: 'http:', baseHost: base };
  for (const p of [chatgptPrompt(cfg), claudePrompt(cfg)]) {
    assert.match(p, new RegExp(`http://${base}/connect`));
    for (const tool of ['publish_app', 'share_app', 'add_entries']) assert.match(p, new RegExp(tool));
    assert.ok(p.length < 2000, `prompt is ${p.length} characters`);
  }
  assert.match(chatgptPrompt(cfg), /@Shed/);
  assert.match(claudePrompt(cfg), /shadcn\/ui[\s\S]*rewrite/);
  assert.match(claudePrompt(cfg), /window\.claude\.complete, tell me that part can't run on Shed/);
  assert.ok(chatgptUrl(cfg).startsWith('https://chatgpt.com/?q='));
  assert.ok(claudeUrl(cfg).startsWith('https://claude.ai/new?q='));
  assert.equal(new URL(claudeUrl(cfg)).searchParams.get('q'), claudePrompt(cfg));
  assert.ok(r.text.includes(`href="${escAttr(chatgptUrl(cfg))}"`));
  assert.ok(r.text.includes(`href="${escAttr(claudeUrl(cfg))}"`));
  // A self-hosted Shed (no free plan) says nothing about plans or prices.
  assert.doesNotMatch(r.text, /no card/);
});

test('Connect, Get started and the dashboard link to it', async () => {
  assert.match((await req('GET', '/connect')).text, /href="\/migrate"/);
  assert.match((await req('GET', '/start')).text, /href="\/migrate"/);
  const cookie = `shed_session=${shed.store.createSession(shed.store.ensureUser('o@acme.com').id, 'web')}`;
  assert.match((await req('GET', '/', { headers: { cookie } })).text, /Move from ChatGPT or Claude/);
});

test('window.storage data comes over by key, under the id the page looks it up by', async () => {
  const user = shed.store.ensureUser('o@acme.com');
  const cli = { authorization: `Bearer ${shed.store.createSession(user.id, 'cli')}` };
  const dep = await req('POST', '/api/apps/votes/deploy', { headers: cli, body: { files: [{ path: 'index.html', data: Buffer.from('<p>x</p>').toString('base64') }] } });
  assert.equal(dep.status, 200, dep.text);
  const token = shed.store.createSession(user.id, 'mcp');
  const r = await req('POST', '/mcp', { headers: { authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream' },
    body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'add_entries', arguments: { app: 'votes', collection: 'storage', records: [{ key: 'votes', value: { tacos: 3 } }] } } } });
  assert.ok(!r.json.result.isError, r.text);
  const id = 'k' + createHash('sha256').update('votes').digest('hex').slice(0, 40);
  assert.equal(shed.store.getRecord('votes', 'storage', id).value, '{"tacos":3}');
});
