// Apps on a domain of their own (SHED_APPS_URL), and short suffixes for Cloud Free apps (SHED_FREE_SUFFIX).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { parseFreePlan } from '../src/plans.js';
import { allowList } from '../src/cli.js';
import { routeOf } from '../src/telemetry.js';

const PLAT = 'plat.test', APPS = 'apps.test', OLD = 'old.test';
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const servers = [];

async function start(opts) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-domains-'));
  const mails = [];
  const shed = createShed({ port, dataDir, sendEmail: (m) => mails.push(m), log: () => {}, requestLog: false, ...opts });
  await shed.listen(port, '127.0.0.1');
  servers.push({ shed, dataDir });
  const req = (method, host, p, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
  const token = (email) => shed.store.createSession(shed.store.ensureUser(email).id, 'cli');
  const web = (email) => `shed_session=${shed.store.createSession(shed.store.ensureUser(email).id, 'web')}`;
  return { shed, req, token, web, mails };
}
after(async () => { for (const s of servers) { await s.shed.close(); fs.rmSync(s.dataDir, { recursive: true, force: true }); } });

const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));
const auth = (t) => ({ authorization: `Bearer ${t}` });

// ---------------------------------------------------------------- apps on their own domain
let S;
before(async () => { S = await start({ baseUrl: `http://${PLAT}`, appsUrl: `http://${APPS}`, legacyHosts: [OLD] }); });

test('a deploy is published at <app>.<apps domain>', async () => {
  const r = await S.req('POST', PLAT, '/api/apps/standup/deploy', { headers: auth(S.token('ann@acme.com')), body: { files: files({ 'index.html': 'hello' }) } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json().url, `http://standup.${APPS}/`);
});

test('signing in hands the session to the app on its own domain, and the page is served there', async () => {
  const toApp = await S.req('GET', `standup.${APPS}`, '/');
  assert.equal(toApp.status, 302);
  const login = await S.req('GET', `standup.${APPS}`, toApp.headers.location);
  assert.match(login.headers.location, new RegExp(`^http://${PLAT}/auth/app\\?app=standup`));
  const hand = await S.req('GET', PLAT, '/auth/app?app=standup&next=/', { headers: { cookie: S.web('ann@acme.com') } });
  const cb = new URL(hand.headers.location);
  assert.equal(cb.host, `standup.${APPS}`);
  const back = await S.req('GET', cb.host, cb.pathname + cb.search);
  const cookie = back.headers['set-cookie'][0].split(';')[0];
  const page = await S.req('GET', `standup.${APPS}`, '/', { headers: { cookie } });
  assert.equal(page.status, 200);
  assert.equal(page.text, '<script src="/_shed/watch.js"></script>hello');
});

test("an app's old address on the platform's domain redirects to the same page on the apps domain", async () => {
  const r = await S.req('GET', `standup.${PLAT}`, '/board?week=3');
  assert.equal(r.status, 308);
  assert.equal(r.headers.location, `http://standup.${APPS}/board?week=3`);
});

test('the bare apps domain leads to Shed', async () => {
  const r = await S.req('GET', APPS, '/anything');
  assert.equal(r.status, 308);
  assert.equal(r.headers.location, `http://${PLAT}/`);
});

test("a team's address stays on the platform's domain; on the apps domain it redirects there", async () => {
  S.shed.store.createTeam('acme', 'Acme', S.shed.store.ensureUser('ann@acme.com'), 'ann@acme.com');
  const onPlat = await S.req('GET', `acme.${PLAT}`, '/');
  assert.notEqual(onPlat.status, 308);
  const onApps = await S.req('GET', `acme.${APPS}`, '/x');
  assert.equal(onApps.status, 308);
  assert.equal(onApps.headers.location, `http://acme.${PLAT}/x`);
  const me = (await S.req('GET', PLAT, '/api/me', { headers: auth(S.token('ann@acme.com')) })).json();
  assert.equal(JSON.stringify(me).includes(`acme.${PLAT}`), true);
});

test('legacy domains send apps straight to the apps domain and the rest to the platform', async () => {
  assert.equal((await S.req('GET', `standup.${OLD}`, '/a?b=1')).headers.location, `http://standup.${APPS}/a?b=1`);
  assert.equal((await S.req('GET', OLD, '/docs')).headers.location, `http://${PLAT}/docs`);
  assert.equal((await S.req('GET', `acme.${OLD}`, '/')).headers.location, `http://acme.${PLAT}/`);
});

test('other hosts are still unknown', async () => {
  assert.equal((await S.req('GET', 'evil.test', '/')).status, 404);
  assert.equal((await S.req('GET', `x.${APPS}.evil.test`, '/')).status, 404);
});

test('telemetry knows app hosts on either domain', () => {
  assert.equal(routeOf(`a.${APPS}`, PLAT, 'GET', '/', APPS), 'app_page');
  assert.equal(routeOf(`a.${PLAT}`, PLAT, 'GET', '/', APPS), 'app_page');
  assert.equal(routeOf('evil.test', PLAT, 'GET', '/', APPS), 'unknown_host');
});

// ---------------------------------------------------------------- short suffixes for Cloud Free
let F;
before(async () => {
  F = await start({ baseUrl: 'http://free.test', freePlan: parseFreePlan('apps=5'), freeSuffix: true, allowedEmails: allowList('@team.com') });
});
const SUFFIXED = /^standup-[2-9a-hjkmnp-z]{4}$/;
const deploy = (t, slug, extra = {}) => F.req('POST', 'free.test', `/api/apps/${slug}/deploy`, { headers: auth(t), body: { files: files({ 'index.html': 'hi' }), ...extra } });

test('a free app gets a short suffix, and deploying the same name again updates it', async () => {
  const t = F.token('indie@gmail.com');
  const first = (await deploy(t, 'standup')).json();
  assert.match(first.slug, SUFFIXED);
  assert.equal(first.url, `http://${first.slug}.free.test/`);
  const again = (await deploy(t, 'standup')).json();
  assert.equal(again.slug, first.slug);
  assert.equal(again.version, 2);
  const bySlug = (await deploy(t, first.slug)).json();
  assert.equal(bySlug.slug, first.slug);
  assert.equal(bySlug.version, 3);
});

test('two free people asking for the same name get different addresses', async () => {
  const a = (await deploy(F.token('indie@gmail.com'), 'standup')).json().slug;
  const b = (await deploy(F.token('other@gmail.com'), 'standup')).json().slug;
  assert.match(b, SUFFIXED);
  assert.notEqual(a, b);
});

test('commands find a free app by the name it was given', async () => {
  const t = F.token('indie@gmail.com');
  const info = await F.req('GET', 'free.test', '/api/apps/standup', { headers: auth(t) });
  assert.equal(info.status, 200, info.text);
  assert.match(info.json().slug, SUFFIXED);
  const share = await F.req('POST', 'free.test', '/api/apps/standup/share', { headers: auth(t), body: { add: [{ email: 'sam@gmail.com', role: 'viewer' }] } });
  assert.equal(share.status, 200, share.text);
});

test('going Solo keeps the apps made on Free at their addresses; new ones get plain names', async () => {
  const t = F.token('grower@gmail.com');
  const before = (await deploy(t, 'planner')).json().slug;
  F.shed.store.setPlan(F.shed.store.userByEmail('grower@gmail.com').id, 'solo');
  const after = (await deploy(t, 'planner')).json();
  assert.equal(after.slug, before);
  assert.equal(after.version, 2);
  assert.equal((await F.req('GET', 'free.test', '/api/apps/planner', { headers: auth(t) })).json().slug, before);
  assert.equal((await deploy(t, 'roadmap')).json().slug, 'roadmap');
});

test('people on a full plan, and teams, keep the name as asked', async () => {
  assert.equal((await deploy(F.token('lead@team.com'), 'standup')).json().slug, 'standup');
  F.shed.store.createTeam('crew', 'Crew', F.shed.store.ensureUser('indie@gmail.com'), 'indie@gmail.com');
  const r = await deploy(F.token('indie@gmail.com'), 'roster', { team: 'crew' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json().slug, 'roster');
});

test('publishing from a chat always makes a new suffixed app', async () => {
  // As the connector does it: an access token like the one Claude gets, then publish_app twice.
  const t = F.shed.store.createSession(F.shed.store.ensureUser('chat@gmail.com').id, 'mcp', 'test-client', 3600e3);
  let id = 0;
  const pub = async () => {
    const r = await F.req('POST', 'free.test', '/mcp', { headers: { authorization: `Bearer ${t}`, accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'publish_app', arguments: { title: 'Bake sale', html: '<p>x</p>' } } } });
    return r.json().result.content[0].text.match(/https?:\/\/([a-z0-9-]+)\./)[1];
  };
  const a = await pub(), b = await pub();
  assert.match(a, /^bake-sale-[2-9a-hjkmnp-z]{4}$/);
  assert.match(b, /^bake-sale-[2-9a-hjkmnp-z]{4}$/);
  assert.notEqual(a, b);
});
