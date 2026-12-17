// The storage layer when there's a lot of it: one app can't fill the disk, room that's freed comes back, and apps nobody
// uses move to object storage and return whole, without anyone noticing more than a moment's wait.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { createAppData } from '../src/appdata.js';
import { diskBlobs } from '../src/blobs.js';
import { createReplicator } from '../src/replicate.js';
import { cool, warm, noteOf } from '../src/cold.js';

let shed, port, base, dataDir, level = 0.1;
const logs = [], bucket = () => path.join(dataDir, '..', path.basename(dataDir) + '-bucket');
async function start() {
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, log: () => {}, logLine: (l) => logs.push(JSON.parse(l)), requestLog: false, sendEmail: () => {}, backups: { dir: bucket() }, backupFlushMs: 100, offload: true, coldAfterMs: 0 });
  shed.telemetry.diskUsage = () => ({ ratio: level, files: 0, freeBytes: 1e9, totalBytes: 1e10 });
  await shed.listen(port, '127.0.0.1');
}
before(async () => {
  port = 29990 + (process.pid % 1000); base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-store-'));
  await start();
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(bucket(), { recursive: true, force: true }); });
function req(method, host, p, headers = {}, body) {
  return new Promise((res, rej) => {
    const d = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(d ? { 'content-type': 'application/json', 'content-length': d.length } : {}), ...headers } }, (x) => {
      const c = []; x.on('data', (b) => c.push(b)); x.on('end', () => { const text = Buffer.concat(c).toString(); let json = null; try { json = JSON.parse(text); } catch { /* a page */ } res({ status: x.statusCode, text, json }); });
    });
    r.on('error', rej); r.end(d);
  });
}
const cli = () => ({ authorization: 'Bearer ' + shed.store.createSession(shed.store.ensureUser('o@acme.com').id, 'cli') });
const deploy = async (slug, text) => { const r = await req('POST', base, `/api/apps/${slug}/deploy`, cli(), { files: [{ path: 'index.html', data: Buffer.from(`<h1>${text}</h1>`).toString('base64') }] }); assert.equal(r.status, 200, r.text); };
const as = (slug) => ({ cookie: 'shed_app=' + shed.store.createSession(shed.store.ensureUser('o@acme.com').id, 'app', slug), 'x-shed': '1' });
const db = (slug, method, p, body) => req(method, `${slug}.${base}`, '/_shed/db/' + p, as(slug), body);
const file = (slug) => path.join(dataDir, 'apps', slug, 'data.db');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const squeeze = async (o = {}) => { level = 0.9; try { await shed.makeRoom({ idleMs: -1, ...o }); } finally { level = 0.1; } };

test('each app has a database of its own, in a file of its own', async () => {
  for (const a of ['one', 'two']) { await deploy(a, a); assert.equal((await db(a, 'POST', 'notes', { in: a })).status, 201); }
  assert.ok(fs.existsSync(file('one')) && fs.existsSync(file('two')));
  assert.deepEqual((await db('one', 'GET', 'notes')).json.records.map((r) => r.in), ['one']);
});

test('one entry changed over and over keeps its undo, and can\'t fill the disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-hist-')), d = createAppData({ appsDir: dir });
  const big = 'x'.repeat(250000);
  for (let i = 0; i < 400; i++) d.putRecord('a', 'c', 'one', { v: big + i }, 'a@x.com'); // 100 MB of changes
  d.closeAll();
  assert.ok(fs.statSync(path.join(dir, 'a/data.db')).size < 16 * 1048576);
  const h = d.history('a', { limit: 5 });
  assert.equal(h[0].before.v, big + 398, 'the newest changes are the ones kept');
  // With room for it (the app's own limit), emptying a big app can be undone whole.
  d.historyCap('b', 30 * 1048576);
  d.appTx('b', () => { for (let i = 0; i < 20000; i++) d.putRecord('b', 'c', 'k' + i, { v: 'y'.repeat(900) }, 'a@x.com'); });
  const del = d.appTx('b', () => { let n = 0; for (let i = 0; i < 20000; i++) n += d.deleteRecord('b', 'c', 'k' + i, 'a@x.com'); return n; });
  assert.equal(del, 20000); assert.equal(d.history('b', { limit: 1000 }).filter((x) => x.before).length, 1000);
  // And the room deleted entries took is given back once their history has gone.
  d.appDb('b').exec('DELETE FROM history'); assert.ok(d.compact('b') > 10 * 1048576); assert.equal(d.compact('b'), 0);
  d.closeAll(); assert.ok(fs.statSync(path.join(dir, 'b/data.db')).size < 1048576);
  fs.rmSync(dir, { recursive: true });
});

test('apps nobody uses leave a full disk, and come back whole when someone does', async () => {
  for (let i = 0; i < 5; i++) { const a = 'cold' + i; await deploy(a, a + ' v1'); await deploy(a, a + ' v2'); for (let k = 0; k < 20; k++) await db(a, 'POST', 'notes', { k }); }
  await sleep(400); await shed.look();
  await shed.makeRoom({ idleMs: -1 }); assert.ok(fs.existsSync(file('cold0')), 'with room on the disk, nothing moves');
  await squeeze();
  for (let i = 0; i < 5; i++) {
    const a = 'cold' + i;
    assert.ok(!fs.existsSync(file(a)) && fs.existsSync(noteOf(file(a))), a + ' left');
    assert.deepEqual(fs.readdirSync(path.join(dataDir, 'apps', a)), ['data.db-cold'], 'a note is all that stays');
  }
  // Many people come back at once, reading and writing: one fetch, and nobody sees an error or an empty app.
  const r = await Promise.all(Array.from({ length: 30 }, (_, k) => (k % 3 ? db('cold0', 'GET', 'notes') : db('cold0', 'POST', 'late', { k }))));
  for (const x of r) assert.ok([200, 201].includes(x.status), x.text);
  for (const x of r) if (x.status === 200) assert.equal(x.json.records.length, 20);
  assert.equal((await db('cold0', 'GET', 'late')).json.records.length, 10);
  assert.equal(logs.filter((l) => l.msg === 'data_fetched' && l.db === 'apps/cold0').length, 1);
  await req('POST', base, '/api/apps/cold1/share', cli(), { public_role: 'viewer' });
  assert.match((await req('GET', `cold1.${base}`, '/')).text, /cold1 v2/);
  assert.equal((await req('POST', base, '/api/apps/cold1/rollback', cli(), { version: 1 })).status, 200);
  assert.match((await req('GET', `cold1.${base}`, '/')).text, /cold1 v1/);
  // Again and again, with changes in between: nothing is lost on the way.
  for (let round = 0; round < 4; round++) {
    await sleep(150); await squeeze(); assert.ok(!fs.existsSync(file('cold0')));
    assert.equal((await db('cold0', 'GET', 'late')).json.records.length, 10 + round);
    assert.equal((await db('cold0', 'POST', 'late', { round })).status, 201);
  }
  assert.ok(!logs.some((l) => ['cell_restart', 'code_differs', 'data_incomplete'].includes(l.msg)));
});

test('an app in use stays, and requests during a move just wait', async () => {
  let stop = false, n = 0;
  const busy = (async () => { while (!stop) { const r = await db('cold2', 'POST', 'live', { n }); assert.equal(r.status, 201, r.text); n++; } })();
  await sleep(50);
  await squeeze({ idleMs: 60e3 }); assert.ok(fs.existsSync(file('cold2')), 'used a moment ago');
  for (let i = 0; i < 5; i++) await squeeze();
  stop = true; await busy;
  assert.equal((await db('cold2', 'GET', 'live?agg=%7B%7D')).json.count, n);
});

test('storage away: an app that left can\'t open, says so, and is never mistaken for an empty one', async () => {
  await squeeze(); fs.renameSync(bucket(), bucket() + '-x');
  const r = await db('cold3', 'GET', 'notes'); assert.equal(r.status, 503); assert.match(r.json.error, /Nothing is lost/);
  assert.equal((await db('cold3', 'POST', 'notes', { a: 1 })).status, 503);
  assert.ok(!fs.existsSync(file('cold3')));
  fs.rmSync(bucket(), { recursive: true, force: true }); fs.renameSync(bucket() + '-x', bucket());
  assert.equal((await db('cold3', 'GET', 'notes')).json.records.length, 20);
});

test('deleted while away: gone, and the next app by that name starts empty', async () => {
  await squeeze(); assert.equal((await req('DELETE', base, '/api/apps/cold4', cli())).status, 200);
  await deploy('cold4', 'new'); assert.deepEqual((await db('cold4', 'GET', 'notes')).json.records, []);
});

test('after a restart, and after cleaning out old backups, an app that left still comes back', async () => {
  await squeeze(); await shed.close(); await start(); await shed.look();
  const { prune } = await import('../src/replicate.js');
  await prune(diskBlobs(path.join(bucket(), '.')), { now: Date.now() + 100 * 864e5 });
  assert.equal((await db('cold3', 'GET', 'notes')).json.records.length, 20);
});

test('a full disk refuses new data, not reading or deleting, and the health check stays up', async () => {
  const id = (await db('one', 'POST', 'notes', { a: 1 })).json.id;
  shed.cfg.offload = false; level = 0.99; await sleep(2100);
  assert.equal((await db('one', 'POST', 'notes', { a: 2 })).status, 507);
  assert.equal((await db('one', 'GET', 'notes')).status, 200); assert.equal((await db('one', 'DELETE', 'notes/' + id)).status, 200);
  const h = await req('GET', base, '/healthz'); assert.equal(h.status, 200); assert.equal(h.json.disk_full, true);
  shed.cfg.offload = true; level = 0.1; await sleep(150);
});

test('a database leaves only if storage has every byte of it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-cool-')), blobs = diskBlobs(path.join(dir, 's')), appsDir = path.join(dir, 'apps'), f = path.join(appsDir, 'a/data.db');
  const rep = createReplicator({ blobs, flushMs: 1e6 }), d = createAppData({ appsDir, onOpen: (s, x, y) => rep.attach('apps/' + s, x, y), onClose: (s) => rep.detach('apps/' + s) });
  d.putRecord('a', 'c', '1', { v: 1 }, null); rep.touch('apps/a');
  assert.ok((await cool(blobs, 'apps/a', f)).why, 'open, and not backed up yet');
  d.close('a'); assert.equal(await rep.stored('apps/a'), true);
  const bytes = fs.readFileSync(f), bad = Buffer.from(bytes); bad[bad.length - 1] ^= 1; const st = fs.statSync(f);
  fs.writeFileSync(f, bad); fs.utimesSync(f, st.atime, st.mtime);
  const s = JSON.parse(fs.readFileSync(f + '-backup')); const m = fs.statSync(f); fs.writeFileSync(f + '-backup', JSON.stringify({ ...s, mark: `${m.size}:${m.mtimeMs}` }));
  assert.equal((await cool(blobs, 'apps/a', f)).wrong, true); assert.ok(fs.existsSync(f));
  fs.writeFileSync(f, bytes); const m2 = fs.statSync(f); fs.writeFileSync(f + '-backup', JSON.stringify({ ...s, mark: `${m2.size}:${m2.mtimeMs}` }));
  assert.ok((await cool(blobs, 'apps/a', f)).freed > 0); assert.ok(!fs.existsSync(f));
  assert.throws(() => d.putRecord('a', 'c', '2', {}, null), /fetched first/);
  await warm(blobs, 'apps/a', f); assert.deepEqual(fs.readFileSync(f), bytes);
  await rep.close(); fs.rmSync(dir, { recursive: true });
});
