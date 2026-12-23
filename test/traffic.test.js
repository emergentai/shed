// Traffic to the public site: crawlers told apart by name, human visits counted as days, campaigns and landing pages carried to sign-up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { openStore } from '../src/store.js';
import { createTelemetry } from '../src/telemetry.js';
import { createTraffic, classify, readFirst, firstTouch } from '../src/traffic.js';
import { trafficSection } from '../src/admin.js';
import { DatabaseSync } from 'node:sqlite';

const DAY = 864e5, NOW = Date.UTC(2026, 11, 22, 12);

test('crawlers are told apart by what they say they are', () => {
  const c = (ua) => classify(ua);
  assert.deepEqual(c('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)'), { cls: 'training', agent: 'GPTBot' });
  assert.deepEqual(c('Mozilla/5.0 ... compatible; OAI-SearchBot/1.0'), { cls: 'search', agent: 'OAI-SearchBot' });
  assert.deepEqual(c('Mozilla/5.0 ... ChatGPT-User/1.0'), { cls: 'user', agent: 'ChatGPT-User' });
  assert.deepEqual(c('Claude-User/1.0'), { cls: 'user', agent: 'Claude-User' });
  assert.deepEqual(c('Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)'), { cls: 'training', agent: 'ClaudeBot' });
  assert.deepEqual(c('Mozilla/5.0 (compatible; PerplexityBot/1.0)'), { cls: 'search', agent: 'PerplexityBot' });
  assert.equal(c('Mozilla/5.0 (X11; Linux x86_64) Chrome/120 Safari/537.36 (compatible; Googlebot/2.1)').agent, 'Googlebot');
  assert.equal(c('curl/8.0').cls, 'other');
  assert.equal(c('').cls, 'other');
  assert.equal(c('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari').cls, 'human');
});

test('first-touch cookie values are tidy and read back', () => {
  assert.equal(firstTouch('/use-cases/crm', 'Spring Launch!'), '/use-cases/crm~springlaunch');
  assert.deepEqual(readFirst('/use-cases/crm~spring'), { landing: '/use-cases/crm', campaign: 'spring' });
  assert.deepEqual(readFirst('/~'), { landing: '/' });
  assert.deepEqual(readFirst('<script>~x'), {});
  assert.deepEqual(readFirst(undefined), {});
});

test('the counter keeps visits as days, crawlers by name, and ties sign-ups to a landing page and campaign', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-traffic-'));
  const store = openStore(path.join(dir, 'shed.db'));
  createTelemetry({ db: store.db, cfg: { logLine() {}, dataDir: dir, now: () => NOW } });
  const t = createTraffic({ db: store.db, now: () => NOW });
  const human = 'Mozilla/5.0 (Macintosh) Safari/605.1.15';
  for (let i = 0; i < 12; i++) t.record({ path: '/use-cases/crm', ua: human, src: 'other', campaign: 'Spring', refHost: 'news.example', who: 'v' + i });
  t.record({ path: '/use-cases/crm', ua: human, src: 'other', campaign: 'spring', refHost: 'news.example', who: 'v0' }); // same visitor, second page view
  t.record({ path: '/llms.txt', ua: 'Mozilla/5.0 (compatible; GPTBot/1.2)', src: 'direct', campaign: '', refHost: '', who: 'bot' });
  t.record({ path: '/llms.txt', ua: human, src: 'direct', campaign: '', refHost: '', who: 'p' }); // a person reading a raw file: ignored
  store.db.prepare("INSERT INTO events (at, kind, meta) VALUES (?, 'signup', ?)").run(NOW - DAY, JSON.stringify({ via: 'code', src: 'other', landing: '/use-cases/crm', campaign: 'spring' }));
  const s = t.summary(30);
  assert.equal(s.visitor_days_30, 12, 'twelve browsers, one day');
  assert.equal(s.page_views, 13);
  assert.equal(s.signups, 1);
  assert.deepEqual(s.pages[0], { page: '/use-cases/crm', visitors: 12, signups: 1 });
  assert.deepEqual(s.campaigns[0], { campaign: 'spring', visitors: 12, signups: 1 });
  assert.deepEqual(s.referrers[0], { host: 'news.example', visitors: 12 });
  assert.equal(s.bots.length, 1);
  assert.equal(s.bots[0].agent, 'GPTBot'); assert.equal(s.bots[0].cls, 'training'); assert.deepEqual(s.bots[0].files, ['/llms.txt']);
  const cols = store.db.prepare("SELECT name FROM pragma_table_info('site_visitors')").all().map((c) => c.name).join();
  assert.ok(!/ip|agent|email/.test(cols), 'no address, user agent or email is kept per visitor: ' + cols);
  const html = trafficSection(s);
  assert.match(html, /Visitors to the public site/); assert.match(html, /GPTBot/); assert.match(html, /\/use-cases\/crm/); assert.ok(!html.includes('undefined'));
  assert.match(trafficSection({ days: 30, visitor_days_7: 0, visitor_days_30: 0, page_views: 0, signups: 0, pages: [], sources: [], campaigns: [], referrers: [], bots: [], since: null }), /Nothing yet/);
  t.purge(Math.floor(NOW / DAY) + 1);
  assert.equal(t.summary(30).visitor_days_30, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

let shed, port, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const get = (p, headers = {}) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p, headers: { host: `localhost:${port}`, ...headers } }, (res) => {
    let text = ''; res.on('data', (c) => (text += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
  }).on('error', reject);
});
before(async () => {
  port = await freePort(); dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-traffic2-'));
  shed = createShed({ port, dataDir, baseUrl: `http://localhost:${port}`, site: true, sendEmail: () => {}, log: () => {} });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('a campaign link to a public page sets the landing cookie; a crawler is counted, not cookied; app and API paths are not counted', async () => {
  const ua = { 'user-agent': 'Mozilla/5.0 (Macintosh) Safari/605.1.15' };
  const r = await get('/use-cases/crm?utm_campaign=Spring&utm_source=newsletter&utm_medium=email', { ...ua, referer: 'https://news.example/post' });
  assert.equal(r.status, 200);
  assert.match((r.headers['set-cookie'] || []).join(';'), /shed_first=\/use-cases\/crm~spring/);
  const bot = await get('/', { 'user-agent': 'Mozilla/5.0 (compatible; ClaudeBot/1.0)' });
  assert.equal(bot.status, 200);
  assert.ok(!(bot.headers['set-cookie'] || []).join(';').includes('shed_first'));
  await get('/llms.txt', { 'user-agent': 'Mozilla/5.0 (compatible; OAI-SearchBot/1.0)' });
  await get('/login', ua); await get('/healthz', ua);
  await new Promise((r) => setTimeout(r, 50));
  const db = new DatabaseSync(path.join(dataDir, 'shed.db'));
  const hits = db.prepare('SELECT path, cls, agent, SUM(n) AS n FROM site_hits GROUP BY path, cls, agent ORDER BY path').all().map((x) => ({ ...x }));
  db.close();
  assert.deepEqual(hits, [
    { path: '/', cls: 'training', agent: 'ClaudeBot', n: 1 },
    { path: '/llms.txt', cls: 'search', agent: 'OAI-SearchBot', n: 1 },
    { path: '/use-cases/crm', cls: 'human', agent: '', n: 1 },
  ], 'sign-in and health pages are not counted');
});
