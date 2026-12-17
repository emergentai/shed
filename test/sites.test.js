// Serving apps' files (sites.js): a page a browser already has isn't sent again, what is sent is small, and neither
// ever shows an old version or another app's page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createShed } from '../src/server.js';
import { pack, unpack, createSites } from '../src/sites.js';

let shed, port, base, dataDir;
before(async () => {
  port = 23333 + (process.pid % 3000); // below the range other tests' ports come from
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-sites-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, log: () => {}, requestLog: false, sendEmail: () => {} });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
function req(method, host, p, headers = {}, body) {
  return new Promise((res, rej) => {
    const d = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(d ? { 'content-type': 'application/json', 'content-length': d.length } : {}), ...headers } }, (x) => {
      const c = []; x.on('data', (b) => c.push(b)); x.on('end', () => res({ status: x.statusCode, headers: x.headers, body: Buffer.concat(c) }));
    });
    r.on('error', rej); r.end(d);
  });
}
const cli = () => ({ authorization: 'Bearer ' + shed.store.createSession(shed.store.ensureUser('o@acme.com').id, 'cli') });
const deploy = async (slug, files) => { const r = await req('POST', base, `/api/apps/${slug}/deploy`, cli(), { files: Object.entries(files).map(([p, t]) => ({ path: p, data: Buffer.from(t).toString('base64') })) }); assert.equal(r.status, 200, r.body.toString()); };
const open = (slug) => req('POST', base, `/api/apps/${slug}/share`, cli(), { public_role: 'viewer' });
const page = (w) => `<!doctype html><html><head><title>${w}</title></head><body>${`<p>${w} line</p>`.repeat(200)}</body></html>`;

test('sent compressed when the browser takes it, and not at all when it has it', async () => {
  await deploy('site', { 'index.html': page('one'), 'pic.png': Buffer.alloc(5000, 7), 'big.js': '/*' + 'x'.repeat(5 * 1048576) + '*/' }); await open('site');
  const plain = await req('GET', `site.${base}`, '/');
  assert.equal(plain.headers['content-encoding'], undefined); assert.match(plain.body.toString(), /<head><script src="\/_shed\/watch.js">/);
  const br = await req('GET', `site.${base}`, '/', { 'accept-encoding': 'gzip, deflate, br' });
  assert.equal(br.headers['content-encoding'], 'br'); assert.equal(br.headers.vary, 'Accept-Encoding'); assert.deepEqual(zlib.brotliDecompressSync(br.body), plain.body);
  const gz = await req('GET', `site.${base}`, '/', { 'accept-encoding': 'gzip, br;q=0' });
  assert.equal(gz.headers['content-encoding'], 'gzip'); assert.deepEqual(zlib.gunzipSync(gz.body), plain.body);
  const again = await req('GET', `site.${base}`, '/', { 'if-none-match': br.headers.etag });
  assert.equal(again.status, 304); assert.equal(again.body.length, 0); assert.match(again.headers['content-security-policy'], /frame-ancestors/);
  const head = await req('HEAD', `site.${base}`, '/'); assert.equal(head.body.length, 0); assert.equal(Number(head.headers['content-length']), plain.body.length);
  const pic = await req('GET', `site.${base}`, '/pic.png', { 'accept-encoding': 'br' }); assert.equal(pic.headers['content-encoding'], undefined); assert.equal(pic.body.length, 5000);
  const big = await req('GET', `site.${base}`, '/big.js'); assert.equal(big.body.length, 5 * 1048576 + 4);
  assert.equal((await req('GET', `site.${base}`, '/big.js', { 'if-none-match': big.headers.etag })).status, 304);
  assert.match((await req('GET', `site.${base}`, '/some/route')).body.toString(), /one line/, 'unknown paths still fall back to the page');
  for (const p of ['/..%2f..%2fshed.db', '/%2e%2e/%2e%2e/shed.db', '/nope.js']) assert.ok([400, 404].includes((await req('GET', `site.${base}`, p)).status), p);
});

test('a new version, a rollback and a new app by an old name all show at once', async () => {
  const get = async (etag) => req('GET', `live.${base}`, '/', etag ? { 'if-none-match': etag } : {});
  await deploy('live', { 'index.html': page('first') }); await open('live');
  const a = await get(); assert.match(a.body.toString(), /first line/);
  await deploy('live', { 'index.html': page('second') });
  const b = await get(a.headers.etag); assert.equal(b.status, 200); assert.match(b.body.toString(), /second line/);
  await req('POST', base, '/api/apps/live/rollback', cli(), { version: 1 });
  assert.match((await get(b.headers.etag)).body.toString(), /first line/);
  assert.equal((await req('DELETE', base, '/api/apps/live', cli())).status, 200);
  await deploy('live', { 'index.html': page('someone else') }); await open('live');
  const c = await get(a.headers.etag); assert.equal(c.status, 200); assert.match(c.body.toString(), /someone else line/);
});

test('a private page stays private, whatever the browser says it has', async () => {
  await deploy('secret', { 'index.html': page('secret') });
  await open('secret'); const e = (await req('GET', `secret.${base}`, '/')).headers.etag;
  await req('POST', base, '/api/apps/secret/share', cli(), { public_role: 'none' });
  assert.equal((await req('GET', `secret.${base}`, '/', { 'if-none-match': e })).status, 302);
});

test('memory for pages is bounded, and a stored version comes out as it went in', async () => {
  const files = [{ path: 'index.html', data: Buffer.from('<h1>é</h1>') }, { path: 'a/b c.bin', data: Buffer.from([0, 255, 10]) }, { path: 'empty.txt', data: Buffer.alloc(0) }];
  assert.deepEqual(unpack(pack(files)).map((f) => ({ path: f.path, data: Buffer.from(f.data) })), files);
  const appsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-cache-')); fs.mkdirSync(path.join(appsDir, 'a/v1'), { recursive: true });
  for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(appsDir, `a/v1/${i}.bin`), Buffer.alloc(10000, i));
  const app = { slug: 'a', created_at: 1, current_version: 1 }, sites = createSites({ appsDir, store: { app: () => app }, cacheBytes: 50000 });
  for (let i = 0; i < 20; i++) assert.equal((await sites.read(app, `/${i}.bin`)).body[0], i);
  assert.ok(sites.stats().bytes <= 50000 && sites.stats().files >= 3);
  sites.forget('a'); assert.deepEqual(sites.stats(), { files: 0, bytes: 0 });
  fs.rmSync(appsDir, { recursive: true });
});
