// The files of each app's versions: reading them fast, and keeping a copy in object storage.
//
// A version never changes once it's published, so what's read from disk is kept in memory, already compressed, with a
// fingerprint (ETag). A browser that has a page asks "still this one?" and gets a few bytes back instead of the page.
//
// With backups on, each version is also stored as one object, code/<app>/<when the app was made>/v<n>.gz. A version
// that isn't on this disk (a new machine, after a restore) is fetched the first time someone opens the app.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip), brotli = promisify(zlib.brotliCompress);

const TEXT = /\.(html?|m?js|css|json|svg|txt|md|csv|xml|map|wasm)$/i;
export const LETTERS = [...'abcdefghijklmnopqrstuvwxyz0123456789']; // what an app's name can start with
const WATCH = '<script src="/_shed/watch.js"></script>';

// One object for a whole version: the length of the list, the list ([path, size], as JSON), then the files end to end.
export function pack(files) {
  const head = Buffer.from(JSON.stringify(files.map((f) => [f.path, f.data.length]))), n = Buffer.alloc(4);
  n.writeUInt32BE(head.length);
  return Buffer.concat([n, head, ...files.map((f) => f.data)]);
}
export function unpack(buf) {
  const n = buf.readUInt32BE(0);
  let at = 4 + n;
  return JSON.parse(buf.subarray(4, at).toString()).map(([p, size]) => ({ path: p, data: buf.subarray(at, (at += size)) }));
}

const etagOf = (body) => `W/"${createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`;
// Adds the gzip and brotli forms to an entry, unless it's small or they don't help.
async function squash(e) {
  const { body } = e;
  if (body.length <= 1024) return;
  [e.gz, e.br] = await Promise.all([gzip(body, { level: 6 }), brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } })]);
  if (e.gz.length > body.length * 0.95) e.gz = e.br = null;
}

// store: versions and apps. blobs: where copies go, or null. cacheBytes: memory for pages.
export function createSites({ appsDir, store, blobs = null, cacheBytes = 64 * 1048576, maxFile = 4 * 1048576, log = () => {}, room = async () => {} }) {
  const dirOf = (slug, v) => path.join(appsDir, slug, `v${v}`);
  const keyOf = (app, v) => `code/${app.slug}/${app.created_at}/v${v}.gz`;
  const cache = new Map(); // "slug/created/version/path" -> entry, least recently used first
  let held = 0;
  const weight = (e) => 200 + (e.body?.length || 0) + (e.br?.length || 0) + (e.gz?.length || 0);
  function keep(key, e) {
    cache.set(key, e); e.w = weight(e); held += e.w;
    for (const [k, x] of cache) { if (held <= cacheBytes) break; cache.delete(k); held -= x.w; }
  }
  function forget(slug) { for (const [k, e] of cache) if (k.startsWith(slug + '/')) { cache.delete(k); held -= e.w; } }

  // ---- copies in object storage
  async function walk(dir, rel = '', out = []) {
    for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path.join(dir, e.name), r, out);
      else out.push({ path: r, data: await fsp.readFile(path.join(dir, e.name)) });
    }
    return out;
  }
  async function save(app, v, files) {
    if (!blobs) return;
    const body = await gzip(pack(files || await walk(dirOf(app.slug, v))), { level: 5 });
    await blobs.put(keyOf(app, v), body, { size: body.length, type: 'application/gzip' });
  }
  const fetching = new Map(), here = new Set();
  // Makes sure a version's files are on this disk. Almost always they are, and that's remembered.
  async function ensure(app, v = app.current_version) {
    const dir = dirOf(app.slug, v);
    if (!blobs || !v || here.has(dir)) return;
    if (!fs.existsSync(dir)) {
      let p = fetching.get(dir);
      if (!p) fetching.set(dir, (p = fetchVersion(app, v, dir).finally(() => fetching.delete(dir))));
      if (!await p) return;
    }
    if (here.size > 50000) here.clear();
    here.add(dir);
  }
  // Takes a version's files off this disk, once the copy in storage is checked to be the same. Returns the bytes freed, or 0.
  async function cool(app, v) {
    const dir = dirOf(app.slug, v);
    if (!blobs || !v || !fs.existsSync(dir)) return 0;
    const files = await walk(dir);
    let s = await blobs.get(keyOf(app, v));
    if (!s) { await save(app, v, files); s = await blobs.get(keyOf(app, v)); }
    const parts = []; for await (const c of s) parts.push(c);
    const stored = new Map(unpack(await gunzip(Buffer.concat(parts))).map((f) => [f.path, f.data]));
    if (stored.size !== files.length || !files.every((f) => stored.get(f.path)?.equals(f.data))) { log('error', 'code_differs', { app: app.slug, version: v }); await save(app, v, files); return 0; }
    const aside = path.join(appsDir, `.tmp-${randomUUID()}`);
    here.delete(dir);
    await fsp.rename(dir, aside); // all at once, so nobody is served half a version
    await fsp.rm(aside, { recursive: true, force: true });
    return files.reduce((n, f) => n + f.data.length, 0);
  }
  async function fetchVersion(app, v, dir) {
    await room(); // it's about to take some of the disk
    const s = await blobs.get(keyOf(app, v));
    if (!s) { log('error', 'code_missing', { app: app.slug, version: v }); return false; }
    const parts = []; for await (const c of s) parts.push(c);
    const tmp = path.join(appsDir, `.tmp-${randomUUID()}`);
    try {
      for (const f of unpack(await gunzip(Buffer.concat(parts)))) {
        const dest = path.join(tmp, f.path);
        if (!dest.startsWith(tmp + path.sep)) throw new Error('Bad path in a stored version.');
        await fsp.mkdir(path.dirname(dest), { recursive: true });
        await fsp.writeFile(dest, f.data);
      }
      await fsp.mkdir(path.dirname(dir), { recursive: true });
      await fsp.rename(tmp, dir);
      log('info', 'code_fetched', { app: app.slug, version: v });
      return true;
    } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
  }
  // Stores every version that has no copy yet, and removes the copies of apps that are gone, once `kept(slug)` says
  // their backups have run out too.
  async function tidy({ kept }) {
    if (!blobs) return { saved: 0, removed: 0 };
    let saved = 0, removed = 0;
    const every = store.db.prepare('SELECT slug, created_at FROM apps').all();
    // One first letter at a time, so a list of millions is never in memory at once.
    for (const letter of LETTERS) { const r = await tidyPart(letter, every.filter((a) => a.slug[0] === letter), kept, every.length > 0); saved += r.saved; removed += r.removed; }
    return { saved, removed };
  }
  async function tidyPart(letter, apps, kept, any) {
    const have = new Set((await blobs.list('code/' + letter)).map((o) => o.key)), want = new Set();
    let saved = 0, removed = 0;
    for (const app of apps) for (const { version } of store.versions(app.slug)) {
      const key = keyOf(app, version); want.add(key);
      if (have.has(key) || !fs.existsSync(dirOf(app.slug, version))) continue;
      await save(app, version); saved++;
    }
    // A server with no apps at all is more likely a mistake than a clear-out: leave the copies alone.
    if (any) for (const key of have) if (!want.has(key) && !kept(key.split('/')[1])) { await blobs.remove(key); removed++; }
    return { saved, removed };
  }

  // ---- reading
  // A file of an app's live version: { body, etag, type ext, gz, br } in memory, { file, size, etag } for a big one, or null.
  async function read(app, rel) {
    const key = `${app.slug}/${app.created_at}/${app.current_version}/${rel}`;
    const hit = cache.get(key);
    if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
    const root = dirOf(app.slug, app.current_version);
    if (here.has(root) && !fs.existsSync(root)) here.delete(root);
    await ensure(app);
    let file = path.resolve(root, '.' + path.posix.normalize('/' + rel));
    if (file !== root && !file.startsWith(root + path.sep)) return null;
    let st = await fsp.stat(file).catch(() => null);
    if (st?.isDirectory()) { file = path.join(file, 'index.html'); st = await fsp.stat(file).catch(() => null); }
    if (!st && !path.extname(file)) { file = path.join(root, 'index.html'); st = await fsp.stat(file).catch(() => null); } // SPA fallback
    if (!st?.isFile()) return null;
    const ext = path.extname(file).toLowerCase();
    if (st.size > maxFile) return { file, size: st.size, ext, etag: `W/"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"` };
    let body = await fsp.readFile(file);
    if (ext === '.html' || ext === '.htm') {
      // HTML pages get Shed's error watcher first thing, on the same line, so line numbers in reports match the file:
      // after <head>, else <html>, else the doctype (never before it: that would put the page in quirks mode).
      const text = body.toString('utf8');
      const m = text.match(/<head(\s[^>]*)?>/i) || text.match(/<html(\s[^>]*)?>/i) || text.match(/^\s*<!doctype[^>]*>/i);
      const at = m ? m.index + m[0].length : 0;
      body = Buffer.from(text.slice(0, at) + WATCH + text.slice(at));
    }
    const e = { body, ext, etag: etagOf(body) };
    if (TEXT.test(file)) await squash(e);
    // Two people asking first at the same moment both read it; only one copy is kept. A deleted app's isn't.
    if (!cache.has(key) && store.app(app.slug)?.created_at === app.created_at) keep(key, e);
    return e;
  }
  // A page changed on its way out (Google Tag Manager added): the same entry shape as read() gives, compressed once and kept
  // for a while. Its ETag comes from the new bytes, so it changes when what was added does. `make` gets the page's text.
  const variants = new Map(); // "etag|tag" -> entry, least recently used first
  async function derive(f, tag, make) {
    const key = `${f.etag}|${tag}`;
    const hit = variants.get(key);
    if (hit) { variants.delete(key); variants.set(key, hit); return hit; }
    const body = Buffer.from(make(f.body.toString('utf8')));
    const e = { body, ext: f.ext, etag: etagOf(body) };
    await squash(e);
    variants.set(key, e);
    if (variants.size > 200) variants.delete(variants.keys().next().value);
    return e;
  }
  // The smallest form of it this browser takes.
  function pick(e, accept = '') {
    const a = String(accept);
    if (e.br && /\bbr\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/i.test(a)) return { body: e.br, encoding: 'br' };
    if (e.gz && /\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/i.test(a)) return { body: e.gz, encoding: 'gzip' };
    return { body: e.body, encoding: null };
  }
  return { read, derive, pick, ensure, save, cool, tidy, dirOf, removeCopy: (app, v) => blobs?.remove(keyOf(app, v)),
    forget(slug) { forget(slug); for (const d of here) if (d.startsWith(path.join(appsDir, slug) + path.sep)) here.delete(d); }, stats: () => ({ files: cache.size, bytes: held }) };
}
