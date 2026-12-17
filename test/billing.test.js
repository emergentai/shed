// Paying for a team with Stripe: checkout, the webhook that makes the team, the portal, and a
// lapsed subscription that switches nothing off. Stripe itself is stubbed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { createShed } from '../src/server.js';
import { parseFreePlan } from '../src/plans.js';
import { verifySignature, form } from '../src/billing.js';

let shed, port, base, dataDir, lead, ann;
const mails = [];
const calls = [];
const WHSEC = 'whsec_test';
const sessions = new Map();
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

async function stripeFetch(url, init) {
  const u = new URL(url);
  const body = init.body ? Object.fromEntries(new URLSearchParams(init.body)) : null;
  calls.push({ method: init.method, path: u.pathname, body, auth: init.headers.authorization });
  const ok = (j) => new Response(JSON.stringify(j), { headers: { 'content-type': 'application/json' } });
  if (u.pathname === '/v1/checkout/sessions' && init.method === 'POST') {
    const id = 'cs_' + calls.length;
    const solo = body['metadata[kind]'] === 'solo';
    sessions.set(id, { id, mode: 'subscription', status: 'complete', payment_status: 'paid', customer: solo ? 'cus_solo' : 'cus_1', subscription: solo ? 'sub_solo' : 'sub_1',
      metadata: solo ? { kind: 'solo', email: body['metadata[email]'] } : { kind: 'team', team_slug: body['metadata[team_slug]'], team_name: body['metadata[team_name]'], email: body['metadata[email]'] } });
    return ok({ id, url: 'https://checkout.stripe.com/c/pay/' + id });
  }
  if (u.pathname.startsWith('/v1/checkout/sessions/')) return ok(sessions.get(u.pathname.split('/').pop()));
  if (u.pathname === '/v1/billing_portal/sessions') return ok({ url: 'https://billing.stripe.com/p/session/x' });
  return new Response('{"error":{"message":"no"}}', { status: 404 });
}

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-billing-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), log: () => {}, site: true,
    freePlan: parseFreePlan('on'), teamName: 'Cloud Team', teamPrice: '$25 a month per team, flat',
    stripe: { secretKey: 'sk_test_x', priceId: 'price_team', soloPriceId: 'price_solo', webhookSecret: WHSEC, portalConfig: 'bpc_shed', fetch: stripeFetch }, soloPrice: '$9 a month' });
  await shed.listen(port, '127.0.0.1');
  lead = await cliToken('lead@acme.com');
  ann = await cliToken('ann@acme.com');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: base, ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
async function cliToken(email) {
  const { device_code } = (await req('POST', '/api/cli/login', { body: { email } })).json();
  const link = new URL([...mails].reverse().find((m) => m.to === email).link);
  await req('POST', '/login/verify', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: link.searchParams.get('token') }).toString() });
  return (await req('POST', '/api/cli/poll', { body: { device_code } })).json().token;
}
const auth = (t) => ({ authorization: `Bearer ${t}` });
function webhook(event, { secret = WHSEC, t = Math.floor(Date.now() / 1000) } = {}) {
  const raw = JSON.stringify(event);
  const sig = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return req('POST', '/api/billing/webhook', { headers: { 'stripe-signature': `t=${t},v1=${sig}`, 'content-type': 'application/json' }, body: raw });
}

test('Stripe signatures: right secret and fresh, or refused', () => {
  const raw = '{"a":1}', t = 1_700_000_000;
  const sig = createHmac('sha256', 's').update(`${t}.${raw}`).digest('hex');
  assert.ok(verifySignature(raw, `t=${t},v1=${sig}`, 's', { now: t * 1000 }));
  assert.ok(!verifySignature(raw, `t=${t},v1=${sig}`, 'other', { now: t * 1000 }));
  assert.ok(!verifySignature(raw + ' ', `t=${t},v1=${sig}`, 's', { now: t * 1000 }));
  assert.ok(!verifySignature(raw, `t=${t},v1=${sig}`, 's', { now: (t + 3600) * 1000 }), 'an old signature is a replay');
  assert.ok(!verifySignature(raw, '', 's'));
  assert.equal(form({ a: { 0: { b: 1 } }, c: 'x', d: undefined }).toString(), 'a%5B0%5D%5Bb%5D=1&c=x');
});

test('pricing sends people to /upgrade, which needs a sign-in', async () => {
  const pricing = await req('GET', '/pricing');
  assert.match(pricing.text, /href="\/upgrade"[^>]*>Start a team/);
  assert.match(pricing.text, /href="\/upgrade\?plan=solo"[^>]*>Go Solo/);
  const up = await req('GET', '/upgrade');
  assert.equal(up.status, 302);
  assert.match(up.headers.location, /\/login\?next=(\/|%2F)upgrade/);
});

test('checkout: a Stripe page for the price, with the team in its metadata; a taken address is refused first', async () => {
  const r = await req('POST', '/api/billing/checkout', { headers: auth(lead), body: { name: 'Acme Studio', slug: 'acme' } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json().url, /^https:\/\/checkout\.stripe\.com\//);
  const c = calls.find((x) => x.path === '/v1/checkout/sessions');
  assert.equal(c.auth, 'Bearer sk_test_x');
  assert.equal(c.body['line_items[0][price]'], 'price_team');
  assert.equal(c.body.mode, 'subscription');
  assert.equal(c.body['metadata[team_slug]'], 'acme');
  assert.equal(c.body['subscription_data[metadata][email]'], 'lead@acme.com');
  assert.match(c.body.success_url, /\/upgrade\/done\?session_id=\{CHECKOUT_SESSION_ID\}$/);
  const bad = await req('POST', '/api/billing/checkout', { headers: auth(lead), body: { name: 'x', slug: 'admin' } });
  assert.equal(bad.status, 400);
});

test('the webhook makes the team once, with the payer as admin; a forged one does nothing', async () => {
  const session = [...sessions.values()][0];
  const forged = await webhook({ type: 'checkout.session.completed', data: { object: session } }, { secret: 'wrong' });
  assert.equal(forged.status, 400);
  assert.ok(!shed.store.team('acme'));
  assert.equal((await webhook({ type: 'checkout.session.completed', data: { object: session } })).status, 200);
  assert.equal((await webhook({ type: 'checkout.session.completed', data: { object: session } })).status, 200, 'Stripe retries; nothing doubles');
  assert.equal(shed.store.team('acme').name, 'Acme Studio');
  assert.equal(shed.store.teamRole('acme', 'lead@acme.com'), 'admin');
  assert.equal(shed.store.billing('acme').status, 'active');
  assert.equal(shed.store.allTeams().length, 1);
  const t = (await req('GET', '/api/teams/acme', { headers: auth(lead) })).json();
  assert.equal(t.billing, 'active');
});

test('a second checkout for a taken address after paying still gets a team, at a nearby address', async () => {
  sessions.set('cs_late', { id: 'cs_late', mode: 'subscription', status: 'complete', payment_status: 'paid', customer: 'cus_2', subscription: 'sub_2', metadata: { team_slug: 'acme', team_name: 'Acme Two', email: 'ann@acme.com' } });
  await webhook({ type: 'checkout.session.completed', data: { object: sessions.get('cs_late') } });
  const mine = shed.store.teamsFor('ann@acme.com');
  assert.equal(mine.length, 1);
  assert.match(mine[0].slug, /^acme-[0-9a-f]{4}$/);
});

test('billing portal for team admins only; a cancelled plan switches nothing off', async () => {
  const p = await req('POST', '/api/teams/acme/billing', { headers: auth(lead), body: {} });
  assert.equal(p.status, 200, p.text);
  assert.match(p.json().url, /billing\.stripe\.com/);
  assert.equal(calls.at(-1).body.customer, 'cus_1');
  assert.equal(calls.at(-1).body.configuration, 'bpc_shed', 'Shed\'s own portal settings, not the account default');
  assert.equal((await req('POST', '/api/teams/acme/billing', { headers: auth(ann), body: {} })).status, 404, 'not on the team: no such team');
  shed.store.setTeamMember('acme', 'ann@acme.com', 'member');
  assert.equal((await req('POST', '/api/teams/acme/billing', { headers: auth(ann), body: {} })).status, 403, 'members can\'t manage billing');
  await webhook({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', status: 'canceled' } } });
  assert.equal(shed.store.billing('acme').status, 'canceled');
  assert.ok(shed.store.team('acme'), 'the team and its apps stay');
  assert.equal((await req('GET', '/api/teams/acme', { headers: auth(lead) })).json().billing, 'canceled');
});

test('Solo: checkout at the Solo price, the webhook lifts the person\'s limits, the portal manages it, and cancelling goes back to Free', async () => {
  const r = await req('POST', '/api/billing/checkout', { headers: auth(ann), body: { plan: 'solo' } });
  assert.equal(r.status, 200, r.text);
  const c = calls.filter((x) => x.path === '/v1/checkout/sessions').at(-1);
  assert.equal(c.body['line_items[0][price]'], 'price_solo');
  assert.equal(c.body['metadata[kind]'], 'solo');
  const before = (await req('GET', '/api/me', { headers: auth(ann) })).json().plan;
  assert.equal(before.name, 'free');
  const session = [...sessions.values()].find((x) => x.metadata.kind === 'solo');
  await webhook({ type: 'checkout.session.completed', data: { object: session } });
  const after = (await req('GET', '/api/me', { headers: auth(ann) })).json().plan;
  assert.equal(after.name, 'solo');
  assert.equal(after.limits.apps, 20);
  assert.equal((await req('POST', '/api/billing/checkout', { headers: auth(ann), body: { plan: 'solo' } })).status, 409, 'already Solo');
  const portal = await req('POST', '/api/billing/portal', { headers: auth(ann), body: {} });
  assert.equal(portal.status, 200, portal.text);
  assert.equal(calls.at(-1).body.customer, 'cus_solo');
  assert.equal((await req('POST', '/api/billing/portal', { headers: auth(lead), body: {} })).status, 404, 'no plan of their own');
  await webhook({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_solo', status: 'canceled' } } });
  assert.equal((await req('GET', '/api/me', { headers: auth(ann) })).json().plan.name, 'free');
  assert.ok(shed.store.team('acme'), 'teams are untouched');
});
