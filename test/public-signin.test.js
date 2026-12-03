// People signed in to Shed who open a public app are recognised there, not treated as strangers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';

let shed, port, base, dataDir, web;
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
const cookieOf = (res, name) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
// What a browser sends when someone opens a link.
const NAV = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', accept: 'text/html' };

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-pubsign-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), log: () => {}, requestLog: false });
  await shed.listen(port, '127.0.0.1');
  await req('POST', base, '/login', { headers: FORM, body: new URLSearchParams({ email: 'owner@acme.com' }).toString() });
  const link = new URL(mails.at(-1).link);
  web = cookieOf(await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() }), 'shed_session');
  const owner = shed.store.userByEmail('owner@acme.com');
  shed.store.createApp('board', 'Board', owner.id);
  shed.store.setAccess('board', { public_role: 'viewer' });
  shed.store.createApp('secret', 'Secret', owner.id);
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('opening a public app checks once with Shed for a sign-in', async () => {
  const res = await req('GET', `board.${base}`, '/week?n=3', { headers: NAV });
  assert.equal(res.status, 302);
  const loc = new URL(res.headers.location);
  assert.equal(loc.host, base);
  assert.equal(loc.pathname, '/auth/app');
  assert.equal(loc.searchParams.get('app'), 'board');
  assert.equal(loc.searchParams.get('quiet'), '1');
  assert.equal(loc.searchParams.get('next'), '/week?n=3');
  assert.ok(cookieOf(res, 'shed_seen'), 'marks the check so it happens once');
});

test('someone signed in to Shed comes back signed in to the app, with their role', async () => {
  const hop = await req('GET', base, '/auth/app?app=board&quiet=1&next=%2Fweek', { headers: { cookie: web } });
  assert.equal(hop.status, 302);
  const loc = new URL(hop.headers.location);
  assert.equal(loc.host, `board.${base}`);
  const cb = await req('GET', loc.host, loc.pathname + loc.search);
  assert.equal(cb.headers.location, '/week');
  const me = (await req('GET', `board.${base}`, '/_shed/me', { headers: { cookie: cookieOf(cb, 'shed_app') } })).json();
  assert.equal(me.user.email, 'owner@acme.com');
  assert.equal(me.role, 'owner');
});

test('a visitor who is not signed in goes straight back, without a sign-in page', async () => {
  const hop = await req('GET', base, '/auth/app?app=board&quiet=1&next=%2Fweek%3Fn%3D3');
  assert.equal(hop.status, 302);
  assert.equal(hop.headers.location, `http://board.${base}/week?n=3`);
  const back = await req('GET', `board.${base}`, '/week?n=3', { headers: { ...NAV, cookie: 'shed_seen=1' } });
  assert.notEqual(back.status, 302, 'no second check: the visitor sees the app');
});

test('the quiet check is only for page loads in a browser, and only for public apps', async () => {
  const fetched = await req('GET', `board.${base}`, '/data.json', { headers: { 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' } });
  assert.notEqual(fetched.status, 302);
  const bot = await req('GET', `board.${base}`, '/');
  assert.notEqual(bot.status, 302, 'clients without Sec-Fetch headers (crawlers, curl) are not bounced');
  const priv = await req('GET', `secret.${base}`, '/', { headers: NAV });
  assert.equal(priv.status, 302);
  assert.match(priv.headers.location, /^\/_shed\/login/, 'private apps still ask people to sign in');
  const quietPriv = await req('GET', base, '/auth/app?app=secret&quiet=1&next=%2F');
  assert.match(quietPriv.headers.location, /^\/login/, 'quiet only skips the sign-in page for public apps');
});
