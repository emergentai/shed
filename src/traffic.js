// Traffic to Shed Cloud's public pages, counted on our own server: who came (as counts), from where, to which page, and which
// crawlers read us. No cookies are needed to count, no address or full user agent is stored, and nothing leaves this server.
//
//   site_hits      one row per day, page, kind of visitor, source and campaign, with a count (crawlers included, by name)
//   site_visitors  one row per human visitor-day: a pseudonym that changes every day, and the page they landed on
//   classify(ua)   { cls, agent }: human, or which crawler it says it is (a claim: user agents can be faked)
//   summary()      what the admin Growth tab shows
// Search and AI crawlers can't be seen by JavaScript analytics (they don't run it), so this is the only place they show up.
const DAY = 864e5;

// Training crawlers collect pages to train models; search crawlers build the index an assistant answers from; user fetchers
// load a page because a person asked an assistant about it. Order matters: the first match wins.
const BOTS = [
  ['OAI-SearchBot', 'search', /OAI-SearchBot/i], ['ChatGPT-User', 'user', /ChatGPT-User/i], ['GPTBot', 'training', /GPTBot/i],
  ['Claude-SearchBot', 'search', /Claude-SearchBot/i], ['Claude-User', 'user', /Claude-User/i], ['ClaudeBot', 'training', /ClaudeBot|anthropic-ai/i],
  ['Perplexity-User', 'user', /Perplexity-User/i], ['PerplexityBot', 'search', /PerplexityBot/i],
  ['Googlebot', 'search', /Googlebot|Google-InspectionTool|GoogleOther/i], ['Bingbot', 'search', /bingbot|BingPreview/i],
  ['Applebot', 'search', /Applebot/i], ['DuckDuckBot', 'search', /DuckDuckBot/i], ['YandexBot', 'search', /YandexBot/i], ['Baiduspider', 'search', /Baiduspider/i],
  ['CCBot', 'training', /CCBot/i], ['Bytespider', 'training', /Bytespider/i], ['Meta-ExternalAgent', 'training', /meta-external(agent|fetcher)|FacebookBot/i],
  ['Amazonbot', 'training', /Amazonbot/i], ['Diffbot', 'training', /Diffbot/i], ['cohere-ai', 'training', /cohere-ai/i],
  ['Other crawler', 'other', /bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|slack|discord|telegram|curl|wget|python|node-fetch|axios|go-http|headless|monitor|uptime/i],
];
export const BOT_CLASSES = { training: 'Training', search: 'Search', user: 'Asked by a person', other: 'Other' };
export function classify(ua) {
  const s = String(ua || '');
  if (!s) return { cls: 'other', agent: 'No user agent' };
  for (const [agent, cls, re] of BOTS) if (re.test(s)) return { cls, agent };
  return { cls: 'human', agent: '' };
}

// Pages worth counting for people; crawlers are also counted on the machine-readable files agents read.
const AGENT_FILES = /^\/(llms\.txt|start\.md|skill\.md|robots\.txt|sitemap\.xml|docs\/llms\.txt|docs\/[a-z0-9-]+\.md)$/;
export const isAgentFile = (p) => AGENT_FILES.test(p);

const clean = (s, n, re = /[^a-z0-9_.\-]/g) => String(s || '').toLowerCase().replace(re, '').slice(0, n);
export const cleanCampaign = (s) => clean(s, 40);
// A landing path and a campaign in one cookie value: "/use-cases/crm~spring-launch".
export const FIRST_RE = /^\/[a-z0-9/_-]{0,80}~[a-z0-9_.-]{0,40}$/;
export const firstTouch = (path, campaign) => `${String(path).replace(/[^a-z0-9/_-]/gi, '').toLowerCase().slice(0, 81) || '/'}~${cleanCampaign(campaign)}`;
export function readFirst(v) {
  if (!FIRST_RE.test(String(v || ''))) return {};
  const [landing, campaign] = v.split('~');
  return { landing, ...(campaign ? { campaign } : {}) };
}

export function createTraffic({ db, now = Date.now }) {
  db.exec(`CREATE TABLE IF NOT EXISTS site_hits (
    day INTEGER NOT NULL, path TEXT NOT NULL, cls TEXT NOT NULL, agent TEXT NOT NULL, src TEXT NOT NULL, campaign TEXT NOT NULL, ref_host TEXT NOT NULL,
    n INTEGER NOT NULL, PRIMARY KEY (day, path, cls, agent, src, campaign, ref_host));
  CREATE TABLE IF NOT EXISTS site_visitors (
    day INTEGER NOT NULL, visitor TEXT NOT NULL, landing TEXT NOT NULL, src TEXT NOT NULL, campaign TEXT NOT NULL, ref_host TEXT NOT NULL,
    PRIMARY KEY (day, visitor));`);
  const hit = db.prepare(`INSERT INTO site_hits VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1`);
  const visitor = db.prepare('INSERT OR IGNORE INTO site_visitors VALUES (?, ?, ?, ?, ?, ?)');

  // One page or file was fetched. `who` is the day's pseudonym for this browser (humans only are kept as visitors).
  function record({ path, ua, src, campaign, refHost, who }) {
    const { cls, agent } = classify(ua);
    const day = Math.floor(now() / DAY), p = String(path).slice(0, 80), s = src || 'direct', c = cleanCampaign(campaign), r = clean(refHost, 60, /[^a-z0-9.\-]/g);
    if (cls === 'human' && isAgentFile(p)) return; // a person reading a raw file isn't a page view
    try {
      hit.run(day, p, cls, agent, s, c, r);
      if (cls === 'human' && who) visitor.run(day, who, p, s, c, r);
    } catch { /* counting never breaks a page */ }
  }
  function purge(beforeDay) { db.prepare('DELETE FROM site_hits WHERE day < ?').run(beforeDay); db.prepare('DELETE FROM site_visitors WHERE day < ?').run(beforeDay); }

  // What the Growth tab shows for the last `days` days. Signups come from the events table, which carries the landing page and campaign.
  function summary(days = 30) {
    const today = Math.floor(now() / DAY), from = today - days + 1;
    const all = (sql, ...a) => db.prepare(sql).all(...a).map((r) => ({ ...r })), one = (sql, ...a) => ({ ...db.prepare(sql).get(...a) });
    const visitorDays = (d) => one('SELECT COUNT(*) AS n FROM site_visitors WHERE day >= ?', d).n;
    const signups = all(`SELECT meta FROM events WHERE kind = 'signup' AND at >= ?`, from * DAY).map((e) => { try { return JSON.parse(e.meta || '{}'); } catch { return {}; } });
    const landing = new Map(), campaigns = new Map();
    for (const s of signups) {
      if (s.landing) landing.set(s.landing, (landing.get(s.landing) || 0) + 1);
      if (s.campaign) campaigns.set(s.campaign, (campaigns.get(s.campaign) || 0) + 1);
    }
    const pages = all(`SELECT landing AS page, COUNT(*) AS visitors FROM site_visitors WHERE day >= ? GROUP BY landing ORDER BY visitors DESC LIMIT 10`, from)
      .map((r) => ({ ...r, signups: landing.get(r.page) || 0 }));
    const sources = all(`SELECT src, COUNT(*) AS visitors FROM site_visitors WHERE day >= ? GROUP BY src ORDER BY visitors DESC`, from);
    const cam = all(`SELECT campaign, COUNT(*) AS visitors FROM site_visitors WHERE day >= ? AND campaign != '' GROUP BY campaign ORDER BY visitors DESC LIMIT 10`, from)
      .map((r) => ({ ...r, signups: campaigns.get(r.campaign) || 0 }));
    const refs = all(`SELECT ref_host AS host, COUNT(*) AS visitors FROM site_visitors WHERE day >= ? AND ref_host != '' GROUP BY ref_host ORDER BY visitors DESC LIMIT 8`, from);
    const bots = all(`SELECT agent, cls, SUM(n) AS hits, MAX(day) AS last_day FROM site_hits WHERE day >= ? AND cls != 'human' GROUP BY agent, cls ORDER BY hits DESC LIMIT 15`, from)
      .map((r) => ({ ...r, last: new Date(r.last_day * DAY).toISOString().slice(0, 10), files: all(`SELECT path, SUM(n) AS n FROM site_hits WHERE day >= ? AND agent = ? GROUP BY path ORDER BY n DESC LIMIT 3`, from, r.agent).map((f) => f.path) }));
    const views = one(`SELECT COALESCE(SUM(n), 0) AS n FROM site_hits WHERE day >= ? AND cls = 'human'`, from).n;
    const v7 = visitorDays(today - 6), v30 = visitorDays(from);
    return { days, visitor_days_7: v7, visitor_days_30: v30, page_views: views, signups: signups.length, pages, sources, campaigns: cam, referrers: refs, bots,
      since: one('SELECT MIN(day) AS d FROM site_hits').d == null ? null : new Date(one('SELECT MIN(day) AS d FROM site_hits').d * DAY).toISOString().slice(0, 10) };
  }
  return { record, purge, summary };
}
