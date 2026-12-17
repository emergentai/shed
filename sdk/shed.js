// SPDX-License-Identifier: MIT (see sdk/LICENSE). Apps that load this SDK do not inherit the server's AGPL.
// Shed browser SDK. Every app can load it from /_shed/sdk.js:
//
//   <script src="/_shed/sdk.js"></script>
//   const me = await shed.me();                 // { user: { email } | null, role, app: { slug, name, owner } }
//   if (await shed.can('edit')) showForm();     // 'view' | 'edit' | 'own'
//   const todos = shed.db('todos');
//   await todos.add({ text: 'Ship it' });       // stored server-side, shared with everyone who has access
//   todos.subscribe((records) => render(records)); // live: fires on every change by anyone
//   const open = await todos.query({ where: { done: false }, orderBy: '-_meta.created_at', limit: 20 });
//   await todos.update(id, { votes: shed.inc(1) });  // safe when many people vote at once
//   const file = await shed.files.upload(input.files[0]); // { id, name, type, size, url }: save it in a record
(function () {
  async function call(method, path, body) {
    const r = await fetch('/_shed/' + path, {
      method,
      credentials: 'same-origin',
      headers: { 'x-shed': '1', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || r.statusText); e.status = r.status; throw e; }
    return j;
  }

  // One live stream per app whose data the page uses (its own, and any connected app's).
  const streams = new Map(); // app ('' = this one) -> { source, listeners:Set, reconnects:Set }
  function stream(app = '') {
    let st = streams.get(app);
    if (st) return st;
    st = { source: null, listeners: new Set(), reconnects: new Set() };
    streams.set(app, st);
    st.source = new EventSource('/_shed/events' + (app ? '?app=' + encodeURIComponent(app) : ''));
    st.source.onmessage = (m) => { const ev = JSON.parse(m.data); st.listeners.forEach((fn) => fn(ev)); };
    // The browser reconnects on its own after a drop; reload subscribed lists so changes made meanwhile aren't missed.
    let opened = false;
    st.source.onopen = () => { if (opened) st.reconnects.forEach((fn) => fn()); opened = true; };
    return st;
  }

  // shed.db('tasks') is this app's collection. shed.db('tasks', { app: 'crm' }) is another app's, when that
  // app allows it: two apps, one set of data, both live.
  function db(name, opts = {}) {
    const app = opts.app || '';
    const qs = (extra) => { const p = new URLSearchParams(extra); if (app) p.set('app', app); const s = p.toString(); return s ? '?' + s : ''; };
    const base = 'db/' + encodeURIComponent(name);
    const id = (x) => base + '/' + encodeURIComponent(x);
    const col = {
      list: async (o = {}) => (await call('GET', base + qs(o.limit ? { limit: o.limit } : {}))).records,
      // Filter, sort and page on the server: { where: { status: 'open', votes: { gt: 3 } }, orderBy: '-votes', limit: 50 }.
      // Returns { records, next }; pass offset: next for the following page.
      query: (q = {}) => call('GET', base + qs({ q: JSON.stringify(q) })),
      // How many match, or totals per value: count({ done: false }), group('choice'), group('team', { sum: 'hours' }).
      count: async (where) => (await call('GET', base + qs({ agg: JSON.stringify({ where }) }))).count,
      group: async (field, o = {}) => (await call('GET', base + qs({ agg: JSON.stringify({ ...o, groupBy: field }) }))).groups,
      get: (key) => call('GET', id(key) + qs({})).catch((e) => { if (e.status === 404) return null; throw e; }),
      add: (record) => call('POST', base + qs({}), record),
      // Many at once, all or none: an import, a seeded list.
      addMany: async (records) => (await call('POST', base + qs({ many: '1' }), records)).records,
      put: (key, record) => call('PUT', id(key) + qs({}), record),
      // update(id, { votes: shed.inc(1), tags: shed.push('urgent') }) changes values in place, safely at the same time as others.
      update: (key, patch) => call('PATCH', id(key) + qs({}), patch),
      remove: (key) => call('DELETE', id(key) + qs({})),
      // Calls fn(records) now and again after every change to this collection. With a query, fn gets
      // just the records that match it, re-read from the server after each change.
      subscribe(fn, q) {
        const st = stream(app);
        let records = [], timer = null;
        const refresh = async () => { records = q ? (await col.query(q)).records : await col.list(); fn(records.slice(), null); };
        const onEvent = (ev) => {
          if (ev.collection !== name) return;
          if (q) { clearTimeout(timer); timer = setTimeout(refresh, 60); return; }
          if (ev.op === 'delete') records = records.filter((r) => r.id !== ev.id);
          else { const i = records.findIndex((r) => r.id === ev.id); i >= 0 ? (records[i] = ev.record) : records.push(ev.record); }
          fn(records.slice(), ev);
        };
        st.listeners.add(onEvent); st.reconnects.add(refresh); refresh();
        return () => { st.listeners.delete(onEvent); st.reconnects.delete(refresh); clearTimeout(timer); };
      },
    };
    return col;
  }

  // Files people upload: a photo, a receipt, a CV. upload() returns { id, name, type, size, url }; keep it in a
  // record so others can find it (the url opens for anyone who can open the app).
  const files = {
    async upload(file, opts = {}) {
      if (!file || typeof file.size !== 'number') throw new Error('Pass a File, e.g. input.files[0].');
      const r = await fetch('/_shed/files' + (opts.anonymous ? '?anonymous=1' : ''), {
        method: 'POST', credentials: 'same-origin',
        headers: { 'x-shed': '1', 'content-type': file.type || 'application/octet-stream', 'x-shed-filename': encodeURIComponent(opts.name || file.name || 'file') },
        body: file,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = new Error(j.error || r.statusText); e.status = r.status; throw e; }
      return j;
    },
    // Your own uploads; an owner gets everyone's.
    list: async () => (await call('GET', 'files')).files,
    remove: (id) => call('DELETE', 'files/' + encodeURIComponent(typeof id === 'object' ? id.id : id)),
  };


  const RANK = { none: 0, viewer: 1, editor: 2, owner: 3 };
  const NEED = { view: 'viewer', edit: 'editor', own: 'owner' };
  let mePromise = null;

  window.shed = {
    me: () => (mePromise ||= call('GET', 'me').catch((e) => { mePromise = null; throw e; })),
    // await shed.can('edit') -> true for editors and owners. Use it to hide controls people can't use.
    can: async (what = 'edit') => RANK[(await window.shed.me()).role] >= RANK[NEED[what] || what],
    login: () => { location.href = '/_shed/login?next=' + encodeURIComponent(location.pathname + location.search); },
    logout: () => { location.href = '/_shed/logout'; },
    db,
    files,
    // Changes made in place by update(): shed.inc(1), shed.push(value), shed.pull(value), shed.unset().
    inc: (n = 1) => ({ $inc: n }),
    push: (v) => ({ $push: v }),
    pull: (v) => ({ $pull: v }),
    unset: () => ({ $unset: true }),
    on: (fn, opts = {}) => { const st = stream(opts.app || ''); st.listeners.add(fn); return () => st.listeners.delete(fn); },
  };
})();
