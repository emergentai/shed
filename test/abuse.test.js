// The abuse contact: /abuse, a footer link on every Shed page, and an optional email address.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';

const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const running = [];
after(async () => { for (const { shed, dir } of running) { await shed.close(); fs.rmSync(dir, { recursive: true, force: true }); } });

async function start(opts = {}) {
  const port = await freePort(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-abuse-'));
  const shed = createShed({ port, dataDir: dir, baseUrl: 'http://abuse.test', sendEmail: () => {}, log: () => {}, requestLog: false, ...opts });
  await shed.listen(port, '127.0.0.1');
  running.push({ shed, dir });
  return (p) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: { host: 'abuse.test' } }, (res) => {
      let text = ''; res.on('data', (c) => (text += c)); res.on('end', () => resolve({ status: res.statusCode, text }));
    }).on('error', reject);
  });
}

test('/abuse is the report form, and every Shed page links to it', async () => {
  const get = await start();
  const page = await get('/abuse');
  assert.equal(page.status, 200);
  assert.match(page.text, /Report an app/);
  assert.match(page.text, /value="abuse" checked/);
  assert.doesNotMatch(page.text, /You can also email/); // no abuse address set, so none is offered
  assert.match((await get('/login')).text, /href="\/abuse">Report abuse</);
});

test('with an abuse address set, /abuse gives it', async () => {
  const get = await start({ abuseEmail: 'abuse@abuse.test' });
  assert.match((await get('/abuse')).text, /href="mailto:abuse@abuse\.test"/);
});
