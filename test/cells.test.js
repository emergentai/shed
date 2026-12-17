// Cells (cells.js): apps' data on threads of their own. One app can't slow, break or inherit from another.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { cellCount } from '../src/cells.js';
import { backupStore } from '../src/blobs.js';
import { catalog, restoreDatabase } from '../src/replicate.js';
import { DatabaseSync } from 'node:sqlite';

let shed, port, base, dataDir;
const logs = [];
before(async () => {
  port = 20000 + (process.pid % 3000); // below the range other tests' ports come from
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-cells-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, log: () => {}, logLine: (l) => logs.push(JSON.parse(l)), requestLog: false, sendEmail: () => {}, cells: 1, queryMs: 1200, backups: { dir: path.join(dataDir, 'backups') }, backupFlushMs: 100, cellOpts: { window: 300, calm: 600 } });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
function req(method, host, p, headers = {}, body) {
  return new Promise((res, rej) => {
    const d = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const r = http.request({ agent, host: '127.0.0.1', port, method, path: p, headers: { host, ...(d ? { 'content-type': 'application/json', 'content-length': d.length } : {}), ...headers } }, (x) => {
      const c = []; x.on('data', (b) => c.push(b)); x.on('end', () => { const text = Buffer.concat(c).toString(); let j = null; try { j = JSON.parse(text); } catch { /* a page */ } res({ status: x.statusCode, headers: x.headers, text, json: j }); });
    });
    r.on('error', rej); if (d) r.write(d); r.end();
  });
}
const cli = () => ({ authorization: 'Bearer ' + shed.store.createSession(shed.store.ensureUser('o@acme.com').id, 'cli') });
const make = async (slug) => { const r = await req('POST', base, `/api/apps/${slug}/deploy`, cli(), { files: [{ path: 'index.html', data: Buffer.from('<h1>hi</h1>').toString('base64') }] }); assert.equal(r.status, 200, r.text); };
const as = (slug) => ({ cookie: 'shed_app=' + shed.store.createSession(shed.store.ensureUser('o@acme.com').id, 'app', slug), 'x-shed': '1' });
const db = (slug, method, p, body, ck = as(slug)) => req(method, `${slug}.${base}`, '/_shed/db/' + p, ck, body);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(20)) if (await f()) return true; return false; };
const heavy = 'notes?q=' + encodeURIComponent(JSON.stringify({ where: { $or: Array.from({ length: 10 }, (_, i) => ({ a: { contains: 'zz' + i } })) } }));
async function fill(slug, n) {
  for (let b = 0; b < n / 500; b++) assert.equal((await db(slug, 'POST', 'notes?many=1', Array.from({ length: 500 }, (_, i) => ({ a: 'lorem ipsum dolor '.repeat(16) + i })))).status, 201);
}

test('a greedy app is moved away from its neighbours, keeps working, and comes back when it calms down', async () => {
  await make('greedy'); await make('calm'); await fill('greedy', 10000);
  const g = as('greedy'), c = as('calm');
  let stop = false, writes = 0, bad = 0, why = '';
  const hogs = Array.from({ length: 3 }, async () => { while (!stop) { const r = await db('greedy', 'GET', heavy, undefined, g); if (r.status !== 200) { bad++; why = r.status + r.text; } } });
  const writer = (async () => { while (!stop) { { const r = await db('greedy', 'POST', 'log', { n: writes }, g); if (r.status === 201) writes++; else { bad++; why = r.status + r.text; } } } })();
  const neighbour = (async () => { while (!stop) { await db('calm', 'POST', 'x', { a: 1 }, c); await sleep(2); } })();
  assert.ok(await until(() => shed.cells.status().slow.includes('greedy')), 'it is moved to the cell for slow apps');
  const lat = []; for (let i = 0; i < 60; i++) { const t = performance.now(); assert.equal((await db('calm', 'GET', 'x?limit=5', undefined, c)).status, 200); lat.push(performance.now() - t); }
  lat.sort((a, b) => a - b);
  assert.ok(lat[30] < 25, `the neighbour answers quickly (${lat[30].toFixed(1)} ms)`);
  stop = true; await Promise.all([...hogs, writer, neighbour]);
  assert.equal(bad, 0, 'nothing failed while it moved: ' + why);
  assert.equal((await db('greedy', 'GET', 'log?agg=%7B%7D')).json.count, writes, 'and no write was lost');
  assert.deepEqual(shed.cells.status().slow.filter((s) => s !== 'greedy'), [], 'and only the greedy one moved');
  assert.ok(await until(() => !shed.cells.status().slow.length), 'it comes back');
  assert.equal((await db('greedy', 'GET', 'log?agg=%7B%7D')).json.count, writes);
  // It changed threads twice with its backup running. The backup still has all of it, and neither thread fell over.
  assert.deepEqual(logs.filter((l) => l.msg === 'cell_restart'), []);
  await sleep(600);
  const blobs = backupStore({ dir: path.join(dataDir, 'backups') }), copy = path.join(dataDir, 'restored.db');
  assert.equal((await restoreDatabase(blobs, (await catalog(blobs)).get('apps/greedy'), copy)).whole, true);
  const back = new DatabaseSync(copy); assert.equal(back.prepare("SELECT COUNT(*) AS n FROM records WHERE collection = 'log'").get().n, writes); back.close();
});

test('a query that would run too long is stopped and says what to do', async () => {
  await fill('greedy', 30000);
  const q = 'notes?q=' + encodeURIComponent(JSON.stringify({ where: { $or: Array.from({ length: 20 }, (_, i) => ({ $or: Array.from({ length: 10 }, (_, k) => ({ a: { contains: `zz${i}-${k}` } })) })) } }));
  const t = performance.now(), r = await db('greedy', 'GET', q);
  assert.equal(r.status, 400); assert.match(r.json.error, /too much data/);
  assert.ok(performance.now() - t < 6000);
  assert.equal((await db('greedy', 'GET', 'notes?limit=1')).status, 200, 'the app carries on');
});

test('a cell that dies takes only its own requests with it, and nothing that was saved', async () => {
  await make('safe');
  for (let i = 0; i < 20; i++) assert.equal((await db('safe', 'POST', 'x', { i })).status, 201);
  const during = Array.from({ length: 10 }, () => db('safe', 'GET', 'x'));
  shed.cells._kill(0);
  for (const r of await Promise.all(during)) assert.ok([200, 503].includes(r.status), r.text);
  assert.ok(await until(async () => (await db('safe', 'GET', 'x')).status === 200), 'it starts again');
  assert.equal((await db('safe', 'GET', 'x')).json.records.length, 20);
  assert.equal((await req('GET', base, '/healthz')).status, 200);
  assert.ok(logs.some((l) => l.msg === 'cell_restart'));
});

test('a deleted app\'s data never reaches the next app by that name, even with writes on their way', async () => {
  for (let round = 0; round < 5; round++) {
    await make('reused');
    const ck = as('reused');
    assert.equal((await db('reused', 'POST', 'secrets', { s: 'mine' }, ck)).status, 201);
    const flying = Array.from({ length: 20 }, () => db('reused', 'POST', 'secrets', { s: 'late' }, ck));
    const del = req('DELETE', base, '/api/apps/reused', cli());
    const again = del.then(() => make('reused'));
    for (const r of await Promise.all(flying)) assert.ok([201, 302, 401, 404].includes(r.status), r.status + r.text);
    assert.equal((await del).status, 200); await again;
    assert.deepEqual((await db('reused', 'GET', 'secrets')).json.records, []);
    assert.equal(shed.store.countRecords('reused'), 0);
    assert.equal((await req('DELETE', base, '/api/apps/reused', cli())).status, 200);
  }
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'apps')).filter((f) => f.startsWith('.')), [], 'nothing left behind');
});

test('many people voting at once all count, and the counts agree', async () => {
  await make('poll');
  const ck = as('poll');
  await db('poll', 'PUT', 'votes/tacos', { n: 0 }, ck);
  await Promise.all(Array.from({ length: 200 }, () => db('poll', 'PATCH', 'votes/tacos', { n: { $inc: 1 } }, ck)));
  assert.equal((await db('poll', 'GET', 'votes/tacos', undefined, ck)).json.n, 200);
  await Promise.all(Array.from({ length: 50 }, (_, i) => db('poll', 'POST', 'log', { i }, ck)));
  assert.equal(shed.store.countRecords('poll'), 51);
});

test('SHED_CELLS: a number or auto, and nothing else', () => {
  assert.equal(cellCount('auto', 1), 1); assert.equal(cellCount(undefined, 2), 1); assert.equal(cellCount('auto', 32), 8); assert.equal(cellCount('0'), 0); assert.equal(cellCount(3), 3);
  assert.throws(() => cellCount('lots')); assert.throws(() => cellCount(-1));
});
