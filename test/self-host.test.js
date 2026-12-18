// A company's own Shed is theirs: it never shows Shed Cloud's homepage, prices or contact.
// Those appear only on a server run as an open cloud (SHED_FREE_PLAN), with the contact it's given.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { parseFreePlan } from '../src/plans.js';

const servers = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
async function start(opts = {}) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-selfhost-'));
  const shed = createShed({ port, dataDir, baseUrl: `http://localhost:${port}`, sendEmail: () => {}, log: () => {}, logLine: () => {}, ...opts });
  await shed.listen(port, '127.0.0.1');
  servers.push({ shed, dataDir });
  return (p) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: { host: `localhost:${port}` } }, (res) => {
      let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location, text: b }));
    }).on('error', reject);
  });
}
after(async () => { for (const { shed, dataDir } of servers) { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); } });

test('a self-hosted Shed opens on its sign-in, with no Cloud homepage, pricing or EmergentAI contact', async () => {
  const get = await start();
  const home = await get('/');
  assert.equal(home.status, 302);
  assert.equal(home.location, '/login');
  assert.equal((await get('/pricing')).status, 404);
  for (const p of ['/login', '/start', '/connect', '/feedback']) {
    const page = await get(p);
    assert.equal(page.status, 200, p);
    assert.doesNotMatch(page.text, /href="\/pricing"|Cloud Free|emergentaisolutions/, p);
  }
});

test('an extension can add a homepage and links, and Shed answers everything else as usual', async () => {
  const site = (ctx) => {
    ctx.cfg.site = true;
    ctx.cfg.siteLinks = [['/pricing', 'Pricing']];
    return { page: (req, res, url, user) => (url.pathname === '/' && !user ? (ctx.html(res, 200, ctx.pages.layout('Hello', '<h1>Our own homepage</h1>', null, { description: 'Hi.' })), true) : false) };
  };
  const get = await start({ freePlan: parseFreePlan('on'), extensions: [site] });
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /Our own homepage/);
  assert.match((await get('/connect')).text, /href="\/pricing">Pricing</);
  assert.equal((await get('/robots.txt')).status, 200);
  assert.equal((await get('/pricing')).status, 404, 'pages it doesn\'t answer are Shed\'s');
});

test('an open cloud run by someone else shows no Shed Cloud names, prices or site', async () => {
  const get = await start({ freePlan: parseFreePlan('on') });
  assert.equal((await get('/')).status, 302);
  assert.equal((await get('/pricing')).status, 404);
  for (const p of ['/start', '/start.md', '/connect']) {
    const page = await get(p);
    assert.equal(page.status, 200, p);
    assert.doesNotMatch(page.text, /Cloud Free|Cloud Team|\$25|href="\/pricing"/, p);
  }
  assert.match((await get('/start')).text, /Free for 3 apps\. No card\./);
});

test('the docs on a self-hosted server use its own addresses, except where they talk about Shed Cloud', async () => {
  const get = await start({ appsUrl: 'http://apps.test' });
  const md = (await get('/docs/ai-apps.md')).text;
  assert.match(md, /http:\/\/localhost:\d+\/mcp/);
  assert.doesNotMatch(md, /https:\/\/shedcloud\.dev\/mcp/);
  const cli = (await get('/docs/cli.md')).text;
  assert.match(cli, /Leave it out for Shed Cloud \(`https:\/\/shedcloud\.dev`\)/, 'lines about Shed Cloud stay as written');
  assert.match(cli, /https:\/\/shedcloud\.dev\/pricing/, 'links to Shed Cloud pricing stay');
  const quick = (await get('/docs/quickstart')).text;
  assert.match(quick, /my-app-k7f2\.apps\.test/);
});

test('/connect offers the Claude plugin only when the server has one, and keeps the connector address as a fallback', async () => {
  const plain = (await (await start())('/connect')).text;
  assert.doesNotMatch(plain, /claude\.ai\/plugins/);
  assert.match(plain, /Add custom connector/);

  const listed = (await (await start({ claudePluginUrl: 'https://claude.ai/plugins/id/plugin_123?via=directory' }))('/connect')).text;
  assert.match(listed, /href="https:\/\/claude\.ai\/plugins\/id\/plugin_123"/, 'the link, without tracking parameters');
  assert.match(listed, /Add Shed to Claude/);
  assert.match(listed, /Add custom connector/, 'the custom-connector steps stay, as a fallback');

  const other = (await (await start({ claudePluginUrl: 'https://evil.example/plugin' }))('/connect')).text;
  assert.doesNotMatch(other, /evil\.example/, 'only claude.ai links');
});

test('/connect drops the "ChatGPT Free, Plus or Pro can’t add Shed" note only when the server has a ChatGPT app', async () => {
  const plain = (await (await start())('/connect')).text;
  assert.match(plain, /On Free, Plus or Pro/);
  assert.doesNotMatch(plain, /chatgpt\.com/);

  const listed = (await (await start({ chatgptAppUrl: 'https://chatgpt.com/plugins/plugin_asdk_app_123?search=shed' }))('/connect')).text;
  assert.doesNotMatch(listed, /On Free, Plus or Pro/, 'the note is gone');
  assert.match(listed, /href="https:\/\/chatgpt\.com\/plugins\/plugin_asdk_app_123"/, 'the link, without tracking parameters');
  assert.match(listed, /Add Shed to ChatGPT/);
  assert.match(listed, /Developer mode/, 'the address steps stay, as a fallback');

  const other = (await (await start({ chatgptAppUrl: 'https://evil.example/app' }))('/connect')).text;
  assert.doesNotMatch(other, /evil\.example/, 'only chatgpt.com links');
  assert.match(other, /On Free, Plus or Pro/);
});
