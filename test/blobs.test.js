// Uploaded files in object storage: the request signing matches AWS's published examples, and a server
// configured with a bucket stores, links to and removes files there, never on its own disk.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { sign, s3Blobs, blobsFromEnv } from '../src/blobs.js';

const KEYS = { accessKey: 'AKIAIOSFODNN7EXAMPLE', secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1' };
const NOW = new Date('2013-05-24T00:00:00Z');

test('signing matches the AWS example for GET Object', () => {
  // docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html, "Example: GET Object"
  const { headers } = sign({ method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/test.txt', headers: { range: 'bytes=0-9' },
    payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', now: NOW, ...KEYS });
  assert.match(headers.authorization, /SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
});

test('signing matches the AWS example for a presigned URL', () => {
  // docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
  const { query } = sign({ method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/test.txt', now: NOW, presign: 86400, ...KEYS });
  assert.match(query, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});

test('the environment picks the store: Tigris\'s variable names, or the data folder', () => {
  assert.equal(blobsFromEnv({}, '/tmp/x').kind, 'disk');
  assert.equal(blobsFromEnv({ BUCKET_NAME: 'b', AWS_ENDPOINT_URL_S3: 'https://fly.storage.tigris.dev', AWS_ACCESS_KEY_ID: 'a', AWS_SECRET_ACCESS_KEY: 's' }, '/tmp/x').kind, 's3');
});

// A small stand-in for an S3 bucket: checks each request is signed with the right key, and keeps objects in memory.
let s3, s3Port, shed, port, base, dataDir;
const objects = new Map();
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  s3Port = await freePort();
  s3 = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const signed = /Credential=test-key\//.test(req.headers.authorization || '') || u.searchParams.get('X-Amz-Credential')?.startsWith('test-key/');
    if (!signed) { res.writeHead(403); return res.end('unsigned'); }
    if (req.method === 'PUT') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => { objects.set(u.pathname, { body: Buffer.concat(chunks), type: req.headers['content-type'] }); res.writeHead(200); res.end(); });
      return;
    }
    if (req.method === 'DELETE') { objects.delete(u.pathname); res.writeHead(204); return res.end(); }
    const o = objects.get(u.pathname);
    if (!o) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': u.searchParams.get('response-content-type') || o.type, 'content-disposition': u.searchParams.get('response-content-disposition') || '' });
    res.end(o.body);
  }).listen(s3Port, '127.0.0.1');
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-blobs-'));
  const blobs = s3Blobs({ endpoint: `http://127.0.0.1:${s3Port}`, bucket: 'shed-files', region: 'auto', accessKey: 'test-key', secretKey: 'test-secret' });
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, log: () => {}, requestLog: false, sendEmail: () => {}, blobs });
  await shed.listen(port, '127.0.0.1');
  const u = shed.store.ensureUser('owner@acme.com');
  const body = Buffer.from(JSON.stringify({ files: [{ path: 'index.html', data: Buffer.from('<h1>x</h1>').toString('base64') }] }));
  const dep = await req('POST', '/api/apps/forms/deploy', { host: base, raw: body, headers: { authorization: 'Bearer ' + shed.store.createSession(u.id, 'cli'), 'content-type': 'application/json' } });
  assert.equal(dep.status, 200, dep.text);
});
after(async () => { await shed.close(); s3.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, p, { headers = {}, raw, host } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: host || `forms.${base}`, 'x-shed': '1', cookie: 'shed_app=' + shed.store.createSession(shed.store.ensureUser('owner@acme.com').id, 'app', 'forms'), ...(raw ? { 'content-length': raw.length } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString(); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    r.on('error', reject);
    if (raw) r.write(raw);
    r.end();
  });
}

test('uploads go to the bucket, open through a short-lived signed link, and leave with the app', async () => {
  const pdf = Buffer.from('%PDF-1.4 fake');
  const up = await req('POST', '/_shed/files', { raw: pdf, headers: { 'content-type': 'application/pdf', 'x-shed-filename': encodeURIComponent('invoice.pdf') } });
  assert.equal(up.status, 201, up.text);
  assert.equal(objects.size, 1);
  assert.ok(!fs.existsSync(path.join(dataDir, 'apps', 'forms', 'files')), 'nothing on the server\'s disk');
  const open = await req('GET', new URL(up.json.url).pathname);
  assert.equal(open.status, 302);
  const link = new URL(open.headers.location);
  assert.equal(link.searchParams.get('X-Amz-Expires'), '300');
  assert.match(link.searchParams.get('response-content-disposition'), /^inline; filename="invoice\.pdf"/);
  const got = await fetch(link);
  assert.equal(got.status, 200);
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), pdf);
  // A file that could run code downloads instead of opening.
  const html = await req('POST', '/_shed/files', { raw: Buffer.from('<script>1</script>'), headers: { 'content-type': 'text/html', 'x-shed-filename': 'x.html' } });
  const hl = new URL((await req('GET', new URL(html.json.url).pathname)).headers.location);
  assert.equal(hl.searchParams.get('response-content-type'), 'application/octet-stream');
  assert.match(hl.searchParams.get('response-content-disposition'), /^attachment/);
  // Removing a file removes the object; deleting the app removes the rest.
  assert.equal((await req('DELETE', '/_shed/files/' + html.json.id)).status, 200);
  assert.equal(objects.size, 1);
  const del = await req('DELETE', '/api/apps/forms', { host: base, headers: { authorization: 'Bearer ' + shed.store.createSession(shed.store.ensureUser('owner@acme.com').id, 'cli') } });
  assert.equal(del.status, 200);
  assert.equal(objects.size, 0);
});
