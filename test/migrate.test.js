// What an app from ChatGPT Sites or a Claude artifact needs on Shed: uploads, visitors, new-entry emails,
// embedding, AI with the owner's key, shadcn/ui, a full export, and the /migrate page that moves one over.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createShed } from '../src/server.js';
import { reactPage, withSdk } from '../src/wrap.js';
import { chatgptPrompt, claudePrompt, chatgptUrl, claudeUrl } from '../src/migrate.js';
import { TOOLS } from '../src/remote.js';

let shed, port, base, dataDir;
const emails = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-migrate-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, log: () => {}, requestLog: false, uploads: true, maxFileBytes: 64 * 1024, notifyDelayMs: 30,
    sendEmail: async (m) => { emails.push(m); } });
  await shed.listen(port, '127.0.0.1');
  const dep = await api('POST', '/api/apps/forms/deploy', 'owner@acme.com', { files: files({ 'index.html': '<h1>Forms</h1>' }) });
  assert.equal(dep.status, 200, dep.text);
  assert.equal((await api('POST', '/api/apps/forms/share', 'owner@acme.com', { members: [{ email: 'ed@acme.com', role: 'editor' }, { email: 'vi@acme.com', role: 'viewer' }, { email: 'ed2@acme.com', role: 'editor' }] })).status, 200);
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, host, p, { headers = {}, body, raw } = {}) {
  return new Promise((resolve, reject) => {
    const data = raw !== undefined ? raw : body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks), text = buf.toString(); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, json, buf }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));
const cli = (email) => ({ authorization: `Bearer ${shed.store.createSession(shed.store.ensureUser(email).id, 'cli')}` });
const api = (method, p, email, body) => req(method, base, p, { headers: cli(email), body });
const appHost = (slug) => `${slug}.${base}`;
const cookie = (email, slug = 'forms') => ({ cookie: `shed_app=${shed.store.createSession(shed.store.ensureUser(email).id, 'app', slug)}` });
const inApp = (method, p, email, opts = {}) => req(method, appHost(opts.slug || 'forms'), p, { ...opts, headers: { 'x-shed': '1', ...(email ? cookie(email, opts.slug) : {}), ...(opts.headers || {}) } });
const upload = (email, name, type, bytes, q = '') => inApp('POST', '/_shed/files' + q, email, { raw: Buffer.from(bytes), headers: { 'content-type': type, 'x-shed-filename': encodeURIComponent(name) } });
let rpcId = 0;
async function tool(email, name, args) {
  const token = shed.store.createSession(shed.store.ensureUser(email).id, 'mcp');
  const r = await req('POST', base, '/mcp', { headers: { authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } } });
  assert.equal(r.status, 200, r.text);
  return { text: r.json.result.content[0].text, isError: !!r.json.result.isError };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('uploads: editors add files, anyone with access opens one by its link, and only safe types show inline', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000', 'hex');
  const up = await upload('ed@acme.com', 'receipt (March).png', 'image/png', png);
  assert.equal(up.status, 201, up.text);
  assert.equal(up.json.name, 'receipt (March).png');
  assert.equal(up.json.size, png.length);
  assert.match(up.json.url, new RegExp(`^http://forms\\.${base.replace('.', '\\.')}/_shed/files/[a-f0-9-]{36}$`));
  const path_ = new URL(up.json.url).pathname;
  const got = await req('GET', appHost('forms'), path_, { headers: cookie('vi@acme.com') });
  assert.equal(got.status, 200);
  assert.equal(got.headers['content-type'], 'image/png');
  assert.match(got.headers['content-disposition'], /^inline/);
  assert.match(got.headers['content-security-policy'], /sandbox/);
  assert.deepEqual(got.buf, png);
  // HTML could run code on the app's address: it only ever downloads.
  const page = await upload('ed@acme.com', 'x.html', 'text/html', '<script>alert(1)</script>');
  const html = await req('GET', appHost('forms'), new URL(page.json.url).pathname, { headers: cookie('ed@acme.com') });
  assert.equal(html.headers['content-type'], 'application/octet-stream');
  assert.match(html.headers['content-disposition'], /^attachment/);
  // Viewers can't upload; strangers can't open a private app's files.
  assert.equal((await upload('vi@acme.com', 'a.txt', 'text/plain', 'hi')).status, 403);
  assert.equal((await req('GET', appHost('forms'), path_, {})).status, 401);
  // Too big for this server.
  const big = await upload('ed@acme.com', 'big.bin', 'application/octet-stream', Buffer.alloc(70 * 1024));
  assert.equal(big.status, 413);
  assert.match(big.json.error, /up to/);
  // Listing: an editor sees their own, the owner sees everyone's with who uploaded it.
  await upload('ed2@acme.com', 'other.txt', 'text/plain', 'other');
  const mine = (await inApp('GET', '/_shed/files', 'ed@acme.com')).json.files;
  assert.ok(mine.length >= 2 && mine.every((f) => f.created_by === undefined));
  const all = (await inApp('GET', '/_shed/files', 'owner@acme.com')).json.files;
  assert.ok(all.some((f) => f.created_by === 'ed2@acme.com'));
  // Only the uploader or an owner removes one.
  const theirs = all.find((f) => f.created_by === 'ed2@acme.com');
  assert.equal((await inApp('DELETE', '/_shed/files/' + theirs.id, 'ed@acme.com')).status, 403);
  assert.equal((await inApp('DELETE', '/_shed/files/' + theirs.id, 'ed2@acme.com')).status, 200);
  assert.equal((await req('GET', appHost('forms'), '/_shed/files/' + theirs.id, { headers: cookie('owner@acme.com') })).status, 404);
  // Anonymous uploads keep no email.
  const anon = await upload('ed@acme.com', 'a.txt', 'text/plain', 'secret', '?anonymous=1');
  assert.equal(shed.store.file('forms', anon.json.id).created_by, null);
});

test('visitors: owners see counts and the signed-in people who opened it; owners and bots are not counted', async () => {
  const doc = { 'sec-fetch-dest': 'document', 'user-agent': 'Mozilla/5.0' };
  await req('GET', appHost('forms'), '/', { headers: { ...cookie('ed@acme.com'), ...doc } });
  await req('GET', appHost('forms'), '/', { headers: { ...cookie('ed@acme.com'), ...doc } });
  await req('GET', appHost('forms'), '/', { headers: { ...cookie('vi@acme.com'), ...doc } });
  await req('GET', appHost('forms'), '/', { headers: { ...cookie('owner@acme.com'), ...doc } });
  await req('GET', appHost('forms'), '/', { headers: { ...cookie('vi@acme.com'), 'user-agent': 'Slackbot-LinkExpanding 1.0' } });
  const a = (await api('GET', '/api/apps/forms', 'owner@acme.com')).json;
  assert.equal(a.visits.visitors, 2);
  assert.equal(a.visits.views, 3);
  assert.equal(a.visits.daily.length, 30);
  assert.equal(a.visits.daily.at(-1).visitors, 2);
  assert.deepEqual(a.visits.people.map((p) => p.email).sort(), ['ed@acme.com', 'vi@acme.com']);
  // Only owners get them.
  const ed = (await api('GET', '/api/apps/forms', 'ed@acme.com')).json;
  assert.equal(ed.visits, undefined);
  assert.equal(ed.settings, undefined);
  // In the chat, too.
  const info = await tool('owner@acme.com', 'get_app', { app: 'forms' });
  assert.match(info.text, /Visitors, last 30 days \(not counting owners\): 2 \(3 views\)/);
  assert.match(info.text, /ed@acme\.com \(today\)/);
});

test('"Email me new entries" is each owner\'s own: every subscribed owner gets one email per batch', async () => {
  emails.length = 0;
  // A second and third owner join; each switches it on for themselves only.
  assert.equal((await api('POST', '/api/apps/forms/share', 'owner@acme.com', { members: [{ email: 'ed@acme.com', role: 'editor' }, { email: 'vi@acme.com', role: 'viewer' }, { email: 'ed2@acme.com', role: 'editor' }, { email: 'co@acme.com', role: 'owner' }, { email: 'co2@acme.com', role: 'owner' }] })).status, 200);
  assert.equal((await api('POST', '/api/apps/forms/settings', 'owner@acme.com', { notify: true })).status, 200);
  let mine = (await api('GET', '/api/apps/forms', 'co@acme.com')).json.settings;
  assert.equal(mine.notify, false, 'a co-owner does not inherit the creator\'s switch');
  assert.equal(mine.notify_email, 'co@acme.com');
  assert.deepEqual(mine.notify_owners, [{ email: 'co2@acme.com', on: false }, { email: 'co@acme.com', on: false }, { email: 'owner@acme.com', on: true }], 'every owner sees the same list');
  assert.deepEqual((await api('GET', '/api/apps/forms', 'owner@acme.com')).json.settings.notify_owners, mine.notify_owners);
  // Any owner can tick another owner's row; a non-owner or a non-owner's row is refused.
  assert.equal((await api('POST', '/api/apps/forms/settings', 'owner@acme.com', { notify: true, notify_for: 'co@acme.com' })).status, 200);
  assert.equal((await api('POST', '/api/apps/forms/settings', 'co@acme.com', { notify: true, notify_for: 'co2@acme.com' })).status, 200);
  assert.equal((await api('POST', '/api/apps/forms/settings', 'owner@acme.com', { notify: true, notify_for: 'ed@acme.com' })).status, 400);
  assert.equal((await api('POST', '/api/apps/forms/settings', 'ed@acme.com', { notify: true, notify_for: 'ed@acme.com' })).status, 403);
  assert.equal((await api('GET', '/api/apps/forms', 'owner@acme.com')).json.settings.notify, true);
  await inApp('POST', '/_shed/db/requests', 'ed@acme.com', { body: { location: '', guests: '', need: 'A desk', at: 1798603319272, phone: '555', email: 'sam@x.com', name: 'Sam' } });
  await inApp('POST', '/_shed/db/requests', 'ed2@acme.com', { body: { name: 'Lee', need: 'A chair' } });
  await inApp('POST', '/_shed/db/requests', 'owner@acme.com', { body: { name: 'Me', need: 'Testing' } });
  await sleep(150);
  assert.deepEqual(emails.map((e) => e.to).sort(), ['co2@acme.com', 'co@acme.com', 'owner@acme.com']);
  assert.equal(emails[0].subject, '3 new entries in forms');
  assert.match(emails[0].text, /from ed@acme\.com[\s\S]*name: Sam[\s\S]*need: A desk/);
  assert.match(emails[0].text, /name: Sam\n\s+email: sam@x\.com\n\s+phone: 555\n\s+need: A desk/, 'name, email and phone lead');
  assert.doesNotMatch(emails[0].text, /location:|guests:|\bat:|1798603319272/, 'blank fields and the submit time are left out');
  assert.match(emails[0].text, /Testing/,'an owner\'s own entry is emailed too');
  // The connector changes the caller's row, or another owner's with for_owner.
  const r = await tool('co@acme.com', 'change_app_settings', { app: 'forms', email_me_new_entries: false });
  assert.match(r.text, /co@acme\.com off/);
  assert.match(r.text, /owner@acme\.com on/);
  await tool('co@acme.com', 'change_app_settings', { app: 'forms', email_me_new_entries: true, for_owner: 'co@acme.com' });
  await tool('co@acme.com', 'change_app_settings', { app: 'forms', email_me_new_entries: false, for_owner: 'co@acme.com' });
  emails.length = 0;
  // Removing an owner stops their emails; entries from chats don't email.
  await api('POST', '/api/apps/forms/share', 'owner@acme.com', { members: [{ email: 'ed@acme.com', role: 'editor' }, { email: 'vi@acme.com', role: 'viewer' }, { email: 'ed2@acme.com', role: 'editor' }, { email: 'co@acme.com', role: 'owner' }, { email: 'co2@acme.com', role: 'none' }] });
  await tool('owner@acme.com', 'add_entries', { app: 'forms', collection: 'requests', records: [{ name: 'From chat' }] });
  await inApp('POST', '/_shed/db/requests', 'ed@acme.com', { body: { name: 'Next' } });
  await sleep(150);
  assert.deepEqual(emails.map((e) => e.to), ['owner@acme.com']);
  // Off for everyone: nothing.
  emails.length = 0;
  await api('POST', '/api/apps/forms/settings', 'owner@acme.com', { notify: false });
  await inApp('POST', '/_shed/db/requests', 'ed@acme.com', { body: { name: 'Later' } });
  await sleep(150);
  assert.equal(emails.length, 0);
});

test('embedding: only the sites the owner names may frame the app', async () => {
  const doc = { 'user-agent': 'Mozilla/5.0' };
  let page = await req('GET', appHost('forms'), '/', { headers: { ...cookie('owner@acme.com'), ...doc } });
  assert.equal(page.headers['content-security-policy'], "frame-ancestors 'self'");
  const bad = await api('POST', '/api/apps/forms/settings', 'owner@acme.com', { embed: ['javascript:alert(1)'] });
  assert.equal(bad.status, 400);
  const ok = await tool('owner@acme.com', 'change_app_settings', { app: 'forms', embed_on: ['https://www.acme.com/contact', 'acme.com'] });
  assert.ok(!ok.isError, ok.text);
  assert.match(ok.text, /inside www\.acme\.com, acme\.com/);
  assert.match(ok.text, /<iframe src="http:\/\/forms\./);
  page = await req('GET', appHost('forms'), '/', { headers: { ...cookie('owner@acme.com'), ...doc } });
  assert.equal(page.headers['content-security-policy'], "frame-ancestors 'self' https://www.acme.com https://acme.com");
  // Editors can't change settings.
  assert.equal((await api('POST', '/api/apps/forms/settings', 'ed@acme.com', { embed: [] })).status, 403);
});

test('no AI inside the page: Shed hosts, it does not call models', async () => {
  assert.equal((await inApp('POST', '/_shed/ai', 'ed@acme.com', { body: { prompt: 'hi' } })).status, 404);
  assert.equal((await req('GET', appHost('forms'), '/_shed/claude.js', { headers: cookie('ed@acme.com') })).status, 404);
  assert.ok(!TOOLS.find((x) => x.name === 'change_app_settings').inputSchema.properties.ai);
  assert.equal((await inApp('GET', '/_shed/me', 'ed@acme.com')).json.app.ai, undefined);
});

test('Claude artifacts run unchanged: shadcn/ui and window.storage data', async () => {
  assert.doesNotMatch(withSdk('<html><head></head><body><script>window.claude.complete("hi")</script></body></html>'), /claude\.js/);
  // shadcn/ui: the import map points "@/" at Shed's copy, and every path re-exports it.
  const page = reactPage("import { Button } from '@/components/ui/button';\nexport default () => <Button>Go</Button>;", 'Go');
  assert.match(page, /"@\/":"\/_shed\/ui\/"/);
  const re = await req('GET', appHost('forms'), '/_shed/ui/components/ui/button');
  assert.equal(re.text.trim(), "export * from '/_shed/ui.js';");
  const ui = await req('GET', appHost('forms'), '/_shed/ui.js');
  for (const name of ['Button', 'Card', 'CardContent', 'Input', 'Select', 'SelectItem', 'Tabs', 'Dialog', 'Table', 'Badge', 'Checkbox', 'Switch', 'Slider', 'Accordion', 'Alert', 'Progress', 'Avatar', 'Tooltip', 'DropdownMenu', 'useToast', 'cn']) {
    assert.match(ui.text, new RegExp(`export (const|function) ${name}\\b`), name);
  }
  // window.storage data comes over by key, with the id the page looks it up by.
  const add = await tool('owner@acme.com', 'add_entries', { app: 'forms', collection: 'storage', records: [{ key: 'votes', value: { tacos: 3 } }] });
  assert.ok(!add.isError, add.text);
  const id = 'k' + createHash('sha256').update('votes').digest('hex').slice(0, 40);
  assert.deepEqual(shed.store.getRecord('forms', 'storage', id).value, '{"tacos":3}');
});

test('download everything: owners get every entry and upload in one file', async () => {
  const r = await req('GET', base, '/api/apps/forms/export', { headers: cli('owner@acme.com') });
  assert.equal(r.status, 200);
  assert.match(r.headers['content-disposition'], /attachment; filename="forms-\d{4}-\d{2}-\d{2}\.json"/);
  assert.equal(r.json.app.slug, 'forms');
  assert.ok(r.json.collections.requests.some((x) => x.name === 'Sam'));
  assert.ok(r.json.files.some((f) => f.name === 'receipt (March).png'));
  assert.equal((await req('GET', base, '/api/apps/forms/export', { headers: cli('ed@acme.com') })).status, 403);
});

test('deleting an app deletes its uploads', async () => {
  await api('POST', '/api/apps/gone/deploy', 'owner@acme.com', { files: files({ 'index.html': '<h1>x</h1>' }) });
  const up = await upload('owner@acme.com', 'f.txt', 'text/plain', 'bye', '').then(() => inApp('POST', '/_shed/files', 'owner@acme.com', { slug: 'gone', raw: Buffer.from('bye'), headers: { 'content-type': 'text/plain', 'x-shed-filename': 'f.txt' } }));
  assert.equal(up.status, 201);
  assert.ok(fs.existsSync(path.join(dataDir, 'apps', 'gone', 'files', up.json.id)));
  assert.equal((await api('DELETE', '/api/apps/gone', 'owner@acme.com')).status, 200);
  assert.ok(!fs.existsSync(path.join(dataDir, 'apps', 'gone')));
  assert.equal(shed.store.file('gone', up.json.id), null);
});

test('/migrate opens ChatGPT or Claude with the move written out, for this server', async () => {
  const r = await req('GET', base, '/migrate');
  assert.equal(r.status, 200);
  assert.match(r.text, /Move your app to Shed/);
  const cfg = { proto: 'http:', baseHost: base, uploads: true };
  for (const p of [chatgptPrompt(cfg), claudePrompt(cfg)]) {
    assert.match(p, new RegExp(`http://${base}/connect`));
    assert.match(p, /publish_app/);
    assert.match(p, /share_app/);
    assert.match(p, /add_entries/);
    assert.ok(p.length < 2000, `prompt is ${p.length} characters`);
  }
  assert.match(chatgptPrompt(cfg), /@Shed/);
  assert.match(claudePrompt(cfg), /window\.claude\.complete, tell me that part can't run on Shed/);
  assert.ok(chatgptUrl(cfg).startsWith('https://chatgpt.com/?q='));
  assert.ok(claudeUrl(cfg).startsWith('https://claude.ai/new?q='));
  assert.equal(decodeURIComponent(new URL(claudeUrl(cfg)).searchParams.get('q')), claudePrompt(cfg));
  const href = (u) => u.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  assert.ok(r.text.includes(`href="${href(chatgptUrl(cfg))}"`));
  assert.ok(r.text.includes(`href="${href(claudeUrl(cfg))}"`));
  // A self-hosted Shed (no free plan) says nothing about plans or prices.
  assert.doesNotMatch(r.text, /no card/);
  // Linked from Connect and the dashboard.
  assert.match((await req('GET', base, '/connect')).text, /href="\/migrate"/);
});

test('a server can turn uploads off', async () => {
  const p2 = await freePort(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-noup-'));
  const s2 = createShed({ port: p2, dataDir: dir, baseUrl: `http://localhost:${p2}`, log: () => {}, requestLog: false, sendEmail: async () => {}, uploads: false });
  await s2.listen(p2, '127.0.0.1');
  try {
    const u = s2.store.ensureUser('o@acme.com'), h = { authorization: 'Bearer ' + s2.store.createSession(u.id, 'cli'), 'content-type': 'application/json' };
    await fetch(`http://localhost:${p2}/api/apps/x/deploy`, { method: 'POST', headers: h, body: JSON.stringify({ files: files({ 'index.html': '<p>x</p>' }) }) });
    const up = await new Promise((resolve) => { const r = http.request({ host: '127.0.0.1', port: p2, method: 'POST', path: '/_shed/files', headers: { host: `x.localhost:${p2}`, 'x-shed': '1', cookie: 'shed_app=' + s2.store.createSession(u.id, 'app', 'x'), 'content-type': 'text/plain' } }, (res) => { res.resume(); resolve(res.statusCode); }); r.end('hi'); });
    assert.equal(up, 404);
    const a = await (await fetch(`http://localhost:${p2}/api/apps/x`, { headers: h })).json();
    assert.equal(a.files, undefined);
    const page = await (await fetch(`http://localhost:${p2}/migrate`)).text();
    assert.doesNotMatch(page, /shed\.files/);
    assert.match(decodeURIComponent(page.match(/chatgpt\.com\/\?q=([^"]+)/)[1]), /uploaded files can(?:'|&#39;)t come yet/);
  } finally { await s2.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
