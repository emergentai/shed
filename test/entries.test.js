// Agents and the CLI write app data: the platform API, the connector tools, and the CLI's file parsing.
// Every route follows the same rules as the app's own page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { parseEntries, parseCsv, toCsv } from '../src/entries.js';

let shed, port, base, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-entries-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: () => {}, log: () => {}, requestLog: false });
  await shed.listen(port, '127.0.0.1');
  await setup();
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, host, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, text, json }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));
const cli = (email) => ({ authorization: `Bearer ${shed.store.createSession(shed.store.ensureUser(email).id, 'cli')}` });
const mcp = (email) => shed.store.createSession(shed.store.ensureUser(email).id, 'mcp');
const appCookie = (email, slug) => `shed_app=${shed.store.createSession(shed.store.ensureUser(email).id, 'app', slug)}`;
const api = (method, p, email, body) => req(method, base, p, { headers: cli(email), body });

let rpcId = 0;
async function tool(token, name, args) {
  const r = await req('POST', base, '/mcp', { headers: { authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } } });
  assert.equal(r.status, 200, r.text);
  return { text: r.json.result.content[0].text, isError: !!r.json.result.isError };
}

async function setup() {
  const dep = await api('POST', '/api/apps/tracker/deploy', 'owner@acme.com', { files: files({ 'index.html': '<h1>Tracker</h1>' }), rules: { posts: 'author', survey: 'anonymous', forms: 'private' } });
  assert.equal(dep.status, 200, dep.text);
  const share = await api('POST', '/api/apps/tracker/share', 'owner@acme.com', { members: [{ email: 'ed@acme.com', role: 'editor' }, { email: 'vi@acme.com', role: 'viewer' }] });
  assert.equal(share.status, 200, share.text);
}

test('the CLI adds entries; the page sees them, live, marked as from the command line', async () => {
  const events = [];
  const stream = await new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/_shed/events', headers: { host: `tracker.${base}`, cookie: appCookie('vi@acme.com', 'tracker') } }, (res) => {
      res.on('data', (d) => { for (const line of String(d).split('\n')) if (line.startsWith('data: ')) events.push(JSON.parse(line.slice(6))); });
      resolve(r);
    });
    r.end();
  });
  const r = await api('POST', '/api/apps/tracker/entries/people', 'owner@acme.com', { records: [{ name: 'Rama' }, { id: 'sarah', name: 'Sarah' }], via: 'cli' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.added.length, 2);
  assert.ok(r.json.added.includes('sarah'));

  const page = await req('GET', `tracker.${base}`, '/_shed/db/people', { headers: { cookie: appCookie('vi@acme.com', 'tracker'), 'x-shed': '1' } });
  assert.deepEqual(page.json.records.map((x) => x.name).sort(), ['Rama', 'Sarah']);
  assert.equal(page.json.records[0]._meta.created_by, 'owner@acme.com');
  assert.equal(page.json.records[0]._meta.via, 'cli');

  await new Promise((res) => setTimeout(res, 50));
  assert.equal(events.filter((e) => e.op === 'put' && e.collection === 'people').length, 2, 'viewers with the app open hear about it');
  stream.destroy();

  // A write from the page itself clears "via".
  const fromPage = await req('PATCH', `tracker.${base}`, '/_shed/db/people/sarah', { headers: { cookie: appCookie('owner@acme.com', 'tracker'), 'x-shed': '1' }, body: { stage: 'Messaged' } });
  assert.equal(fromPage.status, 200, fromPage.text);
  assert.equal(fromPage.json._meta.via, undefined);
});

test('update changes some fields and keeps the rest; an existing id is replaced whole', async () => {
  await api('POST', '/api/apps/tracker/entries/people', 'owner@acme.com', { records: [{ id: 'rido', name: 'Rido', stage: 'To message', note: 'colleague' }] });
  const u = await api('PATCH', '/api/apps/tracker/entries/people/rido', 'ed@acme.com', { fields: { stage: 'Messaged' }, via: 'agent' });
  assert.equal(u.status, 200, u.text);
  assert.deepEqual([u.json.name, u.json.stage, u.json.note, u.json._meta.via, u.json._meta.updated_by], ['Rido', 'Messaged', 'colleague', 'agent', 'ed@acme.com']);
  const again = await api('POST', '/api/apps/tracker/entries/people', 'owner@acme.com', { records: [{ id: 'rido', name: 'Rido D' }] });
  assert.deepEqual([again.json.added, again.json.replaced], [[], ['rido']]);
  const rec = (await api('GET', '/api/apps/tracker/entries/people', 'owner@acme.com')).json.collections[0].records.find((x) => x.id === 'rido');
  assert.deepEqual([rec.name, rec.stage], ['Rido D', undefined]);
  assert.equal((await api('PATCH', '/api/apps/tracker/entries/people/nobody', 'owner@acme.com', { fields: { a: 1 } })).status, 404);
});

test('same permissions as the page: viewers and strangers cannot write', async () => {
  assert.equal((await api('POST', '/api/apps/tracker/entries/people', 'vi@acme.com', { records: [{ name: 'x' }] })).status, 403);
  assert.equal((await api('PATCH', '/api/apps/tracker/entries/people/sarah', 'vi@acme.com', { fields: { name: 'x' } })).status, 403);
  assert.equal((await api('POST', '/api/apps/tracker/entries/people', 'stranger@acme.com', { records: [{ name: 'x' }] })).status, 404);
  assert.equal((await api('DELETE', '/api/apps/tracker/entries/people/sarah', 'ed@acme.com')).status, 403, 'only owners remove from the platform API');
});

test('the author rule holds: an editor cannot replace or change someone else\'s entry', async () => {
  await api('POST', '/api/apps/tracker/entries/posts', 'owner@acme.com', { records: [{ id: 'p1', text: 'owner post' }] });
  const replace = await api('POST', '/api/apps/tracker/entries/posts', 'ed@acme.com', { records: [{ id: 'mine', text: 'ok' }, { id: 'p1', text: 'hijack' }] });
  assert.equal(replace.status, 403);
  const list = (await api('GET', '/api/apps/tracker/entries/posts', 'owner@acme.com')).json.collections[0].records;
  assert.deepEqual(list.map((x) => x.id), ['p1'], 'a refused list writes nothing, not even the allowed entry');
  assert.equal((await api('PATCH', '/api/apps/tracker/entries/posts/p1', 'ed@acme.com', { fields: { text: 'x' } })).status, 403);
  assert.equal((await api('POST', '/api/apps/tracker/entries/posts', 'ed@acme.com', { records: [{ text: 'mine' }] })).status, 200);
});

test('anonymous collections refuse agent writes, even from the owner; private entries stay private', async () => {
  const add = await api('POST', '/api/apps/tracker/entries/survey', 'owner@acme.com', { records: [{ score: 5 }] });
  assert.equal(add.status, 403);
  assert.match(add.json.error, /anonymous/);
  // A real answer from the page, then an attempt to change it.
  const ans = await req('POST', `tracker.${base}`, '/_shed/db/survey', { headers: { cookie: appCookie('ed@acme.com', 'tracker'), 'x-shed': '1' }, body: { score: 2 } });
  assert.equal(ans.status, 201);
  assert.equal((await api('PATCH', `/api/apps/tracker/entries/survey/${ans.json.id}`, 'owner@acme.com', { fields: { score: 5 } })).status, 403);

  await api('POST', '/api/apps/tracker/entries/forms', 'ed@acme.com', { records: [{ id: 'ed-form', phone: '555' }] });
  const vi = (await req('GET', `tracker.${base}`, '/_shed/db/forms', { headers: { cookie: appCookie('vi@acme.com', 'tracker'), 'x-shed': '1' } })).json.records;
  assert.equal(vi.length, 0, 'someone else does not see an editor\'s private entry');
  const own = (await api('GET', '/api/apps/tracker/entries/forms', 'owner@acme.com')).json.collections[0].records;
  assert.equal(own[0]._meta.created_by, 'ed@acme.com');
});

test('bad input is refused with a reason', async () => {
  const cases = [
    [{ records: [] }, 400], [{ records: 'x' }, 400], [{ records: [[1]] }, 400], [{ records: [{ id: 'bad id!' }] }, 400],
    [{ records: Array.from({ length: 501 }, () => ({ a: 1 })) }, 400],
  ];
  for (const [body, status] of cases) assert.equal((await api('POST', '/api/apps/tracker/entries/people', 'owner@acme.com', body)).status, status, JSON.stringify(body).slice(0, 60));
  assert.equal((await api('POST', '/api/apps/tracker/entries/bad.name', 'owner@acme.com', { records: [{ a: 1 }] })).status, 400);
});

test('the record limit counts a whole list before writing any of it', async () => {
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-entries-lim-'));
  const p2 = await freePort();
  const s2 = createShed({ port: p2, dataDir: dir2, baseUrl: `http://localhost:${p2}`, sendEmail: () => {}, log: () => {}, requestLog: false,
    freePlan: { apps: 3, deploy_mb: 5, records: 3, data_mb: 10, versions: 5 } });
  await s2.listen(p2, '127.0.0.1');
  try {
    const h = { authorization: `Bearer ${s2.store.createSession(s2.store.ensureUser('free@gmail.com').id, 'cli')}` };
    const call = (method, p, body) => new Promise((resolve) => {
      const data = JSON.stringify(body);
      const r = http.request({ host: '127.0.0.1', port: p2, method, path: p, headers: { host: `localhost:${p2}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...h } }, (res) => { let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => resolve({ status: res.statusCode, text: t })); });
      r.end(data);
    });
    assert.equal((await call('POST', '/api/apps/small/deploy', { files: files({ 'index.html': 'x' }) })).status, 200);
    assert.equal((await call('POST', '/api/apps/small/entries/a', { records: [{ n: 1 }, { n: 2 }] })).status, 200);
    const over = await call('POST', '/api/apps/small/entries/a', { records: [{ n: 3 }, { n: 4 }] });
    assert.equal(over.status, 413, over.text);
    assert.equal(s2.store.countRecords('small'), 2, 'nothing written');
    assert.equal((await call('POST', '/api/apps/small/entries/a', { records: [{ n: 3 }] })).status, 200);
  } finally { await s2.close(); fs.rmSync(dir2, { recursive: true, force: true }); }
});

test('the connector adds and changes entries, and says so in plain words', async () => {
  const t = mcp('owner@acme.com');
  const add = await tool(t, 'add_entries', { app: 'tracker', collection: 'people', records: [{ name: 'Lily Du' }] });
  assert.equal(add.isError, false, add.text);
  assert.match(add.text, /Added 1 entry to "people" in tracker/);
  const id = add.text.match(/New ids: (\S+)/)[1];
  const upd = await tool(t, 'update_entry', { app: 'tracker', collection: 'people', id, fields: { stage: 'Session booked' } });
  assert.equal(upd.isError, false, upd.text);
  assert.match(upd.text, /Session booked/);
  const rec = (await api('GET', '/api/apps/tracker/entries/people', 'owner@acme.com')).json.collections[0].records.find((x) => x.id === id);
  assert.equal(rec._meta.via, 'ai');
  // From an AI app, add_entries only adds: an id that's already there is refused, not overwritten.
  const again = await tool(t, 'add_entries', { app: 'tracker', collection: 'people', records: [{ id: 'fixed-1', name: 'First' }] });
  assert.ok(!again.isError, again.text);
  const clash = await tool(t, 'add_entries', { app: 'tracker', collection: 'people', records: [{ id: 'fixed-1', name: 'Overwrite' }] });
  assert.ok(clash.isError);
  assert.match(clash.text, /use update_entry/);
  assert.equal(shed.store.getRecord('tracker', 'people', 'fixed-1').name, 'First');
  const anon = await tool(t, 'add_entries', { app: 'tracker', collection: 'survey', records: [{ score: 5 }] });
  assert.equal(anon.isError, true);
  const viewer = await tool(mcp('vi@acme.com'), 'add_entries', { app: 'tracker', collection: 'people', records: [{ name: 'x' }] });
  assert.equal(viewer.isError, true);
});

test('the Allow screen and /connect say Claude can add and change entries', async () => {
  const connect = await req('GET', base, '/connect', { headers: { cookie: `shed_session=${shed.store.createSession(shed.store.ensureUser('owner@acme.com').id, 'web')}` } });
  assert.match(connect.text, /add, change and remove entries/);
  const src = fs.readFileSync(new URL('../src/oauth.js', import.meta.url), 'utf8');
  assert.match(src, /Add, change and remove entries in your apps/);
});

test('files for shed data add: JSON lists, { records }, JSON lines and CSV', () => {
  assert.deepEqual(parseEntries('[{"a":1},{"a":2}]'), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(parseEntries('{"records":[{"a":1}]}'), [{ a: 1 }]);
  assert.deepEqual(parseEntries('{"a":1}\n{"a":2}\n'), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(parseEntries('name,note\nRama,"says ""hi"", often"\nLily,\n', 'people.csv'), [{ name: 'Rama', note: 'says "hi", often' }, { name: 'Lily', note: '' }]);
  assert.deepEqual(parseCsv('id,name\r\n,Sam\r\nx1,Jo\r\n'), [{ name: 'Sam' }, { id: 'x1', name: 'Jo' }], 'an empty id column is left out');
  assert.throws(() => parseEntries('{"a":1}\nnot json'), /Line 2/);
  const csv = toCsv([{ id: 'a', name: 'Rama, R', _meta: { created_by: 'k@x.com', created_at: 0 } }]);
  assert.equal(csv, 'id,name,by,when\na,"Rama, R",k@x.com,1970-01-01T00:00:00.000Z');
});
