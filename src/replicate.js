// Continuous backups. Every database on this server (accounts in shed.db, and one per app) is copied to object storage
// a few seconds after it changes, so losing the machine or its disk loses seconds, not a day. It also means an app
// isn't tied to a disk: its database can be rebuilt anywhere, as it was at any moment in the last few days.
//
// How: SQLite writes every change to the end of a log (the WAL) before it reaches the database file. We keep one full
// copy of the database, then ship each new stretch of its log. To restore, put the copy back, replay the logs
// in order, and let SQLite itself check and apply them.
//
// In object storage, for the database `name` ("shed", or "apps/<app>"):
//   db/<name>/<generation>/base-<ms>.gz                      the full copy a generation starts with
//   db/<name>/<generation>/wal-<epoch>-<offset>-<ms>.gz      the log's bytes from <offset>; a new epoch each time the log restarts
//   db/<name>/deleted-<ms>                                   the app was deleted then
//
// The thread that holds a database open is the only one that writes to it, and it captures the log synchronously,
// between writes. That's why this is short: a separate process has to do a great deal of work to get the same certainty.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createGzip, createGunzip, gzip as gzipCb } from 'node:zlib';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
const gzip = promisify(gzipCb);
const DAY = 864e5;
const pad = (n, w) => String(n).padStart(w, '0');

// The log's bytes from `from` up to its last finished transaction. Pages past that are from a transaction that was
// given up, and SQLite will write over them, so they're never shipped.
export function readLog(file, from = 0) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const size = fs.fstatSync(fd).size;
    if (size < 32 || size <= from) return null;
    const head = Buffer.alloc(32); fs.readSync(fd, head, 0, 32, 0);
    const salt = head.subarray(16, 24), frame = 24 + head.readUInt32BE(8);
    const at = Math.max(32, from), buf = Buffer.alloc(size - at);
    fs.readSync(fd, buf, 0, buf.length, at);
    let end = 0;
    for (let o = 0; o + frame <= buf.length; o += frame) {
      if (!buf.subarray(o + 8, o + 16).equals(salt)) break;
      if (buf.readUInt32BE(o + 4)) end = o + frame; // a commit: the database's size in pages, or 0 mid-transaction
    }
    if (!end) return null;
    return { bytes: from ? buf.subarray(0, end) : Buffer.concat([head, buf.subarray(0, end)]), end: at + end, salt: salt.toString('hex') };
  } finally { fs.closeSync(fd); }
}
const logSalt = (file) => { try { const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(24); return fs.readSync(fd, b, 0, 24, 0) === 24 ? b.subarray(16, 24).toString('hex') : null; } finally { fs.closeSync(fd); } } catch { return null; } };
export const freeBytes = (f) => { try { const s = fs.statfsSync(path.dirname(f)); return s.bavail * s.bsize; } catch { return Infinity; } };
const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };

// opts: { blobs, flushMs, checkpointBytes, maxLogBytes, maxQueueBytes, generationMs, log(level, msg, fields), onStatus(status) }
export function createReplicator({ blobs, flushMs = 5000, checkpointBytes = 4 * 1048576, maxLogBytes = 64 * 1048576, maxQueueBytes = 32 * 1048576, generationMs = DAY, log = () => {}, onStatus = () => {} }) {
  const all = new Map(); // name -> entry
  const changed = new Map(); // name -> when its oldest unseen change happened, at the latest
  // Each fresh copy takes as much disk as its database until it's stored, so only a few wait at a time.
  const MAX_COPIES = 8;
  let copies = 0, more = false, failing = 0, lastError = null, shipped = 0, stopped = false;

  const stateFile = (e) => e.file + '-backup';
  const fileMark = (f) => { try { const s = fs.statSync(f); return `${s.size}:${s.mtimeMs}`; } catch { return null; } };
  // What's safely stored, so a restart carries on where it was. If it doesn't match the disk exactly, we start a new
  // generation with a fresh copy: always safe, only slower.
  const save = (e, s) => { try { fs.writeFileSync(stateFile(e), JSON.stringify(s)); } catch (err) { log('warn', 'backup_state', { db: e.name, error: err.message }); } };

  // always: look at it every time, for a database whose writes nobody reports with touch() (shed.db).
  function attach(name, db, file, { always = false } = {}) {
    let e = all.get(name);
    if (e && !e.dead) { e.db = db; db.exec('PRAGMA wal_autocheckpoint = 0'); return; }
    e = { name, db, file, gen: null, genAt: 0, epoch: 0, cursor: 0, salt: null, baseBytes: 0, genBytes: 0, queue: [], queued: 0, running: null, since: null, always };
    all.set(name, e);
    let s = null;
    try { s = JSON.parse(fs.readFileSync(stateFile(e), 'utf8')); } catch { /* never backed up */ }
    const onDisk = logSalt(file + '-wal');
    const same = s && (s.salt ? s.salt === onDisk && sizeOf(file + '-wal') >= s.cursor : s.mark === fileMark(file));
    for (const f of fs.readdirSync(path.dirname(file))) if (f.startsWith(path.basename(file) + '-base-')) fs.rmSync(path.join(path.dirname(file), f), { force: true });
    if (same) Object.assign(e, { gen: s.gen, genAt: s.genAt, epoch: s.epoch, cursor: s.cursor, salt: s.salt, genBytes: s.genBytes || 0, baseBytes: s.baseBytes || 0, mark: s.mark });
    db.exec('PRAGMA wal_autocheckpoint = 0'); // only we fold the log into the database, and only once it's captured
    touch(name);
  }
  const touch = (name) => { if (!changed.has(name)) changed.set(name, Date.now()); };

  // The log folded into the database, and emptied. False if something else is reading it: we try again next time.
  function fold(e) {
    try {
      if (e.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy) return false;
    } catch { return false; }
    e.epoch++; e.cursor = 0; e.salt = null;
    e.mark = fileMark(e.file);
    return true;
  }
  function put(e, item, since) { e.queue.push({ ...item, at: Date.now() }); e.queued += item.bytes?.length || 0; e.since ??= since; drain(e); }

  // Takes what changed since last time, and says whether that was all of it. Synchronous, so no write can slip in between.
  function capture(e, since = Date.now(), closing = false) {
    const wal = e.file + '-wal';
    // Someone else emptied the log and it started again (a tool run by hand, a reader in the way when we folded it):
    // what's in between is in the database file, so take a fresh copy.
    if (!e.gen || (e.salt && logSalt(wal) !== e.salt)) return startGeneration(e, since, closing);
    const old = Date.now() - e.genAt > generationMs || e.genBytes > Math.max(16 * 1048576, 2 * e.baseBytes);
    // Also when nothing new was written: what people deleted is still in the old copy, and that has to age out.
    if (old && !e.queue.length && (e.genBytes || readLog(wal, e.cursor))) return startGeneration(e, since, closing);
    if (e.queued > maxQueueBytes) {
      // Storage has been away a long time. The log waits on disk; past maxLogBytes we fold it and start over
      // with a fresh copy, because serving people comes before backing up.
      if (sizeOf(wal) > maxLogBytes && fold(e)) { e.gen = null; for (const it of e.queue.splice(1)) if (it.kind === 'base') { copyDone(); fs.rmSync(it.copy, { force: true }); } e.queued = e.queue[0].bytes?.length || 0; }
      return false;
    }
    const got = readLog(wal, e.cursor);
    if (got) {
      put(e, { kind: 'wal', gen: e.gen, epoch: e.epoch, offset: e.cursor, bytes: got.bytes, end: got.end, salt: got.salt }, since);
      e.cursor = got.end; e.salt = got.salt; e.genBytes += got.bytes.length;
    }
    if (sizeOf(wal) > checkpointBytes) fold(e);
    return true;
  }
  function startGeneration(e, since, closing) {
    if (copies >= MAX_COPIES && !closing) { more = true; return false; }
    if (freeBytes(e.file) < 1.5 * sizeOf(e.file)) throw new Error('there isn\'t enough free disk to copy it');
    if (!fold(e)) return false;
    e.gen = null; // what was folded was never shipped, so only a fresh copy will do, now or next time
    const gen = Date.now().toString(36).padStart(9, '0') + '-' + randomBytes(3).toString('hex'), copy = `${e.file}-base-${gen}`;
    try { fs.copyFileSync(e.file, copy, fs.constants.COPYFILE_FICLONE); } catch (err) { fs.rmSync(copy, { force: true }); throw err; } // a full disk
    copies++;
    Object.assign(e, { gen, genAt: Date.now(), epoch: 0, cursor: 0, salt: null, baseBytes: sizeOf(copy), genBytes: 0 });
    put(e, { kind: 'base', gen, copy }, since);
    return true;
  }

  async function upload(e, it) {
    if (it.kind === 'base') {
      const gz = it.copy + '.gz';
      try {
        await pipeline(fs.createReadStream(it.copy), createGzip({ level: 4 }), fs.createWriteStream(gz));
        const size = sizeOf(gz);
        const body = (await fsp.open(gz)).createReadStream(); // opened first, so a file that's gone is an error here, where it's caught
        body.on('error', () => { /* put() reports it */ });
        await blobs.put(`db/${e.name}/${it.gen}/base-${it.at}.gz`, body, { size, type: 'application/gzip' });
        shipped += size;
      } finally { await fsp.rm(gz, { force: true }); }
      await fsp.rm(it.copy, { force: true });
    } else {
      const body = await gzip(it.bytes);
      await blobs.put(`db/${e.name}/${it.gen}/wal-${pad(it.epoch, 8)}-${pad(it.offset, 12)}-${it.at}.gz`, body, { size: body.length, type: 'application/gzip' });
      shipped += body.length;
    }
  }
  const copyDone = () => { copies--; if (more && !stopped) { more = false; setTimeout(tick, 0).unref(); } };
  // An entry given up on: its copies go too.
  function giveUp(e) {
    e.dead = true; e.wake?.();
    for (const it of e.queue) if (it.kind === 'base') { copyDone(); fs.rmSync(it.copy, { force: true }); }
    e.queue = [];
  }
  function drain(e) {
    if (e.running) return e.running;
    return (e.running = (async () => {
      let wait = 500;
      while (e.queue.length && !e.dead) {
        const it = e.queue[0];
        try { await upload(e, it); if (e.failing) { e.failing = false; failing--; } wait = 500; }
        catch (err) {
          if (e.dead) break;
          if (!e.failing) { e.failing = true; failing++; log('warn', 'backup', { db: e.name, error: err.message }); }
          lastError = err.message;
          if (stopped) break;
          await new Promise((r) => { const t = setTimeout(r, wait); t.unref(); e.wake = r; });
          wait = Math.min(wait * 2, 60e3);
          continue;
        }
        if (e.dead) break;
        if (e.queue[0] !== it) continue;
        if (it.kind === 'base') copyDone();
        e.queue.shift(); e.queued = Math.max(0, e.queued - (it.bytes?.length || 0));
        e.since = e.queue[0]?.at ?? null;
        if (it.gen !== e.gen) continue; // an older generation's: what we carry on from is the new one
        const common = { gen: it.gen, genAt: e.genAt, genBytes: e.genBytes, baseBytes: e.baseBytes };
        if (it.kind === 'wal') save(e, { ...common, epoch: it.epoch, cursor: it.end, salt: it.salt });
        // Everything stored and the log empty: what's on disk is the database file alone.
        if (!e.queue.length && !e.cursor) save(e, { ...common, epoch: e.epoch, cursor: 0, salt: null, mark: e.mark });
      }
      e.running = null;
      if (!e.db && !e.queue.length && all.get(e.name) === e) all.delete(e.name);
    })());
  }

  function tick() {
    for (const e of all.values()) if (e.always && e.db) touch(e.name);
    for (const [name, at] of [...changed]) { // a copy: what isn't finished goes back in
      const e = all.get(name);
      changed.delete(name);
      if (!e) continue;
      try {
        if (e.db && !capture(e, at)) changed.set(name, at); // not all of it yet
      } catch (err) { lastError = err.message; log('error', 'backup_capture', { db: name, error: err.message }); changed.set(name, at); }
    }
    onStatus(status());
  }
  const timer = setInterval(tick, flushMs); timer.unref?.();

  // behind_ms: the age of the oldest change that isn't in storage yet.
  function status() {
    let oldest = Infinity, waiting = 0;
    for (const [name, at] of changed) if (all.has(name)) oldest = Math.min(oldest, at); // not looked at yet, or couldn't be
    for (const e of all.values()) if (e.since) { oldest = Math.min(oldest, e.since); waiting += e.queued; }
    return { databases: all.size, behind_ms: oldest === Infinity ? 0 : Date.now() - oldest, waiting_bytes: waiting, failing, last_error: failing ? lastError : null, shipped_bytes: shipped };
  }

  return {
    attach, touch, status,
    // Before a database is closed: take the last of its log and fold it, so closing changes nothing.
    detach(name) {
      const e = all.get(name);
      if (!e?.db) return;
      try { if (capture(e, changed.get(name), true) && fold(e)) { if (!e.queue.length) save(e, { gen: e.gen, genAt: e.genAt, genBytes: e.genBytes, baseBytes: e.baseBytes, epoch: e.epoch, cursor: e.cursor, salt: e.salt, mark: e.mark }); } }
      catch (err) { log('error', 'backup_capture', { db: name, error: err.message }); }
      e.db = null; changed.delete(name);
      if (!e.queue.length && !e.running) all.delete(name);
    },
    // After detach, before another thread takes the database over: wait for what's on its way, so only one of them
    // ever writes this database's backup. If storage is slow or away, let go; whoever is next starts with a fresh copy.
    async release(name, ms = 2000) {
      const e = all.get(name);
      if (!e?.running) return;
      let t;
      await Promise.race([e.running, new Promise((r) => { t = setTimeout(r, ms); })]);
      clearTimeout(t);
      if (all.get(name) !== e) return;
      giveUp(e); if (e.failing) failing--;
      all.delete(name);
      fs.rmSync(stateFile(e), { force: true });
    },
    // After detach: true once everything is stored, false if that takes longer than `ms`.
    async stored(name, ms = 60e3) {
      const e = all.get(name);
      if (!e) return true;
      let t;
      await Promise.race([e.running, new Promise((r) => { t = setTimeout(r, ms); })]);
      clearTimeout(t);
      return !all.has(name);
    },
    // The app was deleted: stop, and say so in storage. What's stored goes after keepDays (prune).
    forget(name) {
      const e = all.get(name);
      if (e) { giveUp(e); if (e.failing) failing--; all.delete(name); }
      changed.delete(name);
      blobs.put(`db/${name}/deleted-${Date.now()}`, Buffer.from('-'), { size: 1 }).catch((err) => log('warn', 'backup_forget', { db: name, error: err.message }));
    },
    // Everything captured so far, stored (or given up on after `ms`).
    async flush(ms = 8000) {
      tick();
      for (const e of all.values()) e.wake?.();
      let timer;
      await Promise.race([Promise.all([...all.values()].map((e) => e.running)), new Promise((r) => { timer = setTimeout(r, ms); })]);
      clearTimeout(timer);
      return ![...all.values()].some((e) => e.queue.length);
    },
    async close(ms = 8000) {
      const ok = await this.flush(ms);
      stopped = true; clearInterval(timer);
      for (const e of all.values()) e.wake?.();
      return ok;
    },
  };
}

// ------------------------------------------------------------------ reading it back
// What storage holds for each database: name -> { gens: [{ gen, base, baseAt, wals }], deleted: [ms] }
export async function catalog(blobs, under = '') {
  const out = new Map();
  const get = (name) => { let c = out.get(name); if (!c) out.set(name, (c = { gens: new Map(), deleted: [] })); return c; };
  for (const { key, size } of await blobs.list('db/' + under)) {
    const del = key.match(/^db\/(.+)\/deleted-(\d+)$/);
    if (del) { get(del[1]).deleted.push(Number(del[2])); continue; }
    const m = key.match(/^db\/(.+)\/([0-9a-z]+-[0-9a-f]+)\/(?:base-(\d+)|wal-(\d+)-(\d+)-(\d+))\.gz$/);
    if (!m) continue;
    const c = get(m[1]);
    let g = c.gens.get(m[2]);
    if (!g) c.gens.set(m[2], (g = { gen: m[2], started: parseInt(m[2], 36), base: null, wals: [], size: 0 }));
    g.size += size;
    if (m[3]) { g.base = key; g.baseAt = Number(m[3]); } else g.wals.push({ key, epoch: Number(m[4]), offset: Number(m[5]), at: Number(m[6]) });
  }
  for (const c of out.values()) c.gens = [...c.gens.values()].filter((g) => g.base || g.wals.length).sort((a, b) => a.started - b.started);
  return out;
}

// Whether a closed database needs opening for its backup's sake: it has none, its log was never shipped, or its copy is
// due for a new one (see capture).
export async function needsLook(file, generationMs = DAY) {
  const size = (f) => fsp.stat(f).then((s) => s.size, () => null);
  if (await size(file) === null) return false;
  if (await size(file + '-wal') > 0) return true;
  try { const s = JSON.parse(await fsp.readFile(file + '-backup', 'utf8')); return !!s.genBytes && Date.now() - s.genAt > generationMs; } catch { return true; }
}

// Rebuilds one database at `file`, as it was at `at` (ms). Returns { at, whole }: when its last change was
// stored, and false if part of the log was missing; also the last piece used and the next epoch. Null if there was nothing then.
export async function restoreDatabase(blobs, entry, file, at = Infinity) {
  const dead = entry ? Math.max(0, ...entry.deleted.filter((d) => d <= at)) : 0;
  const g = entry?.gens.filter((x) => x.base && x.baseAt <= at && x.started > dead).at(-1);
  if (!g) return null;
  const tmp = file + '-restoring', wal = tmp + '-wal';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const f of [tmp, wal, tmp + '-shm']) fs.rmSync(f, { force: true });
  const stream = await blobs.get(g.base);
  if (!stream) throw new Error(`The backup's copy is missing: ${g.base}`);
  await pipeline(stream, createGunzip(), fs.createWriteStream(tmp));
  const epochs = new Map();
  for (const w of g.wals.filter((x) => x.at <= at).sort((a, b) => a.epoch - b.epoch || a.offset - b.offset || a.at - b.at)) epochs.set(w.epoch, [...(epochs.get(w.epoch) || []), w]);
  let last = g.baseAt, whole = true, lastKey = g.base;
  for (const list of epochs.values()) {
    let have = 0;
    for (const w of list) {
      const s = w.offset === have ? await blobs.get(w.key) : null;
      if (!s) { whole = false; break; } // a gap: stop at the last moment we're sure of
      await pipeline(s, createGunzip(), fs.createWriteStream(wal, { flags: have ? 'a' : 'w' }));
      have = sizeOf(wal); last = w.at; lastKey = w.key;
    }
    if (have) { const db = new DatabaseSync(tmp); try { db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get(); } finally { db.close(); } }
    if (!whole) break;
  }
  const db = new DatabaseSync(tmp);
  try {
    const ok = db.prepare('PRAGMA integrity_check').get().integrity_check;
    if (ok !== 'ok') throw new Error(`The restored copy of ${path.basename(path.dirname(file))} is damaged: ${ok}`);
  } finally { db.close(); }
  for (const f of [wal, tmp + '-shm', file + '-wal', file + '-shm', file + '-backup']) fs.rmSync(f, { force: true });
  fs.renameSync(tmp, file);
  return { at: last, whole, last: lastKey, epoch: epochs.size ? Math.max(...epochs.keys()) + 1 : 0 };
}

// Deletes what's no longer needed to go back keepDays: generations another one replaced before then, and everything
// of an app deleted before then. Returns how many objects went.
// parts: look at the names starting with each of these in turn, so a list of millions is never in memory at once.
export async function prune(blobs, { keepDays = 5, now = Date.now(), parts = [''], seen = () => {} } = {}) {
  let n = 0;
  for (const part of parts) n += await prunePart(blobs, part, now - keepDays * DAY, seen);
  return n;
}
async function prunePart(blobs, part, limit, seen) {
  const gone = [];
  for (const [name, c] of await catalog(blobs, part)) {
    seen(name, c);
    const dead = Math.max(0, ...c.deleted.filter((d) => d < limit));
    const withBase = c.gens.filter((g) => g.base);
    for (const g of c.gens) {
      const replaced = withBase.find((x) => x.started > g.started && x.baseAt < limit);
      if (g.started < dead || replaced) gone.push(...(g.base ? [g.base] : []), ...g.wals.map((w) => w.key));
    }
    for (const d of c.deleted) if (d < limit) gone.push(`db/${name}/deleted-${d}`);
  }
  for (let i = 0; i < gone.length; i += 16) await Promise.all(gone.slice(i, i + 16).map((k) => blobs.remove(k)));
  return gone.length;
}
