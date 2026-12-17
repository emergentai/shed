// SPDX-License-Identifier: MIT (see sdk/LICENSE). Apps that load this SDK do not inherit the server's AGPL.
// Shed browser SDK. Every app can load it from /_shed/sdk.js:
//
//   <script src="/_shed/sdk.js"></script>
//   const me = await shed.me();                 // { user: { email } | null, role, app: { slug, name, owner } }
//   if (await shed.can('edit')) showForm();     // 'view' | 'edit' | 'own'
//   const todos = shed.db('todos');
//   await todos.add({ text: 'Ship it' });       // stored server-side, shared with everyone who has access
//   todos.subscribe((records) => render(records)); // live: fires on every change by anyone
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

  let source = null;
  const listeners = new Set();
  const reconnects = new Set();
  function stream() {
    if (source) return;
    source = new EventSource('/_shed/events');
    source.onmessage = (m) => { const ev = JSON.parse(m.data); listeners.forEach((fn) => fn(ev)); };
    // The browser reconnects on its own after a drop; reload subscribed lists so changes made meanwhile aren't missed.
    let opened = false;
    source.onopen = () => { if (opened) reconnects.forEach((fn) => fn()); opened = true; };
  }

  function db(name) {
    const base = 'db/' + encodeURIComponent(name);
    const id = (x) => base + '/' + encodeURIComponent(x);
    return {
      list: async (opts = {}) => (await call('GET', base + (opts.limit ? '?limit=' + opts.limit : ''))).records,
      get: (key) => call('GET', id(key)).catch((e) => { if (e.status === 404) return null; throw e; }),
      add: (record) => call('POST', base, record),
      put: (key, record) => call('PUT', id(key), record),
      update: (key, patch) => call('PATCH', id(key), patch),
      remove: (key) => call('DELETE', id(key)),
      // Calls fn(records) now and again after every change to this collection.
      subscribe(fn) {
        let records = [];
        const refresh = async () => { records = await this.list(); fn(records, null); };
        const onEvent = (ev) => {
          if (ev.collection !== name) return;
          if (ev.op === 'delete') records = records.filter((r) => r.id !== ev.id);
          else { const i = records.findIndex((r) => r.id === ev.id); i >= 0 ? (records[i] = ev.record) : records.push(ev.record); }
          fn(records.slice(), ev);
        };
        listeners.add(onEvent); reconnects.add(refresh); stream(); refresh();
        return () => { listeners.delete(onEvent); reconnects.delete(refresh); };
      },
    };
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
    on: (fn) => { listeners.add(fn); stream(); return () => listeners.delete(fn); },
  };
})();
