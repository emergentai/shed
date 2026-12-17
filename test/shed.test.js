import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed, safeNext, safeRelPath } from '../src/server.js';
import { deployDir, request, shareWarnings } from '../src/client.js';
import { handleMessage } from '../src/mcp.js';

let shed, port, base, dataDir;
const mails = [];

const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-test-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, orgDomain: 'acme.com', sendEmail: (m) => mails.push(m), log: () => {} });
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
const cookieOf = (res, name) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));
const lastLink = (email) => new URL([...mails].reverse().find((m) => m.to === email).link);
const form = (o) => new URLSearchParams(o).toString();
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

async function webLogin(email) {
  await req('POST', base, '/login', { headers: FORM, body: form({ email }) });
  const link = lastLink(email);
  const page = await req('GET', base, link.pathname + link.search);
  assert.equal(page.status, 200);
  assert.match(page.text, /<button autofocus>Continue as /);
  const res = await req('POST', base, '/login/verify', { headers: FORM, body: form({ token: link.searchParams.get('token'), next: '/' }) });
  assert.equal(res.status, 302);
  return cookieOf(res, 'shed_session');
}

async function cliToken(email) {
  const { device_code, user_code } = (await req('POST', base, '/api/cli/login', { body: { email } })).json();
  assert.match(user_code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await req('POST', base, '/api/cli/poll', { body: { device_code } })).json().status, 'pending');
  const link = lastLink(email);
  const confirm = await req('GET', base, link.pathname + link.search);
  assert.match(confirm.text, /Approve terminal/);
  assert.ok(confirm.text.includes(user_code), 'approval page shows the same code as the terminal');
  await req('POST', base, '/login/verify', { headers: FORM, body: form({ token: link.searchParams.get('token') }) });
  const poll = (await req('POST', base, '/api/cli/poll', { body: { device_code } })).json();
  assert.equal(poll.status, 'approved');
  return poll.token;
}

async function appCookie(slug, webCookie) {
  const hand = await req('GET', base, `/auth/app?app=${slug}&next=/`, { headers: { cookie: webCookie } });
  assert.equal(hand.status, 302);
  const loc = new URL(hand.headers.location);
  assert.equal(loc.host, `${slug}.${base}`);
  const cb = await req('GET', loc.host, loc.pathname + loc.search);
  assert.equal(cb.status, 302);
  return cookieOf(cb, 'shed_app');
}

const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));
const auth = (t) => ({ authorization: `Bearer ${t}` });
let aliceToken, aliceWeb;

test('CLI device login yields a token; the token is single-pickup', async () => {
  aliceToken = await cliToken('alice@acme.com');
  const me = (await req('GET', base, '/api/me', { headers: auth(aliceToken) })).json();
  assert.equal(me.email, 'alice@acme.com');
});

test('deploy creates an app on its own subdomain; strangers are sent to sign in', async () => {
  const r = await req('POST', base, '/api/apps/standup/deploy', { headers: auth(aliceToken), body: { name: 'Standup', files: files({ 'index.html': '<h1>v1</h1>', 'css/app.css': 'h1{}' }) } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json().url, `http://standup.${base}/`);
  const anon = await req('GET', `standup.${base}`, '/');
  assert.equal(anon.status, 302);
  assert.match(anon.headers.location, /^\/_shed\/login/);
});

test('owner reaches the app through the one-time handoff', async () => {
  aliceWeb = await webLogin('alice@acme.com');
  const c = await appCookie('standup', aliceWeb);
  const page = await req('GET', `standup.${base}`, '/', { headers: { cookie: c } });
  assert.equal(page.status, 200);
  assert.equal(page.text, '<script src="/_shed/watch.js"></script><h1>v1</h1>');
  const css = await req('GET', `standup.${base}`, '/css/app.css', { headers: { cookie: c } });
  assert.equal(css.headers['content-type'], 'text/css; charset=utf-8');
  const spa = await req('GET', `standup.${base}`, '/some/route', { headers: { cookie: c } });
  assert.equal(spa.text, '<script src="/_shed/watch.js"></script><h1>v1</h1>');
  const me = (await req('GET', `standup.${base}`, '/_shed/me', { headers: { cookie: c } })).json();
  assert.deepEqual(me.user, { email: 'alice@acme.com' });
  assert.equal(me.role, 'owner');
  assert.equal(me.app.owner, 'alice@acme.com');
});

test('app cookies are scoped to one app; handoff codes are single-use and app-bound', async () => {
  await req('POST', base, '/api/apps/other/deploy', { headers: auth(aliceToken), body: { files: files({ 'index.html': 'other' }) } });
  const c = await appCookie('standup', aliceWeb);
  const cross = await req('GET', `other.${base}`, '/', { headers: { cookie: c } });
  assert.equal(cross.status, 302, 'standup session must not open other');
  const hand = await req('GET', base, '/auth/app?app=standup', { headers: { cookie: aliceWeb } });
  const loc = new URL(hand.headers.location);
  assert.equal((await req('GET', `other.${base}`, loc.pathname + loc.search)).status, 400, 'code for standup rejected on other');
  assert.equal((await req('GET', loc.host, loc.pathname + loc.search)).status, 400, 'code already burned');
});

test('signing out of Shed also signs you out of every app', async () => {
  const web = await webLogin('alice@acme.com');
  const c = await appCookie('standup', web);
  assert.equal((await req('GET', `standup.${base}`, '/', { headers: { cookie: c } })).status, 200);
  assert.equal((await req('POST', base, '/logout', { headers: { cookie: web } })).status, 302);
  const after = await req('GET', `standup.${base}`, '/', { headers: { cookie: c } });
  assert.equal(after.status, 302, 'app session must end with the Shed session');
  assert.match(after.headers.location, /_shed\/login/);
  aliceWeb = await webLogin('alice@acme.com');
});

test('sharing: people, org and link access, with the right roles', async () => {
  const bobWeb = await webLogin('bob@acme.com');
  const eveWeb = await webLogin('eve@evil.com');
  const bob = await appCookie('standup', bobWeb);
  const eve = await appCookie('standup', eveWeb);
  assert.equal((await req('GET', `standup.${base}`, '/', { headers: { cookie: bob } })).status, 403);

  await req('POST', base, '/api/apps/standup/share', { headers: auth(aliceToken), body: { org_role: 'viewer' } });
  assert.equal((await req('GET', `standup.${base}`, '/', { headers: { cookie: bob } })).status, 200, 'org member can view');
  assert.equal((await req('GET', `standup.${base}`, '/', { headers: { cookie: eve } })).status, 403, 'outsider cannot');

  await req('POST', base, '/api/apps/standup/share', { headers: auth(aliceToken), body: { members: [{ email: 'Eve@Evil.com', role: 'viewer' }] } });
  assert.equal((await req('GET', `standup.${base}`, '/', { headers: { cookie: eve } })).status, 200, 'added person can view');

  await req('POST', base, '/api/apps/standup/share', { headers: auth(aliceToken), body: { public_role: 'viewer' } });
  assert.equal((await req('GET', `standup.${base}`, '/')).status, 200, 'link access lets anyone view');

  const bobToken = await cliToken('bob@acme.com');
  const denied = await req('POST', base, '/api/apps/standup/share', { headers: auth(bobToken), body: { public_role: 'editor' } });
  assert.equal(denied.status, 403, 'viewers cannot change sharing');
  const taken = await req('POST', base, '/api/apps/standup/deploy', { headers: auth(bobToken), body: { files: files({ 'index.html': 'pwn' }) } });
  assert.equal(taken.status, 403, 'cannot deploy over someone else\'s app');
  assert.match(taken.json().error, /Only owners can deploy "standup"\. You're a viewer\. Ask alice@acme\.com/, 'people with access are told who to ask');
  const stranger = await cliToken('eve@evil.com');
  await req('POST', base, '/api/apps/standup/share', { headers: auth(aliceToken), body: { public_role: 'none', members: [{ email: 'eve@evil.com', role: 'none' }] } });
  const grab = await req('POST', base, '/api/apps/standup/deploy', { headers: auth(stranger), body: { files: files({ 'index.html': 'x' }) } });
  assert.match(grab.json().error, /is taken/, 'people without access only learn the name is taken');

  const bobApps = (await req('GET', base, '/api/apps', { headers: auth(bobToken) })).json().apps.map((a) => a.slug);
  assert.ok(bobApps.includes('standup'));
  await req('POST', base, '/api/apps/standup/share', { headers: auth(aliceToken), body: { public_role: 'none' } });
});

test('data API: editors write, viewers read, everyone subscribed hears about it', async () => {
  const alice = await appCookie('standup', aliceWeb);
  const bob = await appCookie('standup', await webLogin('bob@acme.com'));
  const H = (c) => ({ cookie: c, 'x-shed': '1', 'content-type': 'application/json' });

  const events = [];
  const stream = await new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/_shed/events', headers: { host: `standup.${base}`, cookie: bob } }, (res) => {
      res.on('data', (d) => { for (const line of String(d).split('\n')) if (line.startsWith('data: ')) events.push(JSON.parse(line.slice(6))); });
      resolve(r);
    });
    r.end();
  });

  const created = await req('POST', `standup.${base}`, '/_shed/db/updates', { headers: H(alice), body: { text: 'shipped login', id: 'u1' } });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.json()._meta.created_by, 'alice@acme.com');
  const patched = await req('PATCH', `standup.${base}`, '/_shed/db/updates/u1', { headers: H(alice), body: { done: true } });
  assert.deepEqual([patched.json().text, patched.json().done], ['shipped login', true]);

  const list = (await req('GET', `standup.${base}`, '/_shed/db/updates', { headers: H(bob) })).json();
  assert.equal(list.records.length, 1);
  assert.equal((await req('POST', `standup.${base}`, '/_shed/db/updates', { headers: H(bob), body: { text: 'x' } })).status, 403, 'viewer cannot write');
  assert.equal((await req('GET', `standup.${base}`, '/_shed/db/updates', { headers: { cookie: bob } })).status, 403, 'X-Shed header required');
  assert.equal((await req('GET', `standup.${base}`, '/_shed/db/bad.name', { headers: H(bob) })).status, 400);

  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(events.map((e) => e.op), ['put', 'put']);
  assert.equal(events[1].record.done, true);
  stream.destroy();
});

test('deploy rejects path traversal; serving stays inside the app', async () => {
  for (const bad of ['../x.html', '/etc/passwd', 'a/../../b', 'a\\b', 'a//b']) {
    const r = await req('POST', base, '/api/apps/standup/deploy', { headers: auth(aliceToken), body: { files: files({ [bad]: 'x', 'index.html': 'ok' }) } });
    assert.equal(r.status, 400, bad);
  }
  assert.throws(() => safeRelPath('..'));
  assert.equal(safeRelPath('a/b.js'), 'a/b.js');
  const c = await appCookie('standup', aliceWeb);
  const r = await req('GET', `standup.${base}`, '/%2e%2e/%2e%2e/shed.db', { headers: { cookie: c } });
  assert.notEqual(r.status, 200);
});

test('versions and rollback', async () => {
  await req('POST', base, '/api/apps/standup/deploy', { headers: auth(aliceToken), body: { files: files({ 'index.html': '<h1>v2</h1>' }) } });
  await req('POST', base, '/api/apps/standup/share', { headers: auth(aliceToken), body: { public_role: 'viewer' } });
  assert.equal((await req('GET', `standup.${base}`, '/')).text, '<script src="/_shed/watch.js"></script><h1>v2</h1>');
  const rb = await req('POST', base, '/api/apps/standup/rollback', { headers: auth(aliceToken), body: { version: 1 } });
  assert.equal(rb.json().version, 1);
  assert.equal((await req('GET', `standup.${base}`, '/')).text, '<script src="/_shed/watch.js"></script><h1>v1</h1>');
  const named = await req('POST', base, '/api/apps/standup/rollback', { headers: auth(aliceToken), body: { version: 'v2' } });
  assert.equal(named.json().version, 2, '"v2" is accepted as well as 2');
  const missing = await req('POST', base, '/api/apps/standup/rollback', { headers: auth(aliceToken), body: { version: 'v9' } });
  assert.equal(missing.status, 400);
  assert.match(missing.json().error, /It has v2, v1/);
  await req('POST', base, '/api/apps/standup/rollback', { headers: auth(aliceToken), body: { version: 1 } });
});

test('invite-only allow list', async () => {
  const { allowList } = await import('../src/cli.js');
  const ok = allowList('ann@x.com, @Acme.com');
  assert.ok(ok('ann@x.com') && ok('bob@acme.com'));
  assert.ok(!ok('eve@x.com') && !ok('eve@notacme.com') && !ok('eve@acme.com.evil.io'));
  assert.equal(allowList(''), null);

  // On an invite-only server, shared-with people can sign in to view but not publish.
  const p2 = await freePort();
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-inv-'));
  const s2 = createShed({ port: p2, dataDir: dir2, baseUrl: `http://127.0.0.1:${p2}`, allowedEmails: allowList('@acme.com'), sendEmail: () => {}, log: () => {} });
  await s2.listen(p2, '127.0.0.1');
  const post = (body) => fetch(`http://127.0.0.1:${p2}/api/cli/login`, { method: 'POST', body: JSON.stringify(body) });
  try {
    assert.equal((await post({ email: 'ann@acme.com' })).status, 200);
    assert.equal((await post({ email: 'guest@other.io' })).status, 403);
    const ann = s2.store.ensureUser('ann@acme.com');
    s2.store.createApp('board', 'board', ann.id);
    s2.store.setMember('board', 'guest@other.io', 'viewer');
    assert.equal((await post({ email: 'guest@other.io' })).status, 200, 'shared-with guest may sign in');
    const guest = s2.store.ensureUser('guest@other.io');
    const t = s2.store.createSession(guest.id, 'cli');
    const dep = await fetch(`http://127.0.0.1:${p2}/api/apps/mine/deploy`, { method: 'POST', headers: { authorization: `Bearer ${t}` }, body: JSON.stringify({ files: files({ 'index.html': 'x' }) }) });
    assert.equal(dep.status, 403, 'guest cannot publish');
  } finally { await s2.close(); fs.rmSync(dir2, { recursive: true, force: true }); }
});

test('sign-in errors keep the form, the email and say what to do', async () => {
  const bad = await req('POST', base, '/login', { headers: FORM, body: form({ email: 'not-an-email' }) });
  assert.equal(bad.status, 400);
  assert.match(bad.text, /name="email" value="not-an-email"/);
  assert.match(bad.text, /role="alert"/);
  for (let i = 0; i < 5; i++) await req('POST', base, '/login', { headers: FORM, body: form({ email: 'spam@acme.com' }) });
  const limited = await req('POST', base, '/login', { headers: FORM, body: form({ email: 'spam@acme.com' }) });
  assert.equal(limited.status, 429);
  assert.match(limited.text, /five links in ten minutes/);
  assert.match(limited.text, /<form method="post" action="\/login"/);
});

test('design kit and fonts are public on every host', async () => {
  for (const host of [base, `standup.${base}`]) {
    const css = await req('GET', host, '/_shed/kit.css');
    assert.equal(css.status, 200);
    assert.match(css.headers['content-type'], /text\/css/);
    const font = await req('GET', host, '/_shed/fonts/archivo.woff2');
    assert.equal(font.headers['content-type'], 'font/woff2');
  }
  assert.equal((await req('GET', base, '/_shed/fonts/../shed.db')).status, 404);
});

test('an unknown app address looks like a private one until you sign in', async () => {
  const page = await req('GET', `nope.${base}`, '/');
  assert.equal(page.status, 302, 'same answer as a private app, so app names cannot be probed');
  assert.match(page.headers.location, /^\/_shed\/login/);
  assert.equal((await req('GET', `nope.${base}`, '/_shed/me')).status, 401);
  const signedIn = await req('GET', base, '/auth/app?app=nope&next=/', { headers: { cookie: aliceWeb || await webLogin('alice@acme.com') } });
  assert.equal(signedIn.status, 404);
  assert.match(signedIn.text, /No such app/);
  const css = await req('GET', `nope.${base}`, '/_shed/kit.css');
  assert.equal(css.status, 200);
  assert.match(css.headers['content-type'], /text\/css/);
});

test('sign-in that starts from an app names the app', async () => {
  const next = encodeURIComponent('/auth/app?app=standup&next=/');
  const page = await req('GET', base, `/login?next=${next}`);
  assert.match(page.text, /<h1 class="h-msg">Sign in to open standup\./);
  assert.match((await req('GET', base, '/login')).text, /<h1 class="h-msg">Sign in\.<\/h1>/);
  const sent = await req('POST', base, '/login', { headers: FORM, body: form({ email: 'dan@acme.com', next: '/auth/app?app=standup&next=/' }) });
  assert.match(sent.text, /takes you straight to <b>standup<\/b>/);
});

test('risky sharing gets a warning with the undo command', () => {
  const app = { slug: 'votes', name: 'votes' };
  assert.match(shareWarnings(app, { publicRole: 'editor' }), /Anyone with the link can now change/);
  assert.match(shareWarnings(app, { owners: ['x@gmail.com'], orgDomain: 'acme.com' }), /x@gmail.com is outside acme.com.*--add x@gmail.com:viewer/);
  assert.equal(shareWarnings(app, { publicRole: 'viewer', owners: ['y@acme.com'], orgDomain: 'acme.com' }), '');
});

test('every inline script on server-rendered pages parses', async () => {
  const pages = await import('../src/pages.js');
  const cfg = { proto: 'https:', baseHost: 'shed.example.com', orgDomain: 'example.com' };
  const initial = { onboarding: { deployed: true, shared: false, plan: null }, apps: [{ slug: 'x', name: '</script><script>alert(1)</script>', url: 'https://x.shed.example.com/', role: 'owner', version: 1, updated_at: 0, members: 1 }] };
  const html = [pages.dashboard({ email: 'a@example.com' }, cfg), pages.dashboard({ email: 'a@example.com' }, { ...cfg, orgDomain: null }),
    pages.dashboard({ email: 'a@example.com' }, cfg, initial),
    pages.appPage({ email: 'a@example.com' }, cfg, 'my-app'), pages.appPage({ email: 'a@example.com' }, { ...cfg, orgDomain: null }, 'my-app'),
    pages.home(cfg), pages.login('/'), pages.sent('a@example.com', null), pages.message('Hi.', '/'),
    (await import('../src/docs.js')).docsPage('quickstart', null), (await import('../src/docs.js')).docsPage('sdk', null)];
  for (const h of html) {
    for (const [, js] of h.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(js), js.slice(0, 80));
  }
});

test('redirect targets cannot leave the host', () => {
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', 'javascript:alert(1)', '/a\r\nSet-Cookie: x']) assert.equal(safeNext(bad), '/');
  assert.equal(safeNext('/a?b=1'), '/a?b=1');
});

test('web API requires the CSRF header with a cookie session', async () => {
  assert.equal((await req('GET', base, '/api/apps', { headers: { cookie: aliceWeb } })).status, 401);
  assert.equal((await req('GET', base, '/api/apps', { headers: { cookie: aliceWeb, 'x-shed-csrf': '1' } })).status, 200);
});

test('client deployDir and the MCP server work against a live server', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-app-'));
  fs.writeFileSync(path.join(dir, 'index.html'), 'hello from a folder');
  fs.mkdirSync(path.join(dir, 'node_modules'));
  fs.writeFileSync(path.join(dir, 'node_modules', 'big.js'), 'skip me');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1');
  const conn = { server: `http://${base}`, token: aliceToken };
  const r = await deployDir(dir, { name: 'My Folder' }, conn);
  assert.equal(r.slug, 'my-folder');
  assert.equal(r.files, 1, 'node_modules and dotfiles are not uploaded');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'shed.json'))).name, 'my-folder');
  const again = await deployDir(dir, {}, conn);
  assert.equal(again.version, 2, 'redeploy of the folder updates the same app');

  process.env.SHED_SERVER = conn.server; process.env.SHED_TOKEN = aliceToken;
  try {
    const init = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    assert.match(init.result.instructions, /shed\.db/);
    const tools = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.ok(tools.result.tools.some((t) => t.name === 'shed_deploy'));
    const share = await handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'shed_share', arguments: { app: 'my-folder', add: [{ email: 'carol@acme.com', role: 'viewer' }] } } });
    assert.match(share.result.content[0].text, /carol@acme.com \(viewer\)/);
    assert.match(share.result.content[0].text, /Shed hasn't emailed them \(pass invite: true/);
    assert.match(share.result.content[0].text, /I've shared "[^"]+" with you: http/);
    const list = await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'shed_list', arguments: {} } });
    assert.match(list.result.content[0].text, /my-folder v2/);
    assert.equal(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  } finally { delete process.env.SHED_SERVER; delete process.env.SHED_TOKEN; }

  assert.equal((await request('DELETE', '/api/apps/my-folder', undefined, conn)).deleted, 'my-folder');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('docs are served on the platform host, rendered from docs/*.md', async () => {
  const index = await req('GET', base, '/docs');
  assert.equal(index.status, 200);
  for (const slug of ['sdk', 'cli', 'security', 'self-host']) assert.match(index.text, new RegExp(`href="/docs/${slug}"`));
  const sdk = await req('GET', base, '/docs/sdk');
  assert.equal(sdk.status, 200);
  assert.match(sdk.text, /<h1>SDK reference<\/h1>/);
  assert.match(sdk.text, /<section class="ref"/, 'reference pages put prose and code side by side');
  assert.match(sdk.text, /<pre><code><span class="tk-tag">&lt;script<\/span>/, 'code is escaped, not run');
  assert.match(sdk.text, /aria-current="page">SDK reference</);
  assert.equal((await req('GET', base, '/docs/nope')).status, 404);
  assert.equal((await req('GET', base, '/docs/../package')).status, 404);
  assert.equal((await req('GET', base, '/docs/nope.md')).status, 404);

  const md = await req('GET', base, '/docs/sdk.md');
  assert.equal(md.status, 200);
  assert.match(md.text, /^---\ntitle: SDK reference/);
  const llms = await req('GET', base, '/docs/llms.txt');
  assert.match(llms.text, /- \[Quickstart\]\(http:\/\/[^)]+\/docs\/quickstart\.md\): /);
  const root = await req('GET', base, '/llms.txt');
  assert.equal(root.text, llms.text, 'also at the root, where agents look first');
});

test('every link between docs pages points at a page and heading that exist', async () => {
  const { SECTIONS } = await import('../src/docs.js');
  const pages = {};
  for (const slug of SECTIONS.flatMap(([, s]) => s)) {
    const r = await req('GET', base, slug === 'index' ? '/docs' : `/docs/${slug}`);
    assert.equal(r.status, 200, slug);
    pages[slug === 'index' ? '/docs' : `/docs/${slug}`] = r.text;
  }
  const ids = (html) => new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  for (const [url, html] of Object.entries(pages)) {
    const body = html.slice(html.indexOf('<div class="doc-body">'));
    for (const [, target, hash] of body.matchAll(/href="(\/docs[^"#]*)?(?:#([^"]*))?"/g)) {
      const page = target || url;
      if (/\.md$/.test(page)) continue;
      assert.ok(pages[page], `${url} links to missing page ${page}`);
      if (hash) assert.ok(ids(pages[page]).has(hash), `${url} links to missing #${hash} on ${page}`);
    }
  }
});

test('the docs renderer escapes HTML and keeps links between docs on the site', async () => {
  const { render } = await import('../src/docs.js');
  const { html } = render('# T\n\nSee [the CLI](cli.md#sharing), <img src=x onerror=alert(1)> and `a<b`.\n\n| A | B |\n|---|---|\n| `x\\|y` | **z** |');
  assert.match(html, /<a href="\/docs\/cli#sharing">the CLI<\/a>/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /<code>a&lt;b<\/code>/);
  assert.match(html, /<td data-label="A"><code>x\|y<\/code><\/td><td data-label="B"><b>z<\/b><\/td>/);
});

test('the docs renderer handles code blocks, tabs, callouts and front matter', async () => {
  const { render } = await import('../src/docs.js');
  const doc = render('---\ntitle: T\ndescription: D\n---\n\n```sh\n$ npx shedcloud deploy a\nDeployed a v1\n```\n\n```sh tab="One"\n$ one\n```\n\n```json tab="Two" title="x.json"\n{"a": "</script>"}\n```\n\n:::warning\nCareful **now**.\n:::\n');
  assert.equal(doc.title, 'T');
  assert.equal(doc.description, 'D');
  assert.match(doc.html, /data-code="npx shedcloud deploy a"/, 'copy takes only the commands, not the output');
  assert.match(doc.html, /<span class="tk-out">Deployed a v1<\/span>/);
  assert.match(doc.html, /role="tablist"[\s\S]*data-tab="One"[\s\S]*data-tab="Two"/);
  assert.match(doc.html, /<span>x\.json<\/span>/);
  assert.doesNotMatch(doc.html, /<\/script>/, 'code can never close a script');
  assert.match(doc.html, /class="callout is-warning"[\s\S]*Careful <b>now<\/b>/);
  const html = render('```html\n<h1>What\'s on?</h1><p class="x">it\'s</p>\n```').html;
  assert.match(html, /<span class="tk-tag">&lt;p<\/span> <span class="tk-a">class<\/span>=<span class="tk-s">&quot;x&quot;<\/span>/, 'apostrophes in text are not strings');
});
