// Insights for /admin: what each person does with Shed, built from the events table, the
// visits table and the apps they own. Counts and names only: never the contents of app data.
//
//   people()      one row per person, with a 14-day activity strip and how far they've got
//   person(id)    one person in full: their apps, who opened them, and everything they did
//   apps()        every app, with its owner, sharing, visitors and entries
//   feed(n)       the latest things people did, across the server
import { clientLabel } from './oauth.js';
import { STAGES, stageOf, oursMatcher, kindOf, createGrowth, T, SOURCE_IDS } from './growth.js';
export { STAGES };

const DAY = 864e5;

// Plain words for an event, for the feed and a person's timeline.
export function describe(e) {
  const m = e.meta || {};
  const app = e.app ? '{app}' : '';
  switch (e.kind) {
    case 'signup': return `Signed up${m.via && m.via !== 'before_telemetry' ? ' via ' + m.via.replace('_', ' ') : ''}`;
    case 'login': return `Signed in${m.via ? ' (' + m.via.replace('_', ' ') + ')' : ''}`;
    case 'deploy': return m.first ? `Published a new app ${app}` : `Published ${app} v${m.version ?? ''}`.trim();
    case 'ai_publish': return `${m.update ? 'Updated' : 'Made'} ${app} from a chat${m.team ? ', for a team' : ''}`;
    case 'ai_copy': return `Copied ${m.from || 'an app'} as ${app} from a chat`;
    case 'web_publish': return `Published ${app} from the web`;
    case 'share': return `Changed who can open ${app}${m.added ? ` (+${m.added})` : ''}`;
    case 'invite': return `Emailed ${m.count || ''} invite${m.count === 1 ? '' : 's'} to ${app}`;
    case 'rollback': return `Rolled ${app} back to v${m.version ?? '?'}`;
    case 'app_deleted': return `Deleted ${app}${m.by_admin ? ' (as a Shed admin)' : ''}`;
    case 'app_open': return `Opened ${app}, shared with them`;
    case 'flag_set': return `Changed who the ${m.flag} flag is on for`;
    case 'plan_set': return `Plan set to ${m.to || 'the default'}${m.by ? ' by ' + m.by : ''}`;
    case 'limit_hit': return `Hit the ${m.limit || ''} limit${app ? ' on ' + app : ''}`;
    case 'error': return `Got a ${m.status || 500} on ${m.route || 'a request'}${m.message ? ': ' + m.message : ''}`;
    case 'ai_connect': return `Connected ${m.client || 'an AI app'}`;
    case 'ai_disconnect': return 'Disconnected an AI app';
    case 'ai_tool_error': return `A chat's ${m.tool || 'tool'} call failed (${m.status || 'error'})`;
    case 'ai_call': return `${app} asked the AI${m.ok === false ? ', which failed' : ''}`;
    case 'entries_added': return `${m.update ? 'Changed' : 'Added'} ${m.count || 1} entr${m.count === 1 || !m.count ? 'y' : 'ies'} in ${app}${m.via ? ' via ' + m.via : ''}`;
    case 'entries_removed': return `Removed ${m.count || ''} entries from ${app}`;
    case 'passkey_added': return 'Added a passkey';
    case 'passkey_removed': return 'Removed a passkey';
    case 'feedback': return `Sent feedback (${m.kind || 'note'})`;
    case 'app_settings': return `Changed settings on ${app}`;
    case 'file_upload': return `Uploaded a file to ${app}`;
    case 'export': return `Downloaded ${app}`;
    case 'notify_sent': return `${app} emailed ${m.count || ''} new entries`;
    case 'team_created': return `Switched on team ${m.team || ''}`;
    case 'team_deleted': return `Switched off team ${m.team || ''}`;
    case 'team_members': return `Changed team ${m.team || ''}'s people`;
    case 'app_moved': return `Moved ${app} ${m.to ? 'to ' + m.to : 'out of its team'}`;
    default: return e.kind.replace(/_/g, ' ') + (app ? ' ' + app : '');
  }
}
// What a kind of event says about a person: building, sharing, using, or just signing in.
export function groupOf(kind) {
  if (['deploy', 'ai_publish', 'ai_copy', 'web_publish', 'rollback', 'app_settings', 'app_moved', 'export'].includes(kind)) return 'build';
  if (['share', 'invite'].includes(kind)) return 'share';
  if (['app_open', 'entries_added', 'entries_removed', 'file_upload', 'ai_call', 'visit'].includes(kind)) return 'use';
  if (['error', 'limit_hit', 'ai_tool_error'].includes(kind)) return 'trouble';
  return 'other';
}

export function access(a, members) {
  if (a.public_role !== 'none') return 'anyone with the link';
  if (a.signin_role !== 'none') return a.signin_domain ? `anyone at ${a.signin_domain}` : 'anyone signed in';
  if (a.org_role !== 'none') return 'the organization';
  if (a.team_slug) return `team ${a.team_slug}${members ? ` +${members}` : ''}`;
  return members ? `${members} ${members === 1 ? 'person' : 'people'}` : 'just them';
}

export function createInsights({ db, now = Date.now, isAdmin = () => false, ours = oursMatcher({ isAdmin }) }) {
  const hasTable = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  // Who opened which app, per day. Servers without the visits table fall back to telemetry's
  // app_open events: signed-in non-owners only, once a day, with no page-view counts.
  const VISITS_FALLBACK = `(SELECT e.app_slug, CAST(e.at / ${DAY} AS INTEGER) AS day, 'u:' || u.email AS visitor, u.email, 1 AS views, e.at AS last_at
    FROM events e JOIN users u ON u.id = e.user_id WHERE e.kind = 'app_open')`;
  const sql = (s) => s.replaceAll('{visits}', hasTable('visits') ? 'visits' : VISITS_FALLBACK);
  const q = (s, ...a) => db.prepare(sql(s)).all(...a);
  const one = (s, ...a) => db.prepare(sql(s)).get(...a);
  const parse = (s) => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };
  const by = (rows, key = 'k') => new Map(rows.map((r) => [r[key], r]));
  const today = () => Math.floor(now() / DAY);

  // AI apps a person has connected, and whether the connection is still live.
  function aiFor(userIds) {
    const out = new Map();
    for (const r of q(`SELECT user_id, meta, at FROM events WHERE kind = 'ai_connect' ORDER BY at`)) {
      if (userIds && !userIds.has(r.user_id)) continue;
      const c = parse(r.meta).client || 'An AI app';
      const m = out.get(r.user_id) || new Map();
      m.set(c, { client: c, connected_at: r.at, live: false });
      out.set(r.user_id, m);
    }
    // Live connections: unexpired refresh sessions, named by their OAuth client.
    const live = q(`SELECT s.user_id, c.name, c.redirect_uris FROM sessions s LEFT JOIN oauth_clients c ON c.client_id = s.app_slug
      WHERE s.kind = 'mcp_refresh' AND s.expires_at > ? GROUP BY s.user_id, s.app_slug`, now());
    for (const r of live) {
      let uris = []; try { uris = JSON.parse(r.redirect_uris || '[]'); } catch { /* old rows */ }
      const label = clientLabel({ name: r.name, redirect_uris: uris });
      const m = out.get(r.user_id) || new Map();
      m.set(label, { ...(m.get(label) || { client: label }), live: true });
      out.set(r.user_id, m);
    }
    return new Map([...out].map(([k, v]) => [k, [...v.values()]]));
  }


  // Where a person came from, when the sign-up didn't record it: the AI app they connected in their first day, or an app they were invited to.
  function inferSource(sg, fc, u) {
    const label = fc && fc.at - u.created_at < DAY ? String(fc.client || '') : '';
    if (/^ChatGPT$/.test(label)) return { source: 'chatgpt', source_inferred: true };
    if (/^Claude$/.test(label)) return { source: 'claude', source_inferred: true };
    if (sg.via === 'app_link') return { source: 'shared-app', source_inferred: true };
    return { source: null, source_inferred: false };
  }

  // Who really used which apps. Signed-in people by day (the visits table plus app_open events, which outlive it);
  // anonymous traffic as visitor-days (the daily rollup in reach_days, which outlives the visits table).
  // Our own people never count as the ones using an app; they still count as its owner.
  function reachFacts(users, signup) {
    const t0 = today(), recent = t0 - 29;
    const ownerOf = new Map(q('SELECT a.slug, a.name, a.owner_id, o.email AS owner_email FROM apps a JOIN users o ON o.id = a.owner_id').map((r) => [r.slug, r]));
    const own = new Map(users.map((u) => [u.email, ours(u.email, { via: signup.get(u.id)?.via })]));
    const opens = q(`SELECT app_slug AS slug, email, day FROM {visits} WHERE email IS NOT NULL GROUP BY slug, email, day
      UNION SELECT e.app_slug, u.email, CAST(e.at / ${DAY} AS INTEGER) FROM events e JOIN users u ON u.id = e.user_id WHERE e.kind = 'app_open' AND e.app_slug IS NOT NULL`);
    const userByEmail = new Map(users.map((u) => [u.email, u]));
    const owner = new Map(), regular = new Map(), apps = new Map();
    const ownerF = (id) => { let o = owner.get(id); if (!o) owner.set(id, (o = { people: new Map(), anon: new Map() })); return o; };
    const appF = (slug) => { let a = apps.get(slug); if (!a) apps.set(slug, (a = { people: new Set(), peopleAll: new Set(), days: new Set(), anon: 0 })); return a; };
    for (const r of opens) {
      const o = ownerOf.get(r.slug); if (!o || r.email === o.owner_email) continue;
      const mine = regular.get(r.email) || new Set(); mine.add(r.day); regular.set(r.email, mine);
      const a = appF(r.slug);
      if (r.day >= recent) { a.peopleAll.add(r.email); if (!own.get(r.email)) { a.people.add(r.email); a.days.add(r.day); } }
      if (own.get(r.email)) continue;
      const days = ownerF(o.owner_id).people.get(r.email) || new Set(); days.add(r.day); ownerF(o.owner_id).people.set(r.email, days);
    }
    const anon = new Map();
    if (hasTable('reach_days')) for (const r of q('SELECT app_slug AS slug, day, visitors FROM reach_days')) anon.set(r.slug + '|' + r.day, r);
    for (const r of q('SELECT app_slug AS slug, day, COUNT(DISTINCT visitor) AS visitors FROM {visits} WHERE email IS NULL AND day >= ? GROUP BY app_slug, day', t0 - 89)) anon.set(r.slug + '|' + r.day, r);
    for (const r of anon.values()) {
      const o = ownerOf.get(r.slug); if (!o) continue;
      const f = ownerF(o.owner_id), prev = f.anon.get(r.day) || 0; f.anon.set(r.day, prev + r.visitors);
      if (r.day >= recent) { const a = appF(r.slug); a.anon += r.visitors; a.days.add(r.day); }
    }
    for (const [id, f] of owner) {
      f.outside_people = f.people.size;
      f.anon_days = f.anon.size; f.anon_visitor_days = [...f.anon.values()].reduce((a, b) => a + b, 0);
    }
    for (const [email, days] of regular) {
      const u = userByEmail.get(email); if (!u || days.size < T.regularDays) continue;
      const third = [...days].sort((a, b) => a - b)[T.regularDays - 1];
      const f = ownerF(u.id); f.real_since = Math.min(f.real_since || Infinity, (third + 1) * DAY);
    }
    for (const [id, f] of owner) if (f.outside_people) {
      const first = Math.min(...[...f.people.values()].map((d) => Math.min(...d)));
      f.real_since = Math.min(f.real_since || Infinity, (first + 1) * DAY);
    }
    // What each app is, from how it's shared and who adds entries.
    const builtBy = new Map(); // slug -> label of the AI app that first published it
    const connects = new Map();
    for (const r of q("SELECT user_id, at, json_extract(meta, '$.client') AS client FROM events WHERE kind = 'ai_connect' ORDER BY at")) connects.set(r.user_id, [...(connects.get(r.user_id) || []), r]);
    for (const r of q("SELECT app_slug AS slug, user_id, MIN(at) AS at, json_extract(meta, '$.client') AS client FROM events WHERE kind = 'ai_publish' AND app_slug IS NOT NULL GROUP BY app_slug")) {
      const prior = (connects.get(r.user_id) || []).filter((c) => c.at <= r.at).pop() || (connects.get(r.user_id) || [])[0];
      builtBy.set(r.slug, String(r.client || prior?.client || 'An AI app'));
    }
    const label = (c) => (/chatgpt/i.test(c) ? 'ChatGPT' : /claude/i.test(c) ? 'Claude' : c ? 'Another AI app' : 'CLI or web');
    const rows = q(`SELECT a.slug, a.name, a.owner_id, o.email AS owner_email, a.public_role, a.signin_role, a.org_role, a.team_slug, a.signin_domain,
        (SELECT COUNT(*) FROM members m WHERE m.app_slug = a.slug) AS members,
        (SELECT COALESCE(SUM(n), 0) FROM record_stats r WHERE r.app_slug = a.slug) AS entries,
        (SELECT COALESCE(SUM(n), 0) FROM record_stats r WHERE r.app_slug = a.slug AND r.created_by != o.email) AS outsider_entries
      FROM apps a JOIN users o ON o.id = a.owner_id`);
    const appList = rows.map((a) => {
      const f = apps.get(a.slug) || { people: new Set(), peopleAll: new Set(), days: new Set(), anon: 0 };
      const x = { ...a, owner_ours: !!own.get(a.owner_email), people: f.people.size, people_all: f.peopleAll.size, days_used: f.days.size, anon_visitor_days: f.anon, anon_days: 0,
        built_with: builtBy.has(a.slug) ? label(builtBy.get(a.slug)) : 'CLI or web' };
      x.kind = kindOf({ ...x, outside_people: f.people.size });
      return x;
    });
    return { owner, regular, apps: appList };
  }

  // ------------------------------------------------------------------ people
  function people({ days = 14 } = {}) {
    const t = now(), d0 = today() - days + 1, since30 = t - 30 * DAY;
    const users = q('SELECT id, email, created_at, plan FROM users ORDER BY created_at DESC');
    const ev = by(q(`SELECT user_id AS k,
        MAX(at) AS last_at,
        SUM(kind = 'deploy') AS publishes, SUM(kind = 'ai_publish') AS via_ai, MAX(CASE WHEN kind = 'deploy' THEN at END) AS last_publish, MIN(CASE WHEN kind = 'deploy' THEN at END) AS first_publish, MIN(CASE WHEN kind = 'share' THEN at END) AS first_share,
        SUM(kind = 'share') AS shares, SUM(CASE WHEN kind = 'invite' THEN COALESCE(json_extract(meta, '$.count'), 1) END) AS invited,
        COUNT(DISTINCT CASE WHEN kind = 'app_open' THEN app_slug END) AS opened, SUM(kind = 'limit_hit') AS limits, SUM(kind = 'error') AS errors,
        SUM(kind = 'feedback') AS feedback, SUM(kind = 'login') AS logins,
        SUM(CASE WHEN kind = 'entries_added' THEN COALESCE(json_extract(meta, '$.count'), 1) END) AS entries_ai
      FROM events WHERE user_id IS NOT NULL GROUP BY user_id`));
    const signup = by(q(`SELECT user_id AS k, json_extract(meta, '$.via') AS via, json_extract(meta, '$.src') AS src, MIN(at) AS at FROM events WHERE kind = 'signup' GROUP BY user_id`));
    // The first AI app they connected, for sign-ups from before the source was recorded.
    const firstConnect = by(q(`SELECT user_id AS k, MIN(at) AS at, json_extract(meta, '$.client') AS client FROM events WHERE kind = 'ai_connect' GROUP BY user_id`));
    const apps = by(q(`SELECT owner_id AS k, COUNT(*) AS apps,
        SUM(public_role != 'none' OR signin_role != 'none' OR org_role != 'none' OR team_slug IS NOT NULL
          OR EXISTS (SELECT 1 FROM members m WHERE m.app_slug = apps.slug)) AS shared_apps,
        MAX(updated_at) AS last_app FROM apps GROUP BY owner_id`));
    // Reach: other people (and anonymous visitors) who opened their apps in the last 30 days.
    const reach = by(q(`SELECT a.owner_id AS k, COUNT(DISTINCT CASE WHEN v.email IS NOT NULL AND v.email != u.email THEN v.email END) AS reach_people,
        COUNT(DISTINCT CASE WHEN v.email IS NULL THEN v.visitor END) AS reach_anon, COALESCE(SUM(v.views), 0) AS views
      FROM {visits} v JOIN apps a ON a.slug = v.app_slug JOIN users u ON u.id = a.owner_id WHERE v.day >= ? GROUP BY a.owner_id`, today() - 29));
    const facts = reachFacts(users, signup);
    const entries = by(q(`SELECT created_by AS k, SUM(n) AS n FROM record_stats WHERE created_by != '' GROUP BY created_by`));
    const inApps = by(q(`SELECT a.owner_id AS k, SUM(r.n) AS n FROM record_stats r JOIN apps a ON a.slug = r.app_slug GROUP BY a.owner_id`));
    const sharedWith = by(q(`SELECT email AS k, COUNT(*) AS n FROM members GROUP BY email`));
    const visitsBy = by(q(`SELECT email AS k, MAX(last_at) AS last_at, COUNT(DISTINCT app_slug) AS apps, SUM(views) AS views
      FROM {visits} WHERE email IS NOT NULL GROUP BY email`));
    const teams = new Map();
    for (const r of q('SELECT email, team_slug, role FROM team_members')) teams.set(r.email, [...(teams.get(r.email) || []), { team: r.team_slug, role: r.role }]);
    const passkeys = hasTable('passkeys') ? by(q('SELECT user_id AS k, COUNT(*) AS n FROM passkeys GROUP BY user_id')) : new Map();
    // A strip of daily activity: events plus page views of apps they could open.
    const strip = new Map();
    const bump = (id, day, n) => { const i = day - d0; if (i < 0 || i >= days) return; const s = strip.get(id) || Array(days).fill(0); s[i] += n; strip.set(id, s); };
    for (const r of q(`SELECT user_id, CAST(at / ${DAY} AS INTEGER) AS day, COUNT(*) AS n FROM events
      WHERE user_id IS NOT NULL AND at >= ? AND kind NOT IN ('signup', 'error') GROUP BY user_id, day`, d0 * DAY)) bump(r.user_id, r.day, r.n);
    const idByEmail = new Map(users.map((u) => [u.email, u.id]));
    for (const r of q('SELECT email, day, SUM(views) AS n FROM {visits} WHERE email IS NOT NULL AND day >= ? GROUP BY email, day', d0)) {
      const id = idByEmail.get(r.email); if (id) bump(id, r.day, r.n);
    }
    const ai = aiFor();
    const rows = users.map((u) => {
      const e = ev.get(u.id) || {}, a = apps.get(u.id) || {}, r = reach.get(u.id) || {}, vb = visitsBy.get(u.email) || {}, f = facts.owner.get(u.id) || {}, sg = signup.get(u.id) || {};
      const own = ours(u.email, { via: sg.via });
      const src = SOURCE_IDS.has(sg.src) ? { source: sg.src, source_inferred: false } : inferSource(sg, firstConnect.get(u.id), u);
      const p = {
        id: u.id, email: u.email, created_at: u.created_at, via: [null, 'before_telemetry'].includes(signup.get(u.id)?.via ?? null) ? null : signup.get(u.id).via, plan: u.plan || null,
        admin: !!isAdmin(u.email),
        last_seen: Math.max(e.last_at || 0, vb.last_at || 0, a.last_app || 0, u.created_at) || null,
        logins: e.logins || 0,
        apps: a.apps || 0, shared_apps: a.shared_apps || 0,
        publishes: e.publishes || 0, via_ai: e.via_ai || 0, last_publish: e.last_publish || null,
        shares: e.shares || 0, invited: e.invited || 0,
        reach_people: f.outside_people, outside_people: f.outside_people, reach_anon: r.reach_anon || 0, views: r.views || 0,
        anon_visitor_days: f.anon_visitor_days, anon_days: f.anon_days, regular_days: f.regular_days, real_since: f.real_since,
        opened: Math.max(e.opened || 0, vb.apps || 0), shared_with: sharedWith.get(u.email)?.n || 0,
        entries: entries.get(u.email)?.n || 0, entries_in_apps: inApps.get(u.id)?.n || 0,
        limits: e.limits || 0, errors: e.errors || 0, feedback: e.feedback || 0,
        ai: ai.get(u.id) || [], teams: teams.get(u.email) || [], passkeys: passkeys.get(u.id)?.n || 0,
        activity: strip.get(u.id) || Array(days).fill(0),
      };
      Object.assign(p, src, { ours: own, regular_days: facts.regular.get(u.email)?.size || 0, outside_people: f.outside_people || 0, anon_visitor_days: f.anon_visitor_days || 0, anon_days: f.anon_days || 0 });
      p.first_publish_day = e.first_publish ? Math.floor((e.first_publish - u.created_at) / DAY) : null;
      p.self_served = !own && !!e.first_publish && !!e.first_share && e.first_publish - u.created_at <= T.selfServeDays * DAY && e.first_share - u.created_at <= T.selfServeDays * DAY;
      p.active_days = p.activity.filter(Boolean).length;
      p.stage = stageOf(p);
      p.real = !p.ours && (p.stage === 'reached' || p.stage === 'regular');
      return p;
    });
    const out = { generated_at: new Date(t).toISOString(), days, first_day: new Date(d0 * DAY).toISOString().slice(0, 10), since_30: since30, people: rows };
    // The app facts ride along for the Growth tab, but stay out of the JSON.
    Object.defineProperty(out, 'appFacts', { value: facts.apps, enumerable: false });
    return out;
  }

  // ------------------------------------------------------------------ person
  function person(idOrEmail, { days = 30 } = {}) {
    const u = one('SELECT id, email, created_at, plan FROM users WHERE id = ? OR email = ?', idOrEmail, String(idOrEmail).toLowerCase());
    if (!u) return null;
    const row = people().people.find((p) => p.id === u.id);
    const d0 = today() - days + 1;
    // Daily activity by kind of thing done, with page views of shared apps counted as using.
    const daily = Array.from({ length: days }, (_, i) => ({ date: new Date((d0 + i) * DAY).toISOString().slice(0, 10), build: 0, share: 0, use: 0, other: 0, trouble: 0 }));
    for (const r of q(`SELECT kind, CAST(at / ${DAY} AS INTEGER) AS day, COUNT(*) AS n FROM events WHERE user_id = ? AND at >= ? AND kind != 'signup' GROUP BY kind, day`, u.id, d0 * DAY)) {
      const slot = daily[r.day - d0]; if (slot) slot[groupOf(r.kind)] += r.n;
    }
    for (const r of q('SELECT day, SUM(views) AS n FROM {visits} WHERE email = ? AND day >= ? GROUP BY day', u.email, d0)) {
      const slot = daily[r.day - d0]; if (slot) slot.use += r.n;
    }
    const apps = q(`SELECT a.*, (SELECT COUNT(*) FROM versions v WHERE v.app_slug = a.slug) AS versions,
        (SELECT MAX(created_at) FROM versions v WHERE v.app_slug = a.slug) AS last_deploy,
        (SELECT COUNT(*) FROM members m WHERE m.app_slug = a.slug) AS members,
        (SELECT COALESCE(SUM(r.n), 0) FROM record_stats r WHERE r.app_slug = a.slug) AS entries,
        (SELECT COUNT(*) FROM record_stats r WHERE r.app_slug = a.slug AND r.n > 0 AND r.created_by != '' AND r.created_by != ?) AS contributors,
        (SELECT COUNT(DISTINCT visitor) FROM {visits} v WHERE v.app_slug = a.slug AND v.day >= ?) AS visitors,
        (SELECT COALESCE(SUM(views), 0) FROM {visits} v WHERE v.app_slug = a.slug AND v.day >= ?) AS views
      FROM apps a WHERE a.owner_id = ? ORDER BY a.updated_at DESC`, u.email, d0, d0, u.id)
      .map((a) => ({ slug: a.slug, name: a.name, team: a.team_slug || null, created_at: a.created_at, updated_at: a.updated_at, version: a.current_version,
        versions: a.versions, last_deploy: a.last_deploy, access: access(a, a.members), members: a.members, entries: a.entries, contributors: a.contributors,
        visitors: a.visitors, views: a.views }));
    // Who opened what they made (signed-in people by name; everyone else as a count).
    const audience = q(`SELECT v.email, GROUP_CONCAT(DISTINCT v.app_slug) AS apps, SUM(v.views) AS views, MAX(v.last_at) AS last_at, COUNT(DISTINCT v.day) AS days
      FROM {visits} v JOIN apps a ON a.slug = v.app_slug WHERE a.owner_id = ? AND v.email IS NOT NULL AND v.email != ? GROUP BY v.email ORDER BY last_at DESC LIMIT 100`, u.id, u.email)
      .map((r) => ({ ...r, apps: r.apps.split(',') }));
    const anon = one(`SELECT COUNT(DISTINCT v.visitor) AS visitors, COALESCE(SUM(v.views), 0) AS views FROM {visits} v JOIN apps a ON a.slug = v.app_slug
      WHERE a.owner_id = ? AND v.email IS NULL`, u.id);
    // Apps other people shared with them, and whether they opened them.
    const sharedWithThem = q(`SELECT a.slug, a.name, o.email AS owner, m.role,
        (SELECT SUM(views) FROM {visits} v WHERE v.app_slug = a.slug AND v.email = ?) AS views,
        (SELECT MAX(last_at) FROM {visits} v WHERE v.app_slug = a.slug AND v.email = ?) AS last_at
      FROM members m JOIN apps a ON a.slug = m.app_slug JOIN users o ON o.id = a.owner_id WHERE m.email = ? ORDER BY last_at DESC`, u.email, u.email, u.email);
    const otherVisits = q(`SELECT v.app_slug AS slug, o.email AS owner, SUM(v.views) AS views, MAX(v.last_at) AS last_at FROM {visits} v
      JOIN apps a ON a.slug = v.app_slug JOIN users o ON o.id = a.owner_id
      WHERE v.email = ? AND a.owner_id != ? AND v.app_slug NOT IN (SELECT app_slug FROM members WHERE email = ?) GROUP BY v.app_slug ORDER BY last_at DESC LIMIT 50`, u.email, u.id, u.email);
    const timeline = q('SELECT at, kind, app_slug AS app, meta FROM events WHERE user_id = ? ORDER BY at DESC, id DESC LIMIT 300', u.id)
      .map((e) => ({ at: e.at, kind: e.kind, app: e.app, meta: parse(e.meta) }));
    const logins = q(`SELECT json_extract(meta, '$.via') AS via, COUNT(*) AS n, MAX(at) AS last_at FROM events WHERE user_id = ? AND kind = 'login' GROUP BY via ORDER BY n DESC`, u.id);
    const feedback = hasTable('feedback') ? q('SELECT id, kind, message, page, via, created_at, done_at FROM feedback WHERE email = ? ORDER BY created_at DESC LIMIT 50', u.email) : [];
    return { ...row, daily, own_apps: apps, audience, anonymous: anon, shared_with_them: sharedWithThem, other_visits: otherVisits, sign_ins: logins, timeline, feedback_items: feedback };
  }

  // -------------------------------------------------------------------- apps
  function apps() {
    const d0 = today() - 29;
    return q(`SELECT a.*, u.email AS owner, u.id AS owner_id,
        (SELECT COUNT(*) FROM versions v WHERE v.app_slug = a.slug) AS versions,
        (SELECT COUNT(*) FROM members m WHERE m.app_slug = a.slug) AS members,
        (SELECT COALESCE(SUM(r.n), 0) FROM record_stats r WHERE r.app_slug = a.slug) AS entries,
        (SELECT COUNT(DISTINCT visitor) FROM {visits} v WHERE v.app_slug = a.slug AND v.day >= ?) AS visitors,
        (SELECT COUNT(DISTINCT email) FROM {visits} v WHERE v.app_slug = a.slug AND v.day >= ? AND v.email IS NOT NULL AND v.email != u.email) AS people,
        (SELECT COALESCE(SUM(views), 0) FROM {visits} v WHERE v.app_slug = a.slug AND v.day >= ?) AS views,
        (SELECT MAX(last_at) FROM {visits} v WHERE v.app_slug = a.slug) AS last_visit
      FROM apps a JOIN users u ON u.id = a.owner_id ORDER BY a.updated_at DESC LIMIT 1000`, d0, d0, d0)
      .map((a) => ({ slug: a.slug, name: a.name, owner: a.owner, owner_id: a.owner_id, team: a.team_slug || null, created_at: a.created_at, updated_at: a.updated_at,
        version: a.current_version, versions: a.versions, access: access(a, a.members), members: a.members, entries: a.entries,
        visitors: a.visitors, people: a.people, views: a.views, last_visit: a.last_visit }));
  }

  // -------------------------------------------------------------------- feed
  function feed(limit = 40) {
    return q(`SELECT e.at, e.kind, e.app_slug AS app, e.meta, e.user_id, u.email FROM events e LEFT JOIN users u ON u.id = e.user_id
      WHERE e.kind NOT IN ('login') ORDER BY e.at DESC, e.id DESC LIMIT ?`, limit)
      .map((e) => ({ at: e.at, kind: e.kind, app: e.app, meta: parse(e.meta), user_id: e.user_id, email: e.email }));
  }

  const grow = createGrowth({ db, now, sql });
  // The Growth tab: pass the people you already worked out, to count them once.
  function growth(data = people(), extra = {}) { return grow.growth(data, extra); }
  return { people, person, apps, feed, growth, STAGES };
}
