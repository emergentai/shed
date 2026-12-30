// The app database: each app's data in its own file, queries and totals on the server, changes made in place,
// many records at once, and connected apps that share one set of data under the source app's rules.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createShed } from '../src/server.js';
import { openStore } from '../src/store.js';
import { applyOps, whereSql, QueryError } from '../src/appdb.js';

let shed, port, base, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-db-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, log: () => {}, requestLog: false, sendEmail: () => {} });
  await shed.listen(port, '127.0.0.1');
  for (const [slug, owner, rules] of [['board', 'owner@acme.com', { notes: 'private', votes: 'anonymous' }], ['dash', 'owner@acme.com', {}], ['other', 'eve@evil.com', {}]]) {
    const dep = await api('POST', `/api/apps/${slug}/deploy`, owner, { files: files({ 'index.html': `<h1>${slug}</h1>` }), rules });
    assert.equal(dep.status, 200, dep.text);
  }
  assert.equal((await api('POST', '/api/apps/board/share', 'owner@acme.com', { members: [{ email: 'ed@acme.com', role: 'editor' }, { email: 'vi@acme.com', role: 'viewer' }, { email: 'ed2@acme.com', role: 'editor' }] })).status, 200);
  assert.equal((await api('POST', '/api/apps/dash/share', 'owner@acme.com', { members: [{ email: 'ed@acme.com', role: 'viewer' }, { email: 'vi@acme.com', role: 'editor' }, { email: 'out@acme.com', role: 'editor' }] })).status, 200);
  assert.equal((await api('POST', '/api/apps/other/share', 'eve@evil.com', { members: [{ email: 'ed@acme.com', role: 'editor' }] })).status, 200);
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, host, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}), ...headers } }, (res) => {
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
const api = (method, p, email, body) => req(method, base, p, { headers: { authorization: `Bearer ${shed.store.createSession(shed.store.ensureUser(email).id, 'cli')}` }, body });
const cookie = (email, slug) => (email ? { cookie: `shed_app=${shed.store.createSession(shed.store.ensureUser(email).id, 'app', slug)}` } : {});
const inApp = (slug, method, p, email, body) => req(method, `${slug}.${base}`, p, { headers: { 'x-shed': '1', ...cookie(email, slug) }, body });
const q = (o) => '?q=' + encodeURIComponent(JSON.stringify(o));
const agg = (o) => '?agg=' + encodeURIComponent(JSON.stringify(o));

test('each app has its own database file, and one app cannot see another app\'s rows', async () => {
  assert.equal((await inApp('board', 'POST', '/_shed/db/tasks', 'ed@acme.com', { title: 'In board' })).status, 201);
  assert.equal((await inApp('other', 'POST', '/_shed/db/tasks', 'ed@acme.com', { title: 'In other' })).status, 201);
  const boardFile = path.join(dataDir, 'apps', 'board', 'data.db');
  assert.ok(fs.existsSync(boardFile));
  const raw = new DatabaseSync(boardFile, { readOnly: true });
  const titles = raw.prepare('SELECT data FROM records').all().map((r) => JSON.parse(r.data).title);
  raw.close();
  assert.ok(titles.includes('In board') && !titles.includes('In other'));
  // The shared database keeps no app's records, only counts for admin pages.
  assert.equal(shed.store.db.prepare('SELECT COUNT(*) AS n FROM records').get().n, 0);
  assert.equal(shed.store.countRecords('board'), shed.store.appDb('board').prepare('SELECT COUNT(*) AS n FROM records').get().n);
});

test('records from before 0.11 move into each app\'s own database, once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-db-move-'));
  try {
    const file = path.join(dir, 'shed.db');
    let s = openStore(file);
    const u = s.ensureUser('old@acme.com');
    s.db.prepare("INSERT INTO apps (slug, name, owner_id, created_at, updated_at) VALUES ('legacy', 'Legacy', ?, 1, 1)").run(u.id);
    s.db.prepare("INSERT INTO records (app_slug, collection, id, data, created_by, updated_by, created_at, updated_at) VALUES ('legacy', 'people', 'a', '{\"name\":\"Ana\"}', 'old@acme.com', 'old@acme.com', 1, 1)").run();
    s.db.close(); s.appDbs.closeAll();
    s = openStore(file);
    assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM records').get().n, 0);
    assert.equal(s.getRecord('legacy', 'people', 'a').name, 'Ana');
    assert.equal(s.countRecords('legacy'), 1);
    s.db.close(); s.appDbs.closeAll();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('queries filter, sort and page on the server', async () => {
  const rows = [
    { title: 'Ship it', status: 'open', votes: 5, tags: ['launch', 'web'], due: '2026-12-20', owner: { name: 'Sam' } },
    { title: 'Fix sign-in', status: 'open', votes: 9, tags: ['bug'], due: '2026-12-18', owner: { name: 'Ana' } },
    { title: 'Write docs', status: 'done', votes: 2, tags: ['docs'], due: '2026-12-10', done: true },
    { title: 'Price page', status: 'open', votes: 9, tags: ['web'], due: '2027-01-05' },
  ];
  const many = await inApp('board', 'POST', '/_shed/db/issues?many=1', 'ed@acme.com', rows);
  assert.equal(many.status, 201, many.text);
  assert.equal(many.json.records.length, 4);
  const get = async (o) => { const r = await inApp('board', 'GET', '/_shed/db/issues' + q(o), 'vi@acme.com'); assert.equal(r.status, 200, r.text); return r.json; };
  assert.deepEqual((await get({ where: { status: 'open' }, orderBy: ['-votes', 'title'] })).records.map((r) => r.title), ['Fix sign-in', 'Price page', 'Ship it']);
  assert.deepEqual((await get({ where: { votes: { gte: 5, lt: 9 } } })).records.map((r) => r.title), ['Ship it']);
  assert.deepEqual((await get({ where: { tags: { contains: 'web' } }, orderBy: 'title' })).records.map((r) => r.title), ['Price page', 'Ship it']);
  assert.deepEqual((await get({ where: { title: { contains: 'SIGN' } } })).records.map((r) => r.title), ['Fix sign-in']);
  assert.deepEqual((await get({ where: { 'owner.name': 'Ana' } })).records.map((r) => r.title), ['Fix sign-in']);
  assert.deepEqual((await get({ where: { done: true } })).records.map((r) => r.title), ['Write docs']);
  assert.deepEqual((await get({ where: { done: { exists: false }, due: { lt: '2027-01-01' } }, orderBy: 'due' })).records.map((r) => r.title), ['Fix sign-in', 'Ship it']);
  assert.deepEqual((await get({ where: { status: { in: ['done'] } } })).records.map((r) => r.title), ['Write docs']);
  assert.deepEqual((await get({ where: { status: { nin: ['open'] } } })).records.map((r) => r.title), ['Write docs']);
  assert.deepEqual((await get({ where: { $or: [{ votes: 2 }, { title: { startsWith: 'Ship' } }] }, orderBy: 'votes' })).records.map((r) => r.title), ['Write docs', 'Ship it']);
  assert.deepEqual((await get({ where: { '_meta.created_by': 'ed@acme.com' }, limit: 1 })).records.length, 1);
  // Pages: next is where the following page starts, null at the end.
  const p1 = await get({ orderBy: 'title', limit: 3 });
  assert.equal(p1.records.length, 3);
  const p2 = await get({ orderBy: 'title', limit: 3, offset: p1.next });
  assert.deepEqual(p2.records.map((r) => r.title), ['Write docs']);
  assert.equal(p2.next, null);
  // Bad queries get a plain answer, not a server error.
  for (const bad of [{ where: { 'a;drop': 1 } }, { where: { votes: { near: 3 } } }, { where: { votes: { gt: { x: 1 } } } }, { where: [] }, { orderBy: ['a', 'b', 'c', 'd', 'e', 'f'] }]) {
    const r = await inApp('board', 'GET', '/_shed/db/issues' + q(bad), 'vi@acme.com');
    assert.equal(r.status, 400, JSON.stringify(bad) + ' ' + r.text);
  }
  assert.equal((await inApp('board', 'GET', '/_shed/db/issues?q=%7Bnope', 'vi@acme.com')).status, 400);
});

test('totals: counts, sums and per-value groups, for polls and dashboards', async () => {
  const count = await inApp('board', 'GET', '/_shed/db/issues' + agg({ where: { status: 'open' } }), 'vi@acme.com');
  assert.equal(count.json.count, 3);
  const g = await inApp('board', 'GET', '/_shed/db/issues' + agg({ groupBy: 'status', sum: 'votes', max: 'votes' }), 'vi@acme.com');
  assert.equal(g.status, 200, g.text);
  assert.deepEqual(g.json.groups, [{ value: 'open', count: 3, sum: 23, max: 9 }, { value: 'done', count: 1, sum: 2, max: 2 }]);
});

test('queries and totals keep each collection\'s privacy', async () => {
  await inApp('board', 'POST', '/_shed/db/notes', 'ed@acme.com', { text: 'mine', n: 1 });
  await inApp('board', 'POST', '/_shed/db/notes', 'ed2@acme.com', { text: 'theirs', n: 2 });
  await inApp('board', 'POST', '/_shed/db/votes', 'ed@acme.com', { choice: 'A' });
  await inApp('board', 'POST', '/_shed/db/votes', 'ed2@acme.com', { choice: 'B' });
  // Private: a query only ever finds your own, whatever it asks for.
  const mine = await inApp('board', 'GET', '/_shed/db/notes' + q({ where: { n: { gte: 0 } } }), 'ed@acme.com');
  assert.deepEqual(mine.json.records.map((r) => r.text), ['mine']);
  assert.equal((await inApp('board', 'GET', '/_shed/db/notes' + agg({}), 'ed@acme.com')).json.count, 1);
  assert.equal((await inApp('board', 'GET', '/_shed/db/notes' + agg({}), 'owner@acme.com')).json.count, 2);
  // Anonymous: only owners get answers or totals.
  assert.deepEqual((await inApp('board', 'GET', '/_shed/db/votes' + agg({ groupBy: 'choice' }), 'ed@acme.com')).json.groups, []);
  assert.equal((await inApp('board', 'GET', '/_shed/db/votes' + agg({ groupBy: 'choice' }), 'owner@acme.com')).json.groups.length, 2);
});

test('people not signed in can\'t search by who added an entry', async () => {
  assert.equal((await api('POST', '/api/apps/board/share', 'owner@acme.com', { public_role: 'viewer' })).status, 200);
  const r = await inApp('board', 'GET', '/_shed/db/issues' + q({ where: { '_meta.created_by': 'ed@acme.com' } }), null);
  assert.equal(r.status, 403);
  const g = await inApp('board', 'GET', '/_shed/db/issues' + agg({ groupBy: '_meta.created_by' }), null);
  assert.equal(g.status, 403);
  const ok = await inApp('board', 'GET', '/_shed/db/issues' + q({ where: { status: 'open' } }), null);
  assert.equal(ok.status, 200);
  assert.ok(ok.json.records.every((r) => !String(r._meta.created_by).includes('@')));
  assert.equal((await api('POST', '/api/apps/board/share', 'owner@acme.com', { public_role: 'none' })).status, 200);
});

test('changes in place: counters, lists and removed fields, safe when many people act at once', async () => {
  const poll = (await inApp('board', 'POST', '/_shed/db/polls', 'ed@acme.com', { q: 'Lunch?', votes: 0, voters: [] })).json;
  await Promise.all(Array.from({ length: 25 }, (_, i) => inApp('board', 'PATCH', `/_shed/db/polls/${poll.id}`, i % 2 ? 'ed@acme.com' : 'ed2@acme.com', { votes: { $inc: 1 }, voters: { $push: i } })));
  const after = (await inApp('board', 'GET', `/_shed/db/polls/${poll.id}`, 'vi@acme.com')).json;
  assert.equal(after.votes, 25);
  assert.equal(after.voters.length, 25);
  const pulled = (await inApp('board', 'PATCH', `/_shed/db/polls/${poll.id}`, 'ed@acme.com', { voters: { $pull: 3 }, q: { $unset: true } })).json;
  assert.equal(pulled.voters.length, 24);
  assert.equal(pulled.q, undefined);
  const bad = await inApp('board', 'PATCH', `/_shed/db/polls/${poll.id}`, 'ed@acme.com', { voters: { $inc: 1 } });
  assert.equal(bad.status, 400);
  assert.deepEqual(applyOps({ a: 1 }, { a: { $inc: 2 }, b: { $other: 1 } }), { a: 3, b: { $other: 1 } });
});

test('many records at once are all or none, and count against the limits first', async () => {
  const before_ = shed.store.countRecords('board');
  const bad = await inApp('board', 'POST', '/_shed/db/bulk?many=1', 'ed@acme.com', [{ a: 1 }, 'nope']);
  assert.equal(bad.status, 400);
  assert.equal(shed.store.countRecords('board'), before_);
  assert.equal((await inApp('board', 'POST', '/_shed/db/bulk?many=1', 'vi@acme.com', [{ a: 1 }])).status, 403);
});

test('connected apps: the same creator\'s apps share data, under the lesser role and the source\'s rules', async () => {
  // dash reads board's issues: vi is a viewer on board (and an editor on dash), so only reads.
  const read = await inApp('dash', 'GET', '/_shed/db/issues?app=board' + '&q=' + encodeURIComponent(JSON.stringify({ where: { status: 'open' } })), 'vi@acme.com');
  assert.equal(read.status, 200, read.text);
  assert.equal(read.json.records.length, 3);
  assert.equal((await inApp('dash', 'POST', '/_shed/db/issues?app=board', 'vi@acme.com', { title: 'x' })).status, 403);
  // ed is an editor on board but only a viewer on dash: dash's page can't write through to board for them.
  assert.equal((await inApp('dash', 'POST', '/_shed/db/issues?app=board', 'ed@acme.com', { title: 'x' })).status, 403);
  // Someone with no access to board gets nothing through dash.
  assert.equal((await inApp('dash', 'GET', '/_shed/db/issues?app=board', 'out@acme.com')).status, 403);
  // Private stays private through a connected app.
  const notes = await inApp('dash', 'GET', '/_shed/db/notes?app=board', 'owner@acme.com');
  assert.equal(notes.json.records.length, 2);
  // Another person's app can't reach in, until its owner names it.
  assert.equal((await inApp('other', 'GET', '/_shed/db/issues?app=board', 'ed@acme.com')).status, 404);
  const set = await api('POST', '/api/apps/board/settings', 'owner@acme.com', { connect: ['other'] });
  assert.equal(set.status, 200, set.text);
  assert.deepEqual(set.json.connect, ['other']);
  assert.equal((await inApp('other', 'GET', '/_shed/db/issues?app=board', 'ed@acme.com')).status, 200);
  assert.equal((await inApp('other', 'GET', '/_shed/db/issues?app=board', 'eve@evil.com')).status, 403);
  assert.equal((await api('POST', '/api/apps/board/settings', 'owner@acme.com', { connect: [] })).status, 200);
  assert.equal((await inApp('other', 'GET', '/_shed/db/issues?app=board', 'ed@acme.com')).status, 404);
});

test('connected apps hear each other\'s changes live', async () => {
  const events = [];
  const stream = await new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/_shed/events?app=board', headers: { host: `dash.${base}`, ...cookie('vi@acme.com', 'dash') } }, (res) => {
      assert.equal(res.statusCode, 200);
      res.on('data', (d) => { for (const line of String(d).split('\n')) if (line.startsWith('data: ')) events.push(JSON.parse(line.slice(6))); });
      resolve(r);
    });
    r.end();
  });
  await inApp('board', 'POST', '/_shed/db/issues', 'ed@acme.com', { title: 'Live one' });
  await new Promise((r) => setTimeout(r, 50));
  stream.destroy();
  assert.ok(events.some((e) => e.collection === 'issues' && e.record?.title === 'Live one'));
});

test('field names are checked before they reach SQL', () => {
  assert.throws(() => whereSql({ "x') OR 1=1 --": 1 }, []), QueryError);
  assert.throws(() => whereSql({ 'a.b.c.d.e.f.g': 1 }, []), QueryError);
  const params = [];
  assert.equal(whereSql({ 'weird-name': 1 }, params), `json_extract(data, '$."weird-name"') = ?`);
  assert.deepEqual(params, [1]);
});

test('a big collection gets indexes on the fields its queries use', () => {
  shed.store.appTx('dash', () => { for (let i = 0; i < 2100; i++) shed.store.putRecord('dash', 'big', 'r' + i, { status: i % 2 ? 'open' : 'done', n: i }, 'owner@acme.com'); });
  const r = shed.store.queryRecords('dash', 'big', { where: { status: 'open' }, orderBy: '-n', limit: 5 });
  assert.equal(r.records[0].n, 2099);
  const plan = shed.store.appDb('dash').prepare(`EXPLAIN QUERY PLAN SELECT * FROM records WHERE collection = 'big' AND json_extract(data, '$.status') = 'open'`).all().map((x) => x.detail).join(' ');
  assert.match(plan, /USING INDEX ix_/);
});

let rpcId = 0;
async function tool(email, name, args) {
  const token = shed.store.createSession(shed.store.ensureUser(email).id, 'mcp');
  const r = await req('POST', base, '/mcp', { headers: { authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } } });
  assert.equal(r.status, 200, r.text);
  return { text: r.json.result.content[0].text, isError: !!r.json.result.isError };
}

test('from a chat: exact answers from the database, with each collection\'s fields', async () => {
  const totals = await tool('owner@acme.com', 'query_app_data', { app: 'board', collection: 'issues', group_by: 'status', sum: 'votes' });
  assert.match(totals.text, /"value":"open","count":\d+,"sum":23/);
  const top = await tool('owner@acme.com', 'query_app_data', { app: 'board', collection: 'issues', where: { status: 'open' }, order_by: ['-votes', 'title'], limit: 1 });
  assert.match(top.text, /Fix sign-in/);
  assert.match(top.text, /more match/);
  const n = await tool('owner@acme.com', 'query_app_data', { app: 'board', collection: 'issues', where: { votes: { gte: 9 } }, count_only: true });
  assert.match(n.text, /"count":2/);
  // Privacy holds: an editor counts only their own private notes, and gets no anonymous answers.
  assert.match((await tool('ed@acme.com', 'query_app_data', { app: 'board', collection: 'notes', count_only: true })).text, /"count":1/);
  assert.ok((await tool('ed@acme.com', 'query_app_data', { app: 'board', collection: 'votes', group_by: 'choice' })).isError);
  const data = await tool('owner@acme.com', 'get_app_data', { app: 'board', collection: 'issues' });
  assert.match(data.text, /Fields: .*votes \(number, \d+\/\d+\).*tags \(list/);
});

test('data has an undo: every change is kept, and a chat can put things back', async () => {
  // A chat adds three entries by mistake and removes a real one.
  await tool('owner@acme.com', 'add_entries', { app: 'board', collection: 'guests', records: [{ name: 'Real' }] });
  const real = shed.store.queryRecords('board', 'guests', { where: { name: 'Real' } }).records[0];
  await tool('owner@acme.com', 'add_entries', { app: 'board', collection: 'guests', records: [{ name: 'Oops 1' }, { name: 'Oops 2' }] });
  await tool('owner@acme.com', 'update_entry', { app: 'board', collection: 'guests', id: real.id, fields: { name: 'Renamed' } });
  const changes = await tool('owner@acme.com', 'app_data_changes', { app: 'board', collection: 'guests', from_chat: true });
  assert.match(changes.text, /update "guests"\/.* from an AI chat/);
  assert.match(changes.text, /before: \{"name":"Real"\}/);
  // Editors can't see the history or undo.
  assert.ok((await tool('ed@acme.com', 'app_data_changes', { app: 'board' })).isError);
  // Undo the last two changes from chats: the rename and the second bulk add (two entries).
  const seqs = [...changes.text.matchAll(/^#(\d+) /gm)].map((m) => Number(m[1])).slice(0, 3);
  const undo = await tool('owner@acme.com', 'undo_data_changes', { app: 'board', changes: seqs });
  assert.match(undo.text, /Undid 3 changes/);
  const names = shed.store.listRecords('board', 'guests').map((r) => r.name);
  assert.deepEqual(names, ['Real']);
  // A removal comes back with who made it and when.
  await inApp('board', 'DELETE', `/_shed/db/guests/${real.id}`, 'owner@acme.com');
  const del = shed.store.history('board', { collection: 'guests', limit: 1 })[0];
  assert.equal(del.op, 'delete');
  assert.equal(del.by, 'owner@acme.com');
  await tool('owner@acme.com', 'undo_data_changes', { app: 'board', changes: [del.seq] });
  const back = shed.store.getRecord('board', 'guests', real.id);
  assert.equal(back.name, 'Real');
  assert.equal(back._meta.created_by, 'owner@acme.com');
  assert.equal(back._meta.created_at, real._meta.created_at);
  assert.equal(shed.store.countRecords('board'), shed.store.appDb('board').prepare('SELECT COUNT(*) AS n FROM records').get().n, 'counts stay right through undo');
});

test('your AI sees what visitors hit: pages carry the watcher, reports group per version, owners read them from a chat', async () => {
  const page = await inApp('board', 'GET', '/', 'vi@acme.com');
  assert.equal(page.status, 200);
  assert.match(page.text, /^<script src="\/_shed\/watch\.js"><\/script><h1>board<\/h1>$/, 'no <head>: the watcher goes first, on the same line');
  const err = { kind: 'error', message: "TypeError: Cannot read properties of undefined (reading 'map')", source: '/', line: 42, col: 7, stack: 'TypeError: x\n    at render (/:42:7)', page: '/?secret=1', browser: 'Chrome' };
  for (const who of ['vi@acme.com', 'vi@acme.com', 'ed@acme.com']) assert.equal((await inApp('board', 'POST', '/_shed/problems', who, err)).status, 204);
  await inApp('board', 'POST', '/_shed/problems', 'ed@acme.com', { kind: 'load', message: "Couldn't load script https://esm.sh/nope", page: '/', browser: 'Safari (phone)' });
  await inApp('board', 'POST', '/_shed/problems', 'ed@acme.com', { kind: 'nonsense', message: 'ignored' });
  // People who can't open the app can't report into it.
  assert.equal((await inApp('board', 'POST', '/_shed/problems', 'eve@evil.com', err)).status, 403);
  const list = shed.store.problems('board', { version: shed.store.app('board').current_version });
  assert.equal(list.length, 2);
  assert.equal(list[0].count, 3);
  assert.equal(list[0].visitors, 2);
  assert.equal(list[0].page, '/', 'query strings are dropped');
  const out = await tool('owner@acme.com', 'app_problems', { app: 'board' });
  assert.match(out.text, /Script error: TypeError: Cannot read properties of undefined \(reading 'map'\)\n   at \/:42:7\n   3 times, 2 people, Chrome/);
  assert.match(out.text, /Failed to load: Couldn't load script https:\/\/esm\.sh\/nope/);
  assert.match((await tool('owner@acme.com', 'get_app', { app: 'board' })).text, /Problems in visitors' browsers on the live version: 2/);
  assert.ok((await tool('ed@acme.com', 'app_problems', { app: 'board' })).isError, 'editors can\'t read them');
  // A new version starts fresh; the old problems are still there on request.
  assert.equal((await api('POST', '/api/apps/board/deploy', 'owner@acme.com', { files: files({ 'index.html': '<!doctype html><html><head lang="en"><title>b</title></head><body>v2</body></html>' }) })).status, 200);
  const v2 = await inApp('board', 'GET', '/', 'vi@acme.com');
  assert.ok(v2.text.startsWith('<!doctype html><html>'), 'never before the doctype');
  assert.match(v2.text, /<head lang="en"><script src="\/_shed\/watch\.js"><\/script><title>/);
  assert.match((await tool('owner@acme.com', 'app_problems', { app: 'board' })).text, /No problems reported in board v\d+\. \(2 from earlier versions/);
  assert.match((await tool('owner@acme.com', 'app_problems', { app: 'board', all_versions: true })).text, /\[v\d+\]/);
  const js = await req('GET', `board.${base}`, '/_shed/watch.js');
  assert.match(js.text, /\/_shed\/problems/);
});

test('the app-wide "email new entries" switch moves to the creator\'s own row, once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-notify-move-'));
  try {
    const file = path.join(dir, 'shed.db');
    let s = openStore(file);
    const u = s.ensureUser('maker@acme.com');
    s.db.prepare("INSERT INTO apps (slug, name, owner_id, created_at, updated_at, settings) VALUES ('on', 'On', ?, 1, 1, '{\"notify\":true,\"embed\":[\"acme.com\"]}')").run(u.id);
    s.db.prepare("INSERT INTO apps (slug, name, owner_id, created_at, updated_at, settings) VALUES ('off', 'Off', ?, 1, 1, '{\"embed\":[\"acme.com\"]}')").run(u.id);
    s.db.close(); s.appDbs.closeAll();
    s = openStore(file);
    assert.deepEqual(s.notifyUserIds('on'), [u.id]);
    assert.deepEqual(s.notifyUserIds('off'), []);
    assert.equal(JSON.parse(s.app('on').settings).notify, undefined);
    assert.deepEqual(JSON.parse(s.app('on').settings).embed, ['acme.com']);
    s.db.close(); s.appDbs.closeAll();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
