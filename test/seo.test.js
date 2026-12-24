// Search and agent reach: robots.txt, sitemap.xml, canonical and social tags, JSON-LD, markdown on request, IndexNow key.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { INDEXNOW_KEY, wantsMarkdown } from '../src/seo.js';
import { USE_CASES } from '../src/usecases-data.js';

let shed, port, dataDir, plain, plainPort, plainDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const get = (pt, p, headers = {}) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: pt, path: p, headers: { host: `localhost:${pt}`, ...headers } }, (res) => {
    let text = ''; res.on('data', (c) => (text += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
  }).on('error', reject);
});

before(async () => {
  port = await freePort(); dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-seo-'));
  shed = createShed({ port, dataDir, baseUrl: `http://localhost:${port}`, site: true, sendEmail: () => {}, log: () => {} });
  await shed.listen(port, '127.0.0.1');
  plainPort = await freePort(); plainDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-seo2-'));
  plain = createShed({ port: plainPort, dataDir: plainDir, baseUrl: `http://localhost:${plainPort}`, sendEmail: () => {}, log: () => {} });
  await plain.listen(plainPort, '127.0.0.1');
});
after(async () => { await shed.close(); await plain.close(); fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(plainDir, { recursive: true, force: true }); });

test('robots.txt allows search, keeps private paths out and points at the sitemap', async () => {
  const r = await get(port, '/robots.txt');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/plain/);
  assert.match(r.text, /Disallow: \/api\//);
  assert.match(r.text, new RegExp(`Sitemap: http://localhost:${port}/sitemap.xml`));
  assert.ok(!/GPTBot|ClaudeBot|OAI-SearchBot/.test(r.text), 'AI search and training bots are not blocked');
});

test('sitemap.xml lists the home page, every use case and the docs', async () => {
  const r = await get(port, '/sitemap.xml');
  assert.equal(r.status, 200);
  for (const p of ['/pricing', '/use-cases', '/docs/quickstart', '/migrate', '/compare/claude-artifacts', '/compare/chatgpt-sites']) assert.ok(r.text.includes(`localhost:${port}${p}</loc>`), p);
  for (const x of USE_CASES) assert.ok(r.text.includes(`/use-cases/${x.slug}</loc>`), x.slug);
  assert.ok(!r.text.includes('/login') && !r.text.includes('/admin'));
});

test('marketing pages carry canonical, Open Graph, Twitter tags; the home page also JSON-LD', async () => {
  const home = await get(port, '/');
  assert.match(home.text, new RegExp(`<link rel="canonical" href="http://localhost:${port}/">`));
  assert.match(home.text, /<meta property="og:image" content="[^"]+\/_shed\/demos\/crm\.jpg">/);
  assert.match(home.text, /<meta name="twitter:card" content="summary_large_image">/);
  const ld = home.text.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ld, 'JSON-LD on the home page');
  assert.ok(JSON.parse(ld[1])['@graph'].some((n) => n['@type'] === 'SoftwareApplication'));
  const uc = await get(port, `/use-cases/${USE_CASES[0].slug}`);
  assert.match(uc.text, new RegExp(`og:image" content="[^"]+/_shed/demos/${USE_CASES[0].demo}\\.jpg`));
  assert.match(uc.text, /<title>[^<]*you can build with AI, free — Shed<\/title>/);
  assert.ok(!/ld\+json/.test(uc.text), 'only the home page has JSON-LD');
  const login = await get(port, '/login');
  assert.ok(!/rel="canonical"/.test(login.text), 'sign-in pages get no tags');
});

test('docs pages point at their markdown and answer Accept: text/markdown', async () => {
  const page = await get(port, '/docs/quickstart');
  assert.match(page.text, /<link rel="alternate" type="text\/markdown" href="[^"]+\/docs\/quickstart\.md">/);
  assert.equal(page.headers.vary, 'Accept');
  const md = await get(port, '/docs/quickstart', { accept: 'text/markdown, text/html;q=0.5' });
  assert.match(md.headers['content-type'], /text\/markdown/);
  assert.match(md.text, /^---/);
  const browser = await get(port, '/docs/quickstart', { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' });
  assert.match(browser.headers['content-type'], /text\/html/);
  assert.equal(wantsMarkdown('text/html, text/markdown'), false);
  assert.equal(wantsMarkdown(undefined), false);
});

test('the IndexNow key file is served, and a server without the public site has none of this', async () => {
  const k = await get(port, `/${INDEXNOW_KEY}.txt`);
  assert.equal(k.text, INDEXNOW_KEY);
  for (const p of ['/robots.txt', '/sitemap.xml', `/${INDEXNOW_KEY}.txt`]) assert.equal((await get(plainPort, p)).status, 404, p);
  assert.ok(!/rel="canonical"/.test((await get(plainPort, '/docs/quickstart')).text));
});

test('the comparison pages are fair, dated, sourced, tagged for search, and only on the public site', async () => {
  for (const [slug, other, src] of [['claude-artifacts', 'Claude artifacts', 'support.claude.com'], ['chatgpt-sites', 'ChatGPT Sites', 'help.openai.com']]) {
    const r = await get(port, '/compare/' + slug);
    assert.equal(r.status, 200, slug);
    assert.match(r.text, new RegExp('<th>' + other + '</th>'));
    assert.match(r.text, /December 2026/);
    assert.ok(r.text.includes(src), 'cites ' + src);
    assert.match(r.text, new RegExp('rel="canonical" href="[^"]+/compare/' + slug + '"'));
    assert.match(r.text, /Why people choose Shed/);
    assert.ok(!/Stay with/.test(r.text));
    assert.ok(!r.text.includes('undefined'));
    assert.equal((await get(plainPort, '/compare/' + slug)).status, 404);
  }
  assert.equal((await get(port, '/compare/nope')).status, 404);
  assert.match((await get(port, '/')).text, /href="\/compare\/claude-artifacts"/);
});
