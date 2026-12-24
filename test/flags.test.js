import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createShed } from '../src/server.js';
import { allowList } from '../src/cli.js';
import { parseFreePlan, parseTeamPlan } from '../src/plans.js';
import { inAudience, cleanAudience, emptyAudience, FLAGS } from '../src/flags.js';

// Feature flags: who a flag is on for (emails, teams, Solo, Team plan, everyone), judged by an app's owner, and admin only.
let shed, port, base, dataDir;
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
before(async () => {
  port = await freePort(); base = `localhost:${port}`;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-flags-'));
  shed = createShed({ port, dataDir, baseUrl: `http://${base}`, sendEmail: () => {}, log: () => {}, requestLog: false,
    adminEmails: allowList('ops@shed.test'), freePlan: parseFreePlan('apps=5'), teamPlan: parseTeamPlan('on') });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, p, { headers = {}, body } = {}) {
  const data = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: base, ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = ''; res.on('data', (c) => (text += c));
      res.on('end', () => { let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, headers: res.headers, text, json: j }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const web = (email) => ({ cookie: `shed_session=${shed.store.createSession(shed.store.ensureUser(email).id, 'web')}`, 'x-shed-csrf': '1' });
const user = (email) => shed.store.ensureUser(email);
const aud = (o) => ({ ...emptyAudience(), ...o });
const reset = () => { for (const [n] of FLAGS) shed.flags.set(n, emptyAudience(), 'test'); };

test('the two seeded flags start off for everyone', () => {
  assert.deepEqual(FLAGS.map(([n]) => n), ['gtm', 'custom_domains']);
  for (const f of shed.flags.list()) { assert.deepEqual({ emails: f.emails, teams: f.teams, solo: f.solo, team: f.team, everyone: f.everyone }, emptyAudience()); assert.ok(f.description); }
  assert.equal(shed.flags.on('gtm', user('anyone@x.test')), false);
});

test('an audience is any mix: an email, a team, Solo, Team plan or everyone', () => {
  const who = (o) => ({ email: 'a@x.test', teams: [], plan: 'free', ...o });
  assert.equal(inAudience(aud({}), who()), false);
  assert.equal(inAudience(aud({ emails: ['a@x.test'] }), who()), true);
  assert.equal(inAudience(aud({ emails: ['b@x.test'] }), who()), false);
  assert.equal(inAudience(aud({ teams: ['acme'] }), who({ teams: ['acme', 'other'] })), true);
  assert.equal(inAudience(aud({ teams: ['acme'] }), who({ teams: ['other'] })), false);
  assert.equal(inAudience(aud({ solo: true }), who({ plan: 'solo' })), true);
  assert.equal(inAudience(aud({ solo: true }), who({ plan: 'free' })), false);
  assert.equal(inAudience(aud({ team: true }), who({ plan: 'team' })), true);
  assert.equal(inAudience(aud({ team: true }), who({ plan: 'solo' })), false);
  assert.equal(inAudience(aud({ everyone: true }), who()), true);
  assert.equal(inAudience(aud({ everyone: true }), null), true);
  assert.equal(inAudience(aud({ solo: true, emails: ['a@x.test'] }), who({ plan: 'free' })), true);
  assert.equal(inAudience(aud({ solo: true }), null), false);
});

test('audiences are tidied, and bad ones are refused', () => {
  assert.deepEqual(cleanAudience({ emails: [' A@X.test ', 'a@x.test'], teams: ['Acme'], solo: 1 }), { emails: ['a@x.test'], teams: ['acme'], solo: true, team: false, everyone: false });
  assert.throws(() => cleanAudience({ emails: ['nope'] }), /isn't an email/);
  assert.throws(() => cleanAudience({ teams: ['bad team!'] }), /team address/);
  assert.throws(() => shed.flags.on('typo', user('a@x.test')), /Unknown flag/);
});

test('plans and teams are read from the person, and for an app from its owner and its team', () => {
  reset();
  shed.store.setPlan(user('solo@x.test').id, 'solo'); const solo = user('solo@x.test');
  const free = user('free@x.test');
  shed.flags.set('gtm', aud({ solo: true }), 'test');
  assert.equal(shed.flags.on('gtm', solo), true);
  assert.equal(shed.flags.on('gtm', free), false);
  // Team: a member of any team is on the Team plan; a team's app is on Cloud Team whoever made it.
  const lead = user('lead@x.test'), maker = user('maker@x.test');
  shed.store.createTeam('acme', 'Acme', lead, 'lead@x.test');
  shed.flags.set('gtm', aud({ team: true }), 'test');
  assert.equal(shed.flags.on('gtm', lead), true);
  assert.equal(shed.flags.on('gtm', free), false);
  const own = { slug: 'own-app', owner_id: free.id, team_slug: null }, teamApp = { slug: 'team-app', owner_id: free.id, team_slug: 'acme' };
  assert.equal(shed.flags.onForApp('gtm', own), false);
  assert.equal(shed.flags.onForApp('gtm', teamApp), true, 'an app in a team is on Cloud Team whoever made it');
  // Solo audience: a Solo person's own app, but not a team app they made (it is on Cloud Team).
  shed.flags.set('gtm', aud({ solo: true }), 'test');
  assert.equal(shed.flags.onForApp('gtm', { slug: 's', owner_id: solo.id, team_slug: null }), true);
  assert.equal(shed.flags.onForApp('gtm', { slug: 's', owner_id: solo.id, team_slug: 'acme' }), false);
  // A chosen team: its members, and its apps.
  shed.flags.set('gtm', aud({ teams: ['acme'] }), 'test');
  assert.equal(shed.flags.on('gtm', lead), true);
  assert.equal(shed.flags.on('gtm', maker), false);
  assert.equal(shed.flags.onForApp('gtm', teamApp), true);
  assert.equal(shed.flags.onForApp('gtm', own), false);
  assert.equal(shed.flags.onForApp('gtm', { slug: 'x', owner_id: lead.id, team_slug: null }), true, "a team member's own app follows its owner");
  // The person asking never matters for an app: only its owner does.
  assert.equal(shed.flags.onForApp('gtm', { slug: 'gone', owner_id: 'nobody', team_slug: null }), false);
  reset();
});

test('admins read and change flags; everyone else gets a 404, and every change is logged', async () => {
  reset();
  assert.equal((await req('GET', '/api/admin/flags', { headers: web('rando@x.test') })).status, 404);
  assert.equal((await req('POST', '/api/admin/flags/gtm', { headers: web('rando@x.test'), body: { everyone: true } })).status, 404);
  assert.equal((await req('GET', '/api/admin/find?q=a', { headers: web('rando@x.test') })).status, 404);
  assert.equal(shed.flags.on('gtm', user('rando@x.test')), false);

  const ops = web('ops@shed.test');
  const list = await req('GET', '/api/admin/flags', { headers: ops });
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.flags.map((f) => f.name), ['gtm', 'custom_domains']);

  const r = await req('POST', '/api/admin/flags/gtm', { headers: ops, body: { emails: ['New@X.test'], teams: ['acme'], solo: true } });
  assert.equal(r.status, 200, r.text);
  const gtm = r.json.flags.find((f) => f.name === 'gtm');
  assert.deepEqual([gtm.emails, gtm.teams, gtm.solo, gtm.updated_by], [['new@x.test'], ['acme'], true, 'ops@shed.test']);
  assert.equal(r.json.log[0].flag, 'gtm'); assert.equal(r.json.log[0].by, 'ops@shed.test');
  assert.equal(JSON.parse(r.json.log[0].before).emails?.length ?? 0, 0);
  assert.equal(shed.flags.on('gtm', user('new@x.test')), true);

  assert.equal((await req('POST', '/api/admin/flags/nope', { headers: ops, body: {} })).status, 404);
  assert.equal((await req('POST', '/api/admin/flags/gtm', { headers: ops, body: { emails: ['junk'] } })).status, 400);
  const ev = shed.store.db.prepare("SELECT meta FROM events WHERE kind = 'flag_set'").all();
  assert.equal(ev.length, 1);
  reset();
});

test('the admin pickers suggest people and teams as you type', async () => {
  user('pat.ng@x.test'); user('patricia@x.test'); user('zed@x.test');
  shed.store.createTeam('platform-crew', 'Platform Crew', user('zed@x.test'), 'zed@x.test');
  const ops = web('ops@shed.test');
  const people = (await req('GET', '/api/admin/find?kind=email&q=pat', { headers: ops })).json.results.map((x) => x.value);
  assert.deepEqual(people.sort(), ['pat.ng@x.test', 'patricia@x.test']);
  const teams = (await req('GET', '/api/admin/find?kind=team&q=crew', { headers: ops })).json.results;
  assert.deepEqual(teams, [{ value: 'platform-crew', label: 'Platform Crew' }]);
  assert.deepEqual((await req('GET', '/api/admin/find?kind=email&q=%25', { headers: ops })).json.results, [], '% is not a wildcard');
});

test('the admin page has a Flags tab with a card for each flag, for admins only', async () => {
  const page = await req('GET', '/admin', { headers: web('ops@shed.test') });
  assert.equal(page.status, 200);
  assert.match(page.text, /<a href="#flags">Flags<\/a>/);
  assert.match(page.text, /data-flag="gtm"/);
  assert.match(page.text, /data-flag="custom_domains"/);
  assert.match(page.text, /Everyone on Solo/);
  assert.equal((await req('GET', '/admin', { headers: web('rando@x.test') })).status, 404);
});
