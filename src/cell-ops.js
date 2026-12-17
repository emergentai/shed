// What a cell can be asked to do to one app's data. Each operation checks the collection's rules and the app's
// limits and then acts, in one synchronous step, so nothing can change between the check and the write.
//
// The server (server.js) decides who someone is and their role in the app, and passes that in as `who`. Nothing
// here reads the control database, which is what lets a cell run on another thread, or one day another machine.
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { HttpError } from './errors.js';
import { applyOps, QueryError } from './appdb.js';

const RANK = { none: 0, viewer: 1, editor: 2, owner: 3 };
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
// The record id Shed's window.storage (wrap.js STORAGE_JS) gives a shared key.
const storageId = (key) => 'k' + createHash('sha256').update(String(key)).digest('hex').slice(0, 40);

// The rules for one collection, as they apply to one person. Every route into an app's data uses these:
// the app's own page (SDK), the connector, local agents and the CLI. who: { email (or null), role }.
export function recordRules(rules, who, collection) {
  // "author" rule: editors add records; only whoever created one (or an owner) changes or deletes it.
  const rule = rules?.[collection] || null;
  const owner = who.role === 'owner';
  // private: people only see what they added. anonymous: only owners see anything.
  const mayRead = (rec) => owner || (rule === 'private' ? !!who.email && rec._meta.created_by === who.email : rule !== 'anonymous');
  const needEdit = () => { if ((RANK[who.role] || 0) < RANK.editor) throw new HttpError(403, 'You can view this app but not change it.'); };
  const needAuthor = (rec) => {
    if (rule === 'anonymous' && !owner && rec) throw new HttpError(403, `In "${collection}", answers can't be changed once they're sent.`);
    if ((rule !== 'author' && rule !== 'private') || !rec || owner) return;
    if (!who.email || rec._meta.created_by !== who.email) throw new HttpError(403, `In "${collection}", only the person who added a record can change it.`);
  };
  return { rule, owner, mayRead, needEdit, needAuthor };
}

// Anonymous visitors to public apps never see members' emails: each becomes a stable pseudonym.
export function redactor(key) {
  const pseudonym = (email) => email ? 'person-' + createHmac('sha256', key).update(email).digest('hex').slice(0, 8) : email;
  const record = (r) => r && { ...r, _meta: { ...r._meta, created_by: pseudonym(r._meta.created_by), updated_by: pseudonym(r._meta.updated_by) } };
  return { record, event: (e) => ({ ...e, by: pseudonym(e.by), ...(e.record ? { record: record(e.record) } : {}) }) };
}

// A limit someone ran into: the server counts these, so it needs to know which.
const full = (limit, message) => Object.assign(new HttpError(413, message), { limit });

// data: appdata.js. Every operation is (slug, args) -> a plain value.
export function createCellOps({ data, pseudoKey }) {
  const redact = redactor(pseudoKey);
  const count = (n) => n.toLocaleString('en-US');

  // Writes one record: POST adds (with or without an id), PUT creates or replaces by id, PATCH changes some fields.
  // lim: { records, bytes } for the app. via: where the write came from when it isn't the app's own page.
  function write(slug, { rules, who, lim, collection, method, id, body, via = null }) {
    const { rule, needEdit, needAuthor } = recordRules(rules, who, collection);
    needEdit();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'A record is a JSON object.');
    const { id: bodyId, _meta, ...fields } = body;
    const roomForOne = () => { if (data.totals(slug).n >= lim.records) throw full('records', `This app has reached its record limit (${count(lim.records)}). Delete records it no longer needs.`); };
    let recId = id, merged = fields, cur = null;
    if (method === 'POST' && !id) {
      recId = bodyId && ID_RE.test(String(bodyId)) ? String(bodyId) : randomUUID();
      if (bodyId) cur = data.getRecord(slug, collection, recId);
      if (rule && cur) throw new HttpError(409, `A record with id "${bodyId}" already exists in "${collection}".`);
      roomForOne();
    } else if (method === 'PATCH' && id) {
      cur = data.getRecord(slug, collection, id);
      if (!cur) throw new HttpError(404, 'Not found.');
      needAuthor(cur);
      const { id: _i, _meta: _m, ...old } = cur;
      // { votes: { $inc: 1 } } and friends change the stored value, so two people at once both count.
      merged = applyOps(old, fields);
    } else if (method === 'PUT' && id) {
      cur = data.getRecord(slug, collection, id);
      needAuthor(cur);
      if (!cur) roomForOne();
    } else {
      throw new HttpError(405, 'Method not allowed.');
    }
    if (method !== 'PATCH') merged = applyOps({}, merged);
    if (data.totals(slug).bytes + JSON.stringify(merged).length > lim.bytes) throw full('data', `This app has reached its data limit (${Math.round(lim.bytes / 1048576)} MB). Delete records it no longer needs.`);
    // Anonymous answers are stored without anyone's email.
    const record = data.putRecord(slug, collection, recId, merged, rule === 'anonymous' ? null : who.email, via);
    return { record, created: method === 'POST' || !cur };
  }

  const ops = {
    write,
    // Many records at once (an import, a seeded list): all of them or none, checked against the limits first.
    writeMany(slug, { list, ...a }) {
      const has = data.totals(slug), { lim } = a;
      if (has.n + list.length > lim.records) throw full('records', `That would take this app past its record limit (${count(lim.records)}).`);
      if (has.bytes + JSON.stringify(list).length > lim.bytes) throw full('data', `That would take this app past its data limit (${Math.round(lim.bytes / 1048576)} MB).`);
      return data.appTx(slug, () => list.map((body) => write(slug, { ...a, method: 'POST', body })));
    },

    // ---- reading. json: true gives the answer as text ready to send, so a long list is written out once, here,
    // and not again on the server's own thread. redact: the reader isn't signed in, so people are pseudonyms.
    get(slug, { rules, who, collection, id, redact: r }) {
      const rec = data.getRecord(slug, collection, id);
      return rec && recordRules(rules, who, collection).mayRead(rec) ? (r ? redact.record(rec) : rec) : null;
    },
    list(slug, { collection, by, limit, redact: r, json }) {
      const all = by === undefined ? data.listRecords(slug, collection, limit) : data.listRecordsBy(slug, collection, by, limit);
      const out = { records: r ? all.map(redact.record) : all };
      return json ? JSON.stringify(out) : out;
    },
    query(slug, { collection, qy, by, redact: r, json }) {
      const { records, next } = data.queryRecords(slug, collection, qy, by);
      const out = { records: r ? records.map(redact.record) : records, next };
      return json ? JSON.stringify(out) : out;
    },
    aggregate: (slug, { collection, qy, by }) => plain(data.aggregateRecords(slug, collection, qy, by)),
    // What this person could read in the browser: private and anonymous collections follow their rules.
    collections(slug, { rules, who, collection, max }) {
      const owner = who.role === 'owner';
      return data.collections(slug).filter((c) => !collection || c.name === collection).map((c) => {
        const rule = rules?.[c.name] || null, all = owner || !rule || rule === 'author';
        const records = all ? data.listRecords(slug, c.name, 5000) : rule === 'private' ? data.listRecordsBy(slug, c.name, who.email, 5000) : [];
        return { ...c, rule, hidden: !owner && (rule === 'private' || rule === 'anonymous'), count: all ? c.count : records.length, records: records.slice(-max) };
      });
    },
    // For an AI about to make a new app: each list's size, and a few entries to tell the fields from.
    sample: (slug, { limit }) => data.collections(slug).filter((c) => c.name !== 'kit_seeds').map((c) => ({ ...c, sample: limit ? plain(data.queryRecords(slug, c.name, { limit })).records : [] })),
    // Everything people entered, as the text of the file an owner downloads. out: the rest of the file.
    export(slug, { app, files }) {
      return JSON.stringify({ app, collections: Object.fromEntries(data.collections(slug).map((c) => [c.name, data.listRecords(slug, c.name, 1e9)])), ...(files ? { files } : {}) }, null, 2);
    },

    // ---- agents and the CLI
    addEntries(slug, { rules, who, lim, collection, records, via, noReplace, maxRecordBytes }) {
      // A Claude artifact's window.storage data, moved over as { key, value }: stored under the id window.storage looks it up by.
      if (collection === 'storage') records = records.map((r) => (r && r.id === undefined && typeof r.key === 'string' ? { ...r, id: storageId(r.key), value: typeof r.value === 'string' ? r.value : JSON.stringify(r.value) } : r));
      const { needAuthor } = recordRules(rules, who, collection);
      // Check everything before writing anything, so a refused list writes nothing.
      let fresh = 0;
      records.forEach((r, i) => {
        if (!r || typeof r !== 'object' || Array.isArray(r)) throw new HttpError(400, `Entry ${i + 1} isn't a JSON object.`);
        if (JSON.stringify(r).length > maxRecordBytes) throw new HttpError(413, `Entry ${i + 1} is over ${Math.round(maxRecordBytes / 1024)} KB.`);
        if (r.id !== undefined && !ID_RE.test(String(r.id))) throw new HttpError(400, `Entry ${i + 1}'s id "${r.id}" isn't valid: use 1 to 128 letters, digits, _ or -.`);
        const cur = r.id !== undefined ? data.getRecord(slug, collection, String(r.id)) : null;
        if (cur && noReplace) throw new HttpError(409, `Entry ${i + 1}'s id "${r.id}" is already in "${collection}". To change that entry, use update_entry; to add a new one, leave out id.`);
        needAuthor(cur);
        if (!cur) fresh++;
      });
      const has = data.totals(slug);
      if (has.n + fresh > lim.records) throw full('records', `That would take ${slug} past its record limit (${count(lim.records)}).`);
      if (has.bytes + records.reduce((n, r) => n + JSON.stringify(r).length, 0) > lim.bytes) throw full('data', `That would take ${slug} past its data limit (${Math.round(lim.bytes / 1048576)} MB).`);
      return data.appTx(slug, () => records.map((r) => {
        const { id, ...fields } = r;
        return write(slug, { rules, who, lim, collection, via, body: fields, ...(id !== undefined ? { method: 'PUT', id: String(id) } : { method: 'POST' }) });
      }));
    },
    // Takes entries out. rules and who: checked per record, for a page; left out for an owner's tools.
    remove(slug, { rules, who, collection, ids, via = null }) {
      const removed = [], missing = [], rule = rules && recordRules(rules, who, collection);
      for (const id of ids.map(String)) {
        if (rule) rule.needAuthor(data.getRecord(slug, collection, id));
        if (ID_RE.test(id) && data.deleteRecord(slug, collection, id, who.email, via)) removed.push(id); else missing.push(id);
      }
      return { removed, missing };
    },

    // ---- history and undo
    history: (slug, a) => data.history(slug, a),
    // Puts records back the way they were before the given changes (newest first).
    undo: (slug, { changes, email, via }) => data.appTx(slug, () => changes.map((h) => {
      const result = data.revert(slug, h, email, via);
      return { seq: h.seq, collection: h.collection, id: h.id, result, author: h.before?._meta?.created_by || email, record: result === 'removed' || result === 'gone' ? null : data.getRecord(slug, h.collection, h.id) };
    })),

    // ---- problems visitors' browsers reported
    report: (slug, { problem, visitor }) => { data.reportProblem(slug, problem, visitor); },
    problems: (slug, a) => data.problems(slug, a).map(plain),
    problemCounts: (slug) => data.problemCounts(slug).map(plain),
  };
  // Runs one by name, with a bad query reported as the caller's mistake.
  return (op, slug, args = {}) => {
    if (args.lim) data.historyCap(slug, args.lim.bytes);
    try { return ops[op](slug, args); }
    catch (e) { if (e instanceof QueryError) throw new HttpError(400, e.message); throw e; }
  };
}
// SQLite's rows have no prototype, which deepEqual and some callers trip over.
const plain = (v) => (Array.isArray(v) ? v.map(plain) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v);
