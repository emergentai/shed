// Turns what an AI chat (Claude, ChatGPT) hands the connector into files Shed can serve.
// People in a chat don't have folders: they have one HTML page, or one React component
// (a Claude artifact, a ChatGPT canvas), and maybe a few extra text files.
import { HttpError } from './errors.js';

const MAX_TEXT = 5 * 1024 * 1024;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// What a React artifact usually imports. Anything else is fetched from esm.sh by name.
const REACT = '18.3.1';
const IMPORTS = {
  react: `https://esm.sh/react@${REACT}`,
  'react/': `https://esm.sh/react@${REACT}/`,
  'react-dom': `https://esm.sh/react-dom@${REACT}?external=react`,
  'react-dom/client': `https://esm.sh/react-dom@${REACT}/client?external=react`,
  'lucide-react': 'https://esm.sh/lucide-react@0.460.0?external=react',
  recharts: 'https://esm.sh/recharts@2.13.3?external=react,react-dom',
  lodash: 'https://esm.sh/lodash@4.17.21',
  papaparse: 'https://esm.sh/papaparse@5.4.1',
  'date-fns': 'https://esm.sh/date-fns@4.1.0',
  mathjs: 'https://esm.sh/mathjs@13.2.2',
  d3: 'https://esm.sh/d3@7.9.0',
  three: 'https://esm.sh/three@0.170.0',
  'framer-motion': 'https://esm.sh/framer-motion@11.11.17?external=react,react-dom',
  'canvas-confetti': 'https://esm.sh/canvas-confetti@1.9.3',
  'chart.js': 'https://esm.sh/chart.js@4.4.6',
  'chart.js/auto': 'https://esm.sh/chart.js@4.4.6/auto',
  xlsx: 'https://esm.sh/xlsx@0.18.5',
  // shadcn/ui, as Claude artifacts import it: Shed's own copy of the components (sdk/ui.js).
  '@/': '/_shed/ui/',
};
// The "@/..." paths Shed provides. Anything else under "@/" was a file in someone's own project.
const SHADCN = /^@\/(components\/ui\/[a-z0-9-]+|lib\/utils|hooks\/use-(toast|mobile))$/;

/** Imports a React component can't have on Shed: local files of a project, other than shadcn/ui's, which Shed provides. */
export function unsupportedImports(code) {
  return [...new Set([...String(code).matchAll(/from\s+['"](@\/[^'"]+)['"]/g)].map((m) => m[1]))].filter((p) => !SHADCN.test(p));
}

/**
 * A page for one React component (default export), like a Claude artifact or a ChatGPT canvas.
 * The browser compiles it on load (Babel), with React and common libraries from esm.sh and Tailwind
 * for its classes, so it looks the way it did in the chat.
 */
export function reactPage(code, title = 'App') {
  const bad = unsupportedImports(code);
  if (bad.length) throw new HttpError(400, `This component imports ${bad.join(', ')}, a file from the project it was made in. Put that code in the component itself, then publish again. (shadcn/ui imports, "@/components/ui/...", work as they are.)`);
  const src = JSON.stringify(String(code)).replace(/</g, '\\u003c');
  const map = JSON.stringify({ imports: IMPORTS });
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<script src="https://cdn.tailwindcss.com"></script>
<script type="importmap">${map}</script>
<script src="/_shed/sdk.js"></script>
<script src="/_shed/storage.js"></script>
<script src="https://unpkg.com/@babel/standalone@7.26.2/babel.min.js"></script>
<style>body{margin:0}#shed-error{font:14px/1.5 ui-monospace,Menlo,monospace;padding:24px;color:#8a1c1c;white-space:pre-wrap}</style>
</head><body><div id="root"></div>
<script type="application/json" id="shed-source">${src}</script>
<script type="module">
// Published from an AI chat with Shed. The component below is compiled in your browser.
import React from 'react';
import { createRoot } from 'react-dom/client';
const show = (e) => { document.getElementById('root').innerHTML = '<div id="shed-error"></div>'; document.getElementById('shed-error').textContent = 'This page could not start:\\n\\n' + (e && e.message || e); console.error(e); };
try {
  const source = JSON.parse(document.getElementById('shed-source').textContent);
  const out = Babel.transform(source, { filename: 'app.tsx', presets: [['react', { runtime: 'automatic' }], ['typescript', { isTSX: true, allExtensions: true }]] }).code;
  // Bare imports ("lucide-react", "some-lib") resolve through the import map, or else esm.sh.
  const code = out.replace(/(from\\s*|import\\s*\\(?\\s*)(['"])([^'"./][^'"]*)\\2/g, (m, pre, q, name) => {
    const known = name in ${JSON.stringify(Object.fromEntries(Object.keys(IMPORTS).map((k) => [k, 1])))} || name.startsWith('react/') || name.startsWith('react-dom/') || name.startsWith('@/');
    return known || /^https?:/.test(name) ? m : pre + q + 'https://esm.sh/' + name + '?external=react,react-dom' + q;
  });
  const mod = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  const App = mod.default || Object.values(mod).find((v) => typeof v === 'function');
  if (!App) throw new Error('The code has no component to show. It needs "export default function App() { ... }".');
  createRoot(document.getElementById('root')).render(React.createElement(App));
} catch (e) { show(e); }
</script>
</body></html>
`;
}

/** Load Shed's SDK (and window.storage, for Claude artifacts that save data) into an HTML page. */
export function withSdk(html, { shareSaved = false } = {}) {
  let s = String(html);
  // localStorage, shared: loaded before the page's own scripts, so they read shared data from the start.
  if (shareSaved && !s.includes('/_shed/shared-storage.js')) {
    const tags = '<script src="/_shed/sdk.js"></script><script src="/_shed/shared-storage.js"></script>';
    const head = s.match(/<head[^>]*>/i);
    s = head ? s.replace(head[0], head[0] + tags) : tags + s;
  }
  const needsStorage = /window\.storage|\bstorage\.(get|set|list|delete)\(/.test(s) && !s.includes('/_shed/storage.js');
  const needsSdk = !s.includes('/_shed/sdk.js') && (needsStorage || /\bshed\.(db|me|can|login|on|files|integrations)\b/.test(s));
  if (!needsSdk && !needsStorage) return s;
  const tags = (needsSdk ? '<script src="/_shed/sdk.js"></script>' : '') + (needsStorage ? '<script src="/_shed/storage.js"></script>' : '');
  const head = s.match(/<head[^>]*>/i);
  if (head) return s.replace(head[0], head[0] + tags);
  return tags + s;
}

/**
 * Files to deploy from chat content: { html } a whole page, or { react } a component; plus
 * optional extra { files: [{ path, content } | { path, base64 }] }. Returns [{ path, data (base64) }].
 */
export function filesFromChat({ html, react, files = [], title = 'App', shareSaved = false }) {
  if (html != null && react != null) throw new HttpError(400, 'Send the page as html or as react, not both.');
  const out = [];
  const add = (p, buf) => {
    if (buf.length > MAX_TEXT) throw new HttpError(413, `${p} is over 5 MB.`);
    out.push({ path: p, data: buf.toString('base64') });
  };
  if (html != null) {
    let page = String(html);
    if (!/<html|<body|<head|<!doctype/i.test(page)) page = `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body>\n${page}\n</body></html>\n`;
    add('index.html', Buffer.from(withSdk(page, { shareSaved })));
  } else if (react != null) {
    add('index.html', Buffer.from(reactPage(react, title)));
  }
  for (const f of Array.isArray(files) ? files : []) {
    const p = String(f?.path || '').replace(/^\.?\//, '');
    if (!p) throw new HttpError(400, 'Every extra file needs a path, such as "style.css".');
    if (p === 'index.html' && out.length) throw new HttpError(400, 'index.html came twice: once as the page and once in files.');
    const buf = f.base64 != null ? Buffer.from(String(f.base64), 'base64') : Buffer.from(String(f.content ?? ''));
    add(p, p.endsWith('.html') ? Buffer.from(withSdk(buf.toString(), { shareSaved })) : buf);
  }
  if (!out.some((f) => f.path === 'index.html')) throw new HttpError(400, 'Nothing to publish: send the page as html (a full HTML document) or react (a component).');
  return out;
}

/** A name for an app's address, from a title: "Team Lunch Poll!" -> "team-lunch-poll". */
export function slugFromTitle(title) {
  const s = String(title || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return s || 'my-app';
}

// window.storage for Claude artifacts that save data, served at /_shed/storage.js.
// Shared keys live in the app's "storage" collection, so everyone with access sees the same data;
// personal keys stay in this browser, per signed-in person.
export const STORAGE_JS = `// SPDX-License-Identifier: MIT. window.storage on Shed, for pages made as Claude artifacts.
(function () {
  if (!window.shed) return;
  const col = window.shed.db('storage');
  const enc = new TextEncoder();
  async function idFor(key) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(key))));
    return 'k' + Array.from(h.slice(0, 20), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let who = null;
  const me = () => (who ||= window.shed.me().then((m) => (m.user ? m.user.email : 'visitor') + ':' + m.app.slug).catch(() => 'visitor'));
  const local = async (key) => 'shed-storage:' + (await me()) + ':' + key;
  window.storage = {
    async get(key, shared = false) {
      if (!shared) { const v = localStorage.getItem(await local(key)); return v === null ? null : { key, value: v, shared: false }; }
      const r = await col.get(await idFor(key));
      return r ? { key, value: r.value, shared: true } : null;
    },
    async set(key, value, shared = false) {
      const v = typeof value === 'string' ? value : JSON.stringify(value);
      if (!shared) { localStorage.setItem(await local(key), v); return { key, value: v, shared: false }; }
      await col.put(await idFor(key), { key: String(key), value: v });
      return { key, value: v, shared: true };
    },
    async delete(key, shared = false) {
      if (!shared) { localStorage.removeItem(await local(key)); return { key, deleted: true, shared: false }; }
      await col.remove(await idFor(key)).catch((e) => { if (e.status !== 404) throw e; });
      return { key, deleted: true, shared: true };
    },
    async list(prefix = '', shared = false) {
      let keys;
      if (!shared) {
        const base = await local('');
        keys = Object.keys(localStorage).filter((k) => k.startsWith(base)).map((k) => k.slice(base.length));
      } else keys = (await col.list({ limit: 5000 })).map((r) => r.key);
      return { keys: keys.filter((k) => String(k).startsWith(prefix || '')), prefix, shared };
    },
  };
})();
`;

/** Does a page keep its data in the browser only? (Then nobody else sees it unless it's shared.) */
export const savesLocally = (code) => /\blocalStorage\b/.test(String(code)) && !/shed\.db\(|window\.storage|\/_shed\/shared-storage\.js/.test(String(code));

// localStorage, shared through Shed, served at /_shed/shared-storage.js. For pages made elsewhere
// (a ChatGPT canvas, say) that save in the browser: what one person saves, everyone with access sees.
// It loads the shared data before the page's own scripts run, so the page's code works unchanged.
export const SHARED_STORAGE_JS = `// SPDX-License-Identifier: MIT. localStorage shared through Shed.
(function () {
  var COL = 'localstorage', map = Object.create(null), ids = Object.create(null), canWrite = true;
  function idFor(key) { // FNV-1a, twice, for a short stable id
    var h1 = 0x811c9dc5, h2 = 0x01000193 ^ key.length;
    for (var i = 0; i < key.length; i++) { var c = key.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822507); }
    return 'k' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
  }
  try {
    var x = new XMLHttpRequest();
    x.open('GET', '/_shed/db/' + COL + '?limit=5000', false); x.setRequestHeader('x-shed', '1'); x.send();
    if (x.status === 200) JSON.parse(x.responseText).records.forEach(function (r) { map[r.key] = r.value; ids[r.key] = r.id; });
  } catch (e) {}
  function note(text) {
    var n = document.getElementById('shed-note');
    if (!n) { n = document.createElement('div'); n.id = 'shed-note'; n.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;background:#15140f;color:#f4f4f0;font:15px/1.4 system-ui,sans-serif;padding:10px 14px;box-shadow:0 4px 18px rgba(0,0,0,.25);cursor:pointer'; document.body.appendChild(n); }
    n.textContent = text; return n;
  }
  function save(key, value) {
    if (!canWrite) return;
    var body = value === null ? null : JSON.stringify({ key: key, value: value });
    fetch('/_shed/db/' + COL + '/' + (ids[key] || (ids[key] = idFor(key))), { method: value === null ? 'DELETE' : 'PUT', credentials: 'same-origin', headers: { 'x-shed': '1', 'content-type': 'application/json' }, body: body })
      .then(function (r) { if (r.status === 403 || r.status === 401) { canWrite = false; note('You can look at this, but your changes aren\\'t saved. Ask its owner for edit access.'); } });
  }
  var store = {
    getItem: function (k) { k = String(k); return k in map ? map[k] : null; },
    setItem: function (k, v) { k = String(k); v = String(v); if (map[k] === v) return; map[k] = v; save(k, v); },
    removeItem: function (k) { k = String(k); if (!(k in map)) return; delete map[k]; save(k, null); },
    clear: function () { Object.keys(map).forEach(function (k) { store.removeItem(k); }); },
    key: function (i) { return Object.keys(map)[i] || null; },
    get length() { return Object.keys(map).length; },
  };
  try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return store; } }); } catch (e) {}
  // Someone else changed something: update, tell the page, and offer a refresh for pages that only draw once.
  if (window.shed) window.shed.on(function (ev) {
    if (ev.collection !== COL) return;
    var key = ev.record ? ev.record.key : Object.keys(ids).find(function (k) { return ids[k] === ev.id; });
    if (key === undefined) return;
    var old = key in map ? map[key] : null, val = ev.op === 'delete' ? null : ev.record.value;
    if (old === val) return;
    if (val === null) delete map[key]; else { map[key] = val; ids[key] = ev.id; }
    try { window.dispatchEvent(new StorageEvent('storage', { key: key, oldValue: old, newValue: val })); } catch (e) {}
    note('Someone made a change. Tap to see it.').onclick = function () { location.reload(); };
  });
})();
`;
