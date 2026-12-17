// Hardening for apps that are open to the public.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';

let shed, port, base, dataDir, ownerApp, ownerWeb;
const mails = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

function req(method, host, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
// An open live-update stream; resolves once headers arrive.
function stream(host, headers = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/_shed/events', headers: { host, ...headers } }, (res) => {
      const events = [];
      res.on('data', (d) => { for (const l of String(d).split('\n')) if (l.startsWith('data: ')) events.push(JSON.parse(l.slice(6))); });
      resolve({ status: res.statusCode, events, close: () => r.destroy() });
    });
    r.on('error', reject); r.end();
  });
}
const cookieOf = (res, name) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-sec-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), log: () => {}, maxStreamsPerIp: 2, maxStreamsPerUser: 4, maxStreamsPerOffice: 5, maxDataBytesPerApp: 4000, keepVersions: 2,
    allowedEmails: (e) => e.endsWith('@acme.com'), clientIpHeader: 'x-test-ip' });
  await shed.listen(port, '127.0.0.1');

  // owner@acme.com publishes a public (view-only) app with one record.
  await req('POST', base, '/login', { headers: FORM, body: new URLSearchParams({ email: 'owner@acme.com' }).toString() });
  const link = new URL(mails.at(-1).link);
  const web = cookieOf(await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() }), 'shed_session');
  ownerWeb = web;
  const user = shed.store.userByEmail('owner@acme.com');
  shed.store.createApp('board', 'Board', user.id);
  shed.store.setAccess('board', { public_role: 'viewer' });
  const hand = await req('GET', base, '/auth/app?app=board&next=/', { headers: { cookie: web } });
  const loc = new URL(hand.headers.location);
  ownerApp = cookieOf(await req('GET', loc.host, loc.pathname + loc.search), 'shed_app');
  const r = await req('POST', `board.${base}`, '/_shed/db/notes', { headers: { cookie: ownerApp, 'x-shed': '1' }, body: { text: 'hi', who: 'note' } });
  assert.equal(r.status, 201, r.text);
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('anonymous visitors to a public app never see members\' emails', async () => {
  const me = (await req('GET', `board.${base}`, '/_shed/me')).json();
  assert.equal(me.role, 'viewer');
  assert.equal(me.app.owner, null);
  const [rec] = (await req('GET', `board.${base}`, '/_shed/db/notes', { headers: { 'x-shed': '1' } })).json().records;
  assert.match(rec._meta.created_by, /^person-[0-9a-f]{8}$/);
  assert.equal(rec._meta.created_by, rec._meta.updated_by, 'pseudonyms are stable, so apps can still group by person');
  assert.doesNotMatch(JSON.stringify(rec), /owner@acme\.com/);
  const one = (await req('GET', `board.${base}`, `/_shed/db/notes/${rec.id}`, { headers: { 'x-shed': '1' } })).json();
  assert.equal(one._meta.created_by, rec._meta.created_by);
  // Signed-in people still see real emails.
  const own = (await req('GET', `board.${base}`, '/_shed/me', { headers: { cookie: ownerApp } })).json();
  assert.equal(own.app.owner, 'owner@acme.com');
});

test('live updates are redacted for anonymous streams only', async () => {
  const anon = await stream(`board.${base}`, { 'x-test-ip': '10.0.0.1' });
  const owner = await stream(`board.${base}`, { cookie: ownerApp, 'x-test-ip': '10.0.0.2' });
  await req('POST', `board.${base}`, '/_shed/db/notes', { headers: { cookie: ownerApp, 'x-shed': '1' }, body: { text: 'second' } });
  await wait(100);
  assert.match(anon.events[0].by, /^person-/);
  assert.match(anon.events[0].record._meta.created_by, /^person-/);
  assert.equal(owner.events[0].by, 'owner@acme.com');
  anon.close(); owner.close();
});

test('each visitor gets a few live streams, not the whole server', async () => {
  const ip = { 'x-test-ip': '10.0.0.9' };
  const a = await stream(`board.${base}`, ip), b = await stream(`board.${base}`, ip);
  const c = await stream(`board.${base}`, ip);
  assert.deepEqual([a.status, b.status, c.status], [200, 200, 429]);
  c.close(); a.close(); await wait(100);
  const d = await stream(`board.${base}`, ip);
  assert.equal(d.status, 200, 'a closed stream frees its slot');
  b.close(); d.close();
});

test('signed in, the live stream limit is the person\'s, so an office sharing one address isn\'t cut off', async () => {
  const office = { 'x-test-ip': '10.0.0.8' }, me = { ...office, cookie: ownerApp };
  const visitor = await stream(`board.${base}`, office);
  const mine = []; for (let i = 0; i < 5; i++) mine.push(await stream(`board.${base}`, me));
  assert.deepEqual(mine.map((s) => s.status), [200, 200, 200, 200, 429], 'past the address\'s limit, up to the person\'s own');
  const another = await stream(`board.${base}`, office);
  assert.equal(another.status, 200, 'and visitors keep their own share');
  for (const s of [visitor, another, ...mine]) s.close();
});

test('a negative limit does not turn into "no limit"', async () => {
  const r = await req('GET', `board.${base}`, '/_shed/db/notes?limit=-1', { headers: { 'x-shed': '1' } });
  assert.equal(r.status, 200);
  assert.equal(r.json().records.length, 1);
});

test('refused CLI sign-ins store nothing; sign-in emails are limited per IP', async () => {
  const devices = () => shed.store.db.prepare('SELECT COUNT(*) AS n FROM devices').get().n;
  const before = devices();
  const r = await req('POST', base, '/api/cli/login', { body: { email: 'stranger@evil.test' } });
  assert.equal(r.status, 403);
  assert.equal(devices(), before);
  const ip = { 'x-test-ip': '10.0.0.77' };
  const codes = [];
  for (let i = 0; i < 21; i++) codes.push((await req('POST', base, '/api/cli/login', { headers: ip, body: { email: `p${i}@acme.com` } })).status);
  assert.equal(codes.filter((s) => s === 200).length, 20);
  assert.equal(codes.at(-1), 429);
});

test('expired tokens and sessions are purged', () => {
  const { db } = shed.store;
  db.prepare('INSERT INTO login_tokens (token_hash, email, device_code, expires_at) VALUES (?, ?, NULL, ?)').run('old', 'x@acme.com', 1);
  shed.store.purgeExpired();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE token_hash = 'old'").get().n, 0);
});

test('the landing page answers HEAD', async () => {
  // A self-hosted Shed's landing page is its sign-in.
  assert.equal((await req('HEAD', base, '/')).status, 302);
});

test('other sites cannot sign people out of an app', async () => {
  const h = (site) => ({ cookie: ownerApp, 'sec-fetch-site': site });
  assert.equal((await req('GET', `board.${base}`, '/_shed/logout', { headers: h('cross-site') })).status, 403);
  assert.equal((await req('GET', `board.${base}`, '/_shed/logout', { headers: h('same-site') })).status, 403, 'sibling apps count as other sites');
  assert.equal((await req('GET', `board.${base}`, '/_shed/me', { headers: { cookie: ownerApp } })).json().role, 'owner', 'still signed in');
});

test('"use another account" leads to the sign-in page, not back in as the same person', async () => {
  shed.store.createApp('locked', 'Locked', shed.store.ensureUser('someone@acme.com').id);
  // Signed in to Shed as owner@acme.com, who has no access to "locked".
  const hop = new URL((await req('GET', base, '/auth/app?app=locked&next=/', { headers: { cookie: ownerWeb } })).headers.location);
  const app = cookieOf(await req('GET', hop.host, hop.pathname + hop.search), 'shed_app');
  const page = await req('GET', `locked.${base}`, '/', { headers: { cookie: app } });
  assert.equal(page.status, 403);
  assert.match(page.text, /href="\/_shed\/logout\?switch=1">Use another account/);
  const out = await req('GET', `locked.${base}`, '/_shed/logout?switch=1', { headers: { cookie: app, 'sec-fetch-site': 'same-origin' } });
  assert.equal(out.status, 302);
  const to = new URL(out.headers.location);
  assert.equal(to.host, base);
  assert.equal(to.pathname, '/login');
  assert.equal(to.searchParams.get('next'), '/auth/app?app=locked&next=/');
  assert.equal((await req('GET', base, to.pathname + to.search)).status, 200, 'the sign-in page shows, even while signed in to Shed');
  assert.equal((await req('GET', `locked.${base}`, '/', { headers: { cookie: app } })).status, 302, 'the old app session is gone: back to sign-in');
});

test('app data has a size cap', async () => {
  const big = 'x'.repeat(3000);
  const ok = await req('POST', `board.${base}`, '/_shed/db/blobs', { headers: { cookie: ownerApp, 'x-shed': '1' }, body: { big } });
  assert.equal(ok.status, 201);
  const over = await req('POST', `board.${base}`, '/_shed/db/blobs', { headers: { cookie: ownerApp, 'x-shed': '1' }, body: { big } });
  assert.equal(over.status, 413);
  assert.match(over.json().error, /data limit/);
});

test('deploys keep the newest versions only, and app pages refuse framing', async () => {
  const { device_code } = (await req('POST', base, '/api/cli/login', { body: { email: 'owner@acme.com' } })).json();
  const link = new URL(mails.at(-1).link);
  await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() });
  const { token } = (await req('POST', base, '/api/cli/poll', { body: { device_code } })).json();
  const auth = { authorization: `Bearer ${token}` };
  for (let i = 1; i <= 3; i++) {
    const r = await req('POST', base, '/api/apps/site/deploy', { headers: auth, body: { files: [{ path: 'index.html', data: Buffer.from(`<h1>v${i}</h1>`).toString('base64') }] } });
    assert.equal(r.status, 200, r.text);
  }
  const info = (await req('GET', base, '/api/apps/site', { headers: auth })).json();
  assert.deepEqual(info.versions.map((v) => v.version), [3, 2]);
  assert.ok(!fs.existsSync(path.join(dataDir, 'apps', 'site', 'v1')), 'old files are deleted');
  shed.store.setAccess('site', { public_role: 'viewer' });
  const page = await req('GET', `site.${base}`, '/');
  assert.equal(page.headers['content-security-policy'], "frame-ancestors 'self'");
});
