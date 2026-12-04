// Hardening against apps on sibling subdomains: __Host- cookies over HTTPS, reserved
// addresses, and a way for anyone to report an app.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed, cookieNameFor, RESERVED } from '../src/server.js';
import { allowList } from '../src/cli.js';

const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const NAV = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };
const setCookies = (r) => [].concat(r.headers['set-cookie'] || []);
const cookieOf = (res, name) => setCookies(res).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));
const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));
const jar = (...rs) => rs.flatMap(setCookies).map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');

// One Shed server per scheme. Tests talk plain http to the socket either way; only the configured
// base URL (and so cfg.secure) differs, which is what decides the cookie names.
function server(scheme, extra = {}) {
  const s = { mails: [] };
  s.start = async () => {
    s.port = await freePort();
    s.base = `localhost:${s.port}`;
    s.dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-hard-'));
    s.shed = createShed({ port: s.port, dataDir: s.dataDir, baseUrl: `${scheme}://${s.base}`, sendEmail: (m) => s.mails.push(m), log: () => {}, ...extra });
    await s.shed.listen(s.port, '127.0.0.1');
  };
  s.stop = async () => { await s.shed.close(); fs.rmSync(s.dataDir, { recursive: true, force: true }); };
  s.req = (method, host, p, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: s.port, method, path: p, headers: { host, ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
  // Email sign-in, the way a browser does it; returns the Set-Cookie of the confirm step.
  s.signIn = async (email) => {
    await s.req('POST', s.base, '/login', { headers: FORM, body: new URLSearchParams({ email }).toString() });
    const link = new URL(s.mails.at(-1).link);
    return s.req('POST', s.base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() });
  };
  s.cli = (email) => s.shed.store.createSession(s.shed.store.ensureUser(email).id, 'cli');
  s.deploy = (token, slug) => s.req('POST', s.base, `/api/apps/${slug}/deploy`, { headers: { authorization: `Bearer ${token}` }, body: { files: files({ 'index.html': 'hi ' + slug }) } });
  return s;
}

// Google, as far as Better Auth can tell (as in teams.test.js).
let googleUser = null;
const realFetch = globalThis.fetch;
const https = server('https', {
  adminEmails: allowList('boss@shed.dev'),
  google: { clientId: 'test-client', clientSecret: 'test-secret', provider: {
    getUserInfo: async () => googleUser && { user: { id: googleUser.sub, email: googleUser.email, name: 'G', emailVerified: true, image: null }, data: googleUser },
  } },
});
const plain = server('http', { adminEmails: allowList('boss@shed.dev') });

before(async () => {
  globalThis.fetch = async (url, init) => String(url).startsWith('https://oauth2.googleapis.com/token')
    ? new Response(JSON.stringify({ access_token: 'at', id_token: 'idt', token_type: 'Bearer', expires_in: 3600, scope: 'openid email profile' }), { headers: { 'content-type': 'application/json' } })
    : realFetch(url, init);
  await https.start();
  await plain.start();
});
after(async () => { globalThis.fetch = realFetch; await https.stop(); await plain.stop(); });

// ------------------------------------------------------------------ cookies
test('cookie names: __Host- over HTTPS, bare over plain http', () => {
  for (const n of ['shed_session', 'shed_app', 'shed_seen']) {
    assert.equal(cookieNameFor(n, true), `__Host-${n}`);
    assert.equal(cookieNameFor(n, false), n);
  }
});

test('over HTTPS the platform session is a __Host- cookie: Secure, Path=/, no Domain', async () => {
  const res = await https.signIn('ann@acme.com');
  const set = setCookies(res).find((c) => c.startsWith('__Host-shed_session='));
  assert.ok(set, setCookies(res).join('\n'));
  assert.match(set, /; Path=\/;/);
  assert.match(set, /; Secure/);
  assert.match(set, /HttpOnly/);
  assert.doesNotMatch(set, /Domain=/i);
  assert.ok(!cookieOf(res, 'shed_session'), 'no bare cookie is set');
  // It round-trips: the dashboard knows who this is.
  const dash = await https.req('GET', https.base, '/', { headers: { cookie: set.split(';')[0] } });
  assert.match(dash.text, /ann@acme\.com/);
  // A bare-named cookie with a valid session (what an app could toss onto the parent domain) is ignored.
  const token = set.split(';')[0].split('=')[1];
  const tossed = await https.req('GET', https.base, '/', { headers: { cookie: `shed_session=${token}` } });
  assert.doesNotMatch(tossed.text, /ann@acme\.com/);
  // Signing out clears the __Host- cookie.
  const out = await https.req('POST', https.base, '/logout', { headers: { cookie: set.split(';')[0] } });
  assert.ok(setCookies(out).some((c) => /^__Host-shed_session=; .*Max-Age=0.*Secure/.test(c)), setCookies(out).join('\n'));
});

test('over HTTPS app sessions and the quiet sign-in mark are __Host- cookies too', async () => {
  const web = cookieOf(await https.signIn('owner@acme.com'), '__Host-shed_session');
  const owner = https.shed.store.userByEmail('owner@acme.com');
  https.shed.store.createApp('board', 'Board', owner.id);
  https.shed.store.setAccess('board', { public_role: 'viewer' });
  // A visitor's first page load: the "seen" mark.
  const first = await https.req('GET', `board.${https.base}`, '/', { headers: NAV });
  assert.equal(first.status, 302);
  assert.ok(cookieOf(first, '__Host-shed_seen'), setCookies(first).join('\n'));
  assert.ok(!cookieOf(first, 'shed_seen'));
  // A bare shed_seen doesn't count; the prefixed one does.
  assert.equal((await https.req('GET', `board.${https.base}`, '/', { headers: { ...NAV, cookie: 'shed_seen=1' } })).status, 302);
  assert.notEqual((await https.req('GET', `board.${https.base}`, '/', { headers: { ...NAV, cookie: '__Host-shed_seen=1' } })).status, 302);
  // The app session, handed over from the platform.
  const hand = await https.req('GET', https.base, '/auth/app?app=board&next=/', { headers: { cookie: web } });
  const loc = new URL(hand.headers.location);
  const cb = await https.req('GET', loc.host, loc.pathname + loc.search);
  const app = setCookies(cb).find((c) => c.startsWith('__Host-shed_app='));
  assert.ok(app, setCookies(cb).join('\n'));
  assert.match(app, /; Path=\/;.*Secure/);
  assert.doesNotMatch(app, /Domain=/i);
  const me = (await https.req('GET', `board.${https.base}`, '/_shed/me', { headers: { cookie: app.split(';')[0] } })).json();
  assert.equal(me.user.email, 'owner@acme.com');
  const bare = (await https.req('GET', `board.${https.base}`, '/_shed/me', { headers: { cookie: 'shed_app=' + app.split(';')[0].split('=')[1] } })).json();
  assert.equal(bare.user, null, 'a bare-named app session is ignored');
});

test('over HTTPS Google sign-in cookies are __Host- too, and it still signs in', async () => {
  googleUser = { sub: 'g-9', email: 'grace@acme.com' };
  const start = await https.req('POST', https.base, '/login/google', { headers: FORM, body: new URLSearchParams({ next: '/' }).toString() });
  assert.equal(start.status, 302, start.text);
  assert.ok(setCookies(start).length);
  for (const c of setCookies(start)) {
    assert.match(c, /^__Host-shed-ba\./, c);
    assert.match(c, /Secure/i);
    assert.match(c, /Path=\//i);
    assert.doesNotMatch(c, /Domain=/i);
  }
  const to = new URL(start.headers.location);
  const cb = await https.req('GET', https.base, `/api/auth/callback/google?code=abc&state=${to.searchParams.get('state')}`, { headers: { cookie: jar(start) } });
  assert.equal(cb.status, 302, cb.text);
  for (const c of setCookies(cb)) assert.match(c, /^__Host-shed-ba\./, c);
  const done = new URL(cb.headers.location, `https://${https.base}`);
  const finish = await https.req('GET', https.base, done.pathname + done.search, { headers: { cookie: jar(start, cb) } });
  assert.equal(finish.status, 302, finish.text);
  const s = setCookies(finish).find((c) => c.startsWith('__Host-shed_session=') && !c.startsWith('__Host-shed_session=;'));
  assert.ok(s, setCookies(finish).join('\n'));
  assert.match((await https.req('GET', https.base, '/', { headers: { cookie: s.split(';')[0] } })).text, /grace@acme\.com/);
});

test('over plain http the cookies keep their bare names', async () => {
  const res = await plain.signIn('dev@acme.com');
  const set = setCookies(res).find((c) => c.startsWith('shed_session='));
  assert.ok(set);
  assert.doesNotMatch(set, /Secure/);
  assert.ok(!setCookies(res).some((c) => c.startsWith('__Host-')));
});

// ------------------------------------------------------------------ reserved names
test('newly reserved names are refused for new apps and teams', async () => {
  for (const w of ['docs', 'status', 'support', 'security', 'abuse', 'signin', 'mcp', 'oauth', 'emergentai', 'shedcloud', 'healthz']) assert.ok(RESERVED.has(w), w);
  const t = plain.cli('maker@acme.com');
  for (const slug of ['docs', 'status', 'support', 'login']) {
    const r = await plain.deploy(t, slug);
    assert.equal(r.status, 400, `${slug}: ${r.text}`);
    assert.match(r.json().error, /reserved/);
    assert.equal(plain.shed.store.app(slug), undefined);
  }
  const boss = plain.cli('boss@shed.dev');
  for (const slug of ['support', 'billing', 'team']) {
    const r = await plain.req('POST', plain.base, '/api/teams', { headers: { authorization: `Bearer ${boss}` }, body: { slug, admin: 'lead@acme.com' } });
    assert.equal(r.status, 400, `${slug}: ${r.text}`);
  }
});

test('Shed\'s admins may use a few reserved names for Shed\'s own apps; nobody else may', async () => {
  const boss = plain.cli('boss@shed.dev');
  const demo = await plain.deploy(boss, 'demo');
  assert.equal(demo.status, 200, demo.text);
  assert.equal(plain.shed.store.app('demo').slug, 'demo');
  assert.equal((await plain.deploy(boss, 'login')).status, 400, 'never the names Shed itself serves');
  assert.equal((await plain.deploy(plain.cli('maker@acme.com'), 'status')).status, 400);
});

test('an app made from a chat with a reserved title gets another address', async () => {
  const t = plain.cli('chat@acme.com');
  const r = await plain.req('POST', plain.base, '/api/publish', { headers: { authorization: `Bearer ${t}` }, body: { title: 'Status', html: '<p>ok</p>' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json().slug, 'status-app');
});

test('an existing app whose name is now reserved keeps working and deploying for its owner', async () => {
  const owner = plain.shed.store.ensureUser('old@acme.com');
  plain.shed.store.createApp('status', 'Status board', owner.id); // made before "status" was reserved
  const t = plain.cli('old@acme.com');
  const r = await plain.deploy(t, 'status');
  assert.equal(r.status, 200, r.text);
  assert.equal(plain.shed.store.app('status').current_version, 1);
  assert.equal((await plain.deploy(t, 'status')).status, 200, 'and again');
  // Someone else still can't take it.
  const other = await plain.deploy(plain.cli('eve@acme.com'), 'status');
  assert.equal(other.status, 403, other.text);
  // And it's still served.
  plain.shed.store.setAccess('status', { public_role: 'viewer' });
  const page = await plain.req('GET', `status.${plain.base}`, '/', { headers: { cookie: 'shed_seen=1' } });
  assert.equal(page.status, 200, page.text);
  assert.match(page.text, /hi status/);
});

// ------------------------------------------------------------------ report an app
test('Report an app: a feedback kind, prefilled from Shed\'s pages about the app, in the admin inbox', async () => {
  const form = await plain.req('GET', plain.base, '/feedback?kind=abuse&app=board');
  assert.equal(form.status, 200);
  assert.match(form.text, /Report an app/);
  assert.match(form.text, /value="abuse" checked/);
  assert.ok(form.text.includes(`value="http://board.${plain.base}/"`), 'the app\'s address goes with the report');
  // A bad app name is ignored rather than echoed.
  const bad = await plain.req('GET', plain.base, '/feedback?kind=abuse&app=%3Cscript%3E');
  assert.match(bad.text, /name="page" value=""/);
  // Anyone can send one, signed in or not.
  const sent = await plain.req('POST', plain.base, '/feedback', { headers: FORM, body: new URLSearchParams({ kind: 'abuse', message: 'It asks for bank passwords.', page: `http://board.${plain.base}/` }).toString() });
  assert.equal(sent.status, 200, sent.text);
  const [f] = plain.shed.store.recentFeedback(10).filter((x) => x.kind === 'abuse');
  assert.equal(f.message, 'It asks for bank passwords.');
  assert.equal(f.page, `http://board.${plain.base}/`);
  const admin = await plain.req('GET', plain.base, '/admin', { headers: { cookie: `shed_session=${plain.shed.store.createSession(plain.shed.store.ensureUser('boss@shed.dev').id, 'web')}` } });
  assert.match(admin.text, /Report an app/);
  assert.match(admin.text, /bank passwords/);

  // The link sits on Shed's own pages about an app: its sign-in page and the no-access page.
  const owner = plain.shed.store.ensureUser('own@acme.com');
  plain.shed.store.createApp('secret', 'Secret', owner.id);
  const signin = await plain.req('GET', plain.base, '/login?next=' + encodeURIComponent('/auth/app?app=secret&next=/'));
  assert.match(signin.text, /href="\/feedback\?kind=abuse&amp;app=secret"/);
  const stranger = plain.shed.store.createSession(plain.shed.store.ensureUser('x@acme.com').id, 'app', 'secret');
  const no = await plain.req('GET', `secret.${plain.base}`, '/', { headers: { cookie: `shed_app=${stranger}` } });
  assert.equal(no.status, 403);
  assert.ok(no.text.includes(`href="http://${plain.base}/feedback?kind=abuse&amp;app=secret"`), 'points at the platform from the app\'s host');
  // Plain sign-in has no report link.
  assert.doesNotMatch((await plain.req('GET', plain.base, '/login')).text, /kind=abuse/);
});
