// Cloud Team: teams switched on by a Shed admin, with their own address, members and
// app allowance; and "Continue with Google" through Better Auth (Google itself is stubbed).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { parseFreePlan, parseTeamPlan, TEAM_DEFAULTS, plans } from '../src/plans.js';
import { allowList } from '../src/cli.js';

let shed, port, base, dataDir;
let boss, lead, ann, bob, outsider;
const mails = [];
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

// Google, as far as Better Auth can tell: the token endpoint answers, and the profile is whoever we say.
let googleUser = null;
const realFetch = globalThis.fetch;

before(async () => {
  port = await freePort();
  base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-teams-'));
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'at', id_token: 'idt', token_type: 'Bearer', expires_in: 3600, scope: 'openid email profile' }), { headers: { 'content-type': 'application/json' } });
    }
    return realFetch(url, init);
  };
  shed = createShed({ freeName: 'Cloud Free', teamName: 'Cloud Team', teamPrice: '$25 per team / month, flat',
    port, dataDir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), log: () => {},
    adminEmails: allowList('boss@shed.dev'),
    freePlan: parseFreePlan('apps=1'),
    teamPlan: parseTeamPlan('apps=2,members=3,versions=2,records=5'),
    google: { clientId: 'test-client', clientSecret: 'test-secret', provider: {
      getUserInfo: async () => googleUser && { user: { id: googleUser.sub, email: googleUser.email, name: 'G', emailVerified: googleUser.verified, image: null }, data: googleUser },
    } },
  });
  await shed.listen(port, '127.0.0.1');
  boss = await cliToken('boss@shed.dev');
  lead = await cliToken('lead@acme.com');
  ann = await cliToken('ann@acme.com');
  bob = await cliToken('bob@gmail.com');
  outsider = await cliToken('eve@evil.com');
});
after(async () => { globalThis.fetch = realFetch; await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, host, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const lastLink = (email) => new URL([...mails].reverse().find((m) => m.to === email).link);
async function cliToken(email) {
  const { device_code } = (await req('POST', base, '/api/cli/login', { body: { email } })).json();
  await req('POST', base, '/login/verify', { headers: FORM, body: new URLSearchParams({ token: lastLink(email).searchParams.get('token') }).toString() });
  return (await req('POST', base, '/api/cli/poll', { body: { device_code } })).json().token;
}
const files = (o) => Object.entries(o).map(([p, s]) => ({ path: p, data: Buffer.from(s).toString('base64') }));
const auth = (t) => ({ authorization: `Bearer ${t}` });
const deploy = (t, slug, extra = {}) => req('POST', base, `/api/apps/${slug}/deploy`, { headers: auth(t), body: { files: files({ 'index.html': 'hi ' + slug }), ...extra } });
const setCookies = (r) => [].concat(r.headers['set-cookie'] || []);
const jar = (...rs) => rs.flatMap(setCookies).map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');


test('team plan spec: defaults are 20 apps, and typos are refused', () => {
  assert.equal(TEAM_DEFAULTS.apps, 20);
  assert.equal(parseTeamPlan('on').apps, 20);
  assert.equal(parseTeamPlan('apps=7').apps, 7);
  assert.throws(() => parseTeamPlan('aps=7'), /SHED_TEAM_PLAN/);
  const team = plans({ planNames: { free: 'Cloud Free', team: 'Cloud Team' }, teamPrice: '$25 per team / month, flat' }).find((p) => p.id === 'team');
  assert.equal(team.price, '$25');
  assert.equal(team.per, 'per team / month, flat');
  assert.equal(plans({}).find((p) => p.id === 'team').name, 'Team plan', 'no Shed Cloud names by default');
  assert.equal(team.cta, 'Reach out');
  assert.equal(team.was, undefined);
  assert.equal(team.bigger, null, 'no "talk to us" line without billing: the button already goes there');
});

test('team plan: an introductory price shows with the usual one struck out, and a bigger team is pointed at the contact', () => {
  const cfg = { planNames: { free: 'Cloud Free', team: 'Cloud Team' }, billing: true, contact: 'https://example.com/talk',
    teamPrice: '$49 per team / month, flat', teamIntroPrice: '$25 per team / month, flat', teamIntroNote: 'Founding price.' };
  const team = plans(cfg).find((p) => p.id === 'team');
  assert.deepEqual([team.price, team.was, team.per, team.note], ['$25', '$49', 'per team / month, flat', 'Founding price.']);
  assert.equal(team.bigger.href, 'https://emergentai.ca/schedule');
  assert.equal(team.bigger.text({ members: 10 }), 'More than 10 people? Talk to us.');
  assert.match(team.lines({}, { ...TEAM_DEFAULTS, files_mb: 5120, versions: 30 }, 'x.dev').join('|'), /share one set of records.*5 GB files per app, last 30 versions/);
});

test('only a Shed admin can switch a team on; everyone else is pointed at the server\'s contact', async () => {
  const r = await req('POST', base, '/api/teams', { headers: auth(lead), body: { slug: 'acme', name: 'Acme' } });
  assert.equal(r.status, 403);
  assert.match(r.json().error, /this server's admins/);
  assert.doesNotMatch(r.json().error, /emergentai/i);
  assert.equal(shed.store.team('acme'), undefined);
});

test('an admin creates a team for an organization and names its admin', async () => {
  const bad = await req('POST', base, '/api/teams', { headers: auth(boss), body: { slug: 'Not OK!', name: 'x', admin: 'lead@acme.com' } });
  assert.equal(bad.status, 400);
  const reserved = await req('POST', base, '/api/teams', { headers: auth(boss), body: { slug: 'admin', admin: 'lead@acme.com' } });
  assert.equal(reserved.status, 400);
  const r = await req('POST', base, '/api/teams', { headers: auth(boss), body: { slug: 'acme', name: 'Acme Inc', admin: 'lead@acme.com' } });
  assert.equal(r.status, 201, r.text);
  const t = r.json();
  assert.equal(t.url, `http://acme.${base}/`);
  assert.equal(t.plan, 'Cloud Team');
  assert.deepEqual(t.members.map((m) => [m.email, m.role]), [['lead@acme.com', 'admin']]);
  assert.equal(t.limits.apps, 2);
  const again = await req('POST', base, '/api/teams', { headers: auth(boss), body: { slug: 'acme', admin: 'x@y.com' } });
  assert.equal(again.status, 409);
  // The team's admin sees it in /api/me; the Shed admin who made it isn't a member.
  const me = (await req('GET', base, '/api/me', { headers: auth(lead) })).json();
  assert.deepEqual(me.plan.teams.map((x) => [x.slug, x.role]), [['acme', 'admin']]);
  assert.equal((await req('GET', base, '/api/me', { headers: auth(boss) })).json().plan.teams.length, 0);
});

test('an app name and a team address can never collide', async () => {
  assert.equal((await deploy(bob, 'bobs-app')).status, 200);
  const r = await req('POST', base, '/api/teams', { headers: auth(boss), body: { slug: 'bobs-app', admin: 'x@y.com' } });
  assert.equal(r.status, 409);
  const d = await deploy(ann, 'acme');
  assert.equal(d.status, 403);
  assert.match(d.json().error, /team's address/);
});

test('team admins add members, up to the member limit, and keep at least one admin', async () => {
  const notAdmin = await req('POST', base, '/api/teams/acme/members', { headers: auth(ann), body: { members: [{ email: 'ann@acme.com' }] } });
  assert.equal(notAdmin.status, 404, 'not a member yet: the team is invisible');
  const r = await req('POST', base, '/api/teams/acme/members', { headers: auth(lead), body: { members: [{ email: 'Ann@Acme.com' }], invite: true } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json().invited, ['ann@acme.com']);
  assert.match(mails.at(-1).subject, /added you to Acme Inc/);
  assert.match(decodeURIComponent(mails.at(-1).link), /\/auth\/app\?app=acme/);
  const asMember = await req('POST', base, '/api/teams/acme/members', { headers: auth(ann), body: { members: [{ email: 'bob@gmail.com' }] } });
  assert.equal(asMember.status, 403, 'members can\'t change the team');
  assert.equal((await req('POST', base, '/api/teams/acme/members', { headers: auth(lead), body: { members: [{ email: 'x1@acme.com' }] } })).status, 200);
  const over = await req('POST', base, '/api/teams/acme/members', { headers: auth(lead), body: { members: [{ email: 'x2@acme.com' }] } });
  assert.equal(over.status, 402);
  assert.match(over.json().error, /3 members/);
  assert.equal(shed.store.teamRole('acme', 'x2@acme.com'), null, 'nothing was saved');
  await req('POST', base, '/api/teams/acme/members', { headers: auth(lead), body: { members: [{ email: 'x1@acme.com', role: 'none' }] } });
  const lastAdmin = await req('POST', base, '/api/teams/acme/members', { headers: auth(lead), body: { members: [{ email: 'lead@acme.com', role: 'member' }] } });
  assert.equal(lastAdmin.status, 400);
  assert.equal(shed.store.teamRole('acme', 'lead@acme.com'), 'admin');
});

test('team apps count against the team, not the person, up to 20 (here 2)', async () => {
  assert.equal((await deploy(ann, 'ann-own')).status, 200, 'her one Cloud Free app');
  assert.equal((await deploy(ann, 'ann-two')).status, 402, 'Cloud Free is full');
  const a = await deploy(ann, 'standup', { team: 'acme' });
  assert.equal(a.status, 200, a.text);
  assert.equal(a.json().team, 'acme');
  assert.equal(a.json().team_role, 'editor');
  assert.equal((await deploy(lead, 'roadmap', { team: 'acme' })).status, 200);
  const full = await deploy(ann, 'third', { team: 'acme' });
  assert.equal(full.status, 402);
  assert.match(full.json().error, /Acme Inc has 2 of 2 apps on Cloud Team/);
  const me = (await req('GET', base, '/api/me', { headers: auth(ann) })).json();
  assert.equal(me.plan.usage.apps, 1, 'team apps are not hers');
  assert.equal(me.plan.teams[0].usage.apps, 2);
  // Not on the team: can't deploy into it, and can't see it.
  assert.equal((await deploy(bob, 'sneaky', { team: 'acme' })).status, 404);
  assert.equal((await req('GET', base, '/api/teams/acme', { headers: auth(bob) })).status, 404);
});

test('everyone on the team gets the app\'s team role; team admins run every team app', async () => {
  const list = (await req('GET', base, '/api/apps', { headers: auth(lead) })).json().apps;
  assert.equal(list.find((a) => a.slug === 'standup').role, 'owner', 'a team admin owns team apps');
  const annRoadmap = (await req('GET', base, '/api/apps/roadmap', { headers: auth(ann) })).json();
  assert.equal(annRoadmap.role, 'editor');
  // The app's owner turns the team down to viewers.
  const s = await req('POST', base, '/api/apps/roadmap/share', { headers: auth(lead), body: { team_role: 'viewer' } });
  assert.equal(s.json().team_role, 'viewer');
  assert.equal((await req('GET', base, '/api/apps/roadmap', { headers: auth(ann) })).json().role, 'viewer');
  assert.equal((await req('POST', base, '/api/apps/bobs-app/share', { headers: auth(bob), body: { team_role: 'viewer' } })).status, 400, 'not a team app');
  // Editors on the team write data; outsiders can't open the app at all.
  assert.equal((await req('GET', base, '/api/apps/standup', { headers: auth(outsider) })).status, 404);
});

test('team apps get Cloud Team limits: records, kept versions', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await deploy(ann, 'standup', { team: 'acme' })).status, 200);
  assert.equal(shed.store.versions('standup').length, 2, 'the team keeps its last 2 versions here');
  const sess = shed.store.createSession(shed.store.userByEmail('ann@acme.com').id, 'app', 'standup');
  const add = (n) => req('POST', `standup.${base}`, '/_shed/db/notes', { headers: { cookie: `shed_app=${sess}`, 'x-shed': '1', 'content-type': 'application/json' }, body: { n } });
  for (let i = 0; i < 5; i++) assert.equal((await add(i)).status, 201);
  assert.equal((await add(6)).status, 413);
});

test('moving apps in and out of a team respects both allowances', async () => {
  // The team is full, so Ann's own app can't move in.
  const full = await req('POST', base, '/api/apps/ann-own/team', { headers: auth(ann), body: { team: 'acme' } });
  assert.equal(full.status, 402);
  // Lead moves the roadmap out to their own apps (lead has none, Cloud Free allows 1).
  const out = await req('POST', base, '/api/apps/roadmap/team', { headers: auth(lead), body: { team: null } });
  assert.equal(out.status, 200, out.text);
  assert.equal(out.json().team, null);
  // Now there is room: Ann moves hers in, and her Cloud Free slot frees up.
  const inn = await req('POST', base, '/api/apps/ann-own/team', { headers: auth(ann), body: { team: 'acme' } });
  assert.equal(inn.json().team, 'acme');
  assert.equal((await deploy(ann, 'ann-two')).status, 200);
  // Moving it back out would put her over Cloud Free: refused.
  const back = await req('POST', base, '/api/apps/ann-own/team', { headers: auth(ann), body: { team: null } });
  assert.equal(back.status, 402);
  // Only the creator (or a team admin) moves an app; members can't take others' apps out.
  assert.equal((await req('POST', base, '/api/apps/ann-own/team', { headers: auth(outsider), body: { team: null } })).status, 404);
});

test('a team admin can delete any team app', async () => {
  assert.equal((await deploy(ann, 'scratch')).status, 402, 'ann is at her own limit');
  const r = await req('DELETE', base, '/api/apps/ann-own', { headers: auth(lead) });
  assert.equal(r.status, 200, r.text);
});

test('the team address lists the team\'s apps for members only', async () => {
  const anon = await req('GET', `acme.${base}`, '/');
  assert.equal(anon.status, 302);
  assert.equal(anon.headers.location, '/_shed/login');
  const hop = await req('GET', `acme.${base}`, '/_shed/login');
  assert.equal(hop.headers.location, `http://${base}/auth/app?app=acme&next=/`);
  // Signed in to Shed: the platform hands the team host a one-time code.
  const web = shed.store.createSession(shed.store.userByEmail('ann@acme.com').id, 'web');
  const code = await req('GET', base, '/auth/app?app=acme&next=/', { headers: { cookie: `shed_session=${web}` } });
  assert.equal(code.status, 302);
  const cb = new URL(code.headers.location);
  assert.equal(cb.host, `acme.${base}`);
  const back = await req('GET', `acme.${base}`, cb.pathname + cb.search);
  const page = await req('GET', `acme.${base}`, '/', { headers: { cookie: jar(back) } });
  assert.equal(page.status, 200);
  assert.match(page.text, /Acme Inc/);
  assert.match(page.text, /standup/);
  // Someone signed in but not on the team.
  const ev = shed.store.createSession(shed.store.userByEmail('eve@evil.com').id, 'app', 'acme');
  const no = await req('GET', `acme.${base}`, '/', { headers: { cookie: `shed_app=${ev}` } });
  assert.equal(no.status, 403);
  assert.doesNotMatch(no.text, /standup/);
  // Taken off the team: the session on the team address ends at once.
  await req('POST', base, '/api/teams/acme/members', { headers: auth(lead), body: { members: [{ email: 'ann@acme.com', role: 'none' }] } });
  assert.equal((await req('GET', `acme.${base}`, '/', { headers: { cookie: jar(back) } })).status, 302);
  assert.equal((await req('GET', base, '/api/apps/standup', { headers: auth(ann) })).status, 404, 'and she loses the team app, even the one she made');
  assert.ok(!(await req('GET', base, '/api/apps', { headers: auth(ann) })).json().apps.some((a) => a.slug === 'standup'));
});

test('the team settings page and the admin page', async () => {
  const web = shed.store.createSession(shed.store.userByEmail('lead@acme.com').id, 'web');
  const page = await req('GET', base, '/teams/acme', { headers: { cookie: `shed_session=${web}` } });
  assert.equal(page.status, 200);
  assert.match(page.text, /api\('\/api\/teams\/' \+ SLUG/);
  const dash = await req('GET', base, '/', { headers: { cookie: `shed_session=${web}` } });
  assert.match(dash.text, /"teams":\[\{"slug":"acme"/);
  const bw = shed.store.createSession(shed.store.userByEmail('boss@shed.dev').id, 'web');
  const adm = await req('GET', base, '/admin', { headers: { cookie: `shed_session=${bw}` } });
  assert.match(adm.text, /Switch on the team/);
  assert.match(adm.text, /Acme Inc/);
});

test('only a Shed admin can switch a team off, and only once it has no apps', async () => {
  assert.equal((await req('DELETE', base, '/api/teams/acme', { headers: auth(lead) })).status, 403);
  const busy = await req('DELETE', base, '/api/teams/acme', { headers: auth(boss) });
  assert.equal(busy.status, 409);
  await req('DELETE', base, '/api/apps/standup', { headers: auth(lead) });
  assert.equal((await req('DELETE', base, '/api/teams/acme', { headers: auth(boss) })).status, 200);
  assert.equal(shed.store.team('acme'), undefined);
});

// ---------------------------------------------------------------- Google
async function googleSignIn(profile, next = '/') {
  googleUser = profile;
  const page = await req('GET', base, '/login');
  assert.match(page.text, /Continue with Google/);
  const start = await req('POST', base, '/login/google', { headers: FORM, body: new URLSearchParams({ next }).toString() });
  assert.equal(start.status, 302, start.text);
  const to = new URL(start.headers.location);
  assert.equal(to.host, 'accounts.google.com');
  assert.equal(to.searchParams.get('client_id'), 'test-client');
  assert.equal(to.searchParams.get('redirect_uri'), `http://${base}/api/auth/callback/google`);
  // Google sends the browser back with a code and the state.
  const cb = await req('GET', base, `/api/auth/callback/google?code=abc&state=${to.searchParams.get('state')}`, { headers: { cookie: jar(start) } });
  assert.equal(cb.status, 302, cb.text);
  const done = new URL(cb.headers.location, `http://${base}`);
  return { cb, done, finish: await req('GET', base, done.pathname + done.search, { headers: { cookie: jar(start, cb) } }) };
}

test('Continue with Google signs in with the verified Google address, as a Shed session', async () => {
  const { done, finish } = await googleSignIn({ sub: 'g-1', email: 'Grace@Acme.com', verified: true }, '/pricing');
  assert.equal(done.pathname, '/login/google/done');
  assert.equal(finish.status, 302, finish.text);
  assert.equal(finish.headers.location, '/pricing');
  const shedCookie = setCookies(finish).find((c) => c.startsWith('shed_session=') && !c.startsWith('shed_session=;'));
  assert.ok(shedCookie, 'a Shed session was set');
  const user = shed.store.userByEmail('grace@acme.com');
  assert.ok(user, 'same users table as email sign-in');
  const dash = await req('GET', base, '/', { headers: { cookie: shedCookie.split(';')[0] } });
  assert.match(dash.text, /grace@acme\.com/);
  // The Better Auth session is ended: Shed's own session is the only one.
  assert.ok(setCookies(finish).some((c) => /shed-ba\.session_token=;|shed-ba\.session_token=.*Max-Age=0/.test(c)));
});

test('Google without a verified email is refused, and a forged return is refused', async () => {
  const { finish } = await googleSignIn({ sub: 'g-2', email: 'unverified@acme.com', verified: false });
  assert.equal(finish.status, 400);
  assert.match(finish.text, /verified email/);
  assert.equal(shed.store.userByEmail('unverified@acme.com'), undefined);
  const forged = await req('GET', base, '/login/google/done?next=/');
  assert.equal(forged.status, 400);
  const badState = await req('GET', base, '/api/auth/callback/google?code=abc&state=nope');
  assert.equal(badState.status, 302);
  assert.doesNotMatch(String(badState.headers.location), /\/login\/google\/done/);
});

test('Google sign-in starts only from a POST, and is absent when not configured', async () => {
  assert.equal((await req('GET', base, '/login/google')).status, 404);
  const off = await freePort();
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-noggl-'));
  const s2 = createShed({ port: off, dataDir: d2, baseUrl: `http://localhost:${off}`, sendEmail: () => {}, log: () => {} });
  await s2.listen(off, '127.0.0.1');
  try {
    const page = await new Promise((r) => http.get({ host: '127.0.0.1', port: off, path: '/login', headers: { host: `localhost:${off}` } }, (res) => { let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => r(t)); }));
    assert.doesNotMatch(page, /Continue with Google/);
  } finally { await s2.close(); fs.rmSync(d2, { recursive: true, force: true }); }
});

test('only Google\'s return trip reaches Better Auth; its other endpoints are closed', async () => {
  for (const [m, p] of [['GET', '/api/auth/get-session'], ['POST', '/api/auth/sign-in/social'], ['POST', '/api/auth/sign-up/email'], ['GET', '/api/auth/list-sessions'], ['POST', '/api/auth/delete-user']]) {
    assert.equal((await req(m, base, p, { body: m === 'POST' ? { provider: 'google' } : undefined })).status, 404, `${m} ${p}`);
  }
});
