// SPDX-License-Identifier: MIT (see sdk/LICENSE). Apps that load this SDK do not inherit the server's AGPL.
// Shed browser SDK. Every app can load it from /_shed/sdk.js:
//
//   <script src="/_shed/sdk.js"></script>
//   const me = await shed.me();                 // { user: { email } | null, role, app }
//   const todos = shed.db('todos');
//   await todos.add({ text: 'Ship it' });       // stored server-side, shared with everyone who has access
//   todos.subscribe((records) => render(records)); // live: fires on every change by anyone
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
  function stream() {
    if (source) return;
    source = new EventSource('/_shed/events');
    source.onmessage = (m) => { const ev = JSON.parse(m.data); listeners.forEach((fn) => fn(ev)); };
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
        listeners.add(onEvent); stream(); refresh();
        return () => listeners.delete(onEvent);
      },
    };
  }

  window.shed = {
    me: () => call('GET', 'me'),
    login: () => { location.href = '/_shed/login?next=' + encodeURIComponent(location.pathname + location.search); },
    logout: () => { location.href = '/_shed/logout'; },
    db,
    on: (fn) => { listeners.add(fn); stream(); return () => listeners.delete(fn); },
  };
})();
