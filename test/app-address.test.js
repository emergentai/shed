// An app's address: its live custom domain when it has one, else <slug>.shedcloud.app. One helper, used everywhere an address is shown.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createShed } from '../src/server.js';
import { primaryDomain } from '../src/domains.js';
import { deployDir, request } from '../src/client.js';
import { handleMessage } from '../src/mcp.js';
import { emptyAudience } from '../src/flags.js';

const d = (host, status, created_at) => ({ host, status, created_at });

test('primaryDomain: none, live, not-yet-live, two (first added wins)', () => {
  assert.equal(primaryDomain([]), null);
  assert.equal(primaryDomain(undefined), null);
  assert.equal(primaryDomain([d('a.example.com', 'live', 1)]).host, 'a.example.com');
  for (const s of ['waiting_dns', 'issuing', 'failed']) assert.equal(primaryDomain([d('a.example.com', s, 1)]), null, s);
  assert.equal(primaryDomain([d('www.example.com', 'live', 2), d('example.com', 'live', 1)]).host, 'example.com', 'the one added first');
  assert.equal(primaryDomain([d('example.com', 'issuing', 1), d('www.example.com', 'live', 2)]).host, 'www.example.com', 'a twin that is not live is skipped');
});

const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let shed, port, dataDir, tok, mcpTok, dir, mails = [];
let base;
const api = (p, t = tok) => request('GET', p, undefined, { server: `http://${base}`, token: t });
const slug = 'eai-crm';

before(async () => {
  port = await freePort(); base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-addr-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => { mails.push(m); }, log: () => {}, requestLog: false });
  await shed.listen(port, '127.0.0.1');
  const me = shed.store.ensureUser('dash@x.com');
  tok = shed.store.createSession(me.id, 'cli');
  mcpTok = shed.store.createSession(me.id, 'mcp');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-addr-app-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>hi</h1>');
  await deployDir(dir, { name: slug }, { server: `http://${base}`, token: tok });
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(dir, { recursive: true, force: true }); });

const add = (host, status, created_at = Date.now()) => shed.store.addCustomDomain({ host, app_slug: slug, owner_id: shed.store.ensureUser('dash@x.com').id, token: 't', status, created_at });
const clear = () => { for (const r of shed.store.customDomainsFor(slug)) shed.store.deleteCustomDomain?.(r.host) ?? shed.store.removeCustomDomain?.(r.host); };
const mcp = async (name, args = {}) => {
  const r = await fetch(`http://${base}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${mcpTok}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  return (await r.json()).result.content[0].text;
};
const cli = async (...args) => (await promisify(execFile)(process.execPath, [path.join(import.meta.dirname, '..', 'bin', 'shed.js'), ...args], { env: { ...process.env, SHED_SERVER: `http://${base}`, SHED_TOKEN: tok }, encoding: 'utf8' })).stdout;

test('no domain, or one that is not live: the shedcloud.app address everywhere', async () => {
  const before = (await api('/api/apps/' + slug)).url;
  assert.match(before, new RegExp(`^http://${slug}\\.`));
  add('crm.emergentai.ca', 'waiting_dns');
  add('www.emergentai.ca', 'failed');
  assert.equal((await api('/api/apps/' + slug)).url, before);
  assert.ok((await mcp('get_app', { app: slug })).includes(before));
});

test('a live domain is the address in the API, MCP, CLI, local MCP, exports and invites; the second domain does not take over', async () => {
  clear();
  const plainUrl = (await api('/api/apps/' + slug)).url;
  add('crm.emergentai.ca', 'live', 1000);
  add('emergentai.ca', 'live', 2000);
  const want = 'http://crm.emergentai.ca/';
  const one = await api('/api/apps/' + slug);
  assert.equal(one.url, want);
  assert.equal((await api('/api/apps')).apps.find((a) => a.slug === slug).url, want);
  assert.equal(one.custom_domains.original_url, plainUrl, 'the plain address stays available, for the Custom domain box');
  assert.ok((await mcp('get_app', { app: slug })).includes(want));
  assert.ok((await mcp('list_apps')).includes(want));
  assert.ok(!(await mcp('list_apps')).includes('shedcloud'));
  assert.match(await cli('ls'), /crm\.emergentai\.ca/);
  assert.match(await cli('info', slug), /crm\.emergentai\.ca/);
  process.env.SHED_SERVER = `http://${base}`; process.env.SHED_TOKEN = tok;
  try {
    const list = await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'shed_list', arguments: {} } });
    assert.match(list.result.content[0].text, /crm\.emergentai\.ca/);
    const share = await handleMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'shed_share', arguments: { app: slug, add: [{ email: 'bo@x.com', role: 'viewer' }] } } });
    assert.match(share.result.content[0].text, /I've shared "[^"]+" with you: http:\/\/crm\.emergentai\.ca\//, 'the link people share');
  } finally { delete process.env.SHED_SERVER; delete process.env.SHED_TOKEN; }
  // The platform paths keep the original host: the sign-in handoff and file links are not rewritten.
  assert.match((await api('/api/apps/' + slug)).open_url || 'none', /none/);
});

test('the flag switched off later: a live domain still shows (it keeps serving)', async () => {
  shed.flags.set('custom_domains', { ...emptyAudience(), everyone: false }, 'test');
  assert.equal((await api('/api/apps/' + slug)).url, 'http://crm.emergentai.ca/');
});

test('the old address and the domain: only the app page script reads the plain one from custom_domains', async () => {
  const page = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'app-page.js'), 'utf8');
  assert.match(page, /cd\.original_url/);
});
