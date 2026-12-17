// Pages are template strings with scripts inside, so a stray quote breaks a page without breaking the server:
// it answers 200 and stays on "Loading…". Every inline script has to parse.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createShed } from '../src/server.js';
import { parseFreePlan } from '../src/plans.js';

let shed, origin, dataDir, cookie;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  const port = await freePort();
  origin = `http://localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-scripts-'));
  shed = createShed({ port, dataDir, baseUrl: origin, sendEmail: () => {}, log: () => {}, site: true, freePlan: parseFreePlan('on'),
    stripe: { secretKey: 'sk_test_x', priceId: 'price_team', webhookSecret: 'whsec_x', fetch: async () => { throw new Error('no network'); } } });
  await shed.listen(port, '127.0.0.1');
  const me = shed.store.ensureUser('me@example.com');
  shed.store.createTeam('acme', 'Acme', me, 'me@example.com');
  cookie = `shed_session=${shed.store.createSession(me.id, 'web')}`;
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

for (const [who, paths] of [['signed out', ['/', '/start', '/pricing', '/use-cases', '/use-cases/shift-swap', '/connect', '/migrate', '/login', '/feedback', '/docs']],
  ['signed in', ['/', '/connect', '/account', '/apps/anything', '/teams/acme', '/upgrade']]]) {
  for (const p of paths) test(`${p} (${who}): its scripts parse`, async () => {
    const r = await fetch(origin + p, { headers: who === 'signed in' ? { cookie } : {} });
    const page = await r.text();
    assert.equal(r.status, 200);
    const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.ok(scripts.length, 'the page has scripts to check');
    for (const s of scripts) assert.doesNotThrow(() => new vm.Script(s));
  });
}
