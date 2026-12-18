// What search engines and link previews see: robots.txt and the sitemap where an extension turns on a public
// site, and full link-preview tags on every page with a description. Shed Cloud's own site is tested in
// shed-operations (cloud/server).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { publicPaths, fillShare } from '../src/traffic.js';

const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

test('the sitemap lists Shed\'s public pages and docs, and no private page', () => {
  const paths = publicPaths();
  for (const p of ['/connect', '/start', '/migrate', '/docs', '/docs/sdk', '/docs/extensions']) assert.ok(paths.includes(p), p);
  assert.ok(!paths.some((p) => /admin|login|api|account|pricing/.test(p)));
});

test('link previews get the full address, and error pages get none', () => {
  const page = '<head><!--sh-share:/_shed/demos/crm.jpg--></head>';
  const ok = fillShare(page, { origin: 'https://shed.test', path: '/use-cases/crm/' });
  assert.match(ok, /<link rel="canonical" href="https:\/\/shed.test\/use-cases\/crm">/);
  assert.match(ok, /og:image" content="https:\/\/shed.test\/_shed\/demos\/crm.jpg"/);
  assert.match(ok, /summary_large_image/);
  assert.equal(fillShare(page, { origin: 'https://shed.test', path: '/x', ok: false }), '<head></head>');
  assert.match(fillShare('<!--sh-share:-->', { origin: 'https://shed.test', path: '/' }), /canonical" href="https:\/\/shed.test\/".*twitter:card" content="summary"/);
});

let site, plain, siteOrigin, plainOrigin;
const dirs = [];
before(async () => {
  const ext = (ctx) => { ctx.cfg.site = true; ctx.cfg.shareImage = '/_shed/apple-touch-icon.png'; return { sitemap: () => ['/', '/about'] }; };
  for (const isSite of [true, false]) {
    const port = await freePort();
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-traffic-'));
    dirs.push(dataDir);
    const shed = createShed({ port, dataDir, baseUrl: `http://localhost:${port}`, sendEmail: () => {}, log: () => {}, requestLog: false, ...(isSite ? { extensions: [ext] } : {}) });
    await shed.listen(port, '127.0.0.1');
    if (isSite) { site = shed; siteOrigin = `http://localhost:${port}`; } else { plain = shed; plainOrigin = `http://localhost:${port}`; }
  }
});
after(async () => { await site.close(); await plain.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('with a public site, robots.txt and a sitemap with the extension\'s pages; without one, neither', async () => {
  const text = await (await fetch(siteOrigin + '/robots.txt')).text();
  assert.match(text, /Disallow: \/admin/);
  assert.match(text, new RegExp(`Sitemap: ${siteOrigin}/sitemap.xml`));
  const map = await (await fetch(siteOrigin + '/sitemap.xml')).text();
  for (const p of ['/about', '/docs/sdk', '/connect']) assert.match(map, new RegExp(`<loc>${siteOrigin}${p}</loc>`), p);
  assert.equal((await fetch(plainOrigin + '/robots.txt')).status, 404);
  assert.equal((await fetch(plainOrigin + '/sitemap.xml')).status, 404);
});

test('public pages carry link previews with this server\'s address', async () => {
  const connect = await (await fetch(siteOrigin + '/connect')).text();
  assert.match(connect, new RegExp(`<link rel="canonical" href="${siteOrigin}/connect">`));
  assert.match(connect, new RegExp(`og:image" content="${siteOrigin}/_shed/apple-touch-icon.png"`), 'the extension\'s default picture');
  const docs = await (await fetch(plainOrigin + '/docs/sdk')).text();
  assert.match(docs, /og:title/);
  assert.doesNotMatch(docs, /og:image|sh-share/, 'no picture unless someone sets one');
  assert.doesNotMatch(await (await fetch(siteOrigin + '/no-such-page')).text(), /sh-share|canonical/);
});
