// Apps nobody is using don't need to be on this disk. Their whole database is already in object storage
// (replicate.js), so when the disk fills up the least recently used ones are taken off it, and one comes back
// the next time someone uses the app. The disk then only has to hold the apps in use, however many there are in all.
//
// What's left on disk for such an app is a small note, data.db-cold, saying which copy in storage is its data. The note
// is why a missing file can never be mistaken for an app with no data: appdb.js won't make a new database beside one.
//
// Nothing is deleted on trust. First the database is rebuilt from storage and compared with the one here, byte by byte.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { catalog, restoreDatabase, freeBytes } from './replicate.js';

export const noteOf = (file) => file + '-cold';
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
const mark = (f) => { try { const s = fs.statSync(f); return `${s.size}:${s.mtimeMs}`; } catch { return null; } };
async function hash(f) { const h = createHash('sha256'); await pipeline(fs.createReadStream(f), h); return h.digest('hex'); }
// On the disk for certain before we go on: what comes next is deleting the only other copy here.
export function writeNote(file, note) {
  const f = noteOf(file), fd = fs.openSync(f + '-part', 'w');
  try { fs.writeSync(fd, JSON.stringify(note)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(f + '-part', f);
  const dir = fs.openSync(f.slice(0, f.lastIndexOf('/')), 'r');
  try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
}
// The copy a database carries on from: its newest generation.
export const newest = (entry) => { const dead = Math.max(0, ...(entry?.deleted || [])); return entry?.gens.filter((g) => g.base && g.started > dead).at(-1) || null; };
const only = (entry, gen) => { const g = entry?.gens.find((x) => x.gen === gen && x.base); return g ? { gens: [g], deleted: [] } : null; };

// Takes a closed, fully backed up database off the disk. Returns { freed } or { why } it wasn't.
export async function cool(blobs, name, file) {
  const s = readJson(file + '-backup'), before = mark(file), check = file + '-check';
  if (!before) return { why: 'it has no data' };
  if (!s || s.salt || s.mark !== before || sizeOf(file + '-wal')) return { why: 'its backup isn\'t complete yet' };
  if (freeBytes(file) < 1.5 * sizeOf(file)) return { why: 'there isn\'t room to check its copy first' };
  try {
    const entry = only((await catalog(blobs, name + '/')).get(name), s.gen);
    const r = entry && await restoreDatabase(blobs, entry, check);
    if (!r?.whole || await hash(check) !== await hash(file)) return { why: 'what\'s in storage isn\'t the same as what\'s here', wrong: true };
    if (mark(file) !== before) return { why: 'it changed meanwhile' };
    writeNote(file, { gen: s.gen, last: r.last, at: Date.now() });
    const freed = sizeOf(file);
    for (const x of ['-wal', '-shm', '-backup', '']) await fsp.rm(file + x, { force: true }); // the database itself last
    return { freed };
  } finally { for (const x of ['', '-wal', '-shm', '-restoring']) await fsp.rm(check + x, { force: true }); }
}

// Brings one back. Throws if it can't be all there, unless its note says to take what there is (after a restore).
export async function warm(blobs, name, file, log = () => {}) {
  const note = readJson(noteOf(file)), t0 = Date.now();
  if (!note) { if (fs.existsSync(file)) return; throw new Error(`The note for ${name} can't be read.`); }
  if (!blobs) throw new Error(`The data of ${name} is in the backup, and SHED_BACKUPS isn't set.`);
  const entry = only((await catalog(blobs, name + '/')).get(name), note.gen);
  const r = entry && await restoreDatabase(blobs, entry, file + '-warming');
  const whole = !!r?.whole && (!note.last || r.last === note.last);
  if (!r || (!whole && !note.lenient)) { await fsp.rm(file + '-warming', { force: true }); throw new Error(`The stored copy of ${name} isn't complete.`); }
  if (!whole) log('error', 'data_incomplete', { db: name, as_of: new Date(r.at).toISOString() });
  fs.renameSync(file + '-warming', file);
  // The backup carries on from the same copy, so coming back costs no upload. Not if a piece was missing: then it starts afresh.
  if (whole) fs.writeFileSync(file + '-backup', JSON.stringify({ gen: note.gen, genAt: entry.gens[0].started, epoch: r.epoch, cursor: 0, salt: null, mark: mark(file), baseBytes: sizeOf(file), genBytes: entry.gens[0].wals.length }));
  fs.rmSync(noteOf(file), { force: true });
  log('info', 'data_fetched', { db: name, bytes: sizeOf(file), ms: Date.now() - t0 });
}
