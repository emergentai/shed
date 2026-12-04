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

test('an open cloud shows its homepage and pricing, and reaches out to the contact it was given', async () => {
  const get = await start({ freePlan: parseFreePlan('on'), contact: 'mailto:sales@example.com' });
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /href="\/pricing"/);
  const price = await get('/pricing');
  assert.equal(price.status, 200);
  assert.match(price.text, /href="mailto:sales@example\.com">Reach out</);
  assert.doesNotMatch(price.text, /emergentaisolutions/);
});
