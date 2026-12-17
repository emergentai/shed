// Telemetry: usage events, the admin page, Prometheus metrics, JSON logs, health checks and alerts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { routeOf } from '../src/telemetry.js';
import { parseFreePlan } from '../src/plans.js';
import { allowList, emailsOnly } from '../src/cli.js';

let shed, port, mport, base, dataDir, hook, hookPort;
const mails = [], lines = [], hooks = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  hookPort = await freePort();
  hook = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { hooks.push(JSON.parse(b)); res.end('ok'); }); });
  await new Promise((r) => hook.listen(hookPort, '127.0.0.1', r));
  port = await freePort(); mport = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-tel-'));
  shed = createShed({
    port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), logLine: (l) => lines.push(l),
    freePlan: parseFreePlan('apps=1'), adminEmails: allowList('ops@shed.test'), alertEmails: ['ops@shed.test'],
    alertWebhook: `http://127.0.0.1:${hookPort}/hook`,
  });
  await shed.listen(port, '127.0.0.1');
  await shed.listenMetrics(mport, '127.0.0.1');
});
after(async () => { await shed.close(); hook.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, host, p, { headers = {}, body, to = port } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: to, method, path: p, headers: { host, ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const lastMail = (email) => [...mails].reverse().find((m) => m.to === email);
async function cliToken(email) {
  const { device_code } = (await req('POST', base, '/api/cli/login', { body: { email } })).json();
  const link = new URL(lastMail(email).link);
  await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() });
  return (await req('POST', base, '/api/cli/poll', { body: { device_code } })).json().token;
}
async function webCookie(email, next = '/') {
  await req('POST', base, '/login', { headers: FORM, body: new URLSearchParams({ email, next }).toString() });
  const link = new URL(lastMail(email).link);
  const r = await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token'), next }).toString() });
  return r.headers['set-cookie'][0].split(';')[0];
}
const auth = (t) => ({ authorization: `Bearer ${t}` });
const deploy = (t, slug) => req('POST', base, `/api/apps/${slug}/deploy`, { headers: auth(t), body: { files: [{ path: 'index.html', data: Buffer.from('hi').toString('base64') }] } });
const kinds = () => shed.store.db.prepare('SELECT kind, COUNT(*) AS n FROM events GROUP BY kind').all().reduce((o, r) => ({ ...o, [r.kind]: r.n }), {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('routes are named without ids, tokens or app names', () => {
  assert.equal(routeOf('x.test', 'x.test', 'GET', '/login/verify'), 'auth');
  assert.equal(routeOf('x.test', 'x.test', 'POST', '/api/apps/secret-app/deploy'), 'api_deploy');
  assert.equal(routeOf('secret-app.x.test', 'x.test', 'POST', '/_shed/db/notes'), 'app_data_write');
  assert.equal(routeOf('secret-app.x.test', 'x.test', 'GET', '/about'), 'app_page');
  assert.equal(routeOf('x.test', 'x.test', 'GET', '/_shed/kit.css'), 'asset');
  assert.equal(routeOf('evil.test', 'x.test', 'GET', '/'), 'unknown_host');
  assert.deepEqual(emailsOnly('a@x.test, @acme.test,b@y.test'), ['a@x.test', 'b@y.test']);
});

test('the activation journey is recorded: sign-up, deploy, share, limit, someone else opening it', async () => {
  const owner = await cliToken('pam@startup.test');
  await deploy(owner, 'board');
  assert.equal((await deploy(owner, 'second')).status, 402, 'over the 1-app limit');
  await req('POST', base, '/api/apps/board/share', { headers: auth(owner), body: { members: [{ email: 'lee@startup.test', role: 'editor' }], invite: true } });
  // Lee follows the invite into the app: a member's open, counted once a day.
  const invite = new URL(lastMail('lee@startup.test').link);
  const v = await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: invite.searchParams.get('token'), next: invite.searchParams.get('next') }).toString() });
  const cookie = v.headers['set-cookie'][0].split(';')[0];
  const handoff = new URL((await req('GET', base, v.headers.location, { headers: { cookie } })).headers.location);
  const cb = await req('GET', `board.${base}`, handoff.pathname + handoff.search);
  const appCookie = cb.headers['set-cookie'][0].split(';')[0];
  for (let i = 0; i < 3; i++) assert.equal((await req('GET', `board.${base}`, '/', { headers: { cookie: appCookie } })).status, 200);
  const k = kinds();
  assert.equal(k.signup, 2);
  assert.equal(k.deploy, 1);
  assert.equal(k.limit_hit, 1);
  assert.equal(k.share, 1);
  assert.equal(k.invite, 1);
  assert.equal(k.app_open, 1, 'three visits, one open');
  const via = shed.store.db.prepare("SELECT json_extract(meta, '$.via') AS via FROM events WHERE kind = 'signup' ORDER BY id").all().map((r) => r.via);
  assert.deepEqual(via, ['cli', 'app_link']);
  const u = shed.telemetry.usage();
  assert.deepEqual(u.funnel, { signed_up: 2, deployed: 1, shared: 1, opened_by_someone_else: 1 });
  assert.equal(u.limits_hit[0].limit_name, 'apps');
  assert.equal(u.top_apps[0].app, 'board');
  assert.equal(u.daily.at(-1).signups, 2);
  assert.equal(typeof u.median_minutes_to_first_deploy, 'number');
});

test('/admin and /api/admin/usage are for admins only', async () => {
  const pam = await webCookie('pam@startup.test');
  assert.equal((await req('GET', base, '/admin', { headers: { cookie: pam } })).status, 404);
  assert.equal((await req('GET', base, '/admin')).status, 302);
  const ops = await webCookie('ops@shed.test');
  const page = await req('GET', base, '/admin', { headers: { cookie: ops } });
  assert.equal(page.status, 200);
  assert.match(page.text, /Activation/);
  assert.match(page.text, /pam@startup\.test/);
  assert.equal((await req('GET', base, '/api/admin/usage', { headers: { cookie: pam, 'x-shed-csrf': '1' } })).status, 404);
  const j = (await req('GET', base, '/api/admin/usage', { headers: { cookie: ops, 'x-shed-csrf': '1' } })).json();
  assert.ok(j.totals.users >= 3);
});

test('a server error is logged with its stack, recorded, and alerted by email and webhook, throttled', async () => {
  const t = await cliToken('ops@shed.test');
  const real = shed.store.app;
  shed.store.app = () => { throw new Error('database is locked'); };
  const before = mails.filter((m) => m.kind === 'alert').length;
  try {
    for (let i = 0; i < 3; i++) assert.equal((await req('GET', base, '/api/apps/anything', { headers: auth(t) })).status, 500);
  } finally { shed.store.app = real; }
  await sleep(100);
  const alerts = mails.filter((m) => m.kind === 'alert').slice(before);
  assert.equal(alerts.length, 1, 'three errors, one alert');
  assert.equal(alerts[0].to, 'ops@shed.test');
  assert.match(alerts[0].subject, /\[Shed alert\] 500 on api_other: database is locked/);
  assert.match(hooks.at(-1).text, /database is locked/);
  const logged = lines.map((l) => JSON.parse(l)).filter((l) => l.level === 'error' && l.msg === 'database is locked');
  assert.equal(logged.length, 3);
  assert.match(logged[0].stack, /Error: database is locked/);
  const recent = shed.telemetry.usage().recent_errors[0];
  assert.equal(recent.route, 'api_other');
  assert.equal(recent.status, 500);
});

test('request logs are JSON with a route name, and never a URL with a token', async () => {
  const reqs = lines.map((l) => JSON.parse(l)).filter((l) => l.msg === 'request');
  assert.ok(reqs.some((r) => r.route === 'auth' && r.status === 302 && typeof r.ms === 'number'));
  assert.ok(!lines.some((l) => /token=|code=/.test(l)));
});

test('health check and Prometheus metrics', async () => {
  const h = await req('GET', base, '/healthz');
  assert.equal(h.status, 200);
  assert.equal(h.json().ok, true);
  assert.equal((await req('GET', base, '/metrics')).status, 404, 'metrics are not on the public port');
  const m = await req('GET', 'x', '/metrics', { to: mport });
  assert.equal(m.status, 200);
  assert.match(m.text, /shed_http_requests_total\{route="auth",status="3xx"\} \d+/);
  assert.match(m.text, /shed_http_request_duration_seconds_bucket\{route="home",le="\+Inf"\} \d+|shed_http_request_duration_seconds_count/);
  assert.match(m.text, /shed_events_total\{kind="deploy"\} 1/);
  assert.match(m.text, /shed_users \d+/);
  assert.match(m.text, /shed_errors_total 3/);
  assert.doesNotMatch(m.text, /board|startup\.test/, 'no app names or emails in metrics');
});

test('a server that had people before telemetry gets their sign-ups and deploys backfilled', async () => {
  const { openStore } = await import('../src/store.js');
  const { createTelemetry } = await import('../src/telemetry.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-backfill-'));
  try {
    const store = openStore(path.join(dir, 'shed.db'));
    const u = store.ensureUser('old@x.test');
    store.createApp('legacy', 'legacy', u.id);
    store.addVersion('legacy', 'old@x.test', 1, 10);
    store.db.exec('DROP TABLE IF EXISTS events');
    const tel = createTelemetry({ db: store.db, cfg: { dataDir: dir, logLine: () => {} } });
    const f = tel.usage().funnel;
    assert.equal(f.signed_up, 1);
    assert.equal(f.deployed, 1);
    createTelemetry({ db: store.db, cfg: { dataDir: dir, logLine: () => {} } });
    assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = 'signup'").get().n, 1, 'only once');
    store.db.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('/admin/people: each person\'s usage, for admins only', async () => {
  const pamId = shed.store.db.prepare("SELECT id FROM users WHERE email = 'pam@startup.test'").get().id;
  const pam = await webCookie('pam@startup.test');
  const ops = await webCookie('ops@shed.test');
  assert.equal((await req('GET', base, `/admin/people/${pamId}`, { headers: { cookie: pam } })).status, 404);
  assert.equal((await req('GET', base, '/api/admin/people', { headers: { cookie: pam, 'x-shed-csrf': '1' } })).status, 404);
  // The list: Pam made an app, shared it, and Lee opened it.
  const list = (await req('GET', base, '/api/admin/people', { headers: { cookie: ops, 'x-shed-csrf': '1' } })).json();
  const p = list.people.find((x) => x.email === 'pam@startup.test');
  assert.equal(p.stage, 'reached');
  assert.equal(p.apps, 1);
  assert.equal(p.publishes, 1);
  assert.equal(p.reach_people, 1);
  assert.equal(p.limits, 1);
  assert.equal(p.activity.length, 14);
  const lee = list.people.find((x) => x.email === 'lee@startup.test');
  assert.equal(lee.stage, 'visitor');
  assert.equal(lee.opened, 1);
  assert.equal(list.people.find((x) => x.email === 'ops@shed.test').admin, true);
  // One person in full, by id or email.
  const one = (await req('GET', base, '/api/admin/people/pam%40startup.test', { headers: { cookie: ops, 'x-shed-csrf': '1' } })).json();
  assert.equal(one.id, pamId);
  assert.deepEqual(one.own_apps.map((a) => a.slug), ['board']);
  assert.deepEqual(one.audience.map((a) => a.email), ['lee@startup.test']);
  assert.ok(one.timeline.some((e) => e.kind === 'share'));
  assert.equal(one.daily.length, 30);
  const page = await req('GET', base, `/admin/people/${pamId}`, { headers: { cookie: ops } });
  assert.equal(page.status, 200);
  assert.match(page.text, /pam@startup\.test/);
  assert.match(page.text, /lee@startup\.test/);
  assert.match(page.text, /Hit the apps limit/);
  assert.equal((await req('GET', base, '/admin/people/nobody', { headers: { cookie: ops } })).status, 404);
  // The admin page lists everyone in the People tab.
  const admin = await req('GET', base, '/admin', { headers: { cookie: ops } });
  assert.match(admin.text, new RegExp(`href="/admin/people/${pamId}"`));
  assert.match(admin.text, /id="people-tbl"/);
});

test('/admin Infra: requests by route and minute, the process, the database and storage, for admins only', async () => {
  const pam = await webCookie('pam@startup.test');
  const ops = await webCookie('ops@shed.test');
  assert.equal((await req('GET', base, '/api/admin/infra', { headers: { cookie: pam, 'x-shed-csrf': '1' } })).status, 404);
  const f = (await req('GET', base, '/api/admin/infra', { headers: { cookie: ops, 'x-shed-csrf': '1' } })).json();
  assert.ok(f.requests.total > 0);
  assert.equal(f.requests.per_minute.length, 60);
  assert.equal(f.requests.per_hour.length, 24);
  assert.ok(f.requests.per_minute.at(-1).n > 0, 'this minute has requests');
  assert.ok(f.requests.routes.some((r) => r.route === 'api_deploy' && r.n >= 1 && r.p95_ms > 0));
  assert.ok(f.requests.routes.some((r) => r.route === 'api_other' && r.e5 >= 3), 'the failed requests from the error test');
  assert.ok(f.process.rss > 0 && f.process.uptime_seconds >= 0);
  assert.ok(f.samples.length >= 1);
  assert.ok(f.database.file_bytes > 0);
  assert.ok(f.database.tables.some((t) => t.name === 'events' && t.rows > 0));
  assert.ok(f.storage.top_apps.some((a) => a.slug === 'board' && a.deployed_bytes > 0));
  assert.equal(typeof f.streams.open, 'number');
  const page = await req('GET', base, '/admin', { headers: { cookie: ops } });
  assert.match(page.text, /id="infra"/);
  assert.match(page.text, /api_deploy/);
});
