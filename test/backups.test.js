// Continuous backups (replicate.js): what's written is in storage seconds later, and comes back exactly, to the moment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { diskBlobs } from '../src/blobs.js';
import { createReplicator, catalog, restoreDatabase, prune, readLog, needsLook } from '../src/replicate.js';

const DAY = 864e5;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'shed-bak-'));
function open(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS t (id INTEGER PRIMARY KEY, v TEXT)');
  return db;
}
const add = (db, n, v = 'x') => { db.exec('BEGIN'); const i = db.prepare('INSERT INTO t (v) VALUES (?)'); for (let k = 0; k < n; k++) i.run(v); db.exec('COMMIT'); };
const all = (file) => { const db = new DatabaseSync(file); try { return db.prepare('SELECT id, v FROM t ORDER BY id').all().map((r) => ({ ...r })); } finally { db.close(); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const gens = async (blobs, name = 'a') => (await catalog(blobs)).get(name)?.gens || [];
// Storage that can be switched off.
function flaky(dir) { const b = diskBlobs(dir); return { ...b, down: false, puts: 0, get: (k) => b.get(k), async put(...a) { if (this.down) throw new Error('storage is away'); this.puts++; return b.put(...a); } }; }
const opts = { flushMs: 1e6 }; // nothing ships until a test says so

test('a database comes back exactly, including through log restarts and a transaction that was given up', async () => {
  const dir = tmp(), blobs = diskBlobs(path.join(dir, 's')), file = path.join(dir, 'a.db');
  const rep = createReplicator({ blobs, ...opts, checkpointBytes: 100000 });
  const db = open(file); rep.attach('a', db, file);
  for (let i = 0; i < 30; i++) {
    add(db, 40, 'round ' + i + ' ' + 'y'.repeat(200));
    if (i === 10) { db.exec('PRAGMA cache_size = 5'); db.exec('BEGIN'); for (let k = 0; k < 3000; k++) db.prepare('INSERT INTO t (v) VALUES (?)').run('gone'.repeat(80)); db.exec('ROLLBACK'); }
    rep.touch('a');
    if (i % 3) assert.equal(await rep.flush(), true);
  }
  db.prepare('DELETE FROM t WHERE id % 7 = 0').run(); rep.touch('a');
  assert.equal(await rep.flush(), true);
  const [g] = await gens(blobs);
  assert.ok(new Set(g.wals.map((w) => w.epoch)).size > 2, 'the log restarted along the way');
  const back = path.join(dir, 'back', 'a.db');
  const r = await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back);
  assert.equal(r.whole, true);
  assert.deepEqual(all(back), all(file));
  assert.equal(all(back).some((x) => x.v.startsWith('gone')), false);
  db.close(); await rep.close();
});

test('a restart carries on where it was; a crash, or a change made by hand, starts a fresh copy and loses nothing', async () => {
  const dir = tmp(), blobs = diskBlobs(path.join(dir, 's')), file = path.join(dir, 'a.db'), back = path.join(dir, 'b.db');
  const check = async (what) => { await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back); assert.deepEqual(all(back), all(file), what); };
  let rep = createReplicator({ blobs, ...opts }), db = open(file);
  rep.attach('a', db, file); add(db, 5); rep.touch('a'); await rep.flush();
  // a clean stop and start
  add(db, 5); rep.detach('a'); db.close(); await rep.close(); await check('after a clean stop');
  rep = createReplicator({ blobs, ...opts }); db = open(file); rep.attach('a', db, file);
  add(db, 5); rep.touch('a'); await rep.flush();
  assert.equal((await gens(blobs)).length, 1, 'the same generation goes on'); await check('after a restart');
  // a crash: changes in the log that were never shipped, and no goodbye
  add(db, 5);
  const crashed = path.join(dir, 'crash'); fs.mkdirSync(crashed);
  for (const f of fs.readdirSync(dir)) if (f.startsWith('a.db')) fs.copyFileSync(path.join(dir, f), path.join(crashed, f));
  db.close(); await rep.close();
  const file2 = path.join(crashed, 'a.db');
  rep = createReplicator({ blobs, ...opts }); db = open(file2); rep.attach('a', db, file2);
  await rep.flush(); add(db, 1); rep.touch('a'); await rep.flush();
  await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back); assert.deepEqual(all(back), all(file2), 'after a crash');
  // another program folds the log while we run
  add(db, 3); const other = new DatabaseSync(file2); other.prepare('PRAGMA wal_checkpoint(PASSIVE)').get(); other.close();
  add(db, 2); rep.touch('a'); await rep.flush();
  await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back); assert.deepEqual(all(back), all(file2), 'after someone else folded the log');
  // and a change while we were off
  rep.detach('a'); db.close(); await rep.close();
  db = open(file2); add(db, 4); db.close();
  rep = createReplicator({ blobs, ...opts }); db = open(file2); rep.attach('a', db, file2); await rep.flush();
  await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back); assert.deepEqual(all(back), all(file2), 'after a change while off');
  db.close(); await rep.close();
});

test('back to a moment: before someone emptied the table', async () => {
  const dir = tmp(), blobs = diskBlobs(path.join(dir, 's')), file = path.join(dir, 'a.db'), back = path.join(dir, 'b.db');
  const rep = createReplicator({ blobs, ...opts }), db = open(file); rep.attach('a', db, file);
  add(db, 20); rep.touch('a'); await rep.flush();
  await wait(5); const moment = Date.now(); await wait(5);
  db.exec('DELETE FROM t'); rep.touch('a'); await rep.flush();
  const c = (await catalog(blobs)).get('a');
  await restoreDatabase(blobs, c, back, moment); assert.equal(all(back).length, 20);
  await restoreDatabase(blobs, c, back); assert.equal(all(back).length, 0);
  assert.equal(await restoreDatabase(blobs, c, back, moment - DAY), null, 'nothing that far back');
  db.close(); await rep.close();
});

test('storage away: serving goes on, the log stays bounded, and the backup catches up by itself', async () => {
  const dir = tmp(), blobs = flaky(path.join(dir, 's')), file = path.join(dir, 'a.db'), back = path.join(dir, 'b.db');
  const rep = createReplicator({ blobs, ...opts, maxQueueBytes: 50000, maxLogBytes: 200000, checkpointBytes: 20000 }), db = open(file);
  rep.attach('a', db, file); add(db, 5); rep.touch('a'); await rep.flush();
  blobs.down = true;
  for (let i = 0; i < 40; i++) { add(db, 50, 'z'.repeat(200)); rep.touch('a'); await rep.flush(5); }
  assert.ok(rep.status().failing === 1 && rep.status().behind_ms > 0 && rep.status().last_error, 'and it says so');
  assert.ok(fs.statSync(file + '-wal').size < 400000, 'the log did not grow without end');
  blobs.down = false;
  for (let i = 0; i < 50 && !(await rep.flush(200) && !rep.status().behind_ms); i++) { add(db, 1); rep.touch('a'); }
  assert.equal(rep.status().failing, 0);
  add(db, 1); rep.touch('a'); await rep.flush();
  await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back); assert.deepEqual(all(back), all(file));
  db.close(); await rep.close();
});

test('a missing piece stops the restore at the last moment it can be sure of, and says so', async () => {
  const dir = tmp(), blobs = diskBlobs(path.join(dir, 's')), file = path.join(dir, 'a.db'), back = path.join(dir, 'b.db');
  const rep = createReplicator({ blobs, ...opts }), db = open(file); rep.attach('a', db, file); await rep.flush();
  for (let i = 0; i < 4; i++) { add(db, 10); rep.touch('a'); await rep.flush(); }
  const [g] = await gens(blobs); assert.equal(g.wals.length, 4);
  await blobs.remove(g.wals.sort((a, b) => a.offset - b.offset)[2].key);
  const r = await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back);
  assert.equal(r.whole, false); assert.equal(all(back).length, 20);
  db.close(); await rep.close();
});

test('old copies and deleted apps go after the days we keep, and nothing needed goes', async () => {
  const dir = tmp(), blobs = diskBlobs(path.join(dir, 's')), file = path.join(dir, 'a.db'), file2 = path.join(dir, 'd.db'), back = path.join(dir, 'b.db');
  const rep = createReplicator({ blobs, ...opts, generationMs: -1 }), db = open(file), gone = open(file2);
  rep.attach('a', db, file); rep.attach('apps/gone', gone, file2);
  add(gone, 3); rep.touch('apps/gone');
  for (let i = 0; i < 4; i++) { add(db, 2); rep.touch('a'); await rep.flush(); await wait(3); }
  rep.forget('apps/gone'); gone.close(); await wait(30);
  assert.ok((await gens(blobs)).length >= 3);
  assert.equal(await prune(blobs, { keepDays: 5 }), 0, 'nothing is old yet');
  const c = (await catalog(blobs)).get('apps/gone');
  assert.equal(await restoreDatabase(blobs, c, back), null, 'a deleted app does not come back by itself');
  assert.ok(await restoreDatabase(blobs, c, back, c.deleted[0] - 1), 'but can, while we keep it');
  assert.ok(await prune(blobs, { keepDays: 5, now: Date.now() + 6 * DAY }) > 0);
  assert.equal((await gens(blobs)).length, 1, 'the newest copy stays, however old');
  assert.equal((await catalog(blobs)).has('apps/gone'), false, 'the deleted app is gone for good');
  await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back); assert.deepEqual(all(back), all(file));
  db.close(); await rep.close();
});

test('the log is read only up to its last finished transaction', () => {
  const dir = tmp(), file = path.join(dir, 'a.db'), db = open(file);
  db.exec('PRAGMA wal_autocheckpoint = 0; PRAGMA cache_size = 5'); add(db, 1);
  const before = readLog(file + '-wal');
  db.exec('BEGIN'); for (let k = 0; k < 2000; k++) db.prepare('INSERT INTO t (v) VALUES (?)').run('q'.repeat(300));
  assert.ok(fs.statSync(file + '-wal').size > before.end * 2, 'unfinished pages are in the file');
  assert.equal(readLog(file + '-wal').end, before.end);
  db.exec('ROLLBACK'); db.close();
});

test('handing a database to another thread: one writer of its backup at a time, even with storage away', async () => {
  const dir = tmp(), blobs = flaky(path.join(dir, 's')), file = path.join(dir, 'a.db'), back = path.join(dir, 'b.db');
  const one = createReplicator({ blobs, ...opts }), two = createReplicator({ blobs, ...opts });
  let db = open(file); one.attach('a', db, file); add(db, 10); one.touch('a'); await one.flush();
  blobs.down = true;
  add(db, 10); one.touch('a'); one.detach('a'); db.close();
  await one.release('a', 50);
  assert.deepEqual({ dbs: one.status().databases, failing: one.status().failing }, { dbs: 0, failing: 0 }, 'it has let go');
  db = open(file); two.attach('a', db, file); add(db, 10);
  blobs.down = false; two.touch('a');
  assert.equal(await two.flush(), true);
  assert.equal((await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back)).whole, true);
  assert.equal(all(back).length, 30);
  db.close(); await one.close(); await two.close();
});

test('what people delete ages out of the backup even if the app is never touched again', async () => {
  const dir = tmp(), blobs = diskBlobs(path.join(dir, 's')), file = path.join(dir, 'a.db');
  let rep = createReplicator({ blobs, ...opts, generationMs: 500 });
  let db = open(file); rep.attach('a', db, file); add(db, 5); rep.touch('a'); await rep.flush();
  db.exec('DELETE FROM t'); rep.touch('a'); await rep.flush(); rep.detach('a'); db.close(); await rep.close();
  assert.equal(await needsLook(file, 1e9), false); await wait(550); assert.equal(await needsLook(file, 500), true);
  rep = createReplicator({ blobs, ...opts, generationMs: 500 });
  db = open(file); rep.attach('a', db, file); await rep.flush();
  assert.equal((await gens(blobs)).length, 2, 'a fresh copy, without them');
  rep.detach('a'); db.close(); await rep.close();
  await prune(blobs, { now: Date.now() + 5 * DAY + 1000 });
  const left = await gens(blobs); assert.equal(left.length, 1); assert.equal(left[0].wals.length, 0);
  await wait(550); assert.equal(await needsLook(file, 500), false, 'and then it is left alone');
});

test('a disk too full for a fresh copy: nothing is skipped, and the next copy has it all', async () => {
  const dir = tmp(), blobs = diskBlobs(path.join(dir, 's')), file = path.join(dir, 'a.db'), back = path.join(dir, 'b.db');
  const rep = createReplicator({ blobs, ...opts, generationMs: 30 }), db = open(file); rep.attach('a', db, file);
  add(db, 5); rep.touch('a'); await rep.flush(); await wait(40);
  const copy = fs.copyFileSync; fs.copyFileSync = () => { throw new Error('ENOSPC'); };
  add(db, 5); rep.touch('a'); await rep.flush(); fs.copyFileSync = copy;
  add(db, 5); rep.touch('a'); await rep.flush();
  assert.equal((await restoreDatabase(blobs, (await catalog(blobs)).get('a'), back)).whole, true);
  assert.deepEqual(all(back), all(file));
  db.close(); await rep.close();
});
