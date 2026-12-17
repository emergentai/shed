import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { allowList } from '../src/cli.js';

// Server admins can view Shed as one person, read only: they see what that person sees, and change nothing.
let shed, port, base, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-viewas-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: () => {}, log: () => {}, requestLog: false, adminEmails: allowList('ops@shed.test') });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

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
const FORM = { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin' };
const API = { 'x-shed-csrf': '1', 'content-type': 'application/json' };
const session = (email) => `shed_session=${shed.store.createSession(shed.store.ensureUser(email).id, 'web')}`;
const setCookie = (r, name) => (r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));
const kinds = () => shed.store.db.prepare('SELECT e.kind, u.email, e.meta FROM events e LEFT JOIN users u ON u.id = e.user_id').all();

function pamsApp() {
  const pam = shed.store.ensureUser('pam@startup.test');
  shed.store.createApp('pam-poll', 'Pam poll', pam.id);
  const dir = path.join(dataDir, 'apps', 'pam-poll', 'v1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<p>poll</p>');
  shed.store.addVersion('pam-poll', pam.email, 1, 11);
  shed.store.setCurrentVersion('pam-poll', 1);
  shed.store.putRecord('pam-poll', 'votes', 'v1', { pick: 'tacos' }, pam.email);
  return pam;
}

/** An admin starts viewing as pam: returns the cookie header with both sessions. */
async function startViewing(adminCookie, person) {
  const r = await req('POST', base, '/admin/view-as', { headers: { ...FORM, cookie: adminCookie }, body: new URLSearchParams({ person }).toString() });
  assert.equal(r.status, 302, r.text);
  const as = setCookie(r, 'shed_as');
  assert.ok(as, 'a viewing session');
  return `${adminCookie}; ${as}`;
}

test('an admin views Shed as someone: sees their apps and data, and can change nothing', async () => {
  const pam = pamsApp();
  const ops = session('ops@shed.test');

  // The person's page offers it, except on the admin's own page.
  assert.match((await req('GET', base, `/admin/people/${pam.id}`, { headers: { cookie: ops } })).text, /action="\/admin\/view-as"/);
  assert.doesNotMatch((await req('GET', base, '/admin/people/ops%40shed.test', { headers: { cookie: ops } })).text, /action="\/admin\/view-as"/);

  const both = await startViewing(ops, pam.id);
  const home = await req('GET', base, '/', { headers: { cookie: both } });
  assert.match(home.text, /Viewing as <b>pam@startup.test<\/b>, read only/);
  assert.match(home.text, /pam-poll/);
  const apps = await req('GET', base, '/api/apps', { headers: { cookie: both, ...API } });
  assert.equal(apps.status, 200);
  assert.ok(apps.json().apps.some((a) => a.slug === 'pam-poll'));

  // Every change is refused: API calls, forms, sign-in steps, connecting an AI app.
  for (const [m, p, body] of [['POST', '/api/apps/pam-poll/share', { public_role: 'viewer' }], ['DELETE', '/api/apps/pam-poll'], ['POST', '/api/apps/pam-poll/rollback', { version: 1 }]]) {
    const r = await req(m, base, p, { headers: { cookie: both, ...API }, body });
    assert.equal(r.status, 403, `${m} ${p}`);
    assert.match(r.text, /read only/);
  }
  assert.equal((await req('POST', base, '/oauth/authorize', { headers: { cookie: both, ...FORM }, body: 'decision=allow' })).status, 403);
  assert.equal((await req('POST', base, '/feedback', { headers: { cookie: both, ...FORM }, body: 'message=hi' })).status, 403);
  assert.equal(shed.store.app('pam-poll').public_role, 'none');

  // Opening their app: it reads as them, and writes are refused.
  const hop = await req('GET', base, '/auth/app?app=pam-poll&next=/', { headers: { cookie: both } });
  const cb = new URL(hop.headers.location);
  const landed = await req('GET', cb.host, cb.pathname + cb.search);
  const appCookie = setCookie(landed, 'shed_app');
  const appHost = cb.host;
  const me = (await req('GET', appHost, '/_shed/me', { headers: { cookie: appCookie } })).json();
  assert.equal(me.user.email, 'pam@startup.test');
  assert.equal(me.read_only, true);
  assert.equal((await req('GET', appHost, '/', { headers: { cookie: appCookie } })).status, 200);
  const votes = await req('GET', appHost, '/_shed/db/votes', { headers: { cookie: appCookie, 'x-shed': '1' } });
  assert.equal(votes.status, 200);
  assert.match(votes.text, /tacos/);
  for (const [m, p] of [['POST', '/_shed/db/votes'], ['PATCH', '/_shed/db/votes/v1'], ['DELETE', '/_shed/db/votes/v1']]) {
    const r = await req(m, appHost, p, { headers: { cookie: appCookie, 'x-shed': '1', 'content-type': 'application/json' }, body: { pick: 'pizza' } });
    assert.equal(r.status, 403, `${m} ${p}`);
  }
  assert.equal(shed.store.countRecords('pam-poll'), 1);

  // The log says the admin looked, and pam's own numbers don't move.
  const ev = kinds();
  assert.ok(ev.some((e) => e.kind === 'view_as_start' && e.email === 'ops@shed.test' && JSON.parse(e.meta).as === 'pam@startup.test'));
  assert.ok(ev.some((e) => e.kind === 'view_as_open' && e.email === 'ops@shed.test'));
  assert.ok(!ev.some((e) => e.email === 'pam@startup.test' && e.kind === 'app_open'));

  // The admin pages stay the admin's own while viewing.
  assert.equal((await req('GET', base, '/admin', { headers: { cookie: both } })).status, 200);

  // Stopping ends it everywhere, app sessions included, and the admin is themselves again.
  const stop = await req('POST', base, '/admin/view-as/stop', { headers: { cookie: both, ...FORM } });
  assert.equal(stop.status, 302);
  assert.equal(stop.headers.location, `/admin/people/${encodeURIComponent(pam.id)}`);
  const asCookie = both.split('; ')[1];
  assert.doesNotMatch((await req('GET', base, '/', { headers: { cookie: both } })).text, /Viewing as/);
  assert.ok(!shed.store.sessionUser(asCookie.split('=')[1], 'web'));
  assert.notEqual((await req('GET', appHost, '/_shed/db/votes', { headers: { cookie: appCookie, 'x-shed': '1' } })).status, 200);
  assert.ok(kinds().some((e) => e.kind === 'view_as_stop' && e.email === 'ops@shed.test'));
});

test('only admins can view as someone, and only in their own signed-in browser', async () => {
  const pam = shed.store.ensureUser('pam@startup.test');
  const ann = session('ann@startup.test');
  const r = await req('POST', base, '/admin/view-as', { headers: { ...FORM, cookie: ann }, body: new URLSearchParams({ person: pam.id }).toString() });
  assert.equal(r.status, 404);
  assert.ok(!setCookie(r, 'shed_as'));

  // Another site can't start it.
  const ops = session('ops@shed.test');
  const cross = await req('POST', base, '/admin/view-as', { headers: { ...FORM, 'sec-fetch-site': 'cross-site', cookie: ops }, body: new URLSearchParams({ person: pam.id }).toString() });
  assert.equal(cross.status, 403);

  // The viewing session alone is nobody; with someone else's session it's ignored.
  const both = await startViewing(ops, pam.id);
  const as = both.split('; ')[1];
  assert.doesNotMatch((await req('GET', base, '/', { headers: { cookie: as } })).text, /pam@startup.test/);
  assert.doesNotMatch((await req('GET', base, '/', { headers: { cookie: `${ann}; ${as}` } })).text, /Viewing as/);

  // A session whose admin is no longer an admin counts for nothing.
  const t = shed.store.createSession(pam.id, 'web', null, 60e3, shed.store.ensureUser('ann@startup.test').id);
  assert.doesNotMatch((await req('GET', base, '/', { headers: { cookie: `${ann}; shed_as=${t}` } })).text, /Viewing as/);

  // Signing out stops viewing too.
  await req('POST', base, '/logout', { headers: { cookie: both, ...FORM } });
  assert.ok(!shed.store.sessionUser(as.split('=')[1], 'web'));
});
