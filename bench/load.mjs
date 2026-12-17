// What a Shed server does under load, measured from outside it: node bench/load.mjs [path to a Shed checkout]
// The server runs as its own process, the way it does in production, so this can compare two versions:
//   node bench/load.mjs ../shed-old && node bench/load.mjs .
// Scenarios: page loads, repeat visits, a mix of reads and writes, one greedy app beside a normal one, and live updates.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';

const root = path.resolve(process.argv[2] || '.');
const STREAMS = Number(process.env.BENCH_STREAMS || 2000);
const port = 47900 + Math.floor(Math.random() * 90), base = `localhost:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-load-'));
const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'bin/shed.js'), 'serve', '--dev', '--port', String(port), '--data', dataDir, '--host', '127.0.0.1'], {
  env: { PATH: process.env.PATH, HOME: dataDir, SHED_CLIENT_IP_HEADER: 'x-ip', SHED_MAX_STREAMS: String(STREAMS + 10), SHED_MAX_STREAMS_PER_APP: String(STREAMS + 10), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(SHED_(CELLS|BACKUP|S3)|AWS_|NODE_OPTIONS)/.test(k))) },
  stdio: ['ignore', process.env.BENCH_LOG ? fs.openSync(process.env.BENCH_LOG, 'w') : 'ignore', 'inherit'],
});
const done = (code) => { server.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); process.exit(code); };
process.on('unhandledRejection', (e) => { console.error(e); done(1); });

const memory = () => Math.round((fs.existsSync('/proc/self/status') ? Number(fs.readFileSync(`/proc/${server.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1]) : Number(execFileSync('ps', ['-o', 'rss=', '-p', String(server.pid)]))) / 1024);
const agent = new http.Agent({ keepAlive: true, maxSockets: 256 });
function req(method, host, p, headers = {}, body) {
  return new Promise((res, rej) => {
    const d = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const r = http.request({ agent, host: '127.0.0.1', port, method, path: p, headers: { host, ...(d ? { 'content-type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json', 'content-length': d.length } : {}), ...headers } }, (x) => {
      const c = []; x.on('data', (b) => c.push(b)); x.on('end', () => { const t = Buffer.concat(c); res({ status: x.statusCode, headers: x.headers, bytes: t.length, text: t.toString() }); });
    });
    r.on('error', rej); r.end(d);
  });
}
for (let i = 0; ; i++) { try { if ((await req('GET', base, '/healthz')).status === 200) break; } catch { if (i > 100) throw new Error('The server did not start.'); } await new Promise((r) => setTimeout(r, 100)); }

// Sign in the way a terminal does.
const login = (await req('POST', base, '/api/cli/login', {}, { email: 'bench@acme.com' })).text;
const { device_code, dev_link } = JSON.parse(login);
const ver = await req('POST', base, '/login/verify', {}, `token=${new URL(dev_link).searchParams.get('token')}&next=/`);
const web = ver.headers['set-cookie'][0].split(';')[0];
const cli = { authorization: 'Bearer ' + JSON.parse((await req('POST', base, '/api/cli/poll', {}, { device_code })).text).token };
const page = `<!doctype html><html><head><title>Bench</title><script src="/_shed/sdk.js"></script></head><body>${'<p class="row">A line of a page about the size people make in a chat.</p>\n'.repeat(400)}</body></html>`;
for (const a of ['viral', 'normal', 'greedy']) {
  const d = await req('POST', base, `/api/apps/${a}/deploy`, cli, { files: [{ path: 'index.html', data: Buffer.from(page).toString('base64') }] });
  if (d.status !== 200) throw new Error(d.text);
  await req('POST', base, `/api/apps/${a}/share`, cli, { public_role: 'editor' });
}
async function appCookie(slug) {
  const hop = await req('GET', base, `/auth/app?app=${slug}&next=/`, { cookie: web });
  const u = new URL(hop.headers.location);
  return { cookie: (await req('GET', u.host, u.pathname + u.search)).headers['set-cookie'][0].split(';')[0], 'x-shed': '1' };
}
const normal = await appCookie('normal'), greedy = await appCookie('greedy');
const pct = (a, q) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0;
// n requests, or as many as fit in `ms`.
async function run(label, n, conc, fn, ms = Infinity) {
  const lat = []; let i = 0, bad = 0, bytes = 0, why = ''; const t0 = performance.now();
  await Promise.all(Array.from({ length: conc }, async () => { while (i < n && performance.now() - t0 < ms) { const k = i++, t = performance.now(); const r = await fn(k); lat.push(performance.now() - t); bytes += r.bytes; if (r.status >= 400) { bad++; why = `${r.status} ${r.text.slice(0, 100)}`; } } }));
  const s = (performance.now() - t0) / 1000;
  console.log(`${label.padEnd(44)} ${String(Math.round(i / s)).padStart(6)} req/s   p50 ${pct(lat, 0.5).toFixed(1)} ms   p99 ${pct(lat, 0.99).toFixed(1)} ms   max ${pct(lat, 1).toFixed(0)} ms   ${(bytes / i / 1024).toFixed(1)} KB each${bad ? `   ${bad} FAILED: ${why}` : ''}`);
}
console.log(`\n${root}`);
const ip = (k) => ({ 'x-ip': `10.${(k >> 16) & 255}.${(k >> 8) & 255}.${k & 255}` });
await run('Page loads of one public app', 20000, 64, (k) => req('GET', `viral.${base}`, '/', { ...ip(k % 5000), 'accept-encoding': 'gzip, br' }));
const etag = (await req('GET', `viral.${base}`, '/', { 'accept-encoding': 'gzip, br' })).headers.etag;
await run('Repeat visits (the browser has a copy)', 20000, 64, (k) => req('GET', `viral.${base}`, '/', { ...ip(k % 5000), 'accept-encoding': 'gzip, br', ...(etag ? { 'if-none-match': etag } : {}) }));
for (let i = 0; i < 200; i++) await req('POST', `normal.${base}`, '/_shed/db/items', normal, { n: i });
const mix = (k) => k % 5 === 0 ? req('POST', `normal.${base}`, '/_shed/db/items', normal, { n: k })
  : req('GET', `normal.${base}`, '/_shed/db/items?q=' + encodeURIComponent(JSON.stringify({ where: { n: { gte: 100 } }, limit: 20, orderBy: '-n' })), normal);
await run('App data, 80% queries and 20% writes', 20000, 64, mix);

// One app with 20,000 entries asks for something no index can help with, over and over.
for (let b = 0; b < 40; b++) {
  const r = await req('POST', `greedy.${base}`, '/_shed/db/notes?many=1', greedy, Array.from({ length: 500 }, (_, i) => ({ a: `note ${b} ${i} ` + 'lorem ipsum dolor sit amet '.repeat(12), b: 'x'.repeat(60), n: i })));
  if (r.status !== 201) throw new Error(r.text);
}
const heavy = '/_shed/db/notes?q=' + encodeURIComponent(JSON.stringify({ where: { $or: Array.from({ length: 12 }, (_, i) => ({ a: { contains: 'zzz' + i } })) }, limit: 10 }));
const one = performance.now(); await req('GET', `greedy.${base}`, heavy, greedy); console.log(`(one of the greedy app's queries alone takes ${Math.round(performance.now() - one)} ms)`);
let stop = false, ran = 0;
const hogs = Array.from({ length: 4 }, async () => { while (!stop) { await req('GET', `greedy.${base}`, heavy, greedy); ran++; } });
await run('The normal app while the greedy one runs', Infinity, 8, mix, 15e3);
stop = true; await Promise.all(hogs);

// Live updates: many people on one page, one change, until everyone has it.
const socks = []; let got = 0, refused = 0, want = Infinity, all;
const everyone = new Promise((r) => { all = r; });
// A hundred at a time: a laptop won't take thousands of new connections in one instant.
for (let from = 0; from < STREAMS; from += 100) await Promise.all(Array.from({ length: Math.min(100, STREAMS - from) }, (_, j) => new Promise((r) => {
  const k = from + j;
  const q = http.request({ agent: false, host: '127.0.0.1', port, path: '/_shed/events', headers: { host: `viral.${base}`, ...ip(k) } }, (x) => {
    if (x.statusCode !== 200) { refused++; x.resume(); return r(); }
    x.on('data', (d) => { if (d.includes('"op"') && ++got >= want) all(); }); r();
  });
  q.on('error', () => { refused++; r(); }); q.end(); socks.push(q);
})));
want = STREAMS - refused;
const viral = await appCookie('viral'), t = performance.now();
await req('POST', `viral.${base}`, '/_shed/db/votes', viral, { pick: 'tacos' });
await Promise.race([everyone, new Promise((r) => setTimeout(r, 10000))]);
console.log(`${'Live updates to everyone on one page'.padEnd(44)} ${got} of ${STREAMS} people had the change after ${Math.round(performance.now() - t)} ms${refused ? `   ${refused} REFUSED` : ''}`);
console.log(`(the server's memory with all of them connected: ${memory()} MB)`);
for (const s of socks) s.destroy();
done(0);
