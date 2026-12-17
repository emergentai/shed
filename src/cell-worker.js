// One cell's thread (see cells.js): it holds its apps' databases, does what it's asked, and backs them up.
import { parentPort, workerData } from 'node:worker_threads';
import { createAppData } from './appdata.js';
import { createCellOps } from './cell-ops.js';
import { createReplicator } from './replicate.js';
import { backupStore } from './blobs.js';
import { cool, warm } from './cold.js';
import { HttpError } from './errors.js';

const { appsDir, pseudoKey, queryMs, backups } = workerData;
const log = (...a) => parentPort.postMessage({ log: a });
const blobs = backups ? backupStore(backups.target) : null;
const replicator = blobs ? createReplicator({ ...backups, blobs, log, onStatus: (s) => parentPort.postMessage({ backup: s }) }) : null;
let stats = [];
const data = createAppData({
  appsDir, queryMs, onStats: (slug, c) => stats.push([slug, c]),
  onOpen: (slug, db, file) => replicator?.attach('apps/' + slug, db, file),
  onClose: (slug) => replicator?.detach('apps/' + slug),
});
const run = createCellOps({ data, pseudoKey });

const sorry = { status: 503, message: 'Shed couldn\'t get this app\'s data just now. Nothing is lost. Try again in a minute.' };
// The server's own requests about an app's database, rather than someone's about its data.
const control = {
  open: ({ slug }) => { if (data.appDb(slug, false)) replicator?.touch('apps/' + slug); },
  close({ slug, forget }) { data.close(slug); return forget ? void replicator?.forget('apps/' + slug) : replicator?.release('apps/' + slug); },
  // Takes an app nobody is using off this disk (cold.js). Its requests wait meanwhile; the next one brings it back.
  cool: ({ slug }) => holding(slug, async () => {
    if (!blobs || !data.appDb(slug, false)) return { why: 'it has no data here' };
    data.compact(slug); replicator.touch('apps/' + slug);
    const file = data.appDbs.file(slug);
    data.close(slug);
    return await replicator.stored('apps/' + slug) ? cool(blobs, 'apps/' + slug, file) : { why: 'its backup isn\'t complete yet' };
  }),
  compact({ slug }) { const freed = data.compact(slug); if (freed) replicator?.touch('apps/' + slug); return Promise.resolve({ freed }); },
  async shutdown() { while (turns.size) await new Promise((r) => setImmediate(r)); data.closeAll(); await replicator?.close(); },
};

// Apps take turns by time, not by number: next is whichever waiting app has used this cell least lately. So an app with
// quick requests never waits behind more than one slow one, however many of either are waiting.
const turns = new Map(); // app -> its waiting requests
const used = new Map(); // app -> milliseconds used lately, halved every second
setInterval(() => { for (const [k, ms] of used) if (ms < 1) used.delete(k); else used.set(k, ms / 2); }, 1000).unref();
let running = false;
const held = new Set(); // apps whose requests wait, while their database is on its way to or from storage
async function holding(slug, fn) {
  held.add(slug);
  try { return await fn(); } finally { held.delete(slug); if (!running && turns.size) { running = true; setImmediate(work); } }
}
parentPort.on('message', (m) => {
  // A close waits its turn behind the app's own requests: after it, this cell never touches the app again.
  const key = m.slug || m.args?.slug || '';
  const q = turns.get(key);
  if (q) q.push(m); else turns.set(key, [m]);
  if (!running) { running = true; setImmediate(work); }
});
function work() {
  const until = performance.now() + 5; // then look for new requests, so a newcomer joins the round
  while (turns.size) {
    let key, least = Infinity;
    for (const k of turns.keys()) { if (held.has(k)) continue; const ms = used.get(k) || 0; if (ms < least) { least = ms; key = k; } }
    if (key === undefined) { running = false; return; } // everyone waiting is held; holding() starts us again
    const q = turns.get(key), m = q.shift();
    turns.delete(key);
    if (q.length) turns.set(key, q); // behind others that have used as little
    const t = performance.now();
    one(m);
    used.set(key, (used.get(key) || 0) + performance.now() - t);
    if (performance.now() > until) break;
  }
  if (turns.size) setImmediate(work); else running = false;
}
function one({ id, slug, op, args }) {
  const t = performance.now();
  const reply = (r) => { parentPort.postMessage({ id, ms: performance.now() - t, stats, ...r }); stats = []; };
  const again = (q = turns.get(slug)) => { if (q) q.unshift({ id, slug, op, args }); else turns.set(slug, [{ id, slug, op, args }]); };
  const fail = (e) => reply({ error: { status: e.status, message: e.message, limit: e.limit, stack: e.stack } });
  try {
    if (slug) {
      let value;
      try { value = run(op, slug, args); } finally { replicator?.touch('apps/' + slug); }
      return reply({ value });
    }
    const p = control[op](args);
    if (p?.then) p.then((value) => reply({ value }), fail); else reply({});
  } catch (e) {
    if (!slug || e.cold !== slug) return fail(e);
    // Its data isn't on this disk: fetch it, then do this again. Everyone else carries on.
    holding(slug, () => warm(blobs, 'apps/' + slug, data.appDbs.file(slug), log)).then(() => {}, (err) => {
      log('error', 'data_fetch', { app: slug, error: err.message });
      const all = turns.get(slug) || []; turns.delete(slug);
      for (const m of all) parentPort.postMessage({ id: m.id, ms: 0, stats: [], error: sorry });
    });
    again();
  }
}
