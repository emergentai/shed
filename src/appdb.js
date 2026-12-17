// Every app's data lives in its own SQLite file: <data>/apps/<slug>/data.db.
//
// Why one file per app, not one shared table:
// - Isolation: a query in one app's database cannot reach another app's rows, because they aren't there.
//   There is no app_slug predicate to forget.
// - Scale: each app has its own write lock, WAL and page cache, and its size can't slow anyone else's
//   queries. An app is a unit that can be moved to another machine whole.
// - Ownership: deleting an app removes its file; exporting or backing up one app is copying one file.
//
// The handles are cached (least recently used are closed), so thousands of apps don't hold thousands of files open.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { noteOf } from './cold.js';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS records (
  collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, created_by TEXT, updated_by TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_via TEXT, PRIMARY KEY (collection, id));
CREATE INDEX IF NOT EXISTS records_created ON records(collection, created_at);
CREATE INDEX IF NOT EXISTS records_author ON records(collection, created_by);
-- Every change to a record, for 30 days: what it was before (NULL for a new record), who changed it and from where.
-- It's how "undo that" works for data, not just for code.
CREATE TABLE IF NOT EXISTS history (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, op TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL,
  before TEXT, by TEXT, via TEXT);
CREATE INDEX IF NOT EXISTS history_at ON history(at);
-- What went wrong in visitors' browsers (sdk/watch.js), one row per distinct problem in a version.
CREATE TABLE IF NOT EXISTS problems (
  key TEXT PRIMARY KEY, version INTEGER, kind TEXT NOT NULL, message TEXT NOT NULL, source TEXT, line INTEGER, col INTEGER,
  stack TEXT, page TEXT, browsers TEXT NOT NULL, visitors TEXT NOT NULL, count INTEGER NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS problems_last ON problems(last_at);
`;

// A query may look at every record in an app, so each has a time limit: in_time() is in every query's WHERE, SQLite
// calls it for each record it looks at, and past the limit it stops the query. One query runs at a time per thread.
let deadline = Infinity, looked = 0, tooLong = false;
const inTime = () => { if (tooLong) return 0; if ((++looked & 63) === 0 && performance.now() > deadline) { tooLong = true; throw new Error('too long'); } return 1; };
export function withTimeLimit(ms, fn) {
  deadline = ms ? performance.now() + ms : Infinity; tooLong = false;
  let out, err;
  try { out = fn(); } catch (e) { err = e; }
  deadline = Infinity;
  // The flag, not the error, is what counts. Early Node 22 carries on through the rows after the error, so from then on
  // in_time() is false, which skips the work on each, and whatever comes back is thrown away.
  if (tooLong) throw new QueryError('That query looks through too much data, so Shed stopped it. Narrow it: filter on a field with { field: value }, search with fewer "contains", or ask for one collection at a time.');
  if (err) throw err;
  return out;
}

// onOpen(slug, db, file) and onClose(slug, db, file) let backups (replicate.js) follow each database.
export function createAppDbs(appsDir, { max = 256, onOpen = () => {}, onClose = () => {} } = {}) {
  const open = new Map(); // slug -> db, in least-recently-used order
  const shut = (slug, db) => { open.delete(slug); try { onClose(slug, db, file(slug)); } finally { try { db.close(); } catch { /* already closed */ } } };
  const file = (slug) => path.join(appsDir, slug, 'data.db');

  function get(slug, { create = true } = {}) {
    let db = open.get(slug);
    if (db) { open.delete(slug); open.set(slug, db); return db; }
    const f = file(slug);
    const here = fs.existsSync(f);
    // Off this disk for now (cold.js): whoever asked has to fetch it first. Never a new, empty one in its place.
    if (!here && fs.existsSync(noteOf(f))) throw Object.assign(new Error(`The data of ${slug} has to be fetched first.`), { cold: slug });
    if (!create && !here) return null;
    if (here) fs.rmSync(noteOf(f), { force: true }); // a fetch that stopped just before the end
    fs.mkdirSync(path.dirname(f), { recursive: true });
    db = new DatabaseSync(f);
    onOpen(slug, db, f);
    db.exec(SCHEMA);
    db.function('in_time', inTime);
    open.set(slug, db);
    if (open.size > max) { const [oldest, odb] = open.entries().next().value; shut(oldest, odb); }
    return db;
  }
  function close(slug) {
    const db = open.get(slug);
    if (db) shut(slug, db);
  }
  function closeAll() { for (const slug of [...open.keys()]) close(slug); }
  return { get, close, closeAll, file, openCount: () => open.size };
}

// ---------------------------------------------------------------- queries
// A query is plain JSON, so pages, agents and the CLI all send the same thing:
//   { where: { status: 'open', votes: { gt: 3 }, $or: [{ owner: 'sam' }, { owner: 'ana' }] },
//     orderBy: ['-votes', 'title'], limit: 50, offset: 0 }
// Fields are record fields ("title", "address.city") or the record's own: "id", "_meta.created_at",
// "_meta.updated_at", "_meta.created_by", "_meta.updated_by".
export const OPS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'nin', 'contains', 'startsWith', 'exists'];
const FIELD_RE = /^[A-Za-z_$][A-Za-z0-9_$-]{0,63}(\.[A-Za-z_$][A-Za-z0-9_$-]{0,63}){0,4}$/;
const META = { id: 'id', '_meta.created_at': 'created_at', '_meta.updated_at': 'updated_at', '_meta.created_by': 'created_by', '_meta.updated_by': 'updated_by' };
export const PEOPLE_FIELDS = new Set(['_meta.created_by', '_meta.updated_by']);
export const MAX_PAGE = 1000;

export class QueryError extends Error {}

export function fieldSql(field, params) {
  if (typeof field !== 'string' || !FIELD_RE.test(field)) throw new QueryError(`"${String(field).slice(0, 40)}" isn't a field name. Use letters, digits and _, with dots for nested fields.`);
  if (META[field]) return META[field];
  // The path is written into the SQL, not bound, so SQLite can use an index on the same expression. It's safe:
  // FIELD_RE allows no quote characters, and every part is checked above.
  return `json_extract(data, '${jsonPath(field)}')`;
}
export const jsonPath = (field) => '$.' + field.split('.').map((p) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(p) ? p : `"${p}"`)).join('.');
// JSON booleans come out of json_extract as 1 and 0.
const val = (v) => (v === true ? 1 : v === false ? 0 : v);
function scalar(v, field, op) {
  if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return val(v);
  throw new QueryError(`"${field}" ${op}: compare with a string, number, true, false or null.`);
}

function cond(field, test, params) {
  // { field: value } is equality; { field: { op: value, ... } } is one or more operators, all of which must hold.
  const ops = test !== null && typeof test === 'object' && !Array.isArray(test) ? test : { eq: test };
  const keys = Object.keys(ops);
  if (!keys.length) throw new QueryError(`"${field}": give a value or an operator (${OPS.join(', ')}).`);
  const parts = [];
  for (const op of keys) {
    const v = ops[op];
    if (!OPS.includes(op)) throw new QueryError(`"${op}" isn't an operator. Use one of ${OPS.join(', ')}.`);
    const p = [];
    const col = fieldSql(field, p);
    if (op === 'exists') { parts.push(`${col} IS ${v ? 'NOT ' : ''}NULL`); params.push(...p); continue; }
    if (op === 'in' || op === 'nin') {
      if (!Array.isArray(v) || v.length > 100) throw new QueryError(`"${field}" ${op}: give a list of up to 100 values.`);
      if (!v.length) { parts.push(op === 'in' ? '0' : '1'); continue; }
      const vals = v.map((x) => scalar(x, field, op)), marks = vals.map(() => '?').join(', ');
      if (op === 'in') { params.push(...p, ...vals); parts.push(`${col} IN (${marks})`); }
      else { params.push(...p, ...p, ...vals); parts.push(`(${col} IS NULL OR ${col} NOT IN (${marks}))`); }
      continue;
    }
    if (op === 'contains') {
      // A list contains the value; text contains it, ignoring case.
      if (META[field]) { params.push(...p, String(v)); parts.push(`instr(lower(${col}), lower(?)) > 0`); continue; }
      const s = scalar(v, field, op), jp = jsonPath(field);
      params.push(s, String(v));
      parts.push(`(CASE json_type(data, '${jp}') WHEN 'array' THEN EXISTS (SELECT 1 FROM json_each(data, '${jp}') WHERE value = ?) ELSE instr(lower(${col}), lower(?)) > 0 END)`);
      continue;
    }
    if (op === 'startsWith') {
      if (typeof v !== 'string') throw new QueryError(`"${field}" startsWith: give some text.`);
      params.push(...p, v.length, v);
      parts.push(`substr(${col}, 1, ?) = ?`);
      continue;
    }
    const s = scalar(v, field, op);
    if (s === null && (op === 'eq' || op === 'ne')) { params.push(...p); parts.push(`${col} IS ${op === 'ne' ? 'NOT ' : ''}NULL`); continue; }
    if (s === null) throw new QueryError(`"${field}" ${op}: can't compare with null.`);
    params.push(...p, s);
    parts.push(`${col} ${{ eq: '=', ne: 'IS NOT', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op]} ?`);
  }
  return parts.join(' AND ');
}

export function whereSql(where, params, depth = 0) {
  if (where === undefined || where === null) return '1';
  if (typeof where !== 'object' || Array.isArray(where)) throw new QueryError('where is an object: { field: value } or { field: { gt: 3 } }.');
  if (depth > 3) throw new QueryError('That query nests $or too deeply.');
  const parts = [];
  for (const [k, v] of Object.entries(where)) {
    if (k === '$or' || k === '$and') {
      if (!Array.isArray(v) || !v.length || v.length > 20) throw new QueryError(`${k} takes a list of 1 to 20 conditions.`);
      parts.push('(' + v.map((w) => '(' + whereSql(w, params, depth + 1) + ')').join(k === '$or' ? ' OR ' : ' AND ') + ')');
    } else parts.push(cond(k, v, params));
  }
  if (parts.length > 40) throw new QueryError('That query has more than 40 conditions.');
  return parts.length ? parts.join(' AND ') : '1';
}

export function orderSql(orderBy, params) {
  const list = orderBy === undefined || orderBy === null ? [] : Array.isArray(orderBy) ? orderBy : [orderBy];
  if (list.length > 5) throw new QueryError('Sort by at most 5 fields.');
  const parts = list.map((o) => {
    const desc = typeof o === 'string' && o.startsWith('-');
    const f = typeof o === 'string' ? o.replace(/^[-+]/, '') : o;
    return `${fieldSql(f, params)} ${desc ? 'DESC' : 'ASC'}`;
  });
  return [...parts, 'created_at ASC', 'id ASC'].join(', ');
}

// Every field a query names, so the server can refuse ones a person may not use.
export function fieldsOf(q) {
  const out = new Set();
  const walk = (w) => {
    if (!w || typeof w !== 'object') return;
    for (const [k, v] of Object.entries(w)) {
      if (k === '$or' || k === '$and') (Array.isArray(v) ? v : []).forEach(walk);
      else out.add(k);
    }
  };
  walk(q?.where);
  for (const o of [].concat(q?.orderBy ?? [])) if (typeof o === 'string') out.add(o.replace(/^[-+]/, ''));
  if (typeof q?.groupBy === 'string') out.add(q.groupBy);
  for (const k of ['sum', 'avg', 'min', 'max']) if (typeof q?.[k] === 'string') out.add(q[k]);
  return out;
}

// ---------------------------------------------------------------- atomic changes
// In an update, a field set to { $inc: n }, { $push: v }, { $pull: v } or { $unset: true } changes the stored
// value in place, so two people voting at once both count.
const CHANGES = ['$inc', '$push', '$pull', '$unset'];
export const hasOps = (patch) => Object.values(patch || {}).some((v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && CHANGES.includes(Object.keys(v)[0]));
export function applyOps(old, patch) {
  const out = { ...old };
  for (const [k, v] of Object.entries(patch)) {
    const op = v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && CHANGES.includes(Object.keys(v)[0]) ? Object.keys(v)[0] : null;
    if (!op) { out[k] = v; continue; }
    const arg = v[op];
    if (op === '$inc') {
      if (typeof arg !== 'number' || !Number.isFinite(arg)) throw new QueryError(`"${k}": $inc takes a number.`);
      const cur = out[k] === undefined || out[k] === null ? 0 : out[k];
      if (typeof cur !== 'number') throw new QueryError(`"${k}" isn't a number, so it can't be increased.`);
      out[k] = cur + arg;
    } else if (op === '$push') {
      const cur = out[k] === undefined || out[k] === null ? [] : out[k];
      if (!Array.isArray(cur)) throw new QueryError(`"${k}" isn't a list, so nothing can be added to it.`);
      out[k] = [...cur, arg];
    } else if (op === '$pull') {
      const cur = out[k] === undefined || out[k] === null ? [] : out[k];
      if (!Array.isArray(cur)) throw new QueryError(`"${k}" isn't a list, so nothing can be taken out of it.`);
      const s = JSON.stringify(arg);
      out[k] = cur.filter((x) => JSON.stringify(x) !== s);
    } else if (op === '$unset') {
      delete out[k];
    }
  }
  return out;
}
