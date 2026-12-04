// Passkeys: adding one from the account page, signing in with it, and every way a bad answer is refused.
// A fake authenticator stands in for the browser: it makes keys and signs the way a real one does.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, generateKeyPairSync, sign, randomBytes } from 'node:crypto';
import { createShed } from '../src/server.js';

let shed, port, base, origin, dataDir;
const mails = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
function req(method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: base, ...(data ? { 'content-length': Buffer.byteLength(data), 'content-type': 'application/json' } : {}), ...headers } }, (res) => {
      let text = ''; res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const cookieOf = (res, name) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='));
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const JSONH = { accept: 'application/json' };
async function signIn(email) {
  await req('POST', '/login', { headers: { ...FORM, 'x-test-ip': email }, body: new URLSearchParams({ email }).toString() });
  const token = new URL(mails.at(-1).link).searchParams.get('token');
  return cookieOf(await req('POST', '/login/verify', { headers: FORM, body: new URLSearchParams({ token }).toString() }), 'shed_session');
}
const api = (web, method, p, body) => req(method, p, { headers: { cookie: web, 'x-shed-csrf': '1', ...JSONH }, body });

const b64u = (b) => Buffer.from(b).toString('base64url');
const sha = (s) => createHash('sha256').update(s).digest();
const UP = 0x01, UV = 0x04, AT = 0x40;

// A device holding one passkey.
function device(kind = 'ec') {
  const { publicKey, privateKey } = kind === 'ec' ? generateKeyPairSync('ec', { namedCurve: 'P-256' })
    : kind === 'rsa' ? generateKeyPairSync('rsa', { modulusLength: 2048 }) : generateKeyPairSync('ed25519');
  const alg = kind === 'ec' ? -7 : kind === 'rsa' ? -257 : -8;
  const id = randomBytes(16);
  let count = 0;
  const authData = (flags, rpId, extra = Buffer.alloc(0)) => {
    const c = Buffer.alloc(4); c.writeUInt32BE(count);
    return Buffer.concat([sha(rpId), Buffer.from([flags]), c, extra]);
  };
  return {
    id: b64u(id),
    counting(n) { count = n; return this; },
    create(challenge, { o = origin, rpId = 'localhost', flags = UP | UV | AT, type = 'webauthn.create' } = {}) {
      const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
      const attested = Buffer.concat([Buffer.alloc(16), len, id, Buffer.from([0xa0])]); // COSE key: not read, the SPKI below is
      return { id: b64u(id), clientDataJSON: b64u(JSON.stringify({ type, challenge, origin: o })), authenticatorData: b64u(authData(flags, rpId, attested)),
        publicKey: b64u(publicKey.export({ format: 'der', type: 'spki' })), alg, transports: ['internal', 'hybrid'] };
    },
    get(challenge, { o = origin, rpId = 'localhost', flags = UP | UV, type = 'webauthn.get', next, tamper = false, userHandle } = {}) {
      const client = Buffer.from(JSON.stringify({ type, challenge, origin: o }));
      const auth = authData(flags, rpId);
      let sig = sign(alg === -8 ? null : 'sha256', Buffer.concat([auth, sha(client)]), privateKey);
      if (tamper) sig = Buffer.from(sig.map((x, i) => (i === sig.length - 1 ? x ^ 1 : x)));
      return { id: b64u(id), clientDataJSON: b64u(client), authenticatorData: b64u(auth), signature: b64u(sig), userHandle, next };
    },
  };
}
const loginChallenge = async (headers = {}) => (await req('POST', '/login/passkey/options', { headers: { ...JSONH, ...headers } })).json().challenge;
async function addPasskey(web, dev, name) {
  const o = (await api(web, 'POST', '/api/passkeys/options')).json();
  return api(web, 'POST', '/api/passkeys', { ...dev.create(o.challenge), ...(name ? { name } : {}) });
}
const passkeyLogin = async (dev, opts = {}, headers = {}) => req('POST', '/login/passkey', { headers: { ...JSONH, ...headers }, body: dev.get(opts.challenge ?? await loginChallenge(), opts) });

before(async () => {
  port = await freePort(); base = `localhost:${port}`; origin = `http://${base}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-passkeys-'));
  shed = createShed({ port, dataDir, baseUrl: origin, sendEmail: (m) => mails.push(m), log: () => {}, logLine: () => {}, clientIpHeader: 'x-test-ip' });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('add a passkey, then sign in with it and no email', async () => {
  const web = await signIn('ada@acme.com');
  const o = (await api(web, 'POST', '/api/passkeys/options')).json();
  assert.equal(o.rp.id, 'localhost');
  assert.equal(o.authenticatorSelection.userVerification, 'required');
  assert.equal(Buffer.from(o.user.id, 'base64url').toString(), shed.store.userByEmail('ada@acme.com').id);
  const dev = device();
  const added = await api(web, 'POST', '/api/passkeys', { ...dev.create(o.challenge), name: 'Work Mac' });
  assert.equal(added.status, 201, added.text);
  assert.equal(added.json().passkey.name, 'Work Mac');
  // The next options call tells the browser not to make a second passkey on the same device.
  assert.deepEqual((await api(web, 'POST', '/api/passkeys/options')).json().excludeCredentials.map((c) => c.id), [dev.id]);

  const mailsBefore = mails.length;
  const r = await passkeyLogin(dev, { next: '/apps/x' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json().next, '/apps/x');
  assert.equal(mails.length, mailsBefore, 'a passkey sign-in sent an email');
  const session = cookieOf(r, 'shed_session');
  assert.equal((await api(session, 'GET', '/api/me')).json().email, 'ada@acme.com');
  const [k] = (await api(session, 'GET', '/api/passkeys')).json().passkeys;
  assert.ok(k.last_used_at, 'last used was not recorded');
  assert.equal(k.public_key, undefined, 'the list leaks key material');
});

test('the account page needs sign-in and lists passkeys safely', async () => {
  assert.equal((await req('GET', '/account')).headers.location, '/login?next=/account');
  const web = await signIn('page@acme.com');
  await addPasskey(web, device(), '<img src=x onerror=alert(1)>');
  const page = await req('GET', '/account', { headers: { cookie: web } });
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('&lt;img src=x'), 'the name was not escaped');
  assert.ok(!page.text.includes('<img src=x'));
  // Signed-in pages link the email in the header to the account page.
  assert.ok((await req('GET', '/', { headers: { cookie: web } })).text.includes('href="/account"'));
  // The sign-in page offers passkeys in the email field's autofill.
  assert.ok((await req('GET', '/login')).text.includes('autocomplete="email webauthn"'));
});

test('Windows Hello (RS256) and Ed25519 passkeys work too', async () => {
  const web = await signIn('kinds@acme.com');
  for (const kind of ['rsa', 'ed25519']) {
    const dev = device(kind);
    assert.equal((await addPasskey(web, dev)).status, 201, kind);
    assert.equal((await passkeyLogin(dev)).status, 200, kind);
  }
});

test('a passkey sign-in is refused for every bad answer', async () => {
  const web = await signIn('bob@acme.com');
  const dev = device();
  assert.equal((await addPasskey(web, dev)).status, 201);
  const refused = async (opts, why, headers) => { const r = await passkeyLogin(dev, opts, headers); assert.equal(r.status, why === "cross-site" ? 403 : 400, `${why}: ${r.text}`); assert.ok(!cookieOf(r, 'shed_session'), why); };
  await refused({ challenge: b64u(randomBytes(32)) }, 'a challenge we never issued');
  await refused({ o: 'https://evil.com' }, 'another origin');
  await refused({ rpId: 'evil.com' }, 'another RP ID');
  await refused({ flags: UP }, 'no user verification');
  await refused({ flags: UV }, 'no user presence');
  await refused({ type: 'webauthn.create' }, 'the wrong ceremony');
  await refused({ tamper: true }, 'a bad signature');
  await refused({ userHandle: b64u(Buffer.from('someone-else')) }, 'another account\'s user handle');
  await refused({}, 'cross-site', { 'sec-fetch-site': 'cross-site' });
  // A challenge works once.
  const challenge = await loginChallenge();
  assert.equal((await passkeyLogin(dev, { challenge })).status, 200);
  await refused({ challenge }, 'a replayed challenge');
  // A registration challenge can't be used to sign in.
  const reg = (await api(web, 'POST', '/api/passkeys/options')).json().challenge;
  await refused({ challenge: reg }, 'a registration challenge');
  // An unknown passkey.
  const stranger = device();
  const r = await passkeyLogin(stranger);
  assert.equal(r.status, 400);
  assert.match(r.json().error, /doesn't know that passkey/);
});

test('a counting passkey that goes backwards is treated as a copy', async () => {
  const web = await signIn('count@acme.com');
  const dev = device().counting(5);
  assert.equal((await addPasskey(web, dev)).status, 201);
  assert.equal((await passkeyLogin(dev.counting(6))).status, 200);
  const r = await passkeyLogin(dev.counting(6));
  assert.equal(r.status, 400);
  assert.match(r.json().error, /copy/);
  assert.equal((await passkeyLogin(dev.counting(9))).status, 200);
});

test('adding a passkey is checked as carefully as using one', async () => {
  const web = await signIn('carl@acme.com'), other = await signIn('dina@acme.com');
  const dev = device();
  const add = async (who, challenge, opts) => api(who, 'POST', '/api/passkeys', dev.create(challenge, opts));
  const fresh = async (who = web) => (await api(who, 'POST', '/api/passkeys/options')).json().challenge;
  // Someone else's challenge, a sign-in challenge, another origin, no user verification, no key.
  assert.equal((await add(web, await fresh(other))).status, 400);
  assert.equal((await add(web, await loginChallenge())).status, 400);
  assert.equal((await add(web, await fresh(), { o: 'https://evil.com' })).status, 400);
  assert.equal((await add(web, await fresh(), { flags: UP | AT })).status, 400);
  assert.equal((await add(web, await fresh(), { flags: UP | UV })).status, 400);
  // Not signed in, or a cross-site form: no.
  assert.equal((await req('POST', '/api/passkeys/options', { headers: JSONH })).status, 401);
  // A key that isn't the algorithm it claims.
  const bad = { ...dev.create(await fresh()), alg: -257 };
  assert.match((await api(web, 'POST', '/api/passkeys', bad)).json().error, /algorithm/);
  // The real thing, once.
  assert.equal((await add(web, await fresh())).status, 201);
  assert.equal((await add(other, await fresh(other))).status, 409, 'one passkey on two accounts');
  assert.equal((await api(other, 'GET', '/api/passkeys')).json().passkeys.length, 0);
});

test('renaming and removing: only your own, and a removed passkey stops working', async () => {
  const web = await signIn('eve@acme.com'), other = await signIn('fay@acme.com');
  const dev = device();
  await addPasskey(web, dev);
  const p = `/api/passkeys/${dev.id}`;
  assert.equal((await api(other, 'PATCH', p, { name: 'Mine now' })).status, 404);
  assert.equal((await api(other, 'DELETE', p)).status, 404);
  assert.equal((await api(web, 'PATCH', p, { name: '  Phone\n ' })).status, 200);
  assert.equal((await api(web, 'GET', '/api/passkeys')).json().passkeys[0].name, 'Phone');
  assert.equal((await api(web, 'PATCH', p, { name: '   ' })).status, 400);
  assert.equal((await passkeyLogin(dev)).status, 200);
  assert.equal((await api(web, 'DELETE', p)).status, 200);
  assert.equal((await passkeyLogin(dev)).status, 400);
});

test('passkey sign-in still respects an invite-only server', async () => {
  const p2 = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-passkeys-invite-'));
  const allowed = new Set(['gil@acme.com']);
  const s2 = createShed({ port: p2, dataDir: dir, baseUrl: `http://localhost:${p2}`, sendEmail: () => {}, log: () => {}, logLine: () => {}, allowedEmails: (e) => allowed.has(e) });
  await s2.listen(p2, '127.0.0.1');
  try {
    const user = s2.store.ensureUser('gil@acme.com');
    const dev = device();
    const k = dev.create('x', { o: `http://localhost:${p2}` });
    s2.store.addPasskey(user.id, { id: k.id, publicKey: k.publicKey, alg: -7, signCount: 0, transports: [] }, 'Mac');
    allowed.delete('gil@acme.com'); // removed from the list after adding a passkey
    const call = (p, body) => new Promise((resolve, reject) => {
      const data = body ? JSON.stringify(body) : '';
      const r = http.request({ host: '127.0.0.1', port: p2, method: 'POST', path: p, headers: { host: `localhost:${p2}`, accept: 'application/json', 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, (res) => {
        let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => resolve({ status: res.statusCode, text: t }));
      });
      r.on('error', reject); r.end(data);
    });
    const { challenge } = JSON.parse((await call('/login/passkey/options')).text);
    const r = await call('/login/passkey', dev.get(challenge, { o: `http://localhost:${p2}` }));
    assert.equal(r.status, 403, r.text);
  } finally { await s2.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the dashboard knows whether to offer a passkey', async () => {
  const web = await signIn('nudge@acme.com');
  const dash = await req('GET', '/', { headers: { cookie: web } });
  assert.ok(dash.text.includes('id="pk-nudge" hidden'), 'the offer should start hidden and be shown by the page');
  assert.equal((await api(web, 'GET', '/api/onboarding')).json().passkeys, 0);
  await addPasskey(web, device());
  assert.equal((await api(web, 'GET', '/api/onboarding')).json().passkeys, 1);
});
