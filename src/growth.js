// Growth: the one definition of a real user, and the numbers behind the admin page's Growth tab.
// Everything here is counts and labels: never the contents of an app, never a raw address.
//
//   oursMatcher()   who is "ours": admins, their +aliases, the review login and SHED_TEST_ACCOUNTS patterns
//   stageOf(p)      how far a person has got; the admin stages, the funnel and /api/admin/people all use this
//   sourceLabel()   a coarse "where did they come from" label from a first visit: never a URL or an address
//   kindOf(a)       what kind of app it is, from how it's shared and who adds entries
//   createGrowth()  the Growth tab's numbers, with and without our own accounts

const DAY = 864e5, WEEK = 7 * DAY;
// The thresholds in one place. A person is a real user when their app is really used or they keep coming back.
export const T = {
  regularDays: 3,      // opened apps others shared with them on this many different days
  anonVisitorDays: 5,  // anonymous visitor-days on their apps (a visitor is a new pseudonym each day, so days, not people)
  anonDays: 2,         // ... spread over at least this many days
  floor: 10,           // under this many people a rate is "too few to tell"
  selfServeDays: 7,    // published and shared within a week of signing up
};
export const SOURCES = [
  ['chatgpt', 'ChatGPT', 'Signed in through the ChatGPT connector. The directory and a connector added by hand look the same.'],
  ['claude', 'Claude', 'Signed in through the Claude connector.'],
  ['ad', 'Ad', 'Came from a link marked as an ad (utm_medium=cpc, paid, …).'],
  ['shared-app', 'Shared app', 'Signed in to open an app someone shared.'],
  ['referral', 'Referral', 'Came from a link marked ref=friend or utm_medium=referral.'],
  ['direct', 'Direct', 'No referrer: typed the address, or the link was copied.'],
  ['other', 'Other', 'Came from another website.'],
];
export const SOURCE_IDS = new Set(SOURCES.map(([k]) => k));
export const ACTIVE_KINDS = ['deploy', 'ai_publish', 'ai_copy', 'web_publish', 'share', 'invite', 'entries_added', 'file_upload', 'app_open'];
export const KINDS = [['public_site', 'Public site'], ['internal_tool', 'Internal tool'], ['form', 'Form or feedback'], ['portal', 'Client portal'], ['unclear', 'Unclear']];

// ------------------------------------------------------------------ who is ours
const globRe = (g) => new RegExp('^' + g.trim().toLowerCase().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
// Our own people and test accounts. Admins and their +aliases come from SHED_ADMIN_EMAILS, the review login from its own
// setting, and the rest from SHED_TEST_ACCOUNTS (a comma list, * allowed), so no address is written in this repo.
export function oursMatcher({ isAdmin = () => false, reviewEmail = null, patterns = [] } = {}) {
  const res = patterns.filter((x) => x && x.trim()).map(globRe);
  return (email, { via } = {}) => {
    const e = String(email || '').toLowerCase();
    if (!e) return false;
    if (via === 'review' || (reviewEmail && e === String(reviewEmail).toLowerCase())) return true;
    if (isAdmin(e) || isAdmin(e.replace(/\+[^@]*@/, '@'))) return true;
    return res.some((r) => r.test(e));
  };
}

// ------------------------------------------------------------------ stages
export const STAGES = [
  ['reached', 'Reached someone', 'Other people really use an app they made'],
  ['regular', 'Regular', 'Opened apps others shared with them on 3+ days'],
  ['shared', 'Shared', 'Shared an app, no real use yet'],
  ['published', 'Published', 'Put an app online, not shared yet'],
  ['visitor', 'Visitor', 'Opened an app someone shared with them, on fewer than 3 days'],
  ['signed_up', 'Signed up', 'Signed in, nothing else yet'],
];
// Someone else really used their app: a signed-in person who isn't them or us, or real anonymous traffic.
export const reachedBy = (p) => p.outside_people > 0 || (p.anon_visitor_days >= T.anonVisitorDays && p.anon_days >= T.anonDays);
export function stageOf(p) {
  if (reachedBy(p)) return 'reached';
  if (p.regular_days >= T.regularDays) return 'regular';
  if (p.shares > 0 || p.shared_apps > 0) return 'shared';
  if (p.apps > 0 || p.publishes > 0) return 'published';
  if (p.opened > 0) return 'visitor';
  return 'signed_up';
}
export const isReal = (p) => !p.ours && (p.stage === 'reached' || p.stage === 'regular');
// Why a real user counts, in a few plain words.
export function why(p) {
  const bits = [];
  if (p.outside_people > 0) bits.push(`${p.outside_people} ${p.outside_people === 1 ? 'person uses' : 'people use'} their apps`);
  else if (reachedBy(p)) bits.push(`${p.anon_visitor_days} anonymous visitor-days over ${p.anon_days} days`);
  if (p.regular_days >= T.regularDays) bits.push(`back to shared apps on ${p.regular_days} days${p.apps ? '' : ', built none'}`);
  return bits.join('; ');
}

// A rate that stays a count while the base is small.
export const rate = (a, b, floor = T.floor) => ({ a, b, pct: b >= floor ? Math.round((a / b) * 100) : null, small: b < floor });

// ------------------------------------------------------------------ where they came from
const AD_MEDIUM = /^(cpc|ppc|paid|paidsocial|paid_social|ad|ads|display|banner)$/i;
const REF_MEDIUM = /^(referral|friend|share|word)$/i;
// A coarse label from a first visit's address and referrer, or null when there's nothing to say (direct).
// Only the label leaves this function: the referrer's address and the query are never kept.
export function sourceLabel({ query, referer, baseHost, appsHost }) {
  const q = query instanceof URLSearchParams ? query : new URLSearchParams(query || '');
  const medium = q.get('utm_medium') || '', src = (q.get('utm_source') || '').toLowerCase(), ref = (q.get('ref') || '').toLowerCase();
  if (AD_MEDIUM.test(medium) || q.has('gclid') || q.has('fbclid') || q.has('msclkid')) return 'ad';
  if (ref === 'app') return 'shared-app';
  if (REF_MEDIUM.test(medium) || ['friend', 'referral', 'share'].includes(ref)) return 'referral';
  if (/chatgpt|openai/.test(src)) return 'chatgpt';
  if (/claude|anthropic/.test(src)) return 'claude';
  let host = '';
  try { host = new URL(referer || '').hostname.toLowerCase(); } catch { /* no referrer */ }
  if (!host) return null;
  if (/(^|\.)(chatgpt\.com|openai\.com)$/.test(host)) return 'chatgpt';
  if (/(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/.test(host)) return 'claude';
  if (host === baseHost) return null;
  if (host.endsWith('.' + baseHost) || (appsHost && (host === appsHost || host.endsWith('.' + appsHost)))) return 'shared-app';
  return 'other';
}

// ------------------------------------------------------------------ what kind of app
// From how an app is shared and who adds entries, never from its content.
export function kindOf(a) {
  const open = a.public_role !== 'none' || a.signin_role !== 'none';
  if (open && a.outsider_entries > 0) return 'form';
  if (!a.team_slug && a.org_role === 'none' && !open && a.members > 0 && (a.entries > 0 || a.outside_people > 0)) return 'portal';
  if ((a.team_slug || a.org_role !== 'none' || a.signin_domain) && a.entries > 0) return 'internal_tool';
  if (a.public_role !== 'none' && a.entries === 0) return 'public_site';
  return 'unclear';
}

const weekStart = (t) => { const d = Math.floor(t / DAY); return (d - ((d + 3) % 7)) * DAY; }; // Monday, UTC
const median = (xs) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

export function createGrowth({ db, now = Date.now, sql }) {
  const q = (s, ...a) => db.prepare(sql(s)).all(...a);
  const hasTable = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);

  // Every day a signed-in person opened an app, and every action by day: the raw material for "active" and "came back".
  function actions() {
    const rows = q(`SELECT e.user_id AS uid, CAST(e.at / ${DAY} AS INTEGER) AS day FROM events e WHERE e.kind IN (${ACTIVE_KINDS.map((k) => `'${k}'`).join(',')}) AND e.user_id IS NOT NULL GROUP BY uid, day
      UNION SELECT u.id, v.day FROM {visits} v JOIN users u ON u.email = v.email WHERE v.email IS NOT NULL GROUP BY u.id, v.day`);
    const byUser = new Map();
    for (const r of rows) { const s = byUser.get(r.uid) || new Set(); s.add(r.day); byUser.set(r.uid, s); }
    return byUser;
  }

  function build(all, { includeOurs }) {
    const t = now(), today = Math.floor(t / DAY);
    const rows = includeOurs ? all.people : all.people.filter((p) => !p.ours);
    const days = all.days;
    // ---- activity
    const inWindow = (p, from, to) => { const s = days.get(p.id); if (!s) return false; for (const d of s) if (d >= from && d < to) return true; return false; };
    const activeIn = (n) => rows.filter((p) => inWindow(p, today - n + 1, today + 1)).length;
    const thisWeek = Math.floor(weekStart(t) / DAY);
    const weekly = Array.from({ length: 8 }, (_, i) => {
      const from = thisWeek - 7 * (7 - i);
      return { week: new Date(from * DAY).toISOString().slice(0, 10), active: rows.filter((p) => inWindow(p, from, from + 7)).length };
    });
    // ---- retention by sign-up week: window k is days 7k..7k+6 after signing up, counted only for people old enough to have it
    const retention = [];
    const cohorts = new Map();
    for (const p of rows) { const w = weekStart(p.created_at); cohorts.set(w, [...(cohorts.get(w) || []), p]); }
    for (const [w, ps] of [...cohorts].sort((a, b) => b[0] - a[0]).slice(0, 8)) {
      const cell = (k) => {
        const old = ps.filter((p) => t >= p.created_at + (k + 1) * WEEK);
        if (!old.length) return null;
        return { a: old.filter((p) => inWindow(p, Math.floor((p.created_at + k * WEEK) / DAY), Math.floor((p.created_at + (k + 1) * WEEK) / DAY))).length, b: old.length };
      };
      retention.push({ week: new Date(w).toISOString().slice(0, 10), people: ps.length, published: ps.filter((p) => p.apps > 0 || p.publishes > 0).length, windows: [1, 2, 3, 4].map(cell) });
    }
    const aged = (n) => rows.filter((p) => t >= p.created_at + n * DAY);
    const cameBack = aged(14).filter((p) => { const s = days.get(p.id); if (!s) return false; const from = Math.floor((p.created_at + WEEK) / DAY); for (const d of s) if (d >= from) return true; return false; });
    const week4 = aged(35);
    const kept4 = week4.filter((p) => inWindow(p, Math.floor((p.created_at + 4 * WEEK) / DAY), Math.floor((p.created_at + 5 * WEEK) / DAY)));
    // ---- real users, sources, self-served
    const real = rows.filter(isReal);
    const outside = rows;
    const srcCount = new Map();
    for (const p of outside) {
      const k = p.source || 'unrecorded', c = srcCount.get(k) || { source: k, signups: 0, published: 0, shared: 0, reached: 0, self_served: 0, inferred: 0 };
      c.signups++; if (p.apps > 0 || p.publishes > 0) c.published++; if (p.shares > 0 || p.shared_apps > 0) c.shared++;
      if (p.stage === 'reached') c.reached++; if (p.self_served) c.self_served++; if (p.source_inferred) c.inferred++;
      srcCount.set(k, c);
    }
    const sources = [...SOURCES.map(([k]) => k), 'unrecorded'].map((k) => srcCount.get(k) || { source: k, signups: 0, published: 0, shared: 0, reached: 0, self_served: 0, inferred: 0 }).filter((c) => c.signups || c.source !== 'unrecorded');
    // ---- apps people come back to, and what's being built
    const apps = all.apps; // an app counts whoever owns it; our own people are only left out as the ones using it
    const used = apps.map((a) => ({ ...a, people: includeOurs ? a.people_all : a.people })).filter((a) => a.people > 0 || a.anon_visitor_days > 0);
    const repeat = used.sort((a, b) => b.days_used - a.days_used || b.people - a.people).slice(0, 8)
      .map((a) => ({ slug: a.slug, name: a.name, owner_ours: a.owner_ours, people: a.people, days: a.days_used, anon: a.anon_visitor_days }));
    const kinds = KINDS.map(([k, label]) => {
      const as = apps.filter((a) => a.kind === k && (includeOurs || !a.owner_ours));
      return { kind: k, label, apps: as.length, builders: new Set(as.map((a) => a.owner_id)).size, entries: as.reduce((s, a) => s + a.entries, 0),
        people: as.reduce((s, a) => s + (includeOurs ? a.people_all : a.people), 0), anon: as.reduce((s, a) => s + a.anon_visitor_days, 0) };
    });
    const withData = apps.filter((a) => a.entries > 0 && (includeOurs || !a.owner_ours));
    const built = new Map();
    for (const a of apps.filter((a) => includeOurs || !a.owner_ours)) {
      const k = a.built_with, b = built.get(k) || { client: k, apps: 0, owners: new Set() };
      b.apps++; b.owners.add(a.owner_id); built.set(k, b);
    }
    const selfServed = rows.filter((p) => p.self_served).map((p) => ({ id: p.id, email: p.email, source: p.source || 'unrecorded', publish_day: p.first_publish_day, apps: p.apps, others: p.outside_people })).slice(0, 12);
    const paying = all.paying.filter((x) => includeOurs || !x.ours), comped = all.comped.filter((x) => includeOurs || !x.ours);
    const weekAgo = t - WEEK;
    return {
      view: includeOurs ? 'including' : 'excluding',
      people: rows.length,
      real_users: real.length, real_new_week: real.filter((p) => (p.real_since || 0) >= weekAgo).length,
      outside_signups: outside.length,
      active: { day: activeIn(1), week: activeIn(7), month: activeIn(30) },
      came_back: rate(cameBack.length, aged(14).length), kept_4w: rate(kept4.length, week4.length),
      paying: paying.length, comped: comped.length,
      self_served: rows.filter((p) => p.self_served).length,
      weekly, retention, sources, repeat, kinds,
      entries: { total: withData.reduce((s, a) => s + a.entries, 0), apps: withData.length, median: median(withData.map((a) => a.entries)), most: withData.sort((a, b) => b.entries - a.entries)[0] ? { n: withData[0].entries, kind: withData[0].kind } : null },
      built_with: [...built.values()].sort((a, b) => b.apps - a.apps).map((b) => ({ client: b.client, apps: b.apps, people: b.owners.size })),
      self_served_list: selfServed,
      real_list: [...rows].filter((p) => isReal(p) || (includeOurs && p.ours && p.stage !== 'signed_up')).sort((a, b) => (b.last_seen || 0) - (a.last_seen || 0)).slice(0, 15)
        .map((p) => ({ id: p.id, email: p.email, stage: p.stage, ours: p.ours, why: why(p) || (p.ours ? 'ours' : ''), last_seen: p.last_seen })),
      // New people in the last 30 days, one step at a time: the same stages as the People tab.
      funnel: (() => { const c = rows.filter((p) => p.created_at >= t - 30 * DAY); return { signed_up: c.length, deployed: c.filter((p) => p.apps > 0 || p.publishes > 0).length, shared: c.filter((p) => p.shares > 0 || p.shared_apps > 0).length, reached: c.filter((p) => p.stage === 'reached').length, real: c.filter(isReal).length }; })(),
      ellis: all.ellis,
    };
  }

  // Everything the tab shows, worked out twice: without our own accounts (the default) and with them.
  function growth(all, extra = {}) {
    const days = actions();
    const apps = all.appFacts;
    const paying = [], comped = [];
    const bill = hasTable('billing') ? q("SELECT team_slug, subscription, status, email FROM billing").filter((b) => b.subscription && ['active', 'trialing'].includes(b.status)) : [];
    const ourOf = new Map(all.people.map((p) => [p.email, p.ours]));
    for (const b of bill) paying.push({ key: b.team_slug, ours: !!ourOf.get(String(b.email || '').toLowerCase()) });
    const paidEmails = new Set(bill.flatMap((b) => [String(b.team_slug).replace(/^solo:/, ''), String(b.email || '').toLowerCase()]));
    for (const p of all.people) if (p.plan && p.plan !== 'free' && !paidEmails.has(p.email)) comped.push({ key: p.email, ours: p.ours });
    const ctx = { people: all.people, days, apps, paying, comped, ellis: { n: 0, very: 0 } };
    const out = { generated_at: new Date(now()).toISOString(), thresholds: T, excluding: build(ctx, { includeOurs: false }), including: build(ctx, { includeOurs: true }), ...extra };
    return out;
  }
  return { growth, actions, build };
}
