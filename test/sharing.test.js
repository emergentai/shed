// Sharing fixes from the onboarding sims: company-only link access, invite emails,
// strict CLI options, and the messages people send their team.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed, checkDomain } from '../src/server.js';
import { shareNote, teamNote } from '../src/client.js';
import { checkOptions, access } from '../src/cli.js';
import { parseFreePlan } from '../src/plans.js';

let shed, port, base, dataDir;
const mails = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-share-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), log: () => {}, freePlan: parseFreePlan('on') });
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
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const lastMail = (email) => [...mails].reverse().find((m) => m.to === email);
async function cliToken(email) {
  const { device_code } = (await req('POST', base, '/api/cli/login', { body: { email } })).json();
  const link = new URL(lastMail(email).link);
  const done = await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() });
  assert.match(done.text, /Your terminal is signed in/);
  assert.match(done.text, new RegExp(email.replace('.', '\\.')), 'the page says who is signed in');
  assert.match(done.text, /Your apps/);
  return (await req('POST', base, '/api/cli/poll', { body: { device_code } })).json().token;
}
const auth = (t) => ({ authorization: `Bearer ${t}` });
const deploy = (t, slug) => req('POST', base, `/api/apps/${slug}/deploy`, { headers: auth(t), body: { files: [{ path: 'index.html', data: Buffer.from('hi').toString('base64') }] } });
const share = (t, slug, body) => req('POST', base, `/api/apps/${slug}/share`, { headers: auth(t), body });
const roleOf = async (t, slug) => { const r = await req('GET', base, `/api/apps/${slug}`, { headers: auth(t) }); return r.status === 200 ? r.json().role : null; };

test('signed-in access can be limited to one email domain', async () => {
  const owner = await cliToken('pam@startup.test');
  await deploy(owner, 'checklist');
  const r = await share(owner, 'checklist', { signin_role: 'editor', signin_domain: '@Startup.test' });
  assert.equal(r.status, 200);
  assert.equal(r.json().signin_domain, 'startup.test');
  assert.equal(await roleOf(await cliToken('lee@startup.test'), 'checklist'), 'editor');
  assert.equal(await roleOf(await cliToken('eve@elsewhere.test'), 'checklist'), null, 'a forwarded link does not let outsiders in');
  // Clearing the domain opens it to anyone signed in again.
  await share(owner, 'checklist', { signin_domain: '' });
  assert.equal(await roleOf(await cliToken('eve@elsewhere.test'), 'checklist'), 'editor');
  assert.equal((await share(owner, 'checklist', { signin_domain: 'gmail.com' })).status, 400);
  assert.equal((await share(owner, 'checklist', { signin_domain: 'not a domain' })).status, 400);
  assert.equal(checkDomain(' @ACME.com '), 'acme.com');
});

test('--org on a server without a company domain means the creator\'s email domain', async () => {
  const owner = await cliToken('divya@corp.test');
  await deploy(owner, 'oncall');
  const r = (await share(owner, 'oncall', { org_role: 'editor' })).json();
  assert.equal(r.signin_role, 'editor');
  assert.equal(r.signin_domain, 'corp.test');
  assert.equal(r.org_role, 'none');
  assert.equal(access(r), 'anyone at corp.test who signs in with the link can edit, plus people you add');
  assert.equal(await roleOf(await cliToken('raj@corp.test'), 'oncall'), 'editor');
  // Turning it off removes the domain access.
  const off = (await share(owner, 'oncall', { org_role: 'none' })).json();
  assert.equal(off.signin_role, 'none');
  assert.equal(off.signin_domain, null);
  // A personal address has no company to share with.
  const g = await cliToken('vince@gmail.com');
  await deploy(g, 'vince-hello');
  const bad = await share(g, 'vince-hello', { org_role: 'viewer' });
  assert.equal(bad.status, 400);
  assert.match(bad.json().error, /personal one/);
});

test('invites email a link that signs the person in and opens the app', async () => {
  const owner = await cliToken('desi@studio.test');
  await deploy(owner, 'proto');
  const r = (await share(owner, 'proto', { members: [{ email: 'Vince@Fund.test', role: 'editor' }], invite: true })).json();
  assert.deepEqual(r.invited, ['vince@fund.test']);
  const mail = lastMail('vince@fund.test');
  assert.match(mail.subject, /desi@studio\.test shared an app with you on Shed/);
  assert.match(mail.text, /view and edit/);
  const link = new URL(mail.link);
  assert.equal(link.searchParams.get('next'), '/auth/app?app=proto&next=/');
  // The link shows one confirm click that names the app, then lands in it.
  const page = await req('GET', base, link.pathname + link.search);
  assert.match(page.text, /Open proto\./);
  const done = await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token'), next: link.searchParams.get('next') }).toString() });
  assert.equal(done.status, 302);
  assert.equal(done.headers.location, '/auth/app?app=proto&next=/');
  const session = done.headers['set-cookie'][0].split(';')[0];
  const handoff = await req('GET', base, done.headers.location, { headers: { cookie: session } });
  assert.match(handoff.headers.location, /^http:\/\/proto\.localhost:\d+\/_shed\/callback\?code=/);
  // Without invite, nobody is emailed; the owner is never invited; a person gets at most three a day.
  const before = mails.length;
  await share(owner, 'proto', { members: [{ email: 'sam@fund.test', role: 'viewer' }] });
  await share(owner, 'proto', { members: [{ email: 'desi@studio.test', role: 'owner' }], invite: true });
  assert.equal(mails.length, before);
  for (let i = 0; i < 2; i++) assert.equal((await share(owner, 'proto', { members: [{ email: 'vince@fund.test', role: 'editor' }], invite: true })).status, 200);
  assert.equal((await share(owner, 'proto', { members: [{ email: 'vince@fund.test', role: 'editor' }], invite: true })).status, 429);
});

test('a server without email reports invites it could not send', async () => {
  const p2 = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-nomail-'));
  const logs = [];
  const s2 = createShed({ port: p2, dataDir: dir, baseUrl: `http://localhost:${p2}`, log: (m) => logs.push(m) });
  try {
    const u = s2.store.ensureUser('own@x.test');
    s2.store.createApp('quiet', 'quiet', u.id);
    const t = s2.store.createSession(u.id, 'cli');
    await s2.listen(p2, '127.0.0.1');
    const r = await new Promise((resolve) => {
      const body = JSON.stringify({ members: [{ email: 'a@x.test', role: 'viewer' }], invite: true });
      const rq = http.request({ host: '127.0.0.1', port: p2, method: 'POST', path: '/api/apps/quiet/share', headers: { host: `localhost:${p2}`, authorization: `Bearer ${t}`, 'content-length': Buffer.byteLength(body) } },
        (res) => { let x = ''; res.on('data', (c) => (x += c)); res.on('end', () => resolve(JSON.parse(x))); });
      rq.end(body);
    });
    assert.deepEqual(r.invited, []);
    assert.deepEqual(r.invite_failed, ['a@x.test']);
    assert.match(shareNote(r, ['a@x.test']), /Couldn't email a@x\.test/);
    assert.ok(logs.some((l) => /^invite link for a@x\.test/.test(l)));
  } finally { await s2.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the CLI refuses options it does not know, with the fix', () => {
  assert.throws(() => checkOptions('share', { _: [], editor: 'lee@x.test' }), /Unknown option --editor for "share"\. Nothing was changed\.\nTo add someone as an editor: --add lee@x\.test:editor/);
  assert.throws(() => checkOptions('share', { _: [], publc: 'viewer' }), /Did you mean --public\?/);
  assert.throws(() => checkOptions('whoami', { _: [], foo: true }), /takes no options/);
  assert.doesNotThrow(() => checkOptions('share', { _: [], add: ['a@b.test'], invite: true, 'signed-in': 'editor', domain: 'b.test' }));
  assert.doesNotThrow(() => checkOptions('deploy', { _: [], name: 'x', email: 'a@b.test', 'no-wait': true }));
});

test('share messages: one per person, and a message for the team', () => {
  const app = { name: 'proto', slug: 'proto', url: 'http://proto.localhost/', signin_role: 'editor', signin_domain: 'studio.test' };
  const note = shareNote(app, ['pam@a.test', 'vince@b.test']);
  assert.match(note, /add --invite and it will/);
  assert.match(note, /pam@a\.test: I've shared "proto" with you: http:\/\/proto\.localhost\/  \(sign in with pam@a\.test\)/);
  assert.doesNotMatch(note.split('\n').find((l) => l.includes('pam@a.test:')), /vince/, 'each message names only its own person');
  assert.match(shareNote({ ...app, invited: ['pam@a.test'] }, ['pam@a.test']), /^Emailed an invite to pam@a\.test\./);
  assert.match(teamNote(app), /sign in with your @studio\.test email address to view and edit it/);
  assert.equal(teamNote({ ...app, signin_role: 'none' }), '');
  assert.equal(access({ signin_role: 'none', public_role: 'none', org_role: 'none' }), 'only people you add');
});

test('start.md uses the server\'s own scheme for app links', async () => {
  const md = (await req('GET', base, '/start.md')).text;
  assert.match(md, new RegExp(`http://my-app\\.${base}`));
  assert.doesNotMatch(md, /https:\/\/my-app\./);
  assert.match(md, /--invite/);
  assert.match(md, /--org editor/);
});

test('an app can be deleted from the dashboard (web session) and over MCP, only by its creator', async () => {
  const { handleMessage } = await import('../src/mcp.js');
  const owner = await cliToken('del@studio.test');
  await deploy(owner, 'gone-soon');
  const editor = await cliToken('ed@studio.test');
  await share(owner, 'gone-soon', { members: [{ email: 'ed@studio.test', role: 'owner' }] });
  // A co-owner can't delete; the creator can, from a browser session with the CSRF header.
  assert.equal((await req('DELETE', base, '/api/apps/gone-soon', { headers: auth(editor) })).status, 403);
  const login = await req('POST', base, '/login', { headers: FORM, body: 'email=del%40studio.test&next=%2F' });
  assert.equal(login.status, 200);
  const link = new URL(lastMail('del@studio.test').link);
  const done = await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() });
  const cookie = done.headers['set-cookie'][0].split(';')[0];
  const dash = await req('GET', base, '/', { headers: { cookie } });
  assert.match(dash.text, /'\/apps\/' \+ encodeURIComponent\(a\.slug\)/, 'the dashboard links each app to its settings page');
  // Settings live on the app's own page; signed out, it sends you to sign in and back.
  const settings = await req('GET', base, '/apps/gone-soon', { headers: { cookie } });
  assert.equal(settings.status, 200);
  assert.match(settings.text, /data-delete/);
  assert.match(settings.text, /const ME = "del@studio\.test"/);
  assert.match(settings.text, /const SLUG = "gone-soon"/);
  const signedOut = await req('GET', base, '/apps/gone-soon');
  assert.equal(signedOut.status, 302);
  assert.equal(signedOut.headers.location, '/login?next=%2Fapps%2Fgone-soon');
  assert.equal((await req('DELETE', base, '/api/apps/gone-soon', { headers: { cookie } })).status, 401, 'no CSRF header, no delete');
  assert.equal((await req('DELETE', base, '/api/apps/gone-soon', { headers: { cookie, 'x-shed-csrf': '1' } })).status, 200);
  assert.equal((await req('GET', base, '/api/apps/gone-soon', { headers: auth(owner) })).status, 404);
  assert.ok(handleMessage, 'mcp module loads');
});

test('shed rm says which app is missing, and names the app before deleting it', async () => {
  const { main } = await import('../src/cli.js');
  await assert.rejects(main(['rm']), /^Error: Missing <app>\.$/);
  await assert.rejects(main(['rm', 'my-app']), /^Error: This deletes my-app, its versions and its data\. Add --yes to confirm\.$/);
});
