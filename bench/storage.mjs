// Does the storage layer hold up? Publishes more apps than the data disk can hold, uses them, then checks every one:
//   node bench/storage.mjs <data folder on a small disk> <backup folder on another disk> [apps] [KB of code] [KB of data]
// Then how long an app of each size takes to come back from storage.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { randomBytes } from 'node:crypto';
import { createShed } from '../src/server.js';
const [dataDir, bucket, N = 600, CODE = 1000, DATA = 100] = process.argv.slice(2).map((x, i) => (i > 1 ? Number(x) : x));
const port = 47990, base = `localhost:${port}`, logs = [];
const start = async () => { const s = createShed({ port, dataDir, baseUrl: `http://${base}`, log() {}, logLine: (l) => logs.push(JSON.parse(l)), requestLog: false, sendEmail() {}, cells: 1, backups: { dir: bucket }, offload: true }); await s.listen(port, '127.0.0.1'); return s; };
let shed = await start();
const agent = new http.Agent({ keepAlive: true, maxSockets: 32 });
const req = (m, host, p, h, b) => new Promise((res, rej) => { const d = b && Buffer.from(JSON.stringify(b)); const r = http.request({ agent, host: '127.0.0.1', port, method: m, path: p, headers: { host, ...(d ? { 'content-type': 'application/json', 'content-length': d.length } : {}), ...h } }, (x) => { const c = []; x.on('data', (y) => c.push(y)); x.on('end', () => res({ status: x.statusCode, text: Buffer.concat(c).toString() })); }); r.on('error', rej); r.end(d); });
const uid = shed.store.ensureUser('b@x.com').id, cli = { authorization: 'Bearer ' + shed.store.createSession(uid, 'cli') };
const du = () => { const s = fs.statfsSync(dataDir); return { used: 1 - s.bavail / s.blocks, mb: Math.round(s.blocks * s.bsize / 1048576) }; };
const rows = (kb) => Array.from({ length: Math.ceil(kb / 2) }, (_, i) => ({ id: 'r' + i, v: randomBytes(1000).toString('hex') }));
let top = 0, failed = 0; const watch = setInterval(() => { top = Math.max(top, du().used); }, 50), want = new Map();
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const a = 'app' + i, page = `<h1>${a}</h1><!--${randomBytes(CODE * 375).toString('base64')}${randomBytes(CODE * 375).toString('base64')}-->`;
  const d = await req('POST', base, `/api/apps/${a}/deploy`, cli, { files: [{ path: 'index.html', data: Buffer.from(page).toString('base64') }] });
  const recs = rows(DATA), w = await req('POST', base, `/api/apps/${a}/entries/notes`, cli, { records: recs });
  if (d.status !== 200 || w.status !== 200) { failed++; if (failed < 4) console.log(a, d.status, d.text.slice(0, 120), w.status, w.text.slice(0, 120)); } else want.set(a, recs.at(-1).v);
}
console.log(`${N} apps, ${Math.round(N * (CODE + DATA) / 1024)} MB in all, on a ${du().mb} MB disk, in ${((Date.now() - t0) / 1000).toFixed(0)} s. ${failed} failed. Fullest the disk got: ${Math.round(top * 100)}%`);
await shed.close(); shed = await start();
let wrong = 0; const lat = [];
for (const [a, v] of want) { const t = performance.now(), r = await req('GET', base, `/api/apps/${a}/entries/notes?limit=1000`, cli); lat.push(performance.now() - t); if (!r.text.includes(v)) wrong++; }
lat.sort((x, y) => x - y);
console.log(`Every app read back after a restart: ${want.size - wrong} right, ${wrong} wrong. p50 ${lat[lat.length >> 1].toFixed(0)} ms, p99 ${lat[Math.floor(lat.length * 0.99)].toFixed(0)} ms. Disk now ${Math.round(du().used * 100)}%, fullest ${Math.round(top * 100)}%`);
for (const mb of [1, 10, 50]) {
  const a = 'size' + mb; await req('POST', base, `/api/apps/${a}/deploy`, cli, { files: [{ path: 'index.html', data: 'aGk=' }] });
  for (let i = 0; i < mb; i++) { const r = await req('POST', base, `/api/apps/${a}/entries/notes`, cli, { records: rows(1000).map((x, k) => ({ ...x, id: `${i}-${k}` })) }); if (r.status !== 200) { console.log(mb, r.status, r.text.slice(0, 100)); break; } }
  let r; for (let i = 0; i < 20 && !r?.freed; i++) { await new Promise((z) => setTimeout(z, 500)); r = await shed.cells.cool(a).catch((e) => ({ why: e.message })); }
  if (!r.freed) { console.log(`An app with ${mb} MB of data stayed: ${r.why}`); continue; }
  const t = performance.now(), x = await req('GET', base, `/api/apps/${a}/entries/notes?limit=1`, cli); console.log(`An app with ${mb} MB of data: ${(r.freed / 1048576).toFixed(0)} MB file, back and answering in ${Math.round(performance.now() - t)} ms (${x.status})`);
}
clearInterval(watch); console.log('problems logged:', [...new Set(logs.filter((l) => ['error', 'alert'].includes(l.level)).map((l) => l.msg))].join('; ') || 'none');
await shed.close(); process.exit(0);
