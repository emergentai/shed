// The favicon, the light/dark theme switch, and feedback (web form, CLI API, admin list, notifications).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { allowList } from '../src/cli.js';

let shed, port, base, dataDir, hook, hookPort;
const mails = [], hooks = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  hookPort = await freePort();
  hook = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { hooks.push(JSON.parse(b)); res.end('ok'); }); });
  await new Promise((r) => hook.listen(hookPort, '127.0.0.1', r));
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-polish-'));
  shed = createShed({
    port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), logLine: () => {},
    adminEmails: allowList('ops@shed.test'), alertEmails: ['ops@shed.test'], alertWebhook: `http://127.0.0.1:${hookPort}/hook`,
  });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); hook.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, host, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString(), json: () => JSON.parse(buf) }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const form = (o) => new URLSearchParams(o).toString();
const lastMail = (email) => [...mails].reverse().find((m) => m.to === email);
async function cliToken(email) {
  const { device_code } = (await req('POST', base, '/api/cli/login', { body: { email } })).json();
  const link = new URL(lastMail(email).link);
  await req('POST', base, '/login/verify', { headers: FORM, body: form({ token: link.searchParams.get('token') }) });
  return (await req('POST', base, '/api/cli/poll', { body: { device_code } })).json().token;
}
async function webCookie(email) {
  await req('POST', base, '/login', { headers: FORM, body: form({ email, next: '/' }) });
  const link = new URL(lastMail(email).link);
  const r = await req('POST', base, '/login/verify', { headers: FORM, body: form({ token: link.searchParams.get('token'), next: '/' }) });
  return r.headers['set-cookie'][0].split(';')[0];
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { for (const end = Date.now() + ms; Date.now() < end && !fn();) await sleep(20); return fn(); };

test('favicon: every page links it, and the platform and app hosts serve it', async () => {
  const home = await req('GET', base, '/login');
  assert.match(home.text, /<link rel="icon" href="\/_shed\/favicon.svg" type="image\/svg\+xml">/);
  assert.match(home.text, /rel="apple-touch-icon"/);
  for (const [p, type] of [['/favicon.ico', 'image/x-icon'], ['/favicon.svg', 'image/svg+xml'], ['/apple-touch-icon.png', 'image/png'], ['/_shed/favicon.svg', 'image/svg+xml']]) {
    const r = await req('GET', base, p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers['content-type'], type, p);
    assert.ok(r.buf.length > 100, p);
  }
  const ico = (await req('GET', base, '/favicon.ico')).buf;
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0]); // an ICO header
  // On an app's host the root path stays the app's own; Shed's icon is under /_shed/.
  assert.equal((await req('GET', `nope.${base}`, '/_shed/favicon.svg')).status, 200);
});

test('theme: pages pin a saved choice before paint, offer a switch, and the kit honours data-theme', async () => {
  const page = (await req('GET', base, '/pricing')).text;
  const head = page.slice(0, page.indexOf('</head>'));
  assert.ok(head.indexOf("localStorage.getItem('shed-theme')") < head.indexOf('kit.css'), 'theme is applied before the stylesheet loads');
  assert.match(page, /data-theme-toggle hidden/);
  const kit = (await req('GET', base, '/_shed/kit.css')).text;
  assert.match(kit, /:root:not\(\[data-theme="light"\]\)/);
  assert.match(kit, /:root\[data-theme="dark"\] \{ --paper: #12110d/);
});

test('feedback: anyone can send it from the web form, and it reaches the admins', async () => {
  const page = await req('GET', base, '/feedback?kind=problem&from=/pricing');
  assert.equal(page.status, 200);
  assert.match(page.text, /value="problem" checked/);
  assert.match(page.text, /name="page" value="\/pricing"/);
  assert.match((await req('GET', base, '/login')).text, /href="\/feedback" data-feedback>Feedback/);

  const bad = await req('POST', base, '/feedback', { headers: FORM, body: form({ kind: 'idea', message: ' ' }) });
  assert.equal(bad.status, 400);
  assert.match(bad.text, /Write a few words/);
  const badMail = await req('POST', base, '/feedback', { headers: FORM, body: form({ kind: 'idea', message: 'Dark mode please', email: 'not-an-email' }) });
  assert.equal(badMail.status, 400);
  assert.match(badMail.text, /Dark mode please/, 'keeps what they typed');

  const ok = await req('POST', base, '/feedback', { headers: FORM, body: form({ kind: 'problem', message: 'Deploy <b>hangs</b>', email: 'Ann@Example.com', page: '/pricing' }) });
  assert.equal(ok.status, 200);
  assert.match(ok.text, /Thank you\./);
  const row = shed.store.recentFeedback()[0];
  assert.equal(row.kind, 'problem');
  assert.equal(row.email, 'ann@example.com');
  assert.equal(row.page, '/pricing');
  assert.equal(row.via, 'web');
  // Delivery happens after the response, so wait for it rather than for a fixed time.
  assert.ok(await until(() => lastMail('ops@shed.test')?.subject?.includes('feedback')));
  const mail = lastMail('ops@shed.test');
  assert.match(mail.subject, /\[Shed feedback\] Problem from ann@example.com/);
  assert.match(mail.text, /Deploy <b>hangs<\/b>/);
  assert.ok(await until(() => hooks.some((h) => h.text.startsWith('💬') && h.text.includes('Deploy'))));

  // A bot that fills the hidden field is thanked, and nothing is kept.
  const n = shed.store.recentFeedback().length;
  await req('POST', base, '/feedback', { headers: FORM, body: form({ kind: 'idea', message: 'buy pills', website: 'http://spam' }) });
  assert.equal(shed.store.recentFeedback().length, n);
});

test('feedback: shed feedback sends it as the signed-in person; admins see it and mark it done', async () => {
  const t = await cliToken('bea@shed.test');
  assert.equal((await req('POST', base, '/api/feedback', { body: { message: 'hi' } })).status, 401);
  assert.equal((await req('POST', base, '/api/feedback', { headers: { authorization: `Bearer ${t}` }, body: { kind: 'nope', message: 'hello there' } })).status, 400);
  const r = await req('POST', base, '/api/feedback', { headers: { authorization: `Bearer ${t}` }, body: { kind: 'idea', message: 'Deploy from GitHub', page: 'cli' } });
  assert.equal(r.status, 201);
  const { id } = r.json();
  const row = shed.store.recentFeedback().find((f) => f.id === id);
  assert.equal(row.email, 'bea@shed.test');
  assert.equal(row.via, 'cli');

  // Only admins can close it.
  assert.equal((await req('POST', base, `/api/admin/feedback/${id}`, { headers: { authorization: `Bearer ${t}` }, body: { done: true } })).status, 404);
  const ops = await cliToken('ops@shed.test');
  assert.equal((await req('POST', base, `/api/admin/feedback/${id}`, { headers: { authorization: `Bearer ${ops}` }, body: { done: true } })).status, 200);
  assert.ok(shed.store.recentFeedback().find((f) => f.id === id).done_at);

  const admin = await req('GET', base, '/admin', { headers: { cookie: await webCookie('ops@shed.test') } });
  assert.equal(admin.status, 200);
  assert.match(admin.text, /id="feedback"/);
  assert.match(admin.text, /Deploy from GitHub/);
  assert.match(admin.text, /Deploy &lt;b&gt;hangs&lt;\/b&gt;/, 'messages are escaped');
});

test('feedback: one address cannot flood it', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await req('POST', base, '/feedback', { headers: FORM, body: form({ kind: 'other', message: 'message ' + i }) });
  assert.equal(last.status, 429);
  assert.match(last.text, /a lot of feedback this hour/);
});

// Keep last: it uses up this server's sign-in allowance for 127.0.0.1.
test('a busy network gets its own sign-in message, not "five links"', async () => {
  const post = (email) => req('POST', base, '/login', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ email, next: '/' }).toString() });
  let last;
  for (let i = 0; i < 25 && (!last || last.status !== 429); i++) last = await post(`person${i}@cafe.test`);
  assert.equal(last.status, 429);
  assert.match(last.text, /A lot of people on this network/);
  assert.doesNotMatch(last.text, /five links/);
});

test('"Reach out" uses the contact the server is given, and a self-hosted Shed has none', async () => {
  const { pricing } = await import('../src/pages.js');
  const plain = createShed({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'shed-contact-')), baseUrl: 'http://localhost:1', log: () => {}, logLine: () => {} });
  assert.equal(plain.cfg.contact, null);
  await plain.close();
  const shed = createShed({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'shed-contact-')), baseUrl: 'http://localhost:1', contact: 'mailto:hello@example.com', log: () => {}, logLine: () => {} });
  try {
    assert.equal(shed.cfg.contact, 'mailto:hello@example.com');
    const page = pricing(shed.cfg, null);
    assert.ok(page.includes('href="mailto:hello@example.com">Reach out</a>'));
    assert.ok(!/href="https:\/\/emergentai\.ca">(Reach out|Talk to)/.test(page), 'a contact link still goes to the website');
  } finally { await shed.close(); }
});

test('Your apps and an app\'s page: tabs, not one long list, and scripts that parse', async () => {
  const pages = await import('../src/pages.js');
  const user = { email: 'ann@acme.com' };
  const cfg = { proto: 'http:', baseHost: 'shed.test', orgDomain: null, planNames: { solo: 'Solo' }, site: true };
  const name = '</script><b>Ann\'s "app"</b>';
  const dash = pages.dashboard(user, cfg, { onboarding: { deployed: true, shared: true, passkeys: 1, plan: { teams: [] } }, apps: [{ slug: 'a', name, owner: user.email }] });
  const app = pages.appPage(user, cfg, 'standup');
  const team = pages.teamPage(user, { ...cfg, contact: 'mailto:hi@shed.test' }, 'acme');
  for (const page of [dash, app, team]) for (const [, js] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(js));
  assert.ok(!dash.includes(name), 'an app name can\'t close the script it is written into');
  assert.match(dash, /id="tabs"/);
  for (const tab of ['overview', 'entries', 'sharing', 'files', 'versions', 'settings']) assert.ok(app.includes(`['${tab}', `), tab);
  for (const tab of ['apps', 'people']) assert.ok(team.includes(`data-panel="${tab}"`), tab);
});
