// GET /api/apps/<app>/code: the owner and admins read the live files (every file, as base64); nobody else can.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { allowList } from '../src/cli.js';

let shed, port, base, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
before(async () => {
  port = await freePort(); base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-code-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: () => {}, log: () => {}, requestLog: false, adminEmails: allowList('ops@shed.test') });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
const api = (method, p, email, body) => new Promise((resolve, reject) => {
  const data = body === undefined ? undefined : JSON.stringify(body);
  const token = shed.store.createSession(shed.store.ensureUser(email).id, 'cli');
  const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: base, authorization: `Bearer ${token}`, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}) } }, (res) => {
    let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch {} resolve({ status: res.statusCode, json: j, text: t }); });
  });
  r.on('error', reject); if (data) r.write(data); r.end();
});
const b64 = (s) => Buffer.from(s).toString('base64');

test('owner and admin read every live file with its version; others and unknown apps get refused', async () => {
  const dep = await api('POST', '/api/apps/crmx/deploy', 'owner@acme.com', { files: [{ path: 'index.html', data: b64('<h1>v1</h1>') }, { path: 'sub/a.js', data: b64('x=1') }, { path: 'pic.bin', data: Buffer.from([0, 255, 7]).toString('base64') }] });
  assert.equal(dep.status, 200, dep.text);
  const dep2 = await api('POST', '/api/apps/crmx/deploy', 'owner@acme.com', { files: [{ path: 'index.html', data: b64('<h1>v2</h1>') }, { path: 'pic.bin', data: Buffer.from([0, 255, 7]).toString('base64') }] });
  assert.equal(dep2.status, 200, dep2.text);
  for (const who of ['owner@acme.com', 'ops@shed.test']) {
    const r = await api('GET', '/api/apps/crmx/code', who);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.version, 2);
    assert.deepEqual(r.json.files.map((f) => f.path), ['index.html', 'pic.bin']);
    assert.equal(Buffer.from(r.json.files[0].data, 'base64').toString(), '<h1>v2</h1>');
    assert.deepEqual([...Buffer.from(r.json.files[1].data, 'base64')], [0, 255, 7]);
  }
  assert.equal((await api('GET', '/api/apps/crmx/code', 'stranger@x.com')).status, 404);
  assert.equal((await api('GET', '/api/apps/nope/code', 'ops@shed.test')).status, 404);
});
