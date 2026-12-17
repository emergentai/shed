// Cloud Free: open sign-up with per-user limits, the getting-started pages, and a
// terminal sign-in that survives the CLI being stopped while it waits.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { login, session, request, NotSignedIn, deployDir } from '../src/client.js';
import { handleMessage } from '../src/mcp.js';
import { parseFreePlan, FREE_DEFAULTS } from '../src/plans.js';
import { allowList } from '../src/cli.js';

let shed, port, base, dataDir, configDir;
const mails = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-plans-'));
  configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-cfg-'));
  process.env.SHED_CONFIG = path.join(configDir, 'config.json');
  // Configured the way Shed Cloud is.
  shed = createShed({ contact: 'mailto:sales@shed.test', site: true, freeName: 'Cloud Free', teamName: 'Cloud Team', teamPrice: '$25 per team / month, flat',
    port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), log: () => {},
    allowedEmails: allowList('@team.com'), adminEmails: allowList('admin@team.com'),
    freePlan: parseFreePlan('apps=2,deploy_mb=1,records=3,data_mb=1,versions=2'),
  });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { delete process.env.SHED_CONFIG; await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(configDir, { recursive: true, force: true }); });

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
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const lastLink = (email) => new URL([...mails].reverse().find((m) => m.to === email).link);
const approve = async (email) => {
  const link = lastLink(email);
  await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() });
};
async function cliToken(email) {
  const { device_code } = (await req('POST', base, '/api/cli/login', { body: { email } })).json();
  await approve(email);
  return (await req('POST', base, '/api/cli/poll', { body: { device_code } })).json().token;
}
const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));
const auth = (t) => ({ authorization: `Bearer ${t}` });
const deploy = (t, slug, f = { 'index.html': 'hi' }) => req('POST', base, `/api/apps/${slug}/deploy`, { headers: auth(t), body: { files: files(f) } });

test('free plan spec: defaults, overrides, and typos are refused', () => {
  assert.equal(parseFreePlan(''), null);
  assert.equal(parseFreePlan('off'), null);
  assert.deepEqual(parseFreePlan('on'), FREE_DEFAULTS);
  assert.equal(parseFreePlan('apps=9').apps, 9);
  assert.throws(() => parseFreePlan('aps=9'), /isn't one of/);
});

let freeToken;
test('with Cloud Free on, anyone can sign up and publish; /api/me shows the plan', async () => {
  freeToken = await cliToken('indie@gmail.com');
  assert.ok(freeToken, 'a stranger can sign in: sign-up is open');
  assert.equal((await deploy(freeToken, 'first')).status, 200);
  const me = (await req('GET', base, '/api/me', { headers: auth(freeToken) })).json();
  assert.equal(me.plan.name, 'free');
  assert.equal(me.plan.label, 'Cloud Free');
  assert.deepEqual(me.plan.limits, { apps: 2, deploy_mb: 1, records_per_app: 3, data_mb_per_app: 1, files_mb_per_app: 100, versions: 2 });
  assert.equal(me.plan.usage.apps, 1);
  assert.match(me.plan.upgrade_url, /\/pricing$/);
});

test('free: the app limit counts apps you created, and the error says what to do', async () => {
  assert.equal((await deploy(freeToken, 'second')).status, 200);
  const third = await deploy(freeToken, 'third');
  assert.equal(third.status, 402);
  assert.match(third.json().error, /Cloud Free includes 2 apps, and you have 2 \((first, second|second, first)\)/);
  assert.match(third.json().error, /shedcloud rm <app> --yes/);
  assert.match(third.json().error, /\/pricing/);
  assert.equal((await deploy(freeToken, 'second')).status, 200, 'redeploying an existing app is always fine');
});

test('free: old versions beyond the plan are pruned; oversized deploys are refused', async () => {
  await deploy(freeToken, 'second');
  const info = (await req('GET', base, '/api/apps/second', { headers: auth(freeToken) })).json();
  assert.deepEqual(info.versions.map((v) => v.version), [3, 2]);
  const big = await deploy(freeToken, 'second', { 'index.html': 'x'.repeat(1.2 * 1024 * 1024) });
  assert.equal(big.status, 413);
  assert.match(big.json().error, /1\.2 MB, and the limit is 1 MB/);
});

test('free: record limits follow the app owner\'s plan', async () => {
  const { cookie } = await appSession('indie@gmail.com', 'first');
  const add = (n) => req('POST', `first.${base}`, '/_shed/db/notes', { headers: { cookie, 'x-shed': '1' }, body: { n } });
  for (const n of [1, 2, 3]) assert.equal((await add(n)).status, 201);
  const over = await add(4);
  assert.equal(over.status, 413);
  assert.match(over.json().error, /record limit \(3\)/);
});

test('allow-listed people get the server\'s limits: no app limit', async () => {
  const t = await cliToken('lead@team.com');
  for (const s of ['t1', 't2', 't3']) assert.equal((await deploy(t, s)).status, 200);
  const me = (await req('GET', base, '/api/me', { headers: auth(t) })).json();
  assert.equal(me.plan.name, 'unlimited');
  assert.equal(me.plan.label, 'No limits');
  assert.equal(me.plan.limits.apps, null);
  assert.equal(me.plan.upgrade_url, undefined);
});

test('a plan set on the user wins over the default', async () => {
  shed.store.setPlan(shed.store.userByEmail('indie@gmail.com').id, 'team');
  assert.equal((await deploy(freeToken, 'third')).status, 200);
  shed.store.setPlan(shed.store.userByEmail('indie@gmail.com').id, null);
});

test('admins can take down any app; others still can\'t', async () => {
  const other = await cliToken('stranger@gmail.com');
  assert.equal((await req('DELETE', base, '/api/apps/third', { headers: auth(other) })).status, 404);
  const admin = await cliToken('admin@team.com');
  const r = await req('DELETE', base, '/api/apps/third', { headers: auth(admin) });
  assert.equal(r.status, 200, r.text);
  assert.equal(shed.store.app('third'), undefined);
});

test('onboarding: the checklist tracks terminal, first deploy and first share', async () => {
  const t = await cliToken('newbie@gmail.com');
  const get = async () => (await req('GET', base, '/api/onboarding', { headers: auth(t) })).json();
  let o = await get();
  assert.deepEqual([o.terminal, o.deployed, o.shared], [true, false, false]);
  await deploy(t, 'newbie-app');
  o = await get();
  assert.deepEqual([o.deployed, o.shared], [true, false]);
  await req('POST', base, '/api/apps/newbie-app/share', { headers: auth(t), body: { public_role: 'viewer' } });
  assert.equal((await get()).shared, true);
});

test('getting-started pages: /start, /start.md, /skill.md, /pricing', async () => {
  const startPage = await req('GET', base, '/start');
  assert.equal(startPage.status, 200);
  assert.match(startPage.text, /Follow http:\/\/localhost:\d+\/start\.md/);
  assert.match(startPage.text, /Free for 2 apps\. No card\./);
  const md = await req('GET', base, '/start.md');
  assert.match(md.headers['content-type'], /text\/markdown/);
  assert.match(md.text, /# Put it on Shed: a guide for coding agents/);
  assert.match(md.text, /login --email THEIR_EMAIL --no-wait --server http:\/\/localhost/, 'a self-hosted server names itself in commands');
  assert.match(md.text, /2 apps, unlimited viewers/);
  const skill = await req('GET', base, '/skill.md');
  assert.match(skill.text, /^---\nname: shed\ndescription: /);
  const price = await req('GET', base, '/pricing');
  assert.match(price.text, /Viewers are free/);
  // Cloud Team is $25 a month, and asked for rather than bought: its button goes to the server's contact.
  assert.match(price.text, /Cloud Team<\/span>\s*<div><div class="price">\$25<\/div><div class="per">per team \/ month, flat/);
  assert.match(price.text, /href="mailto:sales@shed\.test">Reach out</);
  assert.doesNotMatch(price.text, /Cloud Business|per publisher|\$15|\$35/);
  assert.doesNotMatch(price.text, /<s>|class="intro"|class="bigger"/, 'no introductory price or "talk to us" line unless the server sets them');
});

test('terminal sign-in can be left and finished later by any command', async () => {
  const server = `http://${base}`;
  let code;
  const r = await login(server, 'later@gmail.com', { wait: false, onLink: (_, c) => (code = c) });
  assert.equal(r, null);
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await assert.rejects(session(), (e) => e instanceof NotSignedIn && /waiting on later@gmail.com/.test(e.message) && e.message.includes(code));
  // Running login again with the same address resumes instead of sending another email.
  const before = mails.length;
  let resumed;
  await login(server, 'later@gmail.com', { wait: false, onLink: (_, c, again) => (resumed = again) });
  assert.equal(resumed, true);
  assert.equal(mails.length, before);
  await approve('later@gmail.com');
  const me = await request('GET', '/api/me');
  assert.equal(me.email, 'later@gmail.com', 'the next request finished the sign-in');
  assert.equal(JSON.parse(fs.readFileSync(process.env.SHED_CONFIG)).pending, undefined);
});

test('MCP: an agent can sign the user in and see their plan', async () => {
  fs.rmSync(process.env.SHED_CONFIG, { force: true });
  const tools = (await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools.map((t) => t.name);
  assert.ok(tools.includes('shed_login') && tools.includes('shed_whoami'));
  const notYet = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'shed_list', arguments: {} } });
  assert.match(notYet.result.content[0].text, /Not signed in to Shed yet[\s\S]*--no-wait/);
  const out = await handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'shed_login', arguments: { email: 'agentuser@gmail.com', server: `http://${base}` } } });
  assert.match(out.result.content[0].text, /Tell the user: open the email "Sign in to Shed"/);
  await approve('agentuser@gmail.com');
  const who = await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'shed_whoami', arguments: {} } });
  assert.match(who.result.content[0].text, /agentuser@gmail.com[\s\S]*Plan: Cloud Free, 0 of 2 apps/);
});

async function appSession(email, slug) {
  await req('POST', base, '/login', { headers: FORM, body: new URLSearchParams({ email }).toString() });
  const link = lastLink(email);
  const res = await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token'), next: '/' }).toString() });
  const web = res.headers['set-cookie'].map((c) => c.split(';')[0]).find((c) => c.startsWith('shed_session='));
  const hand = await req('GET', base, `/auth/app?app=${slug}&next=/`, { headers: { cookie: web } });
  const loc = new URL(hand.headers.location);
  const cb = await req('GET', loc.host, loc.pathname + loc.search);
  return { cookie: cb.headers['set-cookie'].map((c) => c.split(';')[0]).find((c) => c.startsWith('shed_app=')) };
}

test('deploying a build folder keeps shed.json in the project, named after it', async () => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'trip-'));
  fs.writeFileSync(path.join(proj, 'package.json'), '{}');
  fs.mkdirSync(path.join(proj, 'dist'));
  fs.writeFileSync(path.join(proj, 'dist', 'index.html'), 'v1');
  const conn = { server: `http://${base}`, token: await cliToken('builder@gmail.com') };
  const r = await deployDir(path.join(proj, 'dist'), {}, conn);
  assert.equal(r.slug, path.basename(proj).toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  assert.ok(fs.existsSync(path.join(proj, 'shed.json')) && !fs.existsSync(path.join(proj, 'dist', 'shed.json')));
  fs.rmSync(path.join(proj, 'dist'), { recursive: true }); // a rebuild wipes dist/
  fs.mkdirSync(path.join(proj, 'dist'));
  fs.writeFileSync(path.join(proj, 'dist', 'index.html'), 'v2');
  const again = await deployDir(path.join(proj, 'dist'), {}, conn);
  assert.equal(again.slug, r.slug);
  assert.equal(again.version, 2, 'the rebuilt folder updates the same app');
  fs.rmSync(proj, { recursive: true, force: true });
});

test('signed-in link access: anyone who signs in gets the role; strangers without sign-in don\'t', async () => {
  const owner = await cliToken('host@gmail.com');
  await deploy(owner, 'teamwall');
  const r = await req('POST', base, '/api/apps/teamwall/share', { headers: auth(owner), body: { signin_role: 'editor' } });
  assert.equal(r.json().signin_role, 'editor');
  const anon = await req('GET', `teamwall.${base}`, '/');
  assert.equal(anon.status, 302, 'not public: visitors are sent to sign in');
  const { cookie } = await appSession('walkin@gmail.com', 'teamwall');
  const me = (await req('GET', `teamwall.${base}`, '/_shed/me', { headers: { cookie } })).json();
  assert.equal(me.role, 'editor');
  const post = await req('POST', `teamwall.${base}`, '/_shed/db/posts', { headers: { cookie, 'x-shed': '1' }, body: { text: 'hi' } });
  assert.equal(post.status, 201);
  assert.equal(post.json()._meta.created_by, 'walkin@gmail.com');
  const bad = await req('POST', base, '/api/apps/teamwall/share', { headers: auth(owner), body: { signin_role: 'owner' } });
  assert.equal(bad.status, 400);
});

test('"author" rule: editors add, but change and delete only their own records', async () => {
  const owner = await cliToken('rules@gmail.com');
  const dep = await req('POST', base, '/api/apps/votes/deploy', { headers: auth(owner), body: { files: files({ 'index.html': 'x' }), rules: { posts: 'author' } } });
  assert.equal(dep.status, 200, dep.text);
  assert.deepEqual(dep.json().rules, { posts: 'author' });
  await req('POST', base, '/api/apps/votes/share', { headers: auth(owner), body: { members: [{ email: 'ann@gmail.com', role: 'editor' }, { email: 'ben@gmail.com', role: 'editor' }] } });
  const ann = (await appSession('ann@gmail.com', 'votes')).cookie;
  const ben = (await appSession('ben@gmail.com', 'votes')).cookie;
  const own = (await appSession('rules@gmail.com', 'votes')).cookie;
  const H = (c) => ({ cookie: c, 'x-shed': '1' });
  const db = (c, m, p, body) => req(m, `votes.${base}`, '/_shed/db/' + p, { headers: H(c), body });
  const rec = (await db(ann, 'POST', 'posts', { text: 'ann' })).json();
  assert.equal((await db(ben, 'POST', 'posts', { text: 'ben' })).status, 201, 'other editors still add');
  for (const [m, body] of [['PATCH', { text: 'x' }], ['PUT', { text: 'x' }], ['DELETE', undefined]]) {
    const r = await db(ben, m, 'posts/' + rec.id, body);
    assert.equal(r.status, 403, m);
    assert.match(r.json().error, /only the person who added a record can change it/);
  }
  assert.equal((await db(ben, 'POST', 'posts', { id: rec.id, text: 'overwrite' })).status, 409, 'no overwriting by reusing an id');
  assert.equal((await db(ann, 'PATCH', 'posts/' + rec.id, { text: 'edited' })).status, 200, 'the author can');
  assert.equal((await db(own, 'DELETE', 'posts/' + rec.id)).status, 200, 'an owner can');
  assert.equal((await db(ben, 'PUT', 'other/' + rec.id, { a: 1 })).status, 200, 'other collections are unaffected');
  const me = (await req('GET', `votes.${base}`, '/_shed/me', { headers: { cookie: ann } })).json();
  assert.deepEqual(me.app.rules, { posts: 'author' });
  const badRule = await req('POST', base, '/api/apps/votes/deploy', { headers: auth(owner), body: { files: files({ 'index.html': 'x' }), rules: { posts: 'admin' } } });
  assert.equal(badRule.status, 400);
  assert.match(badRule.json().error, /Rules are "author"/);
  const keep = await req('POST', base, '/api/apps/votes/deploy', { headers: auth(owner), body: { files: files({ 'index.html': 'y' }) } });
  assert.deepEqual(keep.json().rules, { posts: 'author' }, 'a deploy without rules keeps the existing ones');
});

test('invite-only server: a stranger may sign in only from a link to an app open to signed-in people', async () => {
  const p2 = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-invite-'));
  const sent = [];
  const s2 = createShed({ port: p2, dataDir: dir, baseUrl: `http://localhost:${p2}`, sendEmail: (m) => sent.push(m), log: () => {}, allowedEmails: allowList('@corp.com') });
  await s2.listen(p2, '127.0.0.1');
  try {
    const post = (p, body, headers = {}) => new Promise((resolve) => {
      const data = typeof body === 'string' ? body : JSON.stringify(body);
      const r = http.request({ host: '127.0.0.1', port: p2, method: 'POST', path: p, headers: { host: `localhost:${p2}`, 'content-length': Buffer.byteLength(data), ...headers } }, (res) => { let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => resolve({ status: res.statusCode, text: t })); });
      r.end(data);
    });
    const login = (email, next) => post('/login', new URLSearchParams({ email, next }).toString(), FORM);
    const { device_code } = JSON.parse((await post('/api/cli/login', { email: 'boss@corp.com' })).text);
    const t = new URL(sent.at(-1).link).searchParams.get('token');
    await post('/login/verify', new URLSearchParams({ token: t }).toString(), FORM);
    const token = JSON.parse((await post('/api/cli/poll', { device_code })).text).token;
    await post('/api/apps/open/deploy', { files: files({ 'index.html': 'x' }) }, auth(token));
    await post('/api/apps/closed/deploy', { files: files({ 'index.html': 'x' }) }, auth(token));
    await post('/api/apps/open/share', { signin_role: 'editor' }, auth(token));
    assert.equal((await login('guest@else.com', '/auth/app?app=closed&next=/')).status, 403);
    assert.equal((await login('guest@else.com', '/')).status, 403);
    assert.equal((await login('guest@else.com', '/auth/app?app=open&next=/')).status, 200);
  } finally { await s2.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
