// Custom domains (beta): an app served from its owner's own domain.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { emptyAudience } from '../src/flags.js';
import { normalizeHost, isApex, records, flyCerts, flyAuthHeader, PER_PERSON } from '../src/domains.js';

const PLAT = 'plat.test';
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const servers = [];
const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));

// Fake DNS (which TXT records exist) and a fake certificate service (which hosts are ready).
const txt = new Map();
const certs = { asked: [], removed: [], ready: new Set(), async ensure(h) { this.asked.push(h); return this.ready.has(h) ? { ready: true } : { ready: false, reason: 'Waiting for the certificate.' }; }, async remove(h) { this.removed.push(h); } };
const dnsLookup = { async resolveTxt(h) { if (!txt.has(h)) throw Object.assign(new Error('nx'), { code: 'ENOTFOUND' }); return [[txt.get(h)]]; } };

async function start(opts = {}) {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-cdom-'));
  const shed = createShed({ port, dataDir, baseUrl: `http://${PLAT}`, sendEmail: () => {}, log: () => {}, requestLog: false,
    domainTarget: 'shed-test.fly.dev', domainIps: ['66.241.1.1', '2a09::1'], domainDns: dnsLookup, domainCerts: certs, ...opts });
  await shed.listen(port, '127.0.0.1');
  servers.push({ shed, dataDir });
  const req = (method, host, p, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
  const token = (email) => shed.store.createSession(shed.store.ensureUser(email).id, 'cli');
  const web = (email) => `shed_session=${shed.store.createSession(shed.store.ensureUser(email).id, 'web')}`;
  return { shed, req, token, web };
}
after(async () => { for (const s of servers) { await s.shed.close(); fs.rmSync(s.dataDir, { recursive: true, force: true }); } });
const auth = (t) => ({ authorization: `Bearer ${t}` });

// ------------------------------------------------------------------ the pieces
test('hosts are cleaned up and bad ones refused', () => {
  assert.equal(normalizeHost(' https://Rohan.Example.com/path?x=1 '), 'rohan.example.com');
  assert.equal(normalizeHost('example.com.'), 'example.com');
  for (const bad of ['', 'localhost', 'example', '1.2.3.4', '*.example.com', 'a b.com', 'exa_mple.com', 'foo.test', 'http://x.com:8080', '-a.com'])
    assert.throws(() => normalizeHost(bad), undefined, bad);
  assert.throws(() => normalizeHost('x.plat.dev', { reserved: ['plat.dev'] }), /Shed’s own/);
  assert.throws(() => normalizeHost('plat.dev', { reserved: ['plat.dev:8080'] }), /Shed’s own/);
});

test('apex names get A/AAAA records, subdomains a CNAME, and both a TXT proof', () => {
  assert.equal(isApex('example.com'), true);
  assert.equal(isApex('example.co.uk'), true);
  assert.equal(isApex('www.example.com'), false);
  assert.equal(isApex('rohan.example.co.uk'), false);
  const cfg = { domainTarget: 'shed.fly.dev', domainIps: ['1.2.3.4', '2a09::1'] };
  assert.deepEqual(records('example.com', 'tok', cfg).map((r) => r.type), ['TXT', 'A', 'AAAA']);
  assert.deepEqual(records('www.example.com', 'tok', cfg).map((r) => [r.type, r.value]), [['TXT', 'shed-verify=tok'], ['CNAME', 'shed.fly.dev']]);
});

test('Fly header: a FlyV1 token goes as it is, any other gets Bearer, and the form can be forced', () => {
  assert.equal(flyAuthHeader('FlyV1 fm2_abc,fm2_def'), 'FlyV1 fm2_abc,fm2_def');
  assert.equal(flyAuthHeader('  FlyV1 fm2_abc '), 'FlyV1 fm2_abc');
  assert.equal(flyAuthHeader('fm2_abc'), 'Bearer fm2_abc');
  assert.equal(flyAuthHeader('FlyV1 fm2_abc', 'bearer'), 'Bearer FlyV1 fm2_abc');
  assert.equal(flyAuthHeader('fm2_abc', 'raw'), 'fm2_abc');
  assert.equal(flyAuthHeader('fm2_abc', 'auto'), 'Bearer fm2_abc');
});

test('Fly: asks for a certificate once, reports ready when Fly says so, sends the right header, and removes it', async () => {
  const calls = [], auths = new Set();
  let status = 'Awaiting configuration', asked = false;
  const fetch = async (url, init) => {
    auths.add(init.headers.Authorization);
    calls.push(`${init.method} ${url.replace('https://api.machines.dev/v1/apps/a/certificates', '')}`);
    if (init.method === 'POST' && url.endsWith('/acme')) { asked = true; return new Response('{}', { status: 201 }); }
    if (init.method === 'GET') return asked ? new Response(JSON.stringify({ hostname: 'x.com', configured: true, status, certificates: [] }), { status: 200 }) : new Response('{}', { status: 404 });
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ status }), { status: 200 });
  };
  const f = flyCerts({ token: 'FlyV1 fm2_secret', app: 'a', fetch });
  assert.equal((await f.ensure('x.com')).ready, false);
  assert.ok(calls.includes('POST /acme'));
  assert.equal(calls.filter((c) => c === 'POST /acme').length, 1);
  status = 'Ready';
  assert.equal((await f.ensure('x.com')).ready, true);
  await f.remove('x.com');
  assert.ok(calls.includes('DELETE /x.com'));
  assert.deepEqual([...auths], ['FlyV1 fm2_secret']);
  // An error from Fly is an error, not "not ready yet".
  const bad = flyCerts({ token: 't', app: 'a', fetch: async () => new Response('no', { status: 401 }) });
  await assert.rejects(bad.ensure('x.com'), /401/);
});

// ------------------------------------------------------------------ the whole thing
const flagFor = (...emails) => S.shed.flags.set('custom_domains', { ...emptyAudience(), emails }, 'test');
let S;
before(async () => {
  S = await start();
  for (const who of ['rohan', 'ann']) {
    const r = await S.req('POST', PLAT, `/api/apps/${who}/deploy`, { headers: auth(S.token(who + '@x.com')), body: { files: files({ 'index.html': `<!doctype html><html><head><title>${who}</title></head><body>hi from ${who}</body></html>` }) } });
    assert.equal(r.status, 200, r.text);
  }
});
const add = (host, who = 'rohan@x.com', app = 'rohan') => S.req('POST', PLAT, `/api/apps/${app}/domains`, { headers: auth(S.token(who)), body: { host } });
const check = (host, who = 'rohan@x.com', app = 'rohan') => S.req('POST', PLAT, `/api/apps/${app}/domains/${host}/check`, { headers: auth(S.token(who)), body: {} });
// Straight into the service, for tests that need many domains (the API limits how fast one person adds them).
const claim = (host, app = 'rohan') => S.shed.domains.claim({ host, app: S.shed.store.app(app), owner: S.shed.store.ensureUser(app + '@x.com') });
const prove = (host) => txt.set('_shed-verify.' + host, 'shed-verify=' + S.shed.store.customDomain(host).token);

test('flag off (the start): no entry point lets anyone in, and the page shows no box', async () => {
  flagFor();
  const r = await add('rohan.example.com');
  assert.equal(r.status, 404, r.text);
  assert.equal((await S.req('GET', PLAT, '/api/apps/rohan/domains', { headers: auth(S.token('rohan@x.com')) })).status, 404);
  const detail = (await S.req('GET', PLAT, '/api/apps/rohan', { headers: auth(S.token('rohan@x.com')) })).json();
  assert.equal(detail.custom_domains.enabled, false);
  assert.equal(detail.custom_domains.available, false);
  assert.equal(S.shed.store.customDomainsFor('rohan').length, 0);
  assert.equal(S.shed.domains.tick.length, 0); // the background pass has nothing to look at
  assert.equal(certs.asked.length, 0);
});

test('the flag is judged by the app’s owner: another person’s flag does not help, and only owners see the box', async () => {
  flagFor('ann@x.com');
  assert.equal((await add('rohan.example.com')).status, 404, 'Rohan’s app, Ann’s flag');
  flagFor('rohan@x.com');
  S.shed.store.setMember('rohan', 'ann@x.com', 'editor');
  assert.equal((await add('ann-was-here.example.com', 'ann@x.com')).status, 403, 'an editor is not an owner');
  const annSees = (await S.req('GET', PLAT, '/api/apps/rohan', { headers: auth(S.token('ann@x.com')) })).json();
  assert.equal(annSees.custom_domains, undefined);
  assert.equal((await S.req('GET', PLAT, '/api/apps/rohan/domains', { headers: auth(S.token('ann@x.com')) })).status, 403);
  S.shed.store.setMember('rohan', 'ann@x.com', 'none');
  assert.equal((await add('x.example.com', 'stranger@x.com')).status, 404);
  const own = (await S.req('GET', PLAT, '/api/apps/rohan', { headers: auth(S.token('rohan@x.com')) })).json();
  assert.equal(own.custom_domains.available, true);
});

test('a team in the flag works too', async () => {
  S.shed.flags.set('custom_domains', { ...emptyAudience(), everyone: true }, 'test');
  assert.equal((await S.req('GET', PLAT, '/api/apps/rohan/domains', { headers: auth(S.token('rohan@x.com')) })).status, 200);
  flagFor('rohan@x.com');
});

test('adding gives the DNS records, and nothing is served until it is proven', async () => {
  const r = await add('Rohan.Example.com');
  assert.equal(r.status, 200, r.text);
  const d = r.json().domains[0];
  assert.equal(d.host, 'rohan.example.com');
  assert.equal(d.status, 'waiting_dns');
  assert.deepEqual(d.records.map((x) => x.type), ['TXT', 'CNAME']);
  assert.equal((await S.req('GET', 'rohan.example.com', '/')).status, 404);
});

test('once the TXT record shows, it waits for the certificate, then goes live', async () => {
  prove('rohan.example.com');
  let r = await check('rohan.example.com');
  assert.equal(r.json().domains[0].status, 'issuing');
  assert.equal((await S.req('GET', 'rohan.example.com', '/')).status, 404, 'not served without a certificate');
  certs.ready.add('rohan.example.com');
  r = await check('rohan.example.com');
  assert.equal(r.json().domains[0].status, 'live');
  assert.equal(r.json().domains[0].records, undefined);
});

test('a live domain serves the app and signing in comes back to that domain', async () => {
  const a = await S.req('GET', 'rohan.example.com', '/');
  assert.equal(a.status, 302);
  const login = await S.req('GET', 'rohan.example.com', a.headers.location);
  const to = new URL(login.headers.location);
  assert.equal(to.host, PLAT);
  assert.equal(to.searchParams.get('host'), 'rohan.example.com');
  const hand = await S.req('GET', PLAT, to.pathname + to.search, { headers: { cookie: S.web('rohan@x.com') } });
  const cb = new URL(hand.headers.location);
  assert.equal(cb.host, 'rohan.example.com');
  const back = await S.req('GET', cb.host, cb.pathname + cb.search);
  const cookie = back.headers['set-cookie'][0].split(';')[0];
  const page = await S.req('GET', 'rohan.example.com', '/', { headers: { cookie } });
  assert.equal(page.status, 200);
  assert.match(page.text, /hi from rohan/);
  assert.match(page.text, /<link rel="canonical" href="http:\/\/rohan\.example\.com\/">/);
  // The cookie belongs to the domain alone (no Domain attribute), so the browser doesn't send it to the Shed address: separate sign-ins.
  assert.doesNotMatch(back.headers['set-cookie'][0], /domain=/i);
});

test('the Shed address moves to the custom domain for good, but /_shed/ stays', async () => {
  const r = await S.req('GET', `rohan.${PLAT}`, '/a/b.html?x=1');
  assert.equal(r.status, 301);
  assert.equal(r.headers.location, 'http://rohan.example.com/a/b.html?x=1');
  assert.equal((await S.req('HEAD', `rohan.${PLAT}`, '/')).status, 301);
  assert.equal((await S.req('GET', `rohan.${PLAT}`, '/_shed/sdk.js')).status, 200);
  assert.equal((await S.req('GET', `rohan.${PLAT}`, '/_shed/login')).status, 302, 'sign-in on the old address still works');
  assert.equal((await S.req('GET', `ann.${PLAT}`, '/')).status, 302, 'another app’s address is not touched');
  assert.doesNotMatch((await S.req('GET', `ann.${PLAT}`, '/')).headers.location, /example/);
});

test('on the custom domain: canonical tag (not doubled), llms.txt and Google Tag Manager all work', async () => {
  S.shed.store.setAccess('rohan', { public_role: 'viewer' });
  S.shed.store.setSettings('rohan', { llms: '# Rohan\n\n> A page.\n', gtm: 'GTM-ABC1234' });
  S.shed.flags.set('gtm', { ...emptyAudience(), emails: ['rohan@x.com'] }, 'test');
  const doc = { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' };
  const p = await S.req('GET', 'rohan.example.com', '/', { headers: { ...doc, cookie: 'shed_seen=1' } });
  assert.equal(p.status, 200);
  assert.equal([...p.text.matchAll(/rel="canonical"/g)].length, 1);
  assert.match(p.text, /googletagmanager\.com\/gtm\.js/);
  assert.match(p.text, /GTM-ABC1234/);
  const l = await S.req('GET', 'rohan.example.com', '/llms.txt');
  assert.equal(l.status, 200);
  assert.match(l.text, /# Rohan/);
  // A script's fetch of the page is not given the tag; a page that names its own canonical keeps it.
  const fetched = await S.req('GET', 'rohan.example.com', '/', { headers: { 'sec-fetch-dest': 'empty', cookie: 'shed_seen=1' } });
  assert.doesNotMatch(fetched.text, /canonical|googletagmanager/);
  const own = await S.req('POST', PLAT, '/api/apps/rohan/deploy', { headers: auth(S.token('rohan@x.com')), body: { files: files({ 'index.html': '<html><head><link rel="canonical" href="https://mine.test/"></head><body>own</body></html>', 'a/index.html': '<html><head></head><body>a</body></html>' }) } });
  assert.equal(own.status, 200, own.text);
  const kept = await S.req('GET', 'rohan.example.com', '/', { headers: { ...doc, cookie: 'shed_seen=1' } });
  assert.equal([...kept.text.matchAll(/rel="canonical"/g)].length, 1);
  assert.match(kept.text, /mine\.test/);
  const deep = await S.req('GET', 'rohan.example.com', '/a/index.html?utm=1', { headers: { ...doc, cookie: 'shed_seen=1' } });
  assert.match(deep.text, /<link rel="canonical" href="http:\/\/rohan\.example\.com\/a\/">/);
  S.shed.store.setAccess('rohan', { public_role: 'none' });
  S.shed.flags.set('gtm', emptyAudience(), 'test');
});

test('the handoff only goes to a live domain of that very app', async () => {
  const cookie = S.web('rohan@x.com');
  for (const host of ['evil.com', 'rohan.example.com']) {
    const r = await S.req('GET', PLAT, `/auth/app?app=ann&next=/&host=${host}`, { headers: { cookie } });
    assert.equal(new URL(r.headers.location).host, `ann.${PLAT}`, host);
  }
});

test('host safety: only an exact, live host is routed, and the platform is never reachable through one', async () => {
  for (const h of ['nobody.example.org', 'rohan.example.com.evil.test', 'evil-rohan.example.com', 'example.com', 'rohan.example.com:8080', `plat.test.rohan.example.com`, '']) {
    const r = await S.req('GET', h || 'x', '/', { headers: h ? {} : { host: '' } });
    assert.ok([404, 400].includes(r.status), `${h}: ${r.status}`);
  }
  // A forwarded header is not a host.
  const fwd = await S.req('GET', 'nobody.example.org', '/', { headers: { 'x-forwarded-host': 'rohan.example.com' } });
  assert.equal(fwd.status, 404);
  // On a custom host the platform's own pages and APIs are not there: the host is the app, whatever the path.
  for (const p of ['/api/apps', '/admin', '/api/admin/flags', '/healthz', '/login', '/mcp']) {
    const r = await S.req('GET', 'rohan.example.com', p, { headers: auth(S.token('rohan@x.com')) });
    assert.ok(r.status === 302 || r.status === 401 || r.status === 404, `${p}: ${r.status}`);
    assert.doesNotMatch(r.text, /"apps":\[/, p);
  }
  // A domain that isn't live yet is not routed, and neither is one that failed.
  await add('www.rohan-site.org', 'rohan@x.com');
  assert.equal((await S.req('GET', 'www.rohan-site.org', '/')).status, 404);
  S.shed.store.setCustomDomain('www.rohan-site.org', { status: 'failed' });
  assert.equal((await S.req('GET', 'www.rohan-site.org', '/')).status, 404);
  await S.req('DELETE', PLAT, '/api/apps/rohan/domains/www.rohan-site.org', { headers: auth(S.token('rohan@x.com')) });
  // Shed's own addresses can't be claimed as domains, and neither can IPs.
  for (const bad of [PLAT, `x.${PLAT}`, 'shedcloud.dev', 'foo.shedcloud.app', '127.0.0.1']) assert.equal((await add(bad)).status, 400, bad);
});

test('someone else cannot take a domain that is held, but can once the holder’s proof is gone', async () => {
  flagFor('rohan@x.com', 'ann@x.com');
  const no = await add('rohan.example.com', 'ann@x.com', 'ann');
  assert.equal(no.status, 409, no.text);
  assert.equal(S.shed.store.customDomain('rohan.example.com').app_slug, 'rohan');
  txt.delete('_shed-verify.rohan.example.com');
  const yes = await add('rohan.example.com', 'ann@x.com', 'ann');
  assert.equal(yes.status, 200, yes.text);
  assert.equal(S.shed.store.customDomain('rohan.example.com').app_slug, 'ann');
  assert.equal(S.shed.store.customDomain('rohan.example.com').status, 'waiting_dns');
  assert.equal((await S.req('GET', 'rohan.example.com', '/')).status, 404, 'no longer served until Ann proves it');
  assert.equal((await S.req('GET', `rohan.${PLAT}`, '/')).status, 302, 'and the Shed address is Rohan’s again, with no redirect');
  await S.req('DELETE', PLAT, '/api/apps/ann/domains/rohan.example.com', { headers: auth(S.token('ann@x.com')) });
  flagFor('rohan@x.com');
});

test('an app holds two domains (a name and its twin), and the twin added second sends people to the first', async () => {
  const third = async () => add('blog.example.org');
  assert.equal((await add('example.org')).status, 200);
  assert.equal((await add('www.example.org')).status, 200);
  const t = await third();
  assert.equal(t.status, 400);
  assert.match(t.json().error, /2 domains/);
  for (const h of ['example.org', 'www.example.org']) { prove(h); certs.ready.add(h); await S.shed.domains.advance(S.shed.store.customDomain(h)); }
  const r = await S.req('GET', 'www.example.org', '/a?b=1');
  assert.equal(r.status, 301);
  assert.equal(r.headers.location, 'http://example.org/a?b=1');
  assert.equal((await S.req('GET', 'example.org', '/')).status, 302, 'the first one added serves');
  assert.equal((await S.req('POST', 'www.example.org', '/x', { body: {} })).status, 308, 'a write keeps its method');
});

test('removing the main domain: the twin becomes main, the Shed address stops redirecting once none are live', async () => {
  const del = await S.req('DELETE', PLAT, '/api/apps/rohan/domains/example.org', { headers: auth(S.token('rohan@x.com')) });
  assert.equal(del.status, 200, del.text);
  assert.equal((await S.req('GET', 'example.org', '/')).status, 404);
  assert.ok(certs.removed.includes('example.org'));
  assert.equal((await S.req('GET', 'www.example.org', '/')).status, 302, 'the twin serves now');
  for (const h of ['www.example.org', 'rohan.example.com']) await S.req('DELETE', PLAT, `/api/apps/rohan/domains/${h}`, { headers: auth(S.token('rohan@x.com')) });
  assert.equal(S.shed.store.customDomainsFor('rohan').length, 0);
  assert.equal((await S.req('GET', `rohan.${PLAT}`, '/')).status, 302, 'no custom domain left: the Shed address is the address again');
  assert.doesNotMatch((await S.req('GET', `rohan.${PLAT}`, '/')).headers.location, /example/);
});

test('deleting an app drops its certificates', async () => {
  await add('www.bye-app.org', 'ann@x.com', 'ann'); // Ann's flag is on from the earlier test? make sure
  flagFor('rohan@x.com', 'ann@x.com');
  assert.equal((await add('www.bye-app.org', 'ann@x.com', 'ann')).status, 200);
  const gone = await S.req('DELETE', PLAT, '/api/apps/ann', { headers: auth(S.token('ann@x.com')) });
  assert.equal(gone.status, 200, gone.text);
  assert.ok(certs.removed.includes('www.bye-app.org'));
  assert.equal(S.shed.store.customDomainsFor('ann').length, 0);
});

test('turning the flag off later: live domains keep serving and can be removed, new ones stop', async () => {
  flagFor('rohan@x.com');
  await claim('live.example.net');
  await claim('www.later.example.net');
  prove('live.example.net'); certs.ready.add('live.example.net');
  await S.shed.domains.advance(S.shed.store.customDomain('live.example.net'));
  assert.equal(S.shed.store.customDomain('live.example.net').status, 'live');
  flagFor(); // off
  const asked = certs.asked.length;
  // existing live one: still routed and still the main address
  assert.equal((await S.req('GET', 'live.example.net', '/')).status, 302);
  assert.equal((await S.req('GET', `rohan.${PLAT}`, '/')).status, 301);
  // visible and removable, but nothing new
  const list = await S.req('GET', PLAT, '/api/apps/rohan/domains', { headers: auth(S.token('rohan@x.com')) });
  assert.equal(list.status, 200);
  assert.equal(list.json().available, false);
  assert.match(list.json().paused, /keep working/);
  assert.equal((await add('another.example.net')).status, 403);
  assert.equal((await check('www.later.example.net')).status, 403);
  // one that was waiting does not move, even when its proof is there and the background pass runs
  prove('www.later.example.net'); certs.ready.add('www.later.example.net');
  S.shed.store.db.prepare('UPDATE custom_domains SET last_check_at = NULL').run();
  await S.shed.domains.tick();
  assert.equal(S.shed.store.customDomain('www.later.example.net').status, 'waiting_dns');
  assert.deepEqual(certs.asked.slice(asked).filter((h) => h !== 'live.example.net'), [], 'no certificate asked for the waiting one');
  // the owner can still take them off
  assert.equal((await S.req('DELETE', PLAT, '/api/apps/rohan/domains/www.later.example.net', { headers: auth(S.token('rohan@x.com')) })).status, 200);
  assert.equal((await S.req('DELETE', PLAT, '/api/apps/rohan/domains/live.example.net', { headers: auth(S.token('rohan@x.com')) })).status, 200);
  assert.equal((await S.req('GET', PLAT, '/api/apps/rohan/domains', { headers: auth(S.token('rohan@x.com')) })).status, 404, 'none left and the flag is off: nothing to show');
});

test('the background pass moves waiting domains along and gives up after a week', async () => {
  flagFor('rohan@x.com');
  await claim('bg.example.net');
  const row = () => S.shed.store.customDomain('bg.example.net');
  prove('bg.example.net'); certs.ready.add('bg.example.net');
  S.shed.store.db.prepare('UPDATE custom_domains SET last_check_at = NULL WHERE host = ?').run('bg.example.net');
  await S.shed.domains.tick();
  assert.equal(row().status, 'live');
  await claim('old.example.net');
  S.shed.store.db.prepare('UPDATE custom_domains SET created_at = ?, last_check_at = NULL WHERE host = ?').run(Date.now() - 8 * 24 * 3600e3, 'old.example.net');
  await S.shed.domains.tick();
  assert.equal(S.shed.store.customDomain('old.example.net').status, 'failed');
  // A live domain whose proof goes is kept for a week, then dropped.
  txt.delete('_shed-verify.bg.example.net');
  S.shed.store.db.prepare('UPDATE custom_domains SET last_check_at = NULL WHERE host = ?').run('bg.example.net');
  await S.shed.domains.tick();
  assert.equal(row().status, 'live');
  assert.ok(row().lapsed_at);
  S.shed.store.db.prepare('UPDATE custom_domains SET last_check_at = NULL, lapsed_at = ? WHERE host = ?').run(Date.now() - 8 * 24 * 3600e3, 'bg.example.net');
  await S.shed.domains.tick();
  assert.equal(row(), undefined);
  for (const h of ['old.example.net']) await S.req('DELETE', PLAT, `/api/apps/rohan/domains/${h}`, { headers: auth(S.token('rohan@x.com')) });
});

test('a person holds at most ten domains', async () => {
  flagFor('rohan@x.com');
  const me = S.shed.store.ensureUser('rohan@x.com');
  for (let i = 0; i < PER_PERSON; i++) S.shed.store.addCustomDomain({ host: `cap${i}.example.net`, app_slug: 'rohan', owner_id: me.id, token: 't', status: 'waiting_dns', created_at: Date.now() });
  await S.req('POST', PLAT, '/api/apps/cap/deploy', { headers: auth(S.token('rohan@x.com')), body: { files: files({ 'index.html': 'c' }) } });
  const r = await add('one-more.example.net', 'rohan@x.com', 'cap');
  assert.equal(r.status, 400);
  assert.match(r.json().error, new RegExp(`${PER_PERSON} custom domains`));
  for (let i = 0; i < PER_PERSON; i++) S.shed.store.deleteCustomDomain(`cap${i}.example.net`);
});

test('no way to get certificates: the flag alone is not enough, and the answer says so', async () => {
  const bare = await start({ domainCerts: null });
  bare.shed.flags.set('custom_domains', { ...emptyAudience(), everyone: true }, 'test');
  await bare.req('POST', PLAT, '/api/apps/z/deploy', { headers: auth(bare.token('z@x.com')), body: { files: files({ 'index.html': 'z' }) } });
  const r = await bare.req('POST', PLAT, '/api/apps/z/domains', { headers: auth(bare.token('z@x.com')), body: { host: 'www.z.example.com' } });
  assert.equal(r.status, 503, r.text);
  assert.match(r.json().error, /aren’t set up on this Shed/);
  const view = (await bare.req('GET', PLAT, '/api/apps/z', { headers: auth(bare.token('z@x.com')) })).json().custom_domains;
  assert.equal(view.enabled, true);
  assert.equal(view.available, false);
  assert.match(view.unavailable, /aren’t set up/);
  assert.equal((await bare.req('GET', 'www.z.example.com', '/')).status, 404);
});

test('a bare domain needs the Shed to know its addresses; a name with something in front does not', async () => {
  const noIps = await start({ domainIps: [] });
  noIps.shed.flags.set('custom_domains', { ...emptyAudience(), everyone: true }, 'test');
  await noIps.req('POST', PLAT, '/api/apps/z/deploy', { headers: auth(noIps.token('z@x.com')), body: { files: files({ 'index.html': 'z' }) } });
  const bare = await noIps.req('POST', PLAT, '/api/apps/z/domains', { headers: auth(noIps.token('z@x.com')), body: { host: 'z-site.com' } });
  assert.equal(bare.status, 400);
  assert.match(bare.json().error, /www\.z-site\.com/);
  assert.equal((await noIps.req('POST', PLAT, '/api/apps/z/domains', { headers: auth(noIps.token('z@x.com')), body: { host: 'www.z-site.com' } })).status, 200);
});

test('HSTS on a custom host leaves out includeSubDomains, and other unknown hosts stay unknown', async () => {
  const secure = await start({ baseUrl: 'https://plat.test' });
  const r = await secure.req('GET', 'nobody.example.org', '/');
  assert.equal(r.status, 404);
  assert.doesNotMatch(r.headers['strict-transport-security'] || '', /includeSubDomains/);
  assert.match((await secure.req('GET', 'plat.test', '/healthz')).headers['strict-transport-security'], /includeSubDomains/);
});
