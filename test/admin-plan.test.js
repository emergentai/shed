import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { allowList } from '../src/cli.js';
import { parseFreePlan } from '../src/plans.js';

// Admins set someone's plan by hand on their /admin page: users.plan only, never Stripe.
let shed, port, base, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-adminplan-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: () => {}, log: () => {}, requestLog: false,
    adminEmails: allowList('ops@shed.test'), freePlan: parseFreePlan('apps=2') });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: base, ...(body ? { 'content-length': Buffer.byteLength(body) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}
const FORM = { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin' };
const session = (email) => `shed_session=${shed.store.createSession(shed.store.ensureUser(email).id, 'web')}`;
const setPlan = (cookie, person, plan, headers = FORM) => req('POST', '/admin/people/plan', { headers: { ...headers, cookie }, body: new URLSearchParams({ person, plan }).toString() });
const planOf = (id) => shed.store.userById(id).plan;

test('an admin gives someone Solo, then puts them back on the default', async () => {
  const rohan = shed.store.ensureUser('rohan@friend.test');
  const ops = session('ops@shed.test');

  const page = await req('GET', `/admin/people/${rohan.id}`, { headers: { cookie: ops } });
  assert.match(page.text, /action="\/admin\/people\/plan"/);
  assert.match(page.text, /<option value="" selected>Default/);
  assert.match(page.text, /No charge: Stripe isn't involved/);

  const r = await setPlan(ops, rohan.id, 'solo');
  assert.equal(r.status, 302);
  assert.equal(r.headers.location, `/admin/people/${rohan.id}`);
  assert.equal(planOf(rohan.id), 'solo');
  const after = await req('GET', `/admin/people/${rohan.id}`, { headers: { cookie: ops } });
  assert.match(after.text, /<option value="solo" selected>Solo/);
  assert.match(after.text, /On Solo now/);
  assert.match(after.text, /Plan set to solo by ops@shed.test/);

  await setPlan(ops, rohan.id, '');
  assert.equal(planOf(rohan.id), null);
});

test('only admins, only known plans, only from the site itself', async () => {
  const sam = shed.store.ensureUser('sam@friend.test');
  const ops = session('ops@shed.test');

  assert.equal((await setPlan(session('sam@friend.test'), sam.id, 'unlimited')).status, 404);
  assert.equal((await setPlan(ops, sam.id, 'emperor')).status, 400);
  assert.equal((await setPlan(ops, sam.id, 'solo', { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal(planOf(sam.id) ?? null, null);
  assert.equal((await setPlan(ops, 'nobody', 'solo')).status, 404);
});
