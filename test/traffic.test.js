// How people find the public site: where they came from, robots.txt and the sitemap, and link previews.
// All of it only where the operator turns the public site on (SHED_SITE); a company's own Shed stays quiet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { sourceOf, sourceCookie, readSource, isBot, publicPaths, fillShare } from '../src/traffic.js';
import { USE_CASES } from '../src/usecases-data.js';

const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const at = (p, referrer = '', query = '') => sourceOf({ referrer, query: new URLSearchParams(query), path: p, baseHost: 'shed.test', appsHost: 'apps.test' });

test('a visitor\'s source: utm tags first, then the referring site, by kind', () => {
  assert.deepEqual(at('/', 'https://news.ycombinator.com/item?id=1', 'utm_source=HN&utm_medium=Post&utm_campaign=Launch Day'), { src: 'hn', medium: 'post', campaign: 'launch-day', landing: 'home' });
  assert.deepEqual(at('/use-cases/crm', 'https://www.google.com/'), { src: 'google.com', medium: 'search', landing: 'use-cases/crm' });
  assert.deepEqual(at('/', 'https://chatgpt.com/'), { src: 'chatgpt.com', medium: 'ai', landing: 'home' });
  assert.deepEqual(at('/pricing', 'https://www.reddit.com/r/ClaudeAI/comments/x'), { src: 'reddit.com', medium: 'referral', landing: 'pricing' });
  assert.deepEqual(at('/'), { src: 'direct', medium: 'none', landing: 'home' });
  assert.deepEqual(at('/oauth/authorize'), { src: 'ai-connector', medium: 'ai', landing: 'oauth/authorize' });
  // Someone opening an app that was shared with them.
  assert.equal(at('/login', '', 'next=/auth/app?app=standup').src, 'shared-app');
  assert.equal(at('/', 'https://standup.apps.test/').src, 'shared-app');
  // Our own pages linking to each other aren't a source.
  assert.equal(at('/pricing', 'https://shed.test/'), null);
  // Only the site's name is kept, never the page or its query.
  assert.doesNotMatch(JSON.stringify(at('/', 'https://example.com/secret/path?token=abc')), /secret|token/);
});

test('the note in the cookie survives the round trip, and junk in it is cleaned', () => {
  const s = { src: 'hn', medium: 'post', campaign: 'launch', landing: 'home' };
  assert.deepEqual(readSource(sourceCookie(s)), s);
  assert.deepEqual(readSource('src=<script>&medium=x'), { src: 'script', medium: 'x' });
  assert.equal(readSource(''), null);
  assert.equal(readSource('medium=x'), null);
});

test('bots and link-preview fetchers are not visitors', () => {
  for (const ua of ['Googlebot/2.1', 'Slackbot-LinkExpanding 1.0', 'facebookexternalhit/1.1', 'curl/8.4', 'python-requests/2.31', '']) assert.ok(isBot(ua), ua);
  assert.ok(!isBot(BROWSER));
});

test('the sitemap lists every use case and doc, and no private page', () => {
  const paths = publicPaths();
  for (const x of USE_CASES) assert.ok(paths.includes(`/use-cases/${x.slug}`), x.slug);
  for (const p of ['/', '/pricing', '/migrate', '/docs', '/docs/sdk']) assert.ok(paths.includes(p), p);
  assert.ok(!paths.some((p) => /admin|login|api|account/.test(p)));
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

// ---- On a running server.
let site, plain, siteOrigin, plainOrigin, dirs = [], mails = [];
before(async () => {
  for (const isSite of [true, false]) {
    const port = await freePort();
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-traffic-'));
    dirs.push(dataDir);
    const shed = createShed({ port, dataDir, baseUrl: `http://localhost:${port}`, sendEmail: (m) => mails.push(m), log: () => {}, requestLog: false, site: isSite, visitorSources: true });
    await shed.listen(port, '127.0.0.1');
    if (isSite) { site = shed; siteOrigin = `http://localhost:${port}`; } else { plain = shed; plainOrigin = `http://localhost:${port}`; }
  }
});
after(async () => { await site.close(); await plain.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('Shed Cloud\'s site serves robots.txt and a sitemap; a company\'s own Shed doesn\'t', async () => {
  const robots = await fetch(siteOrigin + '/robots.txt');
  assert.equal(robots.status, 200);
  const text = await robots.text();
  assert.match(text, /Disallow: \/admin/);
  assert.match(text, new RegExp(`Sitemap: ${siteOrigin}/sitemap.xml`));
  const map = await (await fetch(siteOrigin + '/sitemap.xml')).text();
  assert.match(map, new RegExp(`<loc>${siteOrigin}/use-cases/${USE_CASES[0].slug}</loc>`));
  assert.equal((await fetch(plainOrigin + '/robots.txt')).status, 404);
  assert.equal((await fetch(plainOrigin + '/sitemap.xml')).status, 404);
});

test('public pages carry link previews with this server\'s address', async () => {
  const home = await (await fetch(siteOrigin + '/')).text();
  assert.match(home, /<meta property="og:title" content="The open alternative/);
  assert.match(home, new RegExp(`<link rel="canonical" href="${siteOrigin}/">`));
  assert.match(home, new RegExp(`og:image" content="${siteOrigin}/_shed/demos/crm.jpg"`));
  const uc = USE_CASES[1];
  const page = await (await fetch(`${siteOrigin}/use-cases/${uc.slug}`)).text();
  assert.match(page, new RegExp(`og:image" content="${siteOrigin}/_shed/demos/${uc.demo}.jpg"`));
  assert.ok((await fetch(`${siteOrigin}/_shed/demos/${uc.demo}.jpg`)).ok, 'the preview picture loads');
  // Pages without a picture of their own show the homepage's on the site, and none on a company's own Shed.
  assert.match(await (await fetch(siteOrigin + '/pricing')).text(), /og:image" content="[^"]+crm.jpg"/);
  const docs = await (await fetch(plainOrigin + '/docs/sdk')).text();
  assert.match(docs, /og:title/);
  assert.doesNotMatch(docs, /og:image|sh-share/);
  assert.doesNotMatch(await (await fetch(siteOrigin + '/no-such-page')).text(), /sh-share|canonical/);
});

test('noting sources is its own choice: the public site alone sets no cookie', async () => {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-traffic-'));
  dirs.push(dataDir);
  const shed = createShed({ port, dataDir, baseUrl: `http://localhost:${port}`, sendEmail: () => {}, log: () => {}, requestLog: false, site: true });
  await shed.listen(port, '127.0.0.1');
  const r = await fetch(`http://localhost:${port}/?utm_source=hn`, { headers: { 'user-agent': BROWSER } });
  assert.equal(r.headers.get('set-cookie'), null);
  assert.ok((await r.text()).includes('og:image'), 'previews still come with the site');
  assert.equal(shed.store.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = 'site_visit'").get().n, 0);
  await shed.close();
});

test('a first visit notes where the person came from, and their sign-up keeps it', async () => {
  const r = await fetch(siteOrigin + '/use-cases?utm_source=hn&utm_medium=post', { headers: { 'user-agent': BROWSER, referer: 'https://news.ycombinator.com/' } });
  const set = r.headers.get('set-cookie') || '';
  assert.match(set, /shed_src=src=hn&medium=post&landing=use-cases/);
  assert.match(set, /HttpOnly/);
  const jar = set.split(';')[0];
  // A second page doesn't note it again, and bots aren't noted at all.
  assert.equal((await fetch(siteOrigin + '/pricing', { headers: { 'user-agent': BROWSER, cookie: jar } })).headers.get('set-cookie'), null);
  assert.equal((await fetch(siteOrigin + '/', { headers: { 'user-agent': 'Googlebot/2.1' } })).headers.get('set-cookie'), null);
  // A company's own Shed notes nothing, and neither does the public site unless the operator asks.
  assert.equal((await fetch(plainOrigin + '/docs', { headers: { 'user-agent': BROWSER, referer: 'https://news.ycombinator.com/' } })).headers.get('set-cookie'), null);

  const form = { 'content-type': 'application/x-www-form-urlencoded', origin: siteOrigin, cookie: jar, 'user-agent': BROWSER };
  await fetch(siteOrigin + '/login', { method: 'POST', headers: form, body: new URLSearchParams({ email: 'ada@example.com' }), redirect: 'manual' });
  const code = mails.filter((m) => m.to === 'ada@example.com').at(-1)?.code;
  assert.ok(code, 'a sign-in code was sent');
  const done = await fetch(siteOrigin + '/login/code', { method: 'POST', headers: form, body: new URLSearchParams({ email: 'ada@example.com', code }), redirect: 'manual' });
  assert.equal(done.status, 302);

  const signup = site.store.db.prepare("SELECT meta FROM events WHERE kind = 'signup' ORDER BY id DESC LIMIT 1").get();
  assert.deepEqual(JSON.parse(signup.meta), { via: 'code', from: 'hn', medium: 'post', landing: 'use-cases' });
  const visits = site.store.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = 'site_visit'").get().n;
  assert.equal(visits, 1);
});
