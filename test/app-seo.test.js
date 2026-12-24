import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createShed } from '../src/server.js';
import { allowList } from '../src/cli.js';
import { parseFreePlan } from '../src/plans.js';
import { emptyAudience } from '../src/flags.js';

// Google Tag Manager (behind the gtm flag) and llms.txt, per app: owners only, over the page, the API and the AI connector.
let shed, port, base, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
before(async () => {
  port = await freePort(); base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-appseo-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: () => {}, log: () => {}, requestLog: false, adminEmails: allowList('ops@shed.test'), freePlan: parseFreePlan('apps=9') });
  await shed.listen(port, '127.0.0.1');
  await seed();
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const raw = (method, host, p, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const data = body === undefined ? undefined : JSON.stringify(body);
  const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
    const parts = []; res.on('data', (c) => parts.push(c));
    res.on('end', () => { const buf = Buffer.concat(parts); const text = buf.toString(); let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, headers: res.headers, buf, text, json: j }); });
  });
  r.on('error', reject); if (data) r.write(data); r.end();
});
const api = (token, method, p, body) => raw(method, base, p, { headers: { authorization: `Bearer ${token}`, 'x-shed-csrf': '1' }, body });
const tokenOf = (email) => shed.store.createSession(shed.store.ensureUser(email).id, 'cli');
const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));
const host = (slug) => `${slug}.${base}`;
const page = (slug, p = '/', headers = {}) => raw('GET', host(slug), p, { headers });
const flag = (name, a = {}) => shed.flags.set(name, { ...emptyAudience(), ...a }, 'test');
// A page big enough to be stored compressed.
const HTML = `<!doctype html><html><head><title>Shop</title></head><body><h1>Shop</h1>${'<p>some lorem ipsum text to make the page long enough to compress</p>'.repeat(40)}</body></html>`;

let ann, bea, cy, mcp;
async function seed() {
  ann = tokenOf('ann@acme.test'); bea = tokenOf('bea@acme.test'); cy = tokenOf('cy@acme.test');
  const d = await api(ann, 'POST', '/api/apps/shop/deploy', { files: files({ 'index.html': HTML, 'app.js': 'console.log(1)', 'data.json': '{"a":1}', 'part.html': '<p>partial</p>' }) });
  assert.equal(d.status, 200, d.text);
  assert.equal((await api(ann, 'POST', '/api/apps/shop/share', { public_role: 'viewer', members: [{ email: 'bea@acme.test', role: 'editor' }], invite: false })).status, 200);
  assert.equal((await api(ann, 'POST', '/api/apps/shop/share', { members: [{ email: 'cy@acme.test', role: 'viewer' }], invite: false })).status, 200);
  mcp = shed.store.createSession(shed.store.ensureUser('ann@acme.test').id, 'mcp');
}

let rpcId = 0;
async function tool(token, name, args) {
  const r = await raw('POST', base, '/mcp', { headers: { authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } } });
  assert.equal(r.status, 200, r.text);
  return { text: r.json.result.content[0].text, isError: !!r.json.result.isError };
}
const decoded = (r) => { const e = r.headers['content-encoding']; return (e === 'br' ? zlib.brotliDecompressSync(r.buf) : e === 'gzip' ? zlib.gunzipSync(r.buf) : r.buf).toString(); };

// ------------------------------------------------------------------ Google Tag Manager
test('the gtm flag is off for everyone to begin with: the settings API refuses an ID and shows no box', async () => {
  flag('gtm');
  const r = await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' });
  assert.equal(r.status, 403);
  assert.match(r.json.error, /isn't available for this app yet/);
  const s = (await api(ann, 'GET', '/api/apps/shop')).json.settings;
  assert.equal(s.gtm_available, false);
  assert.equal('gtm_id' in s, false);
  assert.doesNotMatch((await page('shop')).text, /googletagmanager/);
});

test('with the flag on for the owner: an ID is checked, saved, and added to the app\'s pages', async () => {
  flag('gtm', { emails: ['ann@acme.test'] });
  const bad = await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'UA-12345' });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /isn't a Google Tag Manager ID/);
  assert.equal((await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-AB1; alert(1)' })).status, 400);
  const ok = await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: ' gtm-abc1234 ' });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.gtm_id, 'GTM-ABC1234');
  assert.equal(ok.json.gtm_available, true);

  const r = await page('shop');
  assert.equal(r.status, 200);
  assert.match(r.text, /googletagmanager\.com\/gtm\.js\?id='\+i/);
  assert.match(r.text, /'dataLayer','GTM-ABC1234'\)/);
  assert.match(r.text, /<body><!-- Google Tag Manager \(noscript\) --><noscript><iframe src="https:\/\/www\.googletagmanager\.com\/ns\.html\?id=GTM-ABC1234"/);
  assert.ok(r.text.indexOf('gtm.js') < r.text.indexOf('<title>'), 'the snippet is first in the head');
  assert.ok(r.text.includes('/_shed/watch.js'), "Shed's own watcher is still there");
  assert.equal(Number(r.headers['content-length']), r.buf.length, 'Content-Length matches what was sent');
  // CSP is only frame-ancestors, so Google's script and iframe load without changes to it.
  assert.match(r.headers['content-security-policy'], /^frame-ancestors/);
  assert.doesNotMatch(r.headers['content-security-policy'], /script-src|default-src/);
});

test('precompressed pages carry the snippet too, with a right length, and the ETag follows the ID', async () => {
  flag('gtm', { emails: ['ann@acme.test'] });
  await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' });
  const plain = await page('shop');
  for (const enc of ['br', 'gzip']) {
    const r = await page('shop', '/', { 'accept-encoding': enc });
    assert.equal(r.headers['content-encoding'], enc);
    assert.equal(Number(r.headers['content-length']), r.buf.length);
    assert.equal(decoded(r), plain.text, enc + ' decodes to the same page');
    assert.match(decoded(r), /GTM-ABC1234/);
    assert.equal(r.headers.etag, plain.headers.etag);
  }
  const etagA = plain.headers.etag;
  assert.match(plain.headers.vary, /Sec-Fetch-Dest/);
  assert.equal((await page('shop', '/', { 'if-none-match': etagA })).status, 304);

  await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-XYZ9999' });
  const b = await page('shop', '/', { 'accept-encoding': 'br' });
  assert.notEqual(b.headers.etag, etagA, 'a new ID is a new ETag');
  assert.match(decoded(b), /GTM-XYZ9999/);
  assert.doesNotMatch(decoded(b), /GTM-ABC1234/);
  assert.equal((await page('shop', '/', { 'if-none-match': etagA })).status, 200, "the old ETag doesn't match the new page");

  const head = await raw('HEAD', host('shop'), '/', {});
  assert.equal(head.status, 200);
  assert.equal(Number(head.headers['content-length']), (await page('shop')).buf.length, 'HEAD says the length of the page GET sends');
  assert.equal(head.buf.length, 0);
});

test('only HTML pages that are being loaded as pages get it', async () => {
  flag('gtm', { emails: ['ann@acme.test'] });
  await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' });
  assert.equal((await page('shop', '/app.js')).text, 'console.log(1)');
  assert.equal((await page('shop', '/data.json')).text, '{"a":1}');
  assert.doesNotMatch((await page('shop', '/app.js')).headers.vary || '', /Sec-Fetch-Dest/);
  assert.match((await page('shop', '/', { 'sec-fetch-dest': 'document' })).text, /GTM-ABC1234/);
  assert.match((await page('shop', '/', { 'sec-fetch-dest': 'iframe' })).text, /GTM-ABC1234/);
  const fetched = await page('shop', '/part.html', { 'sec-fetch-dest': 'empty' });
  assert.doesNotMatch(fetched.text, /GTM-/, 'a fetch() of a page is not a page load');
  assert.match((await page('shop', '/part.html', { 'sec-fetch-dest': 'document' })).text, /GTM-ABC1234/);
});

test("turning the flag off, or clearing the ID, stops it at once; Shed's own pages never have it", async () => {
  flag('gtm', { emails: ['ann@acme.test'] });
  await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' });
  assert.match((await page('shop')).text, /GTM-ABC1234/);
  flag('gtm');
  const off = await page('shop');
  assert.doesNotMatch(off.text, /googletagmanager/);
  assert.match(off.headers.etag, /^W\/"/);
  assert.doesNotMatch((await api(ann, 'GET', '/api/apps/shop')).text, /GTM-ABC1234/, 'the ID is hidden while the flag is off');
  flag('gtm', { emails: ['ann@acme.test'] });
  assert.match((await page('shop')).text, /GTM-ABC1234/, 'it picks up where it was when the flag comes back');
  const cleared = await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: '' });
  assert.equal(cleared.json.gtm_id, '');
  assert.doesNotMatch((await page('shop')).text, /googletagmanager/);
  await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' });
  for (const p of ['/', '/docs', '/pricing']) assert.doesNotMatch((await raw('GET', base, p)).text, /GTM-ABC1234/);
});

test('the flag is judged by the app\'s owner, not by who asks; only owners can set the ID', async () => {
  flag('gtm', { emails: ['bea@acme.test'] }); // an editor of the app, not its owner
  assert.equal((await api(bea, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' })).status, 403, 'an editor is not an owner');
  assert.equal((await api(cy, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' })).status, 403);
  assert.equal((await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' })).status, 403, "the owner isn't in the flag's audience");
  assert.equal((await api(bea, 'GET', '/api/apps/shop')).json.settings, undefined, 'editors and viewers are never shown settings');
  assert.equal((await api(cy, 'GET', '/api/apps/shop')).json.settings, undefined);
  flag('gtm', { emails: ['ann@acme.test'] });
  assert.equal((await api(ann, 'POST', '/api/apps/shop/settings', { gtm_id: 'GTM-ABC1234' })).status, 200);
  assert.equal((await api(bea, 'POST', '/api/apps/shop/settings', { gtm_id: '' })).status, 403);
  assert.match((await page('shop')).text, /GTM-ABC1234/, 'it shows to every visitor once the owner is in the audience');
  // The settings page script has the box only for owners, when the server says it is on.
  const html = (await raw('GET', base, '/apps/shop', { headers: { cookie: `shed_session=${shed.store.createSession(shed.store.ensureUser('ann@acme.test').id, 'web')}` } })).text;
  assert.match(html, /Google Tag Manager ID/);
  assert.match(html, /responsible for asking visitors for consent/);
});

test('the AI connector enforces the same: owner only, flag on, a clear message', async () => {
  flag('gtm');
  const off = await tool(mcp, 'change_app_settings', { app: 'shop', gtm_id: 'GTM-ABC1234' });
  assert.equal(off.isError, true);
  assert.match(off.text, /isn't available for this app yet/);
  flag('gtm', { emails: ['ann@acme.test'] });
  const bad = await tool(mcp, 'change_app_settings', { app: 'shop', gtm_id: 'nope' });
  assert.equal(bad.isError, true); assert.match(bad.text, /isn't a Google Tag Manager ID/);
  const ok = await tool(mcp, 'change_app_settings', { app: 'shop', gtm_id: 'GTM-ABC1234' });
  assert.equal(ok.isError, false, ok.text);
  assert.match(ok.text, /Google Tag Manager: GTM-ABC1234.*consent/);
  assert.match((await tool(mcp, 'get_app', { app: 'shop' })).text, /Google Tag Manager: GTM-ABC1234/);
  const editor = shed.store.createSession(shed.store.ensureUser('bea@acme.test').id, 'mcp');
  const no = await tool(editor, 'change_app_settings', { app: 'shop', gtm_id: 'GTM-ZZZ0000' });
  assert.equal(no.isError, true); assert.match(no.text, /Only an owner/);
  assert.doesNotMatch((await tool(editor, 'get_app', { app: 'shop' })).text, /Google Tag Manager|llms\.txt:/, 'get_app shows it to owners only');
  assert.match((await page('shop')).text, /GTM-ABC1234/);
  flag('gtm');
});

// ------------------------------------------------------------------ llms.txt
const LLMS = '# Shop\n\n> A tiny shop.\n\nSells things.\n';
test('llms.txt: an owner sets it, anyone with the link reads it as plain text, and clearing it falls back to the deployed file', async () => {
  await api(ann, 'POST', '/api/apps/shop/settings', { llms_txt: '' });
  assert.equal((await page('shop', '/llms.txt')).status, 404, 'nothing set, nothing deployed');
  const set = await api(ann, 'POST', '/api/apps/shop/settings', { llms_txt: LLMS });
  assert.equal(set.status, 200); assert.equal(set.json.llms_txt, LLMS);
  const r = await page('shop', '/llms.txt');
  assert.equal(r.status, 200);
  assert.equal(r.text, LLMS);
  assert.equal(r.headers['content-type'], 'text/plain; charset=utf-8');
  assert.match(r.headers['cache-control'], /max-age=60/);
  assert.equal(Number(r.headers['content-length']), Buffer.byteLength(LLMS));
  assert.equal((await page('shop', '/llms.txt', { 'if-none-match': r.headers.etag })).status, 304);
  assert.equal((await raw('HEAD', host('shop'), '/llms.txt')).headers['content-length'], String(Buffer.byteLength(LLMS)));
  assert.equal((await api(ann, 'GET', '/api/apps/shop')).json.settings.llms_txt, LLMS);

  // Deploy a file of the same name: the setting still wins; cleared, the file is served.
  await api(ann, 'POST', '/api/apps/shop/deploy', { files: files({ 'index.html': HTML, 'llms.txt': 'from the folder\n' }) });
  assert.equal((await page('shop', '/llms.txt')).text, LLMS);
  await api(ann, 'POST', '/api/apps/shop/settings', { llms_txt: '   \n' });
  assert.equal((await page('shop', '/llms.txt')).text, 'from the folder\n');
  assert.equal((await api(ann, 'GET', '/api/apps/shop')).json.settings.llms_txt, '');
  await api(ann, 'POST', '/api/apps/shop/deploy', { files: files({ 'index.html': HTML }) });
});

test('llms.txt: a private app does not give it away, only owners change it, and it has a size cap', async () => {
  await api(ann, 'POST', '/api/apps/shop/settings', { llms_txt: LLMS });
  assert.equal((await api(bea, 'POST', '/api/apps/shop/settings', { llms_txt: 'mine' })).status, 403);
  assert.equal((await api(cy, 'POST', '/api/apps/shop/settings', { llms_txt: '' })).status, 403);
  assert.equal((await page('shop', '/llms.txt')).text, LLMS);
  const big = await api(ann, 'POST', '/api/apps/shop/settings', { llms_txt: 'x'.repeat(20 * 1024 + 1) });
  assert.equal(big.status, 400); assert.match(big.json.error, /up to 20 KB/);
  assert.equal((await api(ann, 'POST', '/api/apps/shop/settings', { llms_txt: 'x'.repeat(20 * 1024) })).status, 200);
  await api(ann, 'POST', '/api/apps/shop/settings', { llms_txt: LLMS });

  await api(ann, 'POST', '/api/apps/shop/share', { public_role: 'none' });
  const priv = await page('shop', '/llms.txt');
  assert.notEqual(priv.status, 200);
  assert.doesNotMatch(priv.text, /A tiny shop/);
  await api(ann, 'POST', '/api/apps/shop/share', { public_role: 'viewer' });
  assert.equal((await page('shop', '/llms.txt')).status, 200);
});

test('llms.txt over the AI connector: set, read back, owner only, and a tip when there is none', async () => {
  await api(ann, 'POST', '/api/apps/shop/settings', { llms_txt: '' });
  const upd = await tool(mcp, 'update_app', { app: 'shop', title: 'Shop', html: HTML });
  assert.match(upd.text, /Tip: this app is open to anyone with the link and has no llms\.txt/);
  const withFile = await tool(mcp, 'update_app', { app: 'shop', title: 'Shop', html: HTML, files: [{ path: 'llms.txt', content: 'hi' }] });
  assert.doesNotMatch(withFile.text, /Tip:/);
  await tool(mcp, 'update_app', { app: 'shop', title: 'Shop', html: HTML });
  const set = await tool(mcp, 'change_app_settings', { app: 'shop', llms_txt: LLMS });
  assert.equal(set.isError, false, set.text);
  assert.match(set.text, /llms\.txt: saved/);
  assert.equal((await page('shop', '/llms.txt')).text, LLMS);
  assert.match((await tool(mcp, 'get_app', { app: 'shop' })).text, /llms\.txt: set by the user/);
  assert.doesNotMatch((await tool(mcp, 'update_app', { app: 'shop', title: 'Shop', html: HTML })).text, /Tip:/, 'no tip once it is set');
  const editor = shed.store.createSession(shed.store.ensureUser('bea@acme.test').id, 'mcp');
  const no = await tool(editor, 'change_app_settings', { app: 'shop', llms_txt: 'x' });
  assert.equal(no.isError, true); assert.match(no.text, /Only an owner/);
  assert.equal((await page('shop', '/llms.txt')).text, LLMS);
  const cleared = await tool(mcp, 'change_app_settings', { app: 'shop', llms_txt: '' });
  assert.match(cleared.text, /llms\.txt: removed/);
  assert.equal((await page('shop', '/llms.txt')).status, 404);
  // The tools tell agents the option exists.
  const list = (await raw('POST', base, '/mcp', { headers: { authorization: `Bearer ${mcp}`, accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: 99, method: 'tools/list' } })).json.result.tools;
  for (const n of ['publish_app', 'update_app', 'change_app_settings']) assert.match(list.find((t) => t.name === n).description, /llms\.txt/);
  assert.ok(list.find((t) => t.name === 'change_app_settings').inputSchema.properties.llms_txt);
});

test('the docs page about both is listed', async () => {
  const r = await raw('GET', base, '/docs/search-and-analytics');
  assert.equal(r.status, 200);
  assert.match(r.text, /Google Tag Manager/);
  assert.match(r.text, /llms\.txt/);
});
