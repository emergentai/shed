// Cells: where apps' data lives and is worked on. Each app belongs to one cell, which holds its database open and is
// the only thing that touches it. A cell is a thread, so:
// - one app's slow query never makes the sign-in page, or another cell's apps, wait;
// - a bigger machine (more cores) means more apps served at once;
// - the server asks a cell for things with plain messages and shares no memory with it. Moving a cell to another
//   machine changes how the message travels, not what's in it.
//
// Within a cell, apps take turns, the one that has used the least time going first. An app that keeps hogging its cell is moved to a cell for
// slow apps, where it only holds up others like it, and moved back when it calms down.
//
// With no cells (count 0: the library's default, and the tests') the same operations run on the server's own thread.
import { Worker } from 'node:worker_threads';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { HttpError } from './errors.js';
import fs from 'node:fs';
import { createCellOps } from './cell-ops.js';
import { cool, warm, noteOf } from './cold.js';

// How many requests one app may have waiting. Past this it's told to slow down, and nobody else notices.
const MAX_WAITING = 400;
// An app is slow when, in WINDOW_MS, it used more than SLOW_SHARE of a cell with operations over SLOW_OP_MS on average.
const WINDOW_MS = 2000, SLOW_SHARE = 0.2, SLOW_OP_MS = 20, CALM_MS = 5 * 60e3;

// SHED_CELLS: a number, or auto: a cell per core, less one for the server's own thread, at least 1 and at most 8.
export function cellCount(v, cores = os.availableParallelism()) {
  const s = String(v ?? 'auto').trim().toLowerCase();
  if (s === 'auto' || s === '') return Math.max(1, Math.min(8, cores - 1));
  const n = Number(s);
  if (!Number.isInteger(n) || n < 0 || n > 64) throw new Error(`SHED_CELLS is a number from 0 to 64, or auto. Got: ${v}`);
  return n;
}

// opts: { count, store, appsDir, pseudoKey, queryMs, backups (what replicate.js needs, or null), replicator (for count 0), log }
export function createCells({ count = 0, store, appsDir, pseudoKey, queryMs = 2000, backups = null, blobs = null, replicator = null, log = () => {}, window = WINDOW_MS, calm = CALM_MS }) {
  const gone = () => new HttpError(404, 'This app isn\'t here any more.');
  // Someone may have deleted the app, or made a new one by that name, while this request was on its way.
  const current = (app) => { const a = store.app(app.slug); return !!a && a.created_at === app.created_at && a.owner_id === app.owner_id; };
  const dropping = new Set();

  if (!count) {
    const run = createCellOps({ data: store.data, pseudoKey });
    const busy = new Map(); // app -> its database being fetched from storage, or taken to it (cold.js)
    const file = (slug) => store.data.appDbs.file(slug);
    const hold = (slug, fn) => { const p = fn().finally(() => busy.delete(slug)); busy.set(slug, p); return p; };
    const here = async (slug) => {
      while (busy.has(slug)) await busy.get(slug).catch(() => {});
      if (!fs.existsSync(file(slug)) && fs.existsSync(noteOf(file(slug)))) {
        try { await hold(slug, () => warm(blobs, 'apps/' + slug, file(slug), log)); }
        catch (e) { log('error', 'data_fetch', { app: slug, error: e.message }); throw new HttpError(503, 'Shed couldn\'t get this app\'s data just now. Nothing is lost. Try again in a minute.'); }
      }
    };
    return {
      count: 0,
      async call(app, op, args) {
        await here(app.slug);
        if (dropping.has(app.slug) || !current(app)) throw gone();
        try { return run(op, app.slug, args); } finally { replicator?.touch('apps/' + app.slug); }
      },
      async drop(slug) { dropping.add(slug); while (busy.has(slug)) await busy.get(slug).catch(() => {}); store.data.close(slug); replicator?.forget('apps/' + slug); },
      dropped(slug) { dropping.delete(slug); },
      async back(slugs) { for (const s of slugs) if (store.data.appDb(s, false)) replicator?.touch('apps/' + s); },
      async cool(slug) {
        if (!blobs || busy.has(slug) || dropping.has(slug) || !fs.existsSync(file(slug))) return { why: 'it has no data here' };
        return hold(slug, async () => {
          store.data.appDb(slug, false); store.data.compact(slug); replicator.touch('apps/' + slug); store.data.close(slug);
          return await replicator.stored('apps/' + slug) ? cool(blobs, 'apps/' + slug, file(slug)) : { why: 'its backup isn\'t complete yet' };
        });
      },
      async compact(slug) { await here(slug); const freed = store.data.compact(slug); if (freed) replicator?.touch('apps/' + slug); return { freed }; },
      status: () => ({ cells: [], slow: [], backups: replicator ? [replicator.status()] : [] }),
      async close() { store.data.closeAll(); },
    };
  }

  const cells = []; // { i, worker, waiting: Map<id, job>, busy, ops, restarts, backup }
  const moved = new Map(); // slug -> { cell, at } for apps not in the cell their name gives them
  const apps = new Map(); // slug -> { waiting, ms, ops } in this window
  const paused = new Map(); // slug -> jobs held while the app moves
  let nextId = 1, closing = false;
  const slowCell = count; // the last one, started only when there's a slow app

  const home = (slug) => createHash('sha1').update(slug).digest().readUInt32BE(0) % count;
  const placeOf = (slug) => moved.get(slug)?.cell ?? home(slug);

  function start(i) {
    const worker = new Worker(new URL('./cell-worker.js', import.meta.url), { workerData: { appsDir, pseudoKey, queryMs, backups, cell: i }, resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32 }, name: `cell-${i}` });
    const cell = { i, worker, waiting: new Map(), busy: 0, ops: 0, restarts: cells[i]?.restarts ?? 0, backup: null, started: Date.now() };
    cells[i] = cell;
    worker.on('message', (m) => {
      if (m.log) return log(...m.log);
      if (m.backup) { cell.backup = m.backup; return; }
      const job = cell.waiting.get(m.id);
      // The counts come first, so whoever is told their entry is saved also sees it counted.
      for (const [slug, c] of m.stats || []) store.applyStats(slug, c);
      if (!job) return;
      cell.waiting.delete(m.id); cell.busy += m.ms; cell.ops++;
      if (job.slug) { const a = apps.get(job.slug); a.waiting--; a.ms += m.ms; a.ops++; }
      if (m.error) job.reject(m.error.status ? Object.assign(new HttpError(m.error.status, m.error.message), { limit: m.error.limit }) : Object.assign(new Error(m.error.message), { stack: m.error.stack }));
      else job.resolve(m.value);
    });
    // A cell that dies (out of memory, a fault in SQLite) takes only its own requests with it. What was saved is on disk.
    worker.on('error', (e) => { cell.reason = e.message; });
    worker.on('exit', (code) => {
      if (cells[i] !== cell) return;
      for (const job of cell.waiting.values()) {
        if (job.slug) apps.get(job.slug).waiting--;
        if (closing) job.resolve(); else job.reject(new HttpError(503, 'Shed had trouble with this app just now. Try again in a few seconds.'));
      }
      cell.waiting.clear();
      if (closing) return;
      cell.restarts++;
      log('error', 'cell_restart', { cell: i, code, error: cell.reason });
      // One that won't stay up is tried again each second, rather than in a tight loop.
      if (Date.now() - cell.started > 2000) start(i);
      else { cell.down = true; setTimeout(() => { if (!closing) start(i); }, 1000).unref(); }
    });
    return cell;
  }
  for (let i = 0; i < count; i++) start(i);

  function send(i, slug, op, args) {
    const cell = cells[i] || start(i);
    if (cell.down) { if (slug) apps.get(slug).waiting--; return Promise.reject(new HttpError(503, 'Shed had trouble with this app just now. Try again in a few seconds.')); }
    return new Promise((resolve, reject) => {
      const id = nextId++;
      cell.waiting.set(id, { slug, resolve, reject });
      cell.worker.postMessage({ id, slug, op, args });
    });
  }
  function usage(slug) { let a = apps.get(slug); if (!a) apps.set(slug, (a = { waiting: 0, ms: 0, ops: 0 })); return a; }

  // Moving an app: hold its new requests, let its cell finish the ones it has and close its database, then carry on
  // in the other cell. Nobody sees more than a pause.
  async function move(slug, to) {
    if (paused.has(slug) || dropping.has(slug)) return;
    const from = placeOf(slug);
    if (from === to) return;
    const held = []; paused.set(slug, held);
    try { await send(from, null, 'close', { slug }); } catch { /* the cell died, so the database is closed */ }
    if (to === home(slug)) moved.delete(slug); else moved.set(slug, { cell: to, at: Date.now() });
    paused.delete(slug);
    log('info', 'cell_move', { app: slug, from, to });
    for (const go of held) go();
  }
  const watch = setInterval(() => {
    const worst = new Map(); // cell -> the slow app using most of it. One move at a time: the others may only look slow because of it.
    for (const [slug, a] of apps) {
      const slow = a.ms > window * SLOW_SHARE && a.ms / a.ops > SLOW_OP_MS;
      const m = moved.get(slug);
      if (slow && m) m.at = Date.now();
      else if (slow && cells[home(slug)].ops > a.ops) { // only when it has neighbours to hold up
        const w = worst.get(home(slug));
        if (!w || a.ms > w.ms) worst.set(home(slug), { slug, ms: a.ms });
      }
      a.ms = 0; a.ops = 0;
      if (!a.waiting && !m) apps.delete(slug);
    }
    for (const { slug } of worst.values()) move(slug, slowCell);
    for (const [slug, m] of moved) if (Date.now() - m.at > calm) move(slug, home(slug));
    for (const c of cells) if (c) { c.share = Math.min(1, c.busy / window); c.rate = c.ops; c.busy = 0; c.ops = 0; }
  }, window);
  watch.unref();

  return {
    count,
    // Does one operation (cell-ops.js) on an app's data, in its cell.
    async call(app, op, args) {
      const slug = app.slug;
      if (dropping.has(slug) || !current(app)) throw gone();
      const a = usage(slug);
      if (a.waiting >= MAX_WAITING) throw new HttpError(429, 'This app is very busy right now. Try again in a few seconds.');
      a.waiting++;
      const held = paused.get(slug);
      if (held) {
        await new Promise((r) => held.push(r));
        if (dropping.has(slug) || !current(app)) { a.waiting--; throw gone(); }
      }
      return send(placeOf(slug), slug, op, args);
    },
    // Deleting an app: its database is closed and its backup stops; nothing can open it again until dropped() is called,
    // once its folder is gone.
    async drop(slug) {
      dropping.add(slug);
      while (paused.has(slug)) await new Promise((r) => setTimeout(r, 5));
      try { await send(placeOf(slug), null, 'close', { slug, forget: true }); } catch { /* the cell died, so the database is closed */ }
      moved.delete(slug);
    },
    dropped(slug) { dropping.delete(slug); },
    // Opens these apps' databases, so each has a backup even if nobody visits it.
    async back(slugs) {
      const by = new Map();
      for (const s of slugs) { const c = placeOf(s); by.set(c, [...(by.get(c) || []), s]); }
      for (const [c, list] of by) for (const s of list) await send(c, null, 'open', { slug: s }).catch(() => {});
    },
    // Takes an app's data off this disk, if storage has all of it: { freed } or { why } not.
    async cool(slug) { return dropping.has(slug) || paused.has(slug) ? { why: 'it\'s busy' } : send(placeOf(slug), null, 'cool', { slug }); },
    // Gives back the disk space an app's deleted entries took.
    compact: (slug) => send(placeOf(slug), null, 'compact', { slug }),
    status: () => ({
      cells: cells.filter(Boolean).map((c) => ({ cell: c.i, slow: c.i === slowCell, busy: Math.round((c.share || 0) * 100) / 100, ops_per_s: Math.round((c.rate || 0) / (window / 1000)), waiting: c.waiting.size, restarts: c.restarts })),
      slow: [...moved.keys()], backups: cells.filter((c) => c?.backup).map((c) => c.backup),
    }),
    _kill: (i) => cells[i].worker.terminate(), // for tests
    // Finishes what's waiting, ships the last changes to the backup, closes every database.
    async close() {
      closing = true; clearInterval(watch);
      await Promise.all(cells.filter(Boolean).map(async (c) => { await send(c.i, null, 'shutdown', {}); await c.worker.terminate(); }));
      store.data.closeAll();
    },
  };
}
