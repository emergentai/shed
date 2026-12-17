// One app's data, and everything done to it: read, query, write, undo, count. Synchronous, and it knows nothing
// about people, sharing or HTTP, so it can run wherever the app's database is: on the server's own thread (a small
// self-hosted Shed, the tests) or in a cell (cells.js), which is how a busy server keeps one app from slowing another.
import { createHash } from 'node:crypto';
import { createAppDbs, whereSql, orderSql, fieldSql, fieldsOf, withTimeLimit, MAX_PAGE } from './appdb.js';

// onStats(slug, change) hears how many records and bytes each author has, so the server can add up across apps
// without opening them: { full: [{ by, n, bytes }] } when an app is first opened, then { by, n, bytes } differences.
// queryMs: the longest one query may run before it's stopped (0: no limit).
export function createAppData({ appsDir, onStats = () => {}, queryMs = 2000, onOpen, onClose, max } = {}) {
  const now = () => Date.now();
  const appDbs = createAppDbs(appsDir, { max, onOpen, onClose });
  const totals = new Map(), inTx = new Set(); // slug -> { n, bytes }
  function rdb(slug, create = true) {
    const d = appDbs.get(slug, { create });
    if (d && !totals.has(slug)) {
      const rows = P(d, "SELECT COALESCE(created_by, '') AS by, COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS bytes FROM records GROUP BY created_by").all();
      totals.set(slug, rows.reduce((t, r) => ({ n: t.n + r.n, bytes: t.bytes + r.bytes }), { n: 0, bytes: 0 }));
      onStats(slug, { full: rows.map((r) => ({ ...r })) });
    }
    return d;
  }
  function stat(slug, by, dn, dbytes) {
    const t = totals.get(slug);
    t.n += dn; t.bytes += dbytes;
    onStats(slug, { by: by || '', n: dn, bytes: dbytes });
  }
  // A field for an aggregate: the same names a query uses.
  const fieldExpr = (f, params) => fieldSql(f, params);
  const HISTORY_DAYS = 30, HISTORY_MAX = 20000;
  const pruned = new WeakMap(); // app database -> last prune time
  // The history is an app's own undo, so it may take as much room as the app's data may, and no more. Without this, one
  // entry changed over and over would fill the disk while the app still counted as nearly empty.
  const kept = new WeakMap(), caps = new Map(); // app database -> bytes of history; slug -> its cap
  const CAP = 10 * 1048576;
  function trim(slug, d) {
    const cap = caps.get(slug) || CAP;
    if (kept.get(d) <= cap) return;
    let over = kept.get(d) - cap * 0.75, last = 0;
    for (const r of P(d, 'SELECT seq, OCTET_LENGTH(before) AS n FROM history ORDER BY seq').all()) { if (over <= 0) break; over -= r.n || 0; last = r.seq; }
    P(d, 'DELETE FROM history WHERE seq <= ?').run(last);
    kept.delete(d);
  }
  function remember(slug, d, op, collection, id, old, by, via) {
    const before = old ? JSON.stringify({ id: old.id, data: old.data, created_by: old.created_by, updated_by: old.updated_by, created_at: old.created_at, updated_at: old.updated_at, updated_via: old.updated_via }) : null;
    P(d, 'INSERT INTO history (at, op, collection, id, before, by, via) VALUES (?, ?, ?, ?, ?, ?, ?)').run(now(), op, collection, id, before, by ?? null, via ?? null);
    if (!kept.has(d)) kept.set(d, P(d, 'SELECT COALESCE(SUM(OCTET_LENGTH(before)), 0) AS n FROM history').get().n);
    else if (before) kept.set(d, kept.get(d) + Buffer.byteLength(before));
    trim(slug, d);
    const key = d; const last = pruned.get(key) || 0;
    if (now() - last > 3600e3) {
      pruned.set(key, now());
      P(d, 'DELETE FROM history WHERE at < ?').run(now() - HISTORY_DAYS * 864e5);
      kept.delete(d);
      P(d, 'DELETE FROM history WHERE seq <= (SELECT MAX(seq) FROM history) - ?').run(HISTORY_MAX);
    }
  }
  // Indexes follow use: once a collection is big enough for a scan to cost something, each field its queries
  // filter, sort or group by gets an index on that collection. At most 16 per app, so writes stay fast.
  const INDEX_AT = 2000, MAX_INDEXES = 16;
  const indexed = new Map(); // slug -> Set of index names
  function autoIndex(slug, d, collection, qy) {
    let have = indexed.get(slug);
    if (!have) { have = new Set(P(d, "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'ix_%'").all().map((r) => r.name)); indexed.set(slug, have); }
    if (have.size >= MAX_INDEXES) return;
    let fields;
    try { fields = [...fieldsOf(qy)].filter((f) => f !== 'id' && !f.startsWith('_meta.')); } catch { return; }
    if (!fields.length) return;
    const todo = fields.map((f) => [f, 'ix_' + createHash('sha1').update(collection + '\0' + f).digest('hex').slice(0, 16)]).filter(([, n]) => !have.has(n));
    if (!todo.length) return;
    if (P(d, 'SELECT COUNT(*) AS n FROM records WHERE collection = ?').get(collection).n < INDEX_AT) return;
    for (const [f, name] of todo.slice(0, MAX_INDEXES - have.size)) {
      try { d.exec(`CREATE INDEX IF NOT EXISTS ${name} ON records(collection, ${fieldSql(f, [])})`); have.add(name); } catch { /* a bad field: the query reports it */ }
    }
  }
  // Prepared statements, per app database (dropped with it when it's closed).
  const stmts = new WeakMap();
  const P = (d, sql) => { let m = stmts.get(d); if (!m) stmts.set(d, (m = new Map())); let st = m.get(sql); if (!st) { st = d.prepare(sql); if (m.size < 200) m.set(sql, st); } return st; };

  const self = {
    // ---- records: each app's own database (appdb.js). Nothing here can reach another app's rows.
    appDbs,
    appDb: (slug, create = true) => rdb(slug, create),
    // Runs fn in one transaction on an app's database: many writes, one disk sync, all or nothing.
    appTx(slug, fn) {
      const d = rdb(slug);
      if (inTx.has(slug)) return fn();
      inTx.add(slug); d.exec('BEGIN');
      try { const r = fn(); d.exec('COMMIT'); return r; }
      catch (e) { try { d.exec('ROLLBACK'); } catch { /* SQLite already did, as it does on a full disk */ } kept.delete(d); totals.delete(slug); rdb(slug); throw e; } // recount what the rollback undid
      finally { inTx.delete(slug); }
    },
    listRecords(slug, collection, limit = 1000) {
      const d = rdb(slug, false);
      return d ? P(d, 'SELECT * FROM records WHERE collection = ? ORDER BY created_at, id LIMIT ?').all(collection, limit).map(rowToRecord) : [];
    },
    listRecordsBy(slug, collection, email, limit = 1000) {
      const d = rdb(slug, false);
      return d ? P(d, 'SELECT * FROM records WHERE collection = ? AND created_by = ? ORDER BY created_at, id LIMIT ?').all(collection, email, limit).map(rowToRecord) : [];
    },
    // A query (see appdb.js): { where, orderBy, limit, offset }. by: only this person's records (private collections).
    queryRecords(slug, collection, qy = {}, by = undefined) {
      const d = rdb(slug, false);
      if (d) autoIndex(slug, d, collection, qy);
      const limit = Math.max(1, Math.min(Math.trunc(Number(qy.limit) || 100), MAX_PAGE)), offset = Math.max(0, Math.trunc(Number(qy.offset) || 0));
      const params = [collection];
      let sql = 'SELECT * FROM records WHERE collection = ? AND in_time()';
      if (by !== undefined) { sql += ' AND created_by IS ?'; params.push(by); }
      sql += ' AND (' + whereSql(qy.where, params) + ')';
      sql += ' ORDER BY ' + orderSql(qy.orderBy, params) + ' LIMIT ? OFFSET ?';
      params.push(limit + 1, offset);
      if (!d) return { records: [], next: null };
      const rows = withTimeLimit(queryMs, () => P(d, sql).all(...params));
      return { records: rows.slice(0, limit).map(rowToRecord), next: rows.length > limit ? offset + limit : null };
    },
    // Counts, and sums or averages, optionally per value of one field: a poll's totals, a dashboard's numbers.
    aggregateRecords(slug, collection, qy = {}, by = undefined) {
      const d = rdb(slug, false);
      if (d) autoIndex(slug, d, collection, qy);
      const params = [], sel = [];
      let group = null;
      if (qy.groupBy !== undefined) { group = fieldExpr(qy.groupBy, params); sel.push(`${group} AS value`); }
      sel.push('COUNT(*) AS count');
      for (const k of ['sum', 'avg', 'min', 'max']) if (qy[k] !== undefined) sel.push(`${k.toUpperCase()}(${fieldExpr(qy[k], params)}) AS ${k}`);
      params.push(collection);
      let sql = `SELECT ${sel.join(', ')} FROM records WHERE collection = ? AND in_time()`;
      if (by !== undefined) { sql += ' AND created_by IS ?'; params.push(by); }
      sql += ' AND (' + whereSql(qy.where, params) + ')';
      if (group) sql += ` GROUP BY ${group.includes('?') ? 'value' : group} ORDER BY count DESC LIMIT 500`;
      if (!d) return group ? { groups: [] } : { count: 0 };
      const rows = withTimeLimit(queryMs, () => P(d, sql).all(...params));
      return group ? { groups: rows } : rows[0];
    },
    getRecord(slug, collection, id) {
      const d = rdb(slug, false);
      const r = d && P(d, 'SELECT * FROM records WHERE collection = ? AND id = ?').get(collection, id);
      return r ? rowToRecord(r) : null;
    },
    putRecord(slug, collection, id, data, by, via = null) {
      const d = rdb(slug);
      const t = now(), body = JSON.stringify(data);
      const old = P(d, 'SELECT * FROM records WHERE collection = ? AND id = ?').get(collection, id);
      if (old) old.n = old.data.length;
      remember(slug, d, old ? 'update' : 'add', collection, id, old, by, via);
      P(d, `INSERT INTO records (collection, id, data, created_by, updated_by, created_at, updated_at, updated_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at, updated_via = excluded.updated_via`)
        .run(collection, id, body, by, by, t, t, via);
      if (old) stat(slug, old.created_by, 0, body.length - old.n); else stat(slug, by, 1, body.length);
      return self.getRecord(slug, collection, id);
    },
    deleteRecord(slug, collection, id, by = null, via = null) {
      const d = rdb(slug, false);
      const old = d && P(d, 'SELECT * FROM records WHERE collection = ? AND id = ?').get(collection, id);
      if (!old) return false;
      old.n = old.data.length;
      remember(slug, d, 'delete', collection, id, old, by, via);
      P(d, 'DELETE FROM records WHERE collection = ? AND id = ?').run(collection, id);
      stat(slug, old.created_by, -1, -old.n);
      return true;
    },
    // ---- problems: errors visitors' browsers reported, grouped per version and message.
    reportProblem(slug, p, visitor) {
      const d = rdb(slug);
      const key = createHash('sha1').update([p.version, p.kind, p.message, p.source, p.line].join('|')).digest('hex').slice(0, 20);
      const old = P(d, 'SELECT browsers, visitors FROM problems WHERE key = ?').get(key);
      const add = (json, v, max) => { const a = JSON.parse(json || '[]'); if (v && !a.includes(v) && a.length < max) a.push(v); return JSON.stringify(a); };
      if (old) P(d, 'UPDATE problems SET count = count + 1, last_at = ?, browsers = ?, visitors = ? WHERE key = ?').run(now(), add(old.browsers, p.browser, 8), add(old.visitors, visitor, 100), key);
      else {
        if (P(d, 'SELECT COUNT(*) AS n FROM problems').get().n >= 200) P(d, 'DELETE FROM problems WHERE key = (SELECT key FROM problems ORDER BY last_at LIMIT 1)').run();
        P(d, 'INSERT INTO problems VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)').run(key, p.version, p.kind, p.message, p.source || null, p.line || null, p.col || null,
          p.stack || null, p.page || null, add('[]', p.browser, 8), add('[]', visitor, 100), now(), now());
      }
    },
    problems(slug, { version, limit = 30 } = {}) {
      const d = rdb(slug, false);
      if (!d) return [];
      const rows = version === undefined ? P(d, 'SELECT * FROM problems ORDER BY last_at DESC LIMIT ?').all(limit)
        : P(d, 'SELECT * FROM problems WHERE version = ? ORDER BY count DESC, last_at DESC LIMIT ?').all(version, limit);
      return rows.map((r) => ({ ...r, browsers: JSON.parse(r.browsers), visitors: JSON.parse(r.visitors).length }));
    },
    problemCounts(slug) {
      const d = rdb(slug, false);
      return d ? P(d, 'SELECT version, COUNT(*) AS problems, SUM(count) AS times FROM problems GROUP BY version').all() : [];
    },
    // ---- history: the last 30 days of changes, newest first. Filters: collection, by, via, since (ms), ids (seq).
    history(slug, { collection, by, via, since, seqs, limit = 50 } = {}) {
      const d = rdb(slug, false);
      if (!d) return [];
      const w = ['1'], p = [];
      if (collection) { w.push('collection = ?'); p.push(collection); }
      if (by !== undefined) { w.push('by IS ?'); p.push(by); }
      if (via !== undefined) { w.push('via IS ?'); p.push(via); }
      if (since) { w.push('at >= ?'); p.push(since); }
      if (seqs) { w.push(`seq IN (${seqs.map(() => '?').join(', ') || 'NULL'})`); p.push(...seqs); }
      return P(d, `SELECT * FROM history WHERE ${w.join(' AND ')} ORDER BY seq DESC LIMIT ?`).all(...p, Math.max(1, Math.min(limit, 1000)))
        .map((h) => ({ ...h, before: h.before ? rowToRecord(JSON.parse(h.before)) : null, now: self.getRecord(slug, h.collection, h.id) }));
    },
    // Puts one record back the way it was before a change: recreates, restores or (for an add) removes it.
    // The undo is itself kept in the history, so it can be undone too.
    revert(slug, h, by, via) {
      const d = rdb(slug);
      const cur = P(d, 'SELECT * FROM records WHERE collection = ? AND id = ?').get(h.collection, h.id);
      if (!h.before) { if (cur) self.deleteRecord(slug, h.collection, h.id, by, via); return cur ? 'removed' : 'gone'; }
      const b = h.before;
      if (cur) { cur.n = cur.data.length; remember(slug, d, 'update', h.collection, h.id, cur, by, via); }
      else remember(slug, d, 'add', h.collection, h.id, null, by, via);
      const { id: _i, _meta, ...data } = b;
      const body = JSON.stringify(data);
      P(d, `INSERT INTO records (collection, id, data, created_by, updated_by, created_at, updated_at, updated_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET data = excluded.data, created_by = excluded.created_by, updated_by = excluded.updated_by, created_at = excluded.created_at, updated_at = excluded.updated_at, updated_via = excluded.updated_via`)
        .run(h.collection, h.id, body, _meta.created_by ?? null, _meta.updated_by ?? null, _meta.created_at, _meta.updated_at, _meta.via ?? null);
      if (cur) { if (cur.created_by !== (_meta.created_by ?? null)) { stat(slug, cur.created_by, -1, -cur.n); stat(slug, _meta.created_by, 1, body.length); } else stat(slug, cur.created_by, 0, body.length - cur.n); }
      else stat(slug, _meta.created_by, 1, body.length);
      return cur ? 'restored' : 'recreated';
    },
    collections(slug) {
      const d = rdb(slug, false);
      return d ? P(d, 'SELECT collection AS name, COUNT(*) AS count FROM records GROUP BY collection ORDER BY collection').all() : [];
    },
    // How much an app holds, from memory: a limit check on every write costs nothing.
    totals(slug) { return rdb(slug, false) ? { ...totals.get(slug) } : { n: 0, bytes: 0 }; },
    historyCap(slug, bytes) { caps.set(slug, Math.max(CAP, bytes)); },
    // Gives back the room deleted entries took: SQLite keeps it in the file until asked. Returns the bytes freed.
    compact(slug) {
      const d = rdb(slug, false);
      if (!d) return 0;
      const size = d.prepare('PRAGMA page_size').get().page_size, pages = d.prepare('PRAGMA page_count').get().page_count, free = d.prepare('PRAGMA freelist_count').get().freelist_count;
      if (free * size < 4 * 1048576 || free < pages / 4) return 0;
      d.exec('VACUUM');
      return free * size;
    },
    close(slug) { totals.delete(slug); caps.delete(slug); indexed.delete(slug); appDbs.close(slug); },
    closeAll() { totals.clear(); indexed.clear(); appDbs.closeAll(); },
  };
  return self;
}

function rowToRecord(r) {
  return { id: r.id, ...JSON.parse(r.data), _meta: { created_by: r.created_by, updated_by: r.updated_by, created_at: r.created_at, updated_at: r.updated_at, ...(r.updated_via ? { via: r.updated_via } : {}) } };
}
