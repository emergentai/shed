// The whole Shed, lost and brought back: a real server process, backups in an S3-compatible store, and no disk left.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'shed.js');
// A stand-in for S3: PUT, GET, DELETE and ListObjectsV2, two keys to a page so paging is exercised.
// SHED_TEST_S3_* point these tests at a real one instead.
const objects = new Map();
let s3, s3url, dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-dr-'));
  s3 = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), key = decodeURIComponent(u.pathname.split('/').slice(2).join('/'));
    if (!/^AWS4-HMAC-SHA256 Credential=key\//.test(req.headers.authorization || '')) { res.writeHead(403); return res.end(); }
    if (req.method === 'PUT') { const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => { objects.set(key, Buffer.concat(c)); res.end(); }); return; }
    if (req.method === 'DELETE') { objects.delete(key); res.writeHead(204); return res.end(); }
    if (u.searchParams.get('list-type') === '2') {
      const keys = [...objects.keys()].filter((k) => k.startsWith(u.searchParams.get('prefix'))).sort(), from = Number(u.searchParams.get('continuation-token') || 0), page = keys.slice(from, from + 2);
      return res.end(`<ListBucketResult>${page.map((k) => `<Contents><Key>${encodeURIComponent(k)}</Key><Size>${objects.get(k).length}</Size></Contents>`).join('')}<IsTruncated>${from + 2 < keys.length}</IsTruncated>${from + 2 < keys.length ? `<NextContinuationToken>${from + 2}</NextContinuationToken>` : ''}</ListBucketResult>`);
    }
    if (!objects.has(key)) { res.writeHead(404); return res.end('<Code>NoSuchKey</Code>'); }
    res.end(objects.get(key));
  });
  await new Promise((r) => s3.listen(0, '127.0.0.1', r));
  s3url = `http://127.0.0.1:${s3.address().port}`;
});
after(() => { proc?.kill('SIGKILL'); s3.closeAllConnections(); s3.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const E = process.env;
const env = (more = {}) => ({ PATH: E.PATH, HOME: dir, SHED_BACKUPS: 'on', SHED_CELLS: '2', SHED_BACKUP_FLUSH_MS: '200', BUCKET_NAME: E.SHED_TEST_S3_BUCKET || 'bucket', AWS_ENDPOINT_URL_S3: E.SHED_TEST_S3_ENDPOINT || s3url,
  AWS_ACCESS_KEY_ID: E.SHED_TEST_S3_KEY || 'key', AWS_SECRET_ACCESS_KEY: E.SHED_TEST_S3_SECRET || 'secret', SHED_S3_PREFIX: 'dr/', SHED_S3_REGION: E.SHED_TEST_S3_REGION || 'auto', ...more });
const cmd = (args, more) => new Promise((r) => {
  const c = spawn(process.execPath, ['--no-warnings', BIN, ...args], { env: env(more), timeout: 20000 }); let stdout = '', stderr = '';
  c.stdout.on('data', (d) => { stdout += d; }); c.stderr.on('data', (d) => { stderr += d; }); c.on('close', (status) => r({ status, stdout, stderr }));
});
let port, proc;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function start(data, more) {
  port ??= 26666 + (process.pid % 3000); // below the range other tests' ports come from
  let out = '';
  proc = spawn(process.execPath, ['--no-warnings', BIN, 'serve', '--dev', '--port', String(port), '--host', '127.0.0.1', '--data', data], { env: env(more) });
  proc.stdout.on('data', (d) => { out += d; }); proc.stderr.on('data', (d) => { out += d; });
  for (let i = 0; i < 200; i++) { try { if ((await req('GET', '', '/healthz')).status === 200) return () => out; } catch { /* not yet */ } if (proc.exitCode !== null) break; await sleep(50); }
  throw new Error('It did not start:\n' + out);
}
const stop = (sig) => new Promise((r) => { proc.once('exit', r); proc.kill(sig); });
function req(method, sub, p, headers = {}, body) {
  return new Promise((res, rej) => {
    const d = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: `${sub ? sub + '.' : ''}localhost:${port}`, ...(d ? { 'content-type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json', 'content-length': d.length } : {}), ...headers } }, (x) => {
      const c = []; x.on('data', (b) => c.push(b)); x.on('end', () => { const text = Buffer.concat(c).toString(); let json = null; try { json = JSON.parse(text); } catch { /* a page */ } res({ status: x.statusCode, headers: x.headers, text, json }); });
    });
    r.on('error', rej); if (d) r.write(d); r.end();
  });
}

test('the machine and its disk are gone; everything people had comes back', async () => {
  const one = path.join(dir, 'one'), two = path.join(dir, 'two');
  await start(one);
  const l = (await req('POST', '', '/api/cli/login', {}, { email: 'ann@acme.com' })).json;
  await req('POST', '', '/login/verify', {}, `token=${new URL(l.dev_link).searchParams.get('token')}&next=/`);
  const cli = { authorization: 'Bearer ' + (await req('POST', '', '/api/cli/poll', {}, { device_code: l.device_code })).json.token };
  for (const [slug, v] of [['board', 'one'], ['board', 'two'], ['quiet', 'only']]) {
    const r = await req('POST', '', `/api/apps/${slug}/deploy`, cli, { files: [{ path: 'index.html', data: Buffer.from(`<h1>${slug} ${v}</h1>`).toString('base64') }, { path: 'img/a b.bin', data: Buffer.from([0, 1, 2, 255]).toString('base64') }] });
    assert.equal(r.status, 200, r.text);
  }
  await req('POST', '', '/api/apps/board/share', cli, { public_role: 'viewer' });
  for (let i = 0; i < 30; i++) assert.equal((await req('POST', '', '/api/apps/board/entries/guests', cli, { records: [{ name: 'guest ' + i }] })).status, 200);
  await sleep(900); // a few flushes
  // A restart in the middle, the way a deploy does it, then more changes.
  await stop('SIGTERM'); await start(one);
  assert.equal((await req('POST', '', '/api/apps/board/entries/guests', cli, { records: [{ name: 'after the restart' }] })).status, 200);
  await sleep(900);
  // Only the accounts database changes now, long after the server started.
  assert.equal((await req('POST', '', '/api/apps/quiet/share', cli, { add: [], public_role: 'editor' })).status, 200);
  await sleep(900);
  await stop('SIGKILL');
  fs.rmSync(one, { recursive: true });

  const refused = await cmd(['serve', '--port', String(port), '--data', two]);
  assert.equal(refused.status, 1); assert.match(refused.stderr, /empty, but the backup has a Shed/);
  const out = await start(two, { SHED_RESTORE: 'auto' });
  assert.match(out(), /restoring from the backup/); assert.doesNotMatch(out(), /PROBLEM/);
  const entries = await req('GET', '', '/api/apps/board/entries/guests', cli); // still signed in
  assert.equal(entries.status, 200, entries.text);
  assert.equal(entries.json.collections[0].count, 31);
  assert.ok(!fs.existsSync(path.join(two, 'apps/board/v2')), 'code comes when it is needed');
  assert.match((await req('GET', 'board', '/')).text, /board two/);
  assert.equal((await req('POST', '', '/api/apps/board/rollback', cli, { version: 1 })).status, 200);
  assert.match((await req('GET', 'board', '/')).text, /board one/);
  const quiet = (await req('GET', '', '/api/apps/quiet', cli)).json;
  assert.equal(quiet.version, 1);
  assert.equal((await req('GET', 'quiet', '/')).status, 200, 'shared just before the crash, and still shared');
  // And the new machine is backed up in its turn.
  await req('POST', '', '/api/apps/board/entries/guests', cli, { records: [{ name: 'on the new machine' }] });
  await sleep(900); await stop('SIGKILL');

  // One app, taken out on its own, with the command line.
  const r = await cmd(['restore', '--app', 'board', '--data', path.join(dir, 'three')]);
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /board: data as of/);
  const again = await cmd(['restore', '--data', path.join(dir, 'four')]);
  assert.equal(again.status, 0, again.stdout + again.stderr); assert.match(again.stdout, /Apps: 2, 1 with data/);
  assert.equal((await cmd(['restore', '--data', path.join(dir, 'four')])).status, 1, 'never over a Shed that is there');
  assert.equal((await cmd(['restore', '--data', path.join(dir, 'five'), '--at', '2020-01-01T00:00:00Z'])).status, 1);
});
