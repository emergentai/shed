// Telemetry: what people do with Shed, and loud, rate-limited alerts when something breaks.
// Everything stays on this server: usage events go into the same SQLite file, request
// metrics are kept in memory and exposed in Prometheus format, and logs are JSON lines on
// stdout. Nothing is sent anywhere unless you set an alert email or webhook.
//
//   events   one row per thing a person did (signup, deploy, share...), never app data
//   metrics  counters and latency histograms, scraped from /metrics (a private port)
//   alerts   5xx errors, failed emails, crashes, a filling disk: to the admins' inbox
//            and/or a Slack or Discord webhook, at most once per 30 minutes per problem
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';

const DAY = 864e5;
const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
export const EVENT_KINDS = ['signup', 'login', 'deploy', 'share', 'invite', 'rollback', 'app_deleted', 'app_open', 'limit_hit', 'error', 'ai_connect', 'ai_disconnect', 'ai_publish', 'ai_tool_error', 'web_publish', 'entries_removed', 'entries_added', 'passkey_added', 'passkey_removed', 'site_visit'];

// A short, low-cardinality name for a request, for metrics and logs. Never includes ids, tokens or app names.
export function routeOf(host, baseHost, method, pathname, appsHost = baseHost) {
  const onPlatform = host === baseHost;
  const p = pathname;
  if (p.startsWith('/_shed/') && /\.(css|js|woff2|svg|png|ico)$/.test(p) && p !== '/_shed/sdk.js') return 'asset';
  if (onPlatform) {
    if (p === '/') return 'home';
    if (p === '/healthz') return 'health';
    if (p === '/mcp') return 'mcp';
    if (p.startsWith('/oauth/') || p.startsWith('/.well-known/')) return 'oauth';
    if (p === '/connect') return 'start';
    if (p.startsWith('/login') || p === '/logout' || p === '/auth/app' || p.startsWith('/api/auth/')) return 'auth';
    if (p === '/api/teams' || p.startsWith('/api/teams/')) return 'api_teams';
    if (p.startsWith('/teams/')) return 'team_settings';
    if (p === '/api/cli/login' || p === '/api/cli/poll') return 'api_cli_login';
    if (/^\/api\/apps\/[^/]+\/deploy$/.test(p)) return 'api_deploy';
    if (/^\/api\/apps\/[^/]+\/share$/.test(p)) return 'api_share';
    if (p.startsWith('/api/admin')) return 'api_admin';
    if (p.startsWith('/api/')) return 'api_other';
    if (p.startsWith('/docs')) return 'docs';
    if (p === '/admin' || p.startsWith('/admin/')) return 'admin';
    if (p.startsWith('/apps/')) return 'app_settings';
    if (['/start', '/start.md', '/skill.md', '/pricing'].includes(p)) return 'start';
    return 'platform_other';
  }
  if (!host.endsWith('.' + baseHost) && !host.endsWith('.' + appsHost)) return 'unknown_host';
  if (p === '/_shed/events') return 'app_events';
  if (p.startsWith('/_shed/db/')) return method === 'GET' ? 'app_data_read' : 'app_data_write';
  if (p.startsWith('/_shed/')) return 'app_shed';
  return 'app_page';
}

export function createTelemetry({ db, cfg }) {
  db.exec(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL,
    user_id TEXT, app_slug TEXT, meta TEXT);
  CREATE INDEX IF NOT EXISTS events_kind_at ON events (kind, at);
  CREATE INDEX IF NOT EXISTS events_user ON events (user_id, kind);`);
  const insert = db.prepare('INSERT INTO events (at, kind, user_id, app_slug, meta) VALUES (?, ?, ?, ?, ?)');
  // First run on a server that already has people: rebuild sign-ups and deploys from what the
  // database already knows, so the admin page starts with history instead of zeros.
  if (!db.prepare('SELECT 1 FROM events LIMIT 1').get() && db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
    db.exec(`INSERT INTO events (at, kind, user_id, meta) SELECT created_at, 'signup', id, '{"via":"before_telemetry"}' FROM users;
      INSERT INTO events (at, kind, user_id, app_slug, meta) SELECT v.created_at, 'deploy', u.id, v.app_slug,
        json_object('version', v.version, 'files', v.files, 'bytes', v.bytes, 'first', v.version = 1, 'backfilled', 1)
        FROM versions v JOIN users u ON u.email = v.created_by;`);
  }
  const now = cfg.now || Date.now;
  const started = now();

  // ------------------------------------------------------------------ logs
  // One JSON object per line, so Fly's log search (and anything else) can filter on fields.
  function log(level, msg, fields = {}) {
    try { cfg.logLine(JSON.stringify({ t: new Date(now()).toISOString(), level, msg, ...fields })); } catch { /* logging never breaks a request */ }
  }

  // ---------------------------------------------------------------- events
  function track(kind, { user, app, meta } = {}) {
    try {
      insert.run(now(), kind, user?.id || null, typeof app === 'string' ? app : app?.slug || null, meta ? JSON.stringify(meta) : null);
      counters.events[kind] = (counters.events[kind] || 0) + 1;
    } catch (e) { log('warn', 'telemetry: could not record event', { kind, error: e.message }); }
  }
  // A non-owner opening a shared app: once per person, app and day, so it measures reach, not reloads.
  const opened = new Map(); // `${day}:${user}:${slug}` -> true, cleared daily
  function appOpen(user, app, role) {
    const kind = !user ? 'anonymous' : role === 'owner' ? 'owner' : 'member';
    counters.appViews[kind] = (counters.appViews[kind] || 0) + 1;
    if (kind !== 'member') return;
    const day = Math.floor(now() / DAY);
    const key = `${day}:${user.id}:${app.slug}`;
    if (opened.has(key)) return;
    if (opened.size > 50000) opened.clear();
    opened.set(key, true);
    track('app_open', { user, app, meta: { role } });
  }

  // --------------------------------------------------------------- metrics
  const counters = { requests: new Map(), durations: new Map(), events: {}, appViews: {}, errors: 0, alerts: 0, alertFailures: 0 };
  // The last 24 hours of requests, a slot a minute, for the admin page's Infra tab. In memory: a restart starts it again.
  const minutes = new Map(); // minute -> { n, e4, e5, sum, max }
  function observe(route, status, seconds) {
    const m = Math.floor(now() / 60e3);
    let slot = minutes.get(m);
    if (!slot) {
      minutes.set(m, (slot = { n: 0, e4: 0, e5: 0, sum: 0, max: 0 }));
      for (const k of minutes.keys()) { if (k > m - 1440) break; minutes.delete(k); }
    }
    slot.n++; slot.sum += seconds; if (seconds > slot.max) slot.max = seconds;
    if (status >= 500) slot.e5++; else if (status >= 400) slot.e4++;
    const k = `${route}|${Math.floor(status / 100)}xx`;
    counters.requests.set(k, (counters.requests.get(k) || 0) + 1);
    let h = counters.durations.get(route);
    if (!h) counters.durations.set(route, (h = { buckets: BUCKETS.map(() => 0), sum: 0, count: 0 }));
    BUCKETS.forEach((b, i) => { if (seconds <= b) h.buckets[i]++; });
    h.sum += seconds; h.count++;
  }

  function prometheus(extra = {}) {
    const out = [];
    const metric = (name, type, help, lines) => { out.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, ...lines); };
    const lbl = (o) => '{' + Object.entries(o).map(([k, v]) => `${k}="${String(v).replace(/["\\\n]/g, '_')}"`).join(',') + '}';
    metric('shed_http_requests_total', 'counter', 'HTTP requests by route and status class.',
      [...counters.requests].map(([k, v]) => { const [route, status] = k.split('|'); return `shed_http_requests_total${lbl({ route, status })} ${v}`; }));
    metric('shed_http_request_duration_seconds', 'histogram', 'Time to the end of the response, by route.',
      [...counters.durations].flatMap(([route, h]) => [
        ...BUCKETS.map((b, i) => `shed_http_request_duration_seconds_bucket${lbl({ route, le: b })} ${h.buckets[i]}`),
        `shed_http_request_duration_seconds_bucket${lbl({ route, le: '+Inf' })} ${h.count}`,
        `shed_http_request_duration_seconds_sum${lbl({ route })} ${h.sum.toFixed(6)}`,
        `shed_http_request_duration_seconds_count${lbl({ route })} ${h.count}`,
      ]));
    metric('shed_events_total', 'counter', 'Usage events since this process started.', EVENT_KINDS.map((k) => `shed_events_total${lbl({ kind: k })} ${counters.events[k] || 0}`));
    metric('shed_app_views_total', 'counter', 'Requests for app pages, by who opened them.', ['owner', 'member', 'anonymous'].map((k) => `shed_app_views_total${lbl({ viewer: k })} ${counters.appViews[k] || 0}`));
    metric('shed_errors_total', 'counter', 'Server errors (5xx) since this process started.', [`shed_errors_total ${counters.errors}`]);
    metric('shed_alerts_total', 'counter', 'Alerts sent, and alerts that could not be delivered.', [`shed_alerts_total${lbl({ result: 'sent' })} ${counters.alerts}`, `shed_alerts_total${lbl({ result: 'failed' })} ${counters.alertFailures}`]);
    const totals = db.prepare(`SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM apps) AS apps, (SELECT COALESCE(SUM(n), 0) FROM record_stats) AS records`).get();
    for (const [k, v] of Object.entries(totals)) metric(`shed_${k}`, 'gauge', `Total ${k}.`, [`shed_${k} ${v}`]);
    const disk = diskUsage();
    if (disk) metric('shed_disk_used_ratio', 'gauge', 'Share of the data volume in use.', [`shed_disk_used_ratio ${disk.ratio.toFixed(4)}`]);
    if (disk?.files) metric('shed_disk_files_ratio', 'gauge', 'Share of the data volume\'s file slots (inodes) in use.', [`shed_disk_files_ratio ${disk.files.toFixed(4)}`]);
    for (const [k, v] of Object.entries(extra)) metric(`shed_${k}`, 'gauge', k.replace(/_/g, ' ') + '.', [`shed_${k} ${v}`]);
    const mem = process.memoryUsage();
    metric('process_resident_memory_bytes', 'gauge', 'Resident memory.', [`process_resident_memory_bytes ${mem.rss}`]);
    metric('process_uptime_seconds', 'gauge', 'Seconds since this process started.', [`process_uptime_seconds ${Math.round((now() - started) / 1000)}`]);
    return out.join('\n') + '\n';
  }

  // ---------------------------------------------------------------- alerts
  const lastAlert = new Map(); // key -> { at, suppressed }
  const THROTTLE = cfg.alertThrottleMs ?? 30 * 60e3;
  async function alert(key, title, details = {}) {
    log('alert', title, { key, ...details });
    const prev = lastAlert.get(key);
    if (prev && now() - prev.at < THROTTLE) { prev.suppressed++; return false; }
    const suppressed = prev?.suppressed || 0;
    lastAlert.set(key, { at: now(), suppressed: 0 });
    const host = cfg.baseHost;
    const lines = [`${title}`, '', ...Object.entries(details).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`),
      ...(suppressed ? ['', `${suppressed} more like this since the last alert.`] : []), '', `Server: ${host} · ${new Date(now()).toISOString()}`, `Usage and recent errors: ${cfg.proto}//${host}/admin`];
    await deliver(`[Shed alert] ${title}`, '🚨 ' + lines.join('\n'), key);
    return true;
  }
  // To the same inboxes and webhook as alerts: the message as written, without the throttle (feedback, for one).
  async function deliver(subject, text, key) {
    const jobs = [];
    if (cfg.alertWebhook) {
      jobs.push(fetch(cfg.alertWebhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, content: text.slice(0, 1900) }), signal: AbortSignal.timeout(5000) })
        .then((r) => { if (!r.ok) throw new Error('webhook ' + r.status); }));
    }
    for (const to of cfg.alertEmails || []) jobs.push(Promise.resolve(cfg.sendEmail({ to, subject, text: text.replace(/^🚨 /, ''), link: '', cfg, kind: 'alert' })));
    const results = await Promise.allSettled(jobs);
    for (const r of results) {
      if (r.status === 'fulfilled') counters.alerts++;
      else { counters.alertFailures++; log('error', 'alert could not be delivered', { key, error: String(r.reason?.message || r.reason) }); }
    }
  }
  const notify = (subject, text) => deliver(subject, text, 'notify');

  // A 5xx: log it with its stack, record it, and alert. The key groups repeats of the same failure.
  function serverError(err, { route, method, status = 500, user, app } = {}) {
    counters.errors++;
    const message = String(err?.message || err).split('\n')[0].slice(0, 300);
    log('error', message, { route, method, status, stack: err?.stack?.split('\n').slice(0, 8).join('\n') });
    track('error', { user, app, meta: { route, method, status, message } });
    // The alert key groups repeats: ids, temp paths and numbers vary between requests, so they don't count.
    const shape = message.replace(/'[^']*'|"[^"]*"/g, '…').replace(/[0-9a-f]{8}-[0-9a-f-]{27}|\d+/gi, '#').slice(0, 80);
    alert(`5xx:${route}:${shape}`, `${status} on ${route}: ${message}`, { route, method, status, ...(app ? { app: typeof app === 'string' ? app : app.slug } : {}) }).catch(() => {});
  }

  // ------------------------------------------------------------- disk check
  function diskUsage() {
    try {
      const s = fs.statfsSync(cfg.dataDir);
      const total = s.blocks * s.bsize;
      // Small files can use up a disk's file slots (inodes) long before its bytes.
      return total ? { ratio: 1 - (s.bavail * s.bsize) / total, files: s.files ? 1 - s.ffree / s.files : 0, freeBytes: s.bavail * s.bsize, totalBytes: total } : null;
    } catch { return null; }
  }
  function checkDisk() {
    const d = diskUsage();
    if (d && d.ratio >= (cfg.diskAlertRatio ?? 0.8)) {
      alert('disk', `The data volume is ${Math.round(d.ratio * 100)}% full`, { free: `${(d.freeBytes / 1048576).toFixed(0)} MB of ${(d.totalBytes / 1048576).toFixed(0)} MB`, fix: 'Extend it: fly volumes extend <id> -s <GB>' }).catch(() => {});
    }
    return d;
  }

  // ------------------------------------------------------------------ usage
  // The numbers on /admin: growth, activity, activation, limits and recent errors.
  function usage({ days = 14 } = {}) {
    const t = now();
    const q = (sql, ...a) => db.prepare(sql).all(...a);
    const one = (sql, ...a) => db.prepare(sql).get(...a);
    const since = (ms) => t - ms;
    const ACTIVE = "('deploy','share','invite','rollback','app_open','login')";
    const count = (kind, ms) => one('SELECT COUNT(*) AS n FROM events WHERE kind = ? AND at >= ?', kind, since(ms)).n;
    const active = (ms) => one(`SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE kind IN ${ACTIVE} AND user_id IS NOT NULL AND at >= ?`, since(ms)).n;

    // Activation for people who signed up in the last 30 days: did they deploy, share, and did anyone else open their app?
    const cohort = `SELECT user_id FROM events WHERE kind = 'signup' AND at >= ${since(30 * DAY)}`;
    const funnel = {
      signed_up: one(`SELECT COUNT(*) AS n FROM (${cohort})`).n,
      deployed: one(`SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE kind = 'deploy' AND user_id IN (${cohort})`).n,
      shared: one(`SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE kind = 'share' AND user_id IN (${cohort})`).n,
      opened_by_someone_else: one(`SELECT COUNT(DISTINCT a.owner_id) AS n FROM events e JOIN apps a ON a.slug = e.app_slug
        WHERE e.kind = 'app_open' AND e.user_id != a.owner_id AND a.owner_id IN (${cohort})`).n,
    };
    // Median minutes from sign-up to first deploy, for that cohort.
    const ttfd = q(`SELECT (MIN(d.at) - s.at) / 60000.0 AS m FROM events s JOIN events d ON d.user_id = s.user_id AND d.kind = 'deploy'
      WHERE s.kind = 'signup' AND s.at >= ? GROUP BY s.user_id ORDER BY m`, since(30 * DAY)).map((r) => r.m);

    const dayStart = Math.floor(t / DAY) * DAY;
    const daily = [];
    for (let i = days - 1; i >= 0; i--) {
      const from = dayStart - i * DAY, to = from + DAY;
      const row = one(`SELECT
        SUM(kind = 'signup') AS signups, SUM(kind = 'deploy') AS deploys, SUM(kind = 'share') AS shares,
        SUM(kind = 'app_open') AS opens, SUM(kind = 'error') AS errors, SUM(kind = 'limit_hit') AS limits,
        COUNT(DISTINCT CASE WHEN kind IN ${ACTIVE} THEN user_id END) AS active
        FROM events WHERE at >= ? AND at < ?`, from, to);
      daily.push({ day: new Date(from).toISOString().slice(0, 10), ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v || 0])) });
    }
    const disk = diskUsage();
    return {
      generated_at: new Date(t).toISOString(),
      totals: one(`SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM apps) AS apps,
        (SELECT COALESCE(SUM(n), 0) FROM record_stats) AS records, (SELECT COUNT(DISTINCT owner_id) FROM apps) AS publishers`),
      signups: { day: count('signup', DAY), week: count('signup', 7 * DAY), month: count('signup', 30 * DAY) },
      active_users: { day: active(DAY), week: active(7 * DAY), month: active(30 * DAY) },
      deploys: { day: count('deploy', DAY), week: count('deploy', 7 * DAY) },
      errors: { day: count('error', DAY), week: count('error', 7 * DAY) },
      funnel,
      median_minutes_to_first_deploy: ttfd.length ? Math.round(ttfd[Math.floor(ttfd.length / 2)] * 10) / 10 : null,
      daily,
      limits_hit: q(`SELECT json_extract(meta, '$.limit') AS limit_name, COUNT(*) AS n, COUNT(DISTINCT user_id) AS people FROM events
        WHERE kind = 'limit_hit' AND at >= ? GROUP BY limit_name ORDER BY n DESC`, since(7 * DAY)),
      top_apps: q(`SELECT e.app_slug AS app, COUNT(*) AS opens, COUNT(DISTINCT e.user_id) AS people FROM events e
        WHERE e.kind = 'app_open' AND e.at >= ? AND e.app_slug IN (SELECT slug FROM apps) GROUP BY e.app_slug ORDER BY people DESC, opens DESC LIMIT 10`, since(7 * DAY)),
      recent_signups: q(`SELECT e.at, u.email, json_extract(e.meta, '$.via') AS via,
        (SELECT COUNT(*) FROM apps a WHERE a.owner_id = u.id) AS apps FROM events e JOIN users u ON u.id = e.user_id
        WHERE e.kind = 'signup' ORDER BY e.at DESC LIMIT 15`),
      recent_errors: q(`SELECT e.at, e.app_slug AS app, json_extract(e.meta, '$.route') AS route, json_extract(e.meta, '$.status') AS status,
        json_extract(e.meta, '$.message') AS message, e.user_id, u.email FROM events e LEFT JOIN users u ON u.id = e.user_id
        WHERE e.kind = 'error' ORDER BY e.at DESC LIMIT 30`),
      disk: disk && { used_ratio: Math.round(disk.ratio * 1000) / 1000, free_mb: Math.round(disk.freeBytes / 1048576) },
      uptime_seconds: Math.round((t - started) / 1000),
    };
  }

  // ---------------------------------------------------------------- infra
  // How the server itself is doing: a sample of the process every minute (memory, CPU, event-loop delay),
  // plus requests by route and by minute, the database and what's stored. Kept in memory for 24 hours.
  const loop = monitorEventLoopDelay({ resolution: 20 }); loop.enable();
  const samples = [];
  let lastCpu = process.cpuUsage(), lastAt = now();
  function sample() {
    const t = now(), cpu = process.cpuUsage(lastCpu), mem = process.memoryUsage();
    const cpuPct = t > lastAt ? Math.round(((cpu.user + cpu.system) / 1000 / (t - lastAt)) * 1000) / 10 : 0;
    lastCpu = process.cpuUsage(); lastAt = t;
    samples.push({ t, rss: mem.rss, heap: mem.heapUsed, cpu: cpuPct, loop_p99_ms: Math.round(loop.percentile(99) / 1e4) / 100, load: os.loadavg()[0] });
    loop.reset();
    while (samples.length > 1440) samples.shift();
    return samples.at(-1);
  }
  const sampler = setInterval(sample, 60e3); sampler.unref();
  const fileSize = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
  // An upper bound for a percentile in milliseconds, from a histogram's buckets; 10001 means over 10 s.
  function quantile(h, q) {
    if (!h?.count) return null;
    const target = h.count * q;
    for (let i = 0; i < BUCKETS.length; i++) if (h.buckets[i] >= target) return BUCKETS[i] * 1000;
    return 10001;
  }
  function infra(extra = {}) {
    const t = now(), mem = process.memoryUsage(), latest = samples.at(-1) || sample();
    const q = (sql, ...a) => db.prepare(sql).all(...a);
    const one = (sql, ...a) => db.prepare(sql).get(...a);
    const has = (tbl) => !!one("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", tbl);
    // Requests by route since this process started.
    const routes = new Map();
    for (const [k, v] of counters.requests) {
      const [route, cls] = k.split('|');
      const r = routes.get(route) || { route, n: 0, e4: 0, e5: 0 };
      r.n += v; if (cls === '4xx') r.e4 += v; if (cls === '5xx') r.e5 += v;
      routes.set(route, r);
    }
    let all = { buckets: BUCKETS.map(() => 0), sum: 0, count: 0 };
    for (const [route, h] of counters.durations) {
      const r = routes.get(route); if (r) Object.assign(r, { avg_ms: h.count ? Math.round((h.sum / h.count) * 1e4) / 10 : null, p50_ms: quantile(h, 0.5), p95_ms: quantile(h, 0.95) });
      all = { buckets: all.buckets.map((b, i) => b + h.buckets[i]), sum: all.sum + h.sum, count: all.count + h.count };
    }
    // Per minute for the last hour, per hour for the last day.
    const m0 = Math.floor(t / 60e3);
    const perMinute = Array.from({ length: 60 }, (_, i) => { const m = m0 - 59 + i, s = minutes.get(m); return { t: m * 60e3, n: s?.n || 0, e4: s?.e4 || 0, e5: s?.e5 || 0, avg_ms: s?.n ? Math.round((s.sum / s.n) * 1e4) / 10 : 0, max_ms: s ? Math.round(s.max * 1e4) / 10 : 0 }; });
    const perHour = Array.from({ length: 24 }, (_, i) => {
      const from = m0 - (24 - i) * 60 + 1; const o = { t: from * 60e3, n: 0, e4: 0, e5: 0, sum: 0 };
      for (let m = from; m < from + 60; m++) { const s = minutes.get(m); if (s) { o.n += s.n; o.e4 += s.e4; o.e5 += s.e5; o.sum += s.sum; } }
      return { t: o.t, n: o.n, e4: o.e4, e5: o.e5, avg_ms: o.n ? Math.round((o.sum / o.n) * 1e4) / 10 : 0 };
    });
    const last = (k) => perMinute.slice(-k).reduce((a, m) => ({ n: a.n + m.n, e5: a.e5 + m.e5 }), { n: 0, e5: 0 });
    const dbFile = path.join(cfg.dataDir || '.', 'shed.db');
    const tables = ['users', 'apps', 'versions', 'members', 'record_stats', 'events', 'sessions', 'teams', 'feedback', 'visits', 'files']
      .filter(has).map((name) => ({ name, rows: one(`SELECT COUNT(*) AS n FROM ${name}`).n }));
    const page = one('PRAGMA page_size').page_size, pages = one('PRAGMA page_count').page_count, free = one('PRAGMA freelist_count').freelist_count;
    const disk = diskUsage();
    return {
      generated_at: new Date(t).toISOString(),
      process: { started_at: new Date(started).toISOString(), uptime_seconds: Math.round((t - started) / 1000), node: process.version, pid: process.pid,
        rss: mem.rss, heap_used: mem.heapUsed, heap_total: mem.heapTotal, external: mem.external, cpu_pct: latest.cpu, loop_p99_ms: latest.loop_p99_ms },
      host: { hostname: os.hostname(), platform: `${os.platform()} ${os.arch()}`, cpus: os.cpus().length, load: os.loadavg().map((x) => Math.round(x * 100) / 100), total_mem: os.totalmem(), free_mem: os.freemem() },
      disk: disk && { used_ratio: Math.round(disk.ratio * 1000) / 1000, files_ratio: Math.round((disk.files || 0) * 1000) / 1000, free_bytes: disk.freeBytes, total_bytes: disk.totalBytes },
      database: { file_bytes: fileSize(dbFile), wal_bytes: fileSize(dbFile + '-wal'), used_bytes: (pages - free) * page, free_pages_bytes: free * page, tables },
      storage: {
        deployed_bytes: one('SELECT COALESCE(SUM(bytes), 0) AS n FROM versions').n,
        live_bytes: one('SELECT COALESCE(SUM(v.bytes), 0) AS n FROM versions v JOIN apps a ON a.slug = v.app_slug AND a.current_version = v.version').n,
        data_bytes: one('SELECT COALESCE(SUM(bytes), 0) AS n FROM record_stats').n,
        file_bytes: has('files') ? one('SELECT COALESCE(SUM(size), 0) AS n FROM files').n : null,
        top_apps: q(`SELECT a.slug, u.email AS owner, (SELECT COALESCE(SUM(bytes), 0) FROM versions v WHERE v.app_slug = a.slug) AS deployed_bytes,
            (SELECT COUNT(*) FROM versions v WHERE v.app_slug = a.slug) AS versions,
            (SELECT COALESCE(SUM(bytes), 0) FROM record_stats r WHERE r.app_slug = a.slug) AS data_bytes,
            (SELECT COALESCE(SUM(n), 0) FROM record_stats r WHERE r.app_slug = a.slug) AS records${has('files') ? ', (SELECT COALESCE(SUM(size), 0) FROM files f WHERE f.app_slug = a.slug) AS file_bytes' : ''}
          FROM apps a JOIN users u ON u.id = a.owner_id ORDER BY deployed_bytes + data_bytes DESC LIMIT 12`),
      },
      requests: {
        total: all.count, e4: [...routes.values()].reduce((a, r) => a + r.e4, 0), e5: [...routes.values()].reduce((a, r) => a + r.e5, 0),
        avg_ms: all.count ? Math.round((all.sum / all.count) * 1e4) / 10 : null, p50_ms: quantile(all, 0.5), p95_ms: quantile(all, 0.95),
        per_min_5: Math.round((last(5).n / 5) * 10) / 10, last_hour: last(60),
        routes: [...routes.values()].sort((a, b) => b.n - a.n), per_minute: perMinute, per_hour: perHour,
      },
      samples: samples.map((x) => ({ ...x })),
      app_views: { ...counters.appViews },
      events_since_start: { ...counters.events },
      alerts: { sent: counters.alerts, failed: counters.alertFailures },
      ...extra,
    };
  }
  function stop() { clearInterval(sampler); loop.disable(); }

  function purge(keepDays = 400) { db.prepare('DELETE FROM events WHERE at < ?').run(now() - keepDays * DAY); }

  return { log, track, appOpen, observe, prometheus, alert, notify, serverError, checkDisk, diskUsage, usage, infra, purge, stop, counters };
}
