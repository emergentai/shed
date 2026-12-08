import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';

// What a server needs to be listed in AI app directories: its operator's privacy policy and terms,
// a password sign-in for the reviewers' account, and OpenAI's domain check. All off by default.
const HOST = 'shed.test', ORIGIN = `http://${HOST}`;
const REVIEW = { email: 'review@shed.test', password: 'correct horse battery staple' };
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let on, off, legalDir;

async function start(opts) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-listing-'));
  const shed = createShed({ port, dataDir, baseUrl: ORIGIN, sendEmail: () => {}, log: () => {}, requestLog: false, ...opts });
  await shed.listen(port, '127.0.0.1');
  return { shed, port, dataDir };
}

function req(s, method, p, { form, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const data = form ? new URLSearchParams(form).toString() : undefined;
    const r = http.request({ host: '127.0.0.1', port: s.port, method, path: p, headers: { host: HOST, ...(data ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

before(async () => {
  legalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-legal-'));
  fs.writeFileSync(path.join(legalDir, 'privacy.md'), '<!--\ninternal note: not for the page\n-->\n\n# Example privacy policy\n\n**Effective 4 December 2026**\n\n## What we collect\n\n| Provider | Why |\n|---|---|\n| Host | Hosting |\n');
  fs.writeFileSync(path.join(legalDir, 'terms.md'), '# Example terms\n\nBe nice.\n');
  on = await start({ legalDir, reviewLogin: REVIEW, openaiChallenge: 'tok_abc123\n' });
  off = await start({});
});
after(async () => {
  for (const s of [on, off]) { await s.shed.close(); fs.rmSync(s.dataDir, { recursive: true, force: true }); }
  fs.rmSync(legalDir, { recursive: true, force: true });
});

test('the operator\'s privacy policy and terms are served and linked, and comments in them stay private', async () => {
  const privacy = await req(on, 'GET', '/privacy');
  assert.equal(privacy.status, 200);
  assert.match(privacy.text, /<h1[^>]*>Example privacy policy<\/h1>/);
  assert.match(privacy.text, /<table>/);
  assert.doesNotMatch(privacy.text, /internal note/);
  assert.match((await req(on, 'GET', '/terms')).text, /Be nice\./);
  const login = await req(on, 'GET', '/login');
  assert.match(login.text, /<a href="\/privacy">Privacy<\/a> · <a href="\/terms">Terms<\/a>/);
});

test('without SHED_LEGAL_DIR there are no legal pages or links', async () => {
  assert.equal((await req(off, 'GET', '/privacy')).status, 404);
  assert.equal((await req(off, 'GET', '/terms')).status, 404);
  const login = await req(off, 'GET', '/login');
  assert.doesNotMatch(login.text, /href="\/privacy"/);
  assert.doesNotMatch(login.text, /sh-legal/, 'the marker never reaches the page');
});

test('OpenAI\'s domain check answers with the token only, and only when set', async () => {
  const r = await req(on, 'GET', '/.well-known/openai-apps-challenge');
  assert.equal(r.status, 200);
  assert.equal(r.text, 'tok_abc123');
  assert.match(r.headers['content-type'], /^text\/plain/);
  assert.equal((await req(off, 'GET', '/.well-known/openai-apps-challenge')).status, 404);
});

test('the review account signs in with its password, straight back into a connect flow', async () => {
  const next = '/oauth/authorize?client_id=x';
  const ask = await req(on, 'POST', '/login', { form: { email: 'Review@Shed.test', next } });
  assert.equal(ask.status, 200);
  assert.match(ask.text, /type="password"/);
  const same = { 'sec-fetch-site': 'same-origin' };
  const wrong = await req(on, 'POST', '/login/password', { form: { email: REVIEW.email, password: 'nope', next }, headers: same });
  assert.equal(wrong.status, 400);
  assert.match(wrong.text, /didn&#39;t work|didn't work/);
  assert.ok(!wrong.headers['set-cookie']);
  const ok = await req(on, 'POST', '/login/password', { form: { email: REVIEW.email, password: REVIEW.password, next }, headers: same });
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.location, next);
  assert.match(String(ok.headers['set-cookie']), /shed_session=/);
});

test('no other account can use a password, and the route is off without the setting', async () => {
  const same = { 'sec-fetch-site': 'same-origin' };
  const other = await req(on, 'POST', '/login/password', { form: { email: 'someone@shed.test', password: REVIEW.password }, headers: same });
  assert.equal(other.status, 400);
  assert.ok(!other.headers['set-cookie']);
  // Everyone else still gets an email link.
  assert.doesNotMatch((await req(on, 'POST', '/login', { form: { email: 'someone@shed.test' } })).text, /type="password"/);
  assert.equal((await req(off, 'POST', '/login/password', { form: { email: REVIEW.email, password: REVIEW.password }, headers: same })).status, 404);
});

test('a short review password leaves password sign-in off', async () => {
  const s = await start({ reviewLogin: { email: REVIEW.email, password: 'short' } });
  try {
    assert.equal((await req(s, 'POST', '/login/password', { form: { email: REVIEW.email, password: 'short' }, headers: { 'sec-fetch-site': 'same-origin' } })).status, 404);
  } finally { await s.shed.close(); fs.rmSync(s.dataDir, { recursive: true, force: true }); }
});
