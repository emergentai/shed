// Findings from the December 2026 security and reliability audit, kept fixed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed, safeNext } from '../src/server.js';

let shed, port, base, dataDir;
const mails = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
function req(method, host, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = ''; res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
function stream(host, headers = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/_shed/events', headers: { host, ...headers } }, (res) => {
      const raw = []; res.on('data', (d) => raw.push(String(d)));
      resolve({ status: res.statusCode, raw, close: () => r.destroy() });
    });
    r.on('error', reject); r.end();
  });
}
const cookieOf = (res, name) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function signIn(email) {
  await req('POST', base, '/login', { headers: { ...FORM, 'x-test-ip': email }, body: new URLSearchParams({ email }).toString() });
  const token = new URL(mails.at(-1).link).searchParams.get('token');
  return cookieOf(await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token }).toString() }), 'shed_session');
}
async function appCookie(web, slug) {
  const loc = new URL((await req('GET', base, `/auth/app?app=${slug}&next=/`, { headers: { cookie: web } })).headers.location);
  return cookieOf(await req('GET', loc.host, loc.pathname + loc.search), 'shed_app');
}

before(async () => {
  port = await freePort(); base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-audit-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), log: () => {}, logLine: () => {}, clientIpHeader: 'x-test-ip',
    freePlan: { apps: 3, deploy_mb: 1, records: 100, data_mb: 1, versions: 2 }, alertEmails: ['ops@acme.com'] });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('live updates never carry an email to anonymous visitors, or the author of an anonymous answer', async () => {
  const ownerWeb = await signIn('owner@acme.com'), aliceWeb = await signIn('alice@acme.com');
  const owner = shed.store.userByEmail('owner@acme.com');
  shed.store.createApp('pulse', 'Pulse', owner.id);
  shed.store.setAccess('pulse', { public_role: 'viewer' });
  shed.store.setMember('pulse', 'alice@acme.com', 'editor');
  shed.store.setRules('pulse', { answers: 'anonymous' });
  const host = `pulse.${base}`;
  const ownerApp = await appCookie(ownerWeb, 'pulse'), aliceApp = await appCookie(aliceWeb, 'pulse');
  const visitor = await stream(host, { 'x-test-ip': '10.0.0.1' }), ownerStream = await stream(host, { cookie: ownerApp, 'x-test-ip': '10.0.0.2' });
  await wait(50);
  assert.equal((await req('POST', host, '/_shed/db/board', { headers: { cookie: aliceApp, 'x-shed': '1' }, body: { note: 'hi' } })).status, 201);
  assert.equal((await req('POST', host, '/_shed/db/answers', { headers: { cookie: aliceApp, 'x-shed': '1' }, body: { mood: 'low' } })).status, 201);
  await wait(100);
  visitor.close(); ownerStream.close();
  assert.ok(visitor.raw.join('').includes('"note":"hi"'));
  assert.ok(!visitor.raw.join('').includes('alice@acme.com'), 'an anonymous visitor saw an email');
  const answer = ownerStream.raw.join('').split('\n').find((l) => l.includes('"mood"'));
  assert.ok(answer && !answer.includes('alice@acme.com'), 'the owner learned who sent an anonymous answer');
});

test('sign-in never sends people to another site', () => {
  for (const bad of ['/\t/evil.com', '/\n/evil.com', '//evil.com', '/\\evil.com', '/\\/evil.com', 'https://evil.com']) assert.equal(safeNext(bad), '/', JSON.stringify(bad));
  assert.equal(safeNext('/apps/x?a=1'), '/apps/x?a=1');
});

test('malformed requests are 400s, not 500s', async () => {
  const j = { 'content-type': 'application/json' };
  assert.equal((await req('POST', base, '/api/cli/login', { headers: j, body: 'null' })).status, 400);
  assert.equal((await req('POST', base, '/api/cli/poll', { headers: j, body: '[]' })).status, 400);
  const web = await signIn('mallory@evil.com');
  const h = { cookie: web, 'x-shed-csrf': '1', ...j };
  assert.equal((await req('DELETE', base, '/api/connections/%E0%A4%A', { headers: h })).status, 400);
  const clash = { files: [{ path: 'a', data: 'eA==' }, { path: 'a/b', data: 'eA==' }] };
  assert.equal((await req('POST', base, '/api/apps/clash/deploy', { headers: h, body: clash })).status, 400);
});

test('a free account cannot make the server read a body bigger than its plan allows', async () => {
  const web = await signIn('big@evil.com');
  // Only the headers go: the server answers from Content-Length, without reading (or waiting for) the body.
  const status = await new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/apps/huge/deploy',
      headers: { host: base, cookie: web, 'x-shed-csrf': '1', 'content-type': 'application/json', 'content-length': 8 * 1048576 } }, (res) => { res.resume(); resolve(res.statusCode); });
    r.on('error', reject); r.flushHeaders();
  });
  assert.equal(status, 413);
});

test('varied emails from one address do not grow the rate-limit table', async () => {
  for (let i = 0; i < 60; i++) await req('POST', base, '/api/cli/login', { headers: { 'content-type': 'application/json', 'x-test-ip': '203.0.113.9' }, body: { email: `x${i}@spam.com` } });
  const before = shed.rateLimitKeys();
  for (let i = 60; i < 260; i++) await req('POST', base, '/api/cli/login', { headers: { 'content-type': 'application/json', 'x-test-ip': '203.0.113.9' }, body: { email: `x${i}@spam.com` } });
  assert.equal(shed.rateLimitKeys(), before, 'a blocked address still added keys');
  assert.equal(mails.filter((m) => m.to.endsWith('@spam.com')).length, 20);
});

test('five wrong sign-in codes void every code sent to that address', async () => {
  await req('POST', base, '/login', { headers: { ...FORM, 'x-test-ip': '198.51.100.7' }, body: new URLSearchParams({ email: 'target@acme.com' }).toString() });
  const good = mails.at(-1).code;
  for (let i = 0; i < 5; i++) {
    const wrong = String((Number(good) + 1 + i) % 1e6).padStart(6, '0');
    await req('POST', base, '/login/code', { headers: { ...FORM, 'x-test-ip': '198.51.100.7' }, body: new URLSearchParams({ email: 'target@acme.com', code: wrong }).toString() });
  }
  const r = await req('POST', base, '/login/code', { headers: { ...FORM, 'x-test-ip': '198.51.100.8' }, body: new URLSearchParams({ email: 'target@acme.com', code: good }).toString() });
  assert.equal(r.status, 400, 'the right code still worked after five wrong ones');
});

test('one app cannot hold every live connection', async () => {
  const owner = shed.store.userByEmail('owner@acme.com');
  shed.store.createApp('crowd', 'Crowd', owner.id);
  shed.store.setAccess('crowd', { public_role: 'viewer' });
  const open = [];
  for (let i = 0; i < 60; i++) open.push(await stream(`crowd.${base}`, { 'x-test-ip': `10.1.${i}.1` }));
  const extra = await stream(`crowd.${base}`, { 'x-test-ip': '10.2.0.1' });
  const other = await stream(`pulse.${base}`, { 'x-test-ip': '10.2.0.2' });
  assert.equal(extra.status, 429);
  assert.equal(other.status, 200, 'another app lost its live updates');
  for (const s of [...open, extra, other]) s.close();
});

test('free apps stop growing when the disk is nearly full, and say so', async () => {
  const web = await signIn('free@acme.com');
  const h = { cookie: web, 'x-shed-csrf': '1', 'content-type': 'application/json' };
  const deploy = () => req('POST', base, '/api/apps/notes/deploy', { headers: h, body: { files: [{ path: 'index.html', data: 'eA==' }] } });
  assert.equal((await deploy()).status, 200);
  const real = shed.telemetry.diskUsage;
  shed.telemetry.diskUsage = () => ({ ratio: 0.9, freeBytes: 1, totalBytes: 10 });
  try {
    const r = await deploy();
    assert.equal(r.status, 507);
    assert.match(r.json().error, /short on space/);
  } finally { shed.telemetry.diskUsage = real; }
});

test('the hourly email cap stops strangers, never people who already have an account', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-cap-'));
  const p2 = await freePort(), sent = [];
  const s2 = createShed({ port: p2, dataDir: d, baseUrl: `http://localhost:${p2}`, sendEmail: (m) => sent.push(m), log: () => {}, logLine: () => {}, clientIpHeader: 'x-test-ip', maxEmailsPerHour: 3 });
  await s2.listen(p2, '127.0.0.1');
  const ask = (email, ip) => new Promise((resolve) => { const r = http.request({ host: '127.0.0.1', port: p2, method: 'POST', path: '/api/cli/login', headers: { host: `localhost:${p2}`, 'content-type': 'application/json', 'x-test-ip': ip } }, (res) => { res.resume(); resolve(res.statusCode); }); r.end(JSON.stringify({ email })); });
  s2.store.ensureUser('member@acme.com');
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push(await ask(`new${i}@spam.com`, `192.0.2.${i}`));
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  assert.equal(await ask('member@acme.com', '192.0.2.99'), 200);
  await s2.close(); fs.rmSync(d, { recursive: true, force: true });
});

test('another site cannot finish a sign-in for a visitor (login CSRF)', async () => {
  await req('POST', base, '/login', { headers: { ...FORM, 'x-test-ip': '198.51.100.20' }, body: new URLSearchParams({ email: 'csrf@evil.com' }).toString() });
  const token = new URL(mails.at(-1).link).searchParams.get('token');
  const cross = await req('POST', base, '/login/verify', { headers: { ...FORM, 'sec-fetch-site': 'cross-site' }, body: new URLSearchParams({ token }).toString() });
  assert.equal(cross.status, 403);
  assert.ok(!cookieOf(cross, 'shed_session'));
  const own = await req('POST', base, '/login/verify', { headers: { ...FORM, 'sec-fetch-site': 'same-origin' }, body: new URLSearchParams({ token }).toString() });
  assert.ok(cookieOf(own, 'shed_session'), 'a sign-in from Shed itself stopped working');
});
