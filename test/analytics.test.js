// Google Analytics: off unless an id is set; opt-in; only on public pages; the security policy opens only then.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { validGaId } from '../src/analytics.js';

const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const get = (pt, p) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: pt, path: p, headers: { host: `localhost:${pt}`, 'user-agent': 'Mozilla/5.0 (Macintosh) Safari/605.1.15' } }, (res) => {
    let text = ''; res.on('data', (c) => (text += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
  }).on('error', reject);
});
const boxes = [];
async function boot(opts) {
  const port = await freePort(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-ga-'));
  const shed = createShed({ port, dataDir: dir, baseUrl: `http://localhost:${port}`, site: true, sendEmail: () => {}, log: () => {}, ...opts });
  await shed.listen(port, '127.0.0.1'); boxes.push({ shed, dir });
  return port;
}
after(async () => { for (const b of boxes) { await b.shed.close(); fs.rmSync(b.dir, { recursive: true, force: true }); } });

test('only a well-formed measurement id counts', () => {
  assert.equal(validGaId('G-ABC123XYZ9'), 'G-ABC123XYZ9');
  assert.equal(validGaId('GTM-M28QCL34'), 'GTM-M28QCL34');
  for (const bad of ['', 'UA-1234-1', 'GTM-', 'GTM-<x>', 'G-', 'G-abc', '"><script>', undefined]) assert.equal(validGaId(bad), null, String(bad));
});

test('with an id: public pages get the opt-in bar and a policy that allows Google; nothing loads before consent', async () => {
  const port = await boot({ gaId: 'G-ABC123XYZ9' });
  const home = await get(port, '/');
  assert.match(home.text, /id="consent"/);
  assert.match(home.text, /We use cookies to understand how Shed is used/);
  assert.match(home.headers['content-security-policy'], /googletagmanager\.com/);
  assert.ok(!/<script[^>]+src="https:\/\/www\.googletagmanager/.test(home.text), 'no Google script tag in the page itself');
  assert.match((await get(port, '/use-cases/crm')).text, /id="consent"/);
  for (const p of ['/login', '/pricing-nope', '/robots.txt', '/docs/quickstart.md']) {
    const r = await get(port, p);
    assert.ok(!/id="consent"/.test(r.text), p);
    assert.ok(!/googletagmanager/.test(r.headers['content-security-policy'] || ''), p);
  }
});

test('a Tag Manager container loads the GTM way, only after consent', async () => {
  const port = await boot({ gaId: 'GTM-M28QCL34' });
  const home = await get(port, '/');
  assert.match(home.text, /gtm\.js\?id=/);
  assert.match(home.text, /GTM-M28QCL34/);
  assert.ok(!/<script[^>]+src="https:\/\/www\.googletagmanager/.test(home.text));
  assert.match(home.headers['content-security-policy'], /googletagmanager\.com/);
});

test('without an id nothing changes', async () => {
  const port = await boot({});
  const home = await get(port, '/');
  assert.ok(!/consent|googletagmanager|gtag/.test(home.text));
  assert.ok(!/googletagmanager/.test(home.headers['content-security-policy']));
});
