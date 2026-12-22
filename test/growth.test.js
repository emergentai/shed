// Growth: who counts as a real user, where people came from, and the numbers on the admin page's Growth tab.
// All fake people and fake data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../src/store.js';
import { createTelemetry } from '../src/telemetry.js';
import { createInsights } from '../src/insights.js';
import { oursMatcher, sourceLabel, kindOf, stageOf, rate, T } from '../src/growth.js';
import { adminPage } from '../src/admin.js';

const DAY = 864e5, NOW = Date.UTC(2026, 11, 22, 12), TODAY = Math.floor(NOW / DAY);
const ADMINS = new Set(['boss@shed.test']);

function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-growth-'));
  const store = openStore(path.join(dir, 'shed.db'));
  const db = store.db;
  createTelemetry({ db, cfg: { logLine() {}, dataDir: dir, now: () => NOW } });
  const isAdmin = (e) => ADMINS.has(e);
  const ours = oursMatcher({ isAdmin, reviewEmail: 'review@shed.test', patterns: ['qa*@mail.test'] });
  const ins = createInsights({ db, now: () => NOW, isAdmin, ours });
  let n = 0;
  const w = {
    dir, store, db, ins,
    user(email, { daysAgo = 20, via = 'code', src } = {}) {
      const id = 'u' + ++n, at = NOW - daysAgo * DAY;
      db.prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)').run(id, email, at);
      db.prepare("INSERT INTO events (at, kind, user_id, meta) VALUES (?, 'signup', ?, ?)").run(at, id, JSON.stringify({ via, ...(src ? { src } : {}) }));
      return id;
    },
    app(slug, ownerId, { pub = 'none', signin = 'none', team = null, domain = null } = {}) {
      db.prepare('INSERT INTO apps (slug, name, owner_id, public_role, signin_role, team_slug, signin_domain, current_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)')
        .run(slug, slug, ownerId, pub, signin, team, domain, NOW - 10 * DAY, NOW - DAY);
    },
    event(uid, kind, { daysAgo = 0, app = null, meta = null } = {}) {
      db.prepare('INSERT INTO events (at, kind, user_id, app_slug, meta) VALUES (?, ?, ?, ?, ?)').run(NOW - daysAgo * DAY, kind, uid, app, meta && JSON.stringify(meta));
    },
    // A signed-in person opening an app on a day.
    open(email, slug, daysAgo) { db.prepare('INSERT OR IGNORE INTO visits (app_slug, day, visitor, email, views, last_at) VALUES (?, ?, ?, ?, 1, ?)').run(slug, TODAY - daysAgo, 'u:' + email, email, NOW); },
    anon(slug, daysAgo, visitors) { for (let i = 0; i < visitors; i++) db.prepare('INSERT INTO visits (app_slug, day, visitor, email, views, last_at) VALUES (?, ?, ?, NULL, 1, ?)').run(slug, TODAY - daysAgo, `a:${slug}${daysAgo}${i}`, NOW); },
    person: (email) => ins.people().people.find((p) => p.email === email),
  };
  return w;
}

test('who is ours: admins, their +aliases, the review login and test patterns, nobody else', () => {
  const ours = oursMatcher({ isAdmin: (e) => e === 'boss@shed.test', reviewEmail: 'review@shed.test', patterns: ['qa*@mail.test'] });
  assert.ok(ours('boss@shed.test'));
  assert.ok(ours('boss+test7@shed.test'), 'an alias of an admin');
  assert.ok(ours('review@shed.test'));
  assert.ok(ours('QA12@mail.test'), 'a pattern, any case');
  assert.ok(ours('anyone@x.test', { via: 'review' }));
  assert.ok(!ours('stranger@mail.test'));
  assert.ok(!ours('bossy@shed.test'), 'not a prefix match');
});

test('a source is a coarse label: never the referrer or the query', () => {
  const base = { baseHost: 'shed.test', appsHost: 'shed.app' };
  const l = (query, referer) => sourceLabel({ ...base, query, referer });
  assert.equal(l('utm_medium=cpc&utm_source=google', ''), 'ad');
  assert.equal(l('gclid=abc', ''), 'ad');
  assert.equal(l('ref=app', ''), 'shared-app');
  assert.equal(l('ref=friend', ''), 'referral');
  assert.equal(l('', 'https://chatgpt.com/g/abc?secret=1'), 'chatgpt');
  assert.equal(l('', 'https://claude.ai/chat/xyz'), 'claude');
  assert.equal(l('', 'https://board.shed.app/'), 'shared-app');
  assert.equal(l('', 'https://news.example.com/post/1'), 'other');
  assert.equal(l('', ''), null, 'direct sets nothing');
  assert.equal(l('', 'https://shed.test/pricing'), null, 'our own pages are not a source');
  for (const v of [l('utm_medium=cpc&email=a@b.test', ''), l('', 'https://news.example.com/post/1?token=zzz')]) assert.match(v, /^[a-z-]+$/);
});

test('app kinds come from sharing and who adds entries', () => {
  const a = { public_role: 'none', signin_role: 'none', org_role: 'none', team_slug: null, signin_domain: null, members: 0, entries: 0, outsider_entries: 0, outside_people: 0 };
  assert.equal(kindOf({ ...a, public_role: 'viewer' }), 'public_site');
  assert.equal(kindOf({ ...a, public_role: 'editor', entries: 5, outsider_entries: 5 }), 'form');
  assert.equal(kindOf({ ...a, team_slug: 'acme', entries: 9 }), 'internal_tool');
  assert.equal(kindOf({ ...a, members: 2, entries: 3 }), 'portal');
  assert.equal(kindOf(a), 'unclear');
});

test('small numbers stay counts: a rate shows from ten people', () => {
  assert.deepEqual(rate(3, 9), { a: 3, b: 9, pct: null, small: true });
  assert.deepEqual(rate(5, 20), { a: 5, b: 20, pct: 25, small: false });
  assert.equal(rate(0, 0).small, true);
});

test('stages: one rule, highest wins', () => {
  const p = { outside_people: 0, anon_visitor_days: 0, anon_days: 0, regular_days: 0, shares: 0, shared_apps: 0, apps: 0, publishes: 0, opened: 0 };
  assert.equal(stageOf(p), 'signed_up');
  assert.equal(stageOf({ ...p, opened: 1 }), 'visitor');
  assert.equal(stageOf({ ...p, apps: 1 }), 'published');
  assert.equal(stageOf({ ...p, apps: 1, shared_apps: 1 }), 'shared');
  assert.equal(stageOf({ ...p, apps: 1, shared_apps: 1, anon_visitor_days: T.anonVisitorDays - 1, anon_days: 3 }), 'shared', 'not enough anonymous traffic');
  assert.equal(stageOf({ ...p, apps: 1, shared_apps: 1, anon_visitor_days: 500, anon_days: 1 }), 'shared', 'one busy day is a spike, not use');
  assert.equal(stageOf({ ...p, apps: 1, shared_apps: 1, anon_visitor_days: T.anonVisitorDays, anon_days: T.anonDays }), 'reached');
  assert.equal(stageOf({ ...p, opened: 2, regular_days: T.regularDays }), 'regular');
  assert.equal(stageOf({ ...p, outside_people: 1 }), 'reached');
});

test('case 1: someone who only uses a shared app, on several days, is a real user', () => {
  const w = world();
  const dash = w.user('boss@shed.test'), fan = w.user('fan@mail.test', { daysAgo: 6 });
  w.app('hub', dash); w.db.prepare("INSERT INTO members (app_slug, email, role) VALUES ('hub', 'fan@mail.test', 'editor')").run();
  w.open('fan@mail.test', 'hub', 5); w.open('fan@mail.test', 'hub', 3);
  assert.equal(w.person('fan@mail.test').stage, 'visitor', 'two days is not yet regular');
  w.open('fan@mail.test', 'hub', 0);
  const p = w.person('fan@mail.test');
  assert.equal(p.stage, 'regular');
  assert.equal(p.real, true);
  assert.equal(p.regular_days, 3);
  const g = w.ins.growth().excluding;
  assert.equal(g.real_users, 1);
  assert.equal(g.real_list[0].why, 'back to shared apps on 3 days, built none');
  void fan;
});

test('case 2: an app owned by our team counts when outsiders use it, but our team is not a real user', () => {
  const w = world();
  const boss = w.user('boss@shed.test'), a = w.user('a@mail.test'), b = w.user('b@mail.test');
  w.app('hub', boss);
  w.open('a@mail.test', 'hub', 1); w.open('b@mail.test', 'hub', 2);
  const owner = w.person('boss@shed.test');
  assert.equal(owner.stage, 'reached', 'their app is really used');
  assert.equal(owner.ours, true);
  assert.equal(owner.real, false, 'but we are not counted as users');
  const g = w.ins.growth();
  assert.equal(g.excluding.repeat[0].slug, 'hub');
  assert.equal(g.excluding.repeat[0].owner_ours, true);
  assert.equal(g.excluding.repeat[0].people, 2);
  assert.equal(g.excluding.people, 2, 'our owner is left out of the people');
  assert.equal(g.including.people, 3);
  void a; void b;
});

test('our own people opening an app never make its owner "reached"', () => {
  const w = world();
  const x = w.user('x@mail.test'); w.user('boss@shed.test'); w.user('qa1@mail.test');
  w.app('mine', x, { pub: 'viewer' });
  w.open('boss@shed.test', 'mine', 1); w.open('qa1@mail.test', 'mine', 1);
  assert.equal(w.person('x@mail.test').stage, 'shared', 'shared, but nobody outside has used it');
});

test('anonymous traffic: bots are left out upstream, visitor-days over 2+ days make a site reached, and it survives the purge', () => {
  const w = world();
  const site = w.user('site@mail.test'); w.app('club', site, { pub: 'viewer' });
  w.anon('club', 1, 3);
  assert.equal(w.person('site@mail.test').stage, 'shared');
  w.anon('club', 2, 3);
  assert.equal(w.person('site@mail.test').stage, 'reached', '6 visitor-days over 2 days');
  // The visits table is purged after 90 days; the rollup keeps the counts, and only counts.
  w.store.rollupReach(0, TODAY + 1);
  w.store.purgeVisits(TODAY + 1);
  assert.equal(w.db.prepare('SELECT COUNT(*) AS n FROM visits').get().n, 0);
  assert.equal(w.person('site@mail.test').stage, 'reached');
  const cols = w.db.prepare("SELECT name FROM pragma_table_info('reach_days')").all().map((c) => c.name);
  assert.deepEqual(cols, ['app_slug', 'day', 'visitors'], 'no pseudonym is kept');
});

test('case 3: published and shared within a week, on their own, is self-served', () => {
  const w = world();
  const id = w.user('self@mail.test', { daysAgo: 20, src: 'chatgpt' });
  w.event(id, 'deploy', { daysAgo: 19, app: 'tool' }); w.event(id, 'share', { daysAgo: 18, app: 'tool' });
  w.app('tool', id, { pub: 'viewer' });
  const slow = w.user('slow@mail.test', { daysAgo: 30 });
  w.event(slow, 'deploy', { daysAgo: 29 }); w.event(slow, 'share', { daysAgo: 5 });
  assert.equal(w.person('self@mail.test').self_served, true);
  assert.equal(w.person('slow@mail.test').self_served, false);
  assert.equal(w.ins.growth().excluding.self_served, 1);
});

test('active means doing something: signing in alone is not activity', () => {
  const w = world();
  const a = w.user('a@mail.test', { daysAgo: 30 }), b = w.user('b@mail.test', { daysAgo: 30 });
  w.event(a, 'login', { daysAgo: 1 });
  w.event(b, 'deploy', { daysAgo: 1, app: 'x' });
  const g = w.ins.growth().excluding;
  assert.equal(g.active.week, 1);
  assert.equal(g.active.month, 1);
});

test('retention counts only people old enough, and the 4-week figure says "too few to tell"', () => {
  const w = world();
  const ids = [];
  for (let i = 0; i < 4; i++) ids.push(w.user(`r${i}@mail.test`, { daysAgo: 16 }));
  w.event(ids[0], 'deploy', { daysAgo: 5, app: 'x' }); // active in week 2 after sign-up
  w.user('new@mail.test', { daysAgo: 2 });
  const g = w.ins.growth().excluding;
  assert.equal(g.came_back.b, 4, 'people 2+ weeks old');
  assert.equal(g.came_back.a, 1);
  assert.equal(g.came_back.small, true);
  assert.equal(g.kept_4w.b, 0);
  assert.equal(g.kept_4w.small, true);
});

test('paid is an active subscription; a plan set by hand is comped', () => {
  const w = world();
  const p = w.user('payer@mail.test'), c = w.user('comp@mail.test');
  w.db.prepare("UPDATE users SET plan = 'solo' WHERE id IN (?, ?)").run(p, c);
  w.db.prepare("INSERT INTO billing (team_slug, customer, subscription, status, email, updated_at) VALUES ('solo:payer@mail.test', 'cus_1', 'sub_1', 'active', 'payer@mail.test', ?)").run(NOW);
  const g = w.ins.growth().excluding;
  assert.equal(g.paying, 1);
  assert.equal(g.comped, 1);
});

test('sources: recorded ones count as recorded, older ones are inferred from the AI app, the rest are unrecorded', () => {
  const w = world();
  w.user('a@mail.test', { src: 'ad' });
  const old = w.user('b@mail.test', { via: 'before_telemetry' });
  w.db.prepare("INSERT INTO events (at, kind, user_id, meta) VALUES (?, 'ai_connect', ?, '{\"client\":\"ChatGPT\"}')").run(NOW - 20 * DAY + 60e3, old);
  w.user('c@mail.test', { via: 'before_telemetry' });
  const s = Object.fromEntries(w.ins.growth().excluding.sources.map((x) => [x.source, x]));
  assert.equal(s.ad.signups, 1);
  assert.equal(s.chatgpt.signups, 1);
  assert.equal(s.chatgpt.inferred, 1);
  assert.equal(s.unrecorded.signups, 1);
});

test('the funnel and the People stages use one rule', () => {
  const w = world();
  for (let i = 0; i < 3; i++) { const id = w.user(`p${i}@mail.test`, { daysAgo: 3 }); w.app('app' + i, id, { pub: 'viewer' }); w.event(id, 'deploy', { app: 'app' + i }); }
  w.event(w.db.prepare("SELECT id FROM users WHERE email = 'p0@mail.test'").get().id, 'share', { app: 'app0' });
  w.open('o1@mail.test', 'app0', 1);
  w.user('o1@mail.test', { daysAgo: 3 });
  const people = w.ins.people();
  const g = w.ins.growth(people).excluding;
  const cohort = people.people.filter((p) => !p.ours && p.created_at >= NOW - 30 * DAY);
  assert.equal(g.funnel.signed_up, cohort.length);
  assert.equal(g.funnel.reached, cohort.filter((p) => p.stage === 'reached').length);
  assert.equal(g.funnel.reached, 1);
  assert.equal(g.funnel.real, cohort.filter((p) => p.real).length);
});

test('the Growth tab renders both views, shows small numbers as counts, and leaks no one', () => {
  const w = world();
  const boss = w.user('boss@shed.test'); const x = w.user('x@mail.test', { daysAgo: 3 });
  w.app('hub', boss); w.open('x@mail.test', 'hub', 0); w.anon('hub', 1, 4);
  w.event(x, 'deploy', { app: 'hub' });
  const data = w.ins.people(), growth = w.ins.growth(data);
  const u = { generated_at: new Date(NOW).toISOString(), daily: [], totals: { users: 2, apps: 1, publishers: 1 }, signups: { day: 0, week: 0, month: 0 }, active_users: growth.excluding.active, deploys: { day: 0, week: 0 }, errors: { day: 0, week: 0 }, funnel: { signed_up: 1, deployed: 1, shared: 0, opened_by_someone_else: 0 }, top_apps: [], limits_hit: [], recent_errors: [], median_minutes_to_first_deploy: null };
  const html = adminPage(u, { email: 'boss@shed.test', id: boss }, {}, [], { items: [], counts: [] }, { people: data, growth, apps: [], feed: [] });
  assert.match(html, /id="growth"/);
  assert.match(html, /g-ex/); assert.match(html, /g-in/);
  assert.match(html, /too few to tell/);
  assert.match(html, /Include our team and test accounts/);
  assert.doesNotMatch(html, /a:hub/, 'no anonymous pseudonym on the page');
  assert.equal(JSON.stringify(data).includes('appFacts'), false, 'app facts stay out of the JSON');
});

// ---- the sign-up source, over HTTP
import http from 'node:http';
import { createShed } from '../src/server.js';
import { allowList } from '../src/cli.js';

test('a first visit leaves a coarse label; sign-up saves it with the sign-up; nothing else is kept', async () => {
  const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  const port = await freePort(), base = `localhost:${port}`, mails = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-src-'));
  const shed = createShed({ port, dataDir: dir, baseUrl: `http://${base}`, sendEmail: (m) => mails.push(m), logLine() {}, adminEmails: allowList('ops@shed.test'), testAccounts: ['qa*@mail.test'] });
  await shed.listen(port, '127.0.0.1');
  const req = (method, p, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host: base, ...(body ? { 'content-length': Buffer.byteLength(body) } : {}), ...headers } }, (res) => {
      let text = ''; res.on('data', (c) => (text += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    r.on('error', reject); if (body) r.write(body); r.end();
  });
  const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
  const signUp = async (email, { cookie = '', next = '/' } = {}) => {
    await req('POST', '/login', { headers: { ...FORM, ...(cookie ? { cookie } : {}) }, body: new URLSearchParams({ email, next }).toString() });
    const link = new URL(mails.filter((m) => m.to === email).at(-1).link);
    await req('POST', '/login/verify', { headers: { ...FORM, ...(cookie ? { cookie } : {}) }, body: new URLSearchParams({ token: link.searchParams.get('token'), next }).toString() });
  };
  const src = (email) => shed.store.db.prepare("SELECT json_extract(e.meta, '$.src') AS s, e.meta FROM events e JOIN users u ON u.id = e.user_id WHERE e.kind = 'signup' AND u.email = ?").get(email);
  try {
    // A visit from ChatGPT's page sets a label cookie and nothing else.
    const visit = await req('GET', '/pricing?utm_source=x&email=leak@mail.test', { headers: { referer: 'https://chatgpt.com/g/abc?private=1' } });
    const set = [].concat(visit.headers['set-cookie'] || []).find((c) => c.includes('shed_src'));
    assert.ok(set, 'a label cookie');
    assert.match(set, /shed_src=chatgpt;/);
    assert.doesNotMatch(set, /leak|private|abc/);
    // A direct visit sets nothing.
    assert.ok(![].concat((await req('GET', '/pricing')).headers['set-cookie'] || []).some((c) => c.includes('shed_src')));
    await signUp('one@mail.test', { cookie: set.split(';')[0] });
    assert.equal(src('one@mail.test').s, 'chatgpt');
    assert.doesNotMatch(src('one@mail.test').meta, /https?:|leak|private/);
    await signUp('two@mail.test');
    assert.equal(src('two@mail.test').s, 'direct');
    await signUp('three@mail.test', { cookie: 'shed_src=ad' });
    assert.equal(src('three@mail.test').s, 'ad');
    await signUp('four@mail.test', { cookie: 'shed_src=<script>' });
    assert.equal(src('four@mail.test').s, 'direct', 'an unknown value is ignored');
    // The AI app's own sign-in says where they came from, with no cookie at all.
    const authorize = '/oauth/authorize?' + new URLSearchParams({ response_type: 'code', client_id: 'x', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_challenge: 'c', code_challenge_method: 'S256' });
    await signUp('five@mail.test', { next: authorize });
    assert.equal(src('five@mail.test').s, 'claude');
    // The admin page and the JSON are for admins only; test accounts are left out by default.
    await signUp('ops@shed.test'); 
    assert.equal((await req('GET', '/api/admin/growth')).status, 401);
  } finally { await shed.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
