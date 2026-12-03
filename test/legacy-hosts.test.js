import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';

// A Shed that moved from old.test to new.test: old links redirect, old CLIs keep working.
let shed, port, dataDir;
const NEW = 'new.test', OLD = 'old.test';

const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-legacy-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${NEW}`, legacyHosts: [OLD], sendEmail: () => {}, log: () => {}, requestLog: false });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, host, p, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

test('pages on the old domain redirect permanently to the same path on the new one', async () => {
  const res = await req('GET', OLD, '/docs/cli?x=1');
  assert.equal(res.status, 308);
  assert.equal(res.headers.location, `http://${NEW}/docs/cli?x=1`);
});

test('apps on the old domain redirect to the same app on the new one', async () => {
  const res = await req('GET', `standup.${OLD}`, '/board?week=3');
  assert.equal(res.status, 308);
  assert.equal(res.headers.location, `http://standup.${NEW}/board?week=3`);
});

test('the API still answers on the old domain, for CLIs signed in there', async () => {
  // Redirecting would make fetch drop the Authorization header (cross-origin), so serve it in place.
  const res = await req('POST', OLD, '/api/cli/login', { email: 'a@b.com' });
  assert.equal(res.status, 200);
  assert.match(JSON.parse(res.text).device_code, /\w/);
});

test('the health check answers on the old domain', async () => {
  assert.equal((await req('GET', OLD, '/healthz')).status, 200);
});

test('hosts that are neither new nor old are still unknown', async () => {
  assert.equal((await req('GET', 'other.test', '/')).status, 404);
  assert.equal((await req('GET', `x.${OLD}.evil.test`, '/')).status, 404);
});
