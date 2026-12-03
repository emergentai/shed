// The Shed server: one process that hosts many small apps.
//
//   platform host   (e.g. shed.example.com)       login, dashboard, API
//   app hosts       (e.g. standup.shed.example.com) each app on its own origin
//
// Each app gets its own subdomain so that one app's code can never read
// another app's cookies or the platform session. Identity reaches an app
// through a one-time code handed from the platform to the app origin.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash, createHmac, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore, rank, token, signinAllows } from './store.js';
import * as pages from './pages.js';
import { docsPage, docsMarkdown, llmsTxt } from './docs.js';
import { startMarkdown, skillMarkdown } from './start.js';
import { createTelemetry, routeOf } from './telemetry.js';
import { adminPage } from './admin.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SDK_DIR = path.join(HERE, '..', 'sdk');
const SDK = fs.readFileSync(path.join(SDK_DIR, 'shed.js'));
const DEMO_DIR = path.join(HERE, '..', 'site', 'demos');
// Public, cacheable design assets served on every host, so apps and Shed's own pages share one look.
const ASSETS = new Map([
  ['/_shed/kit.css', { body: fs.readFileSync(path.join(SDK_DIR, 'kit.css')), type: 'text/css; charset=utf-8', cache: 'public, max-age=300' }],
  ...fs.readdirSync(path.join(SDK_DIR, 'fonts')).map((f) => [`/_shed/fonts/${f}`, {
    body: fs.readFileSync(path.join(SDK_DIR, 'fonts', f)),
    type: f.endsWith('.woff2') ? 'font/woff2' : 'text/plain; charset=utf-8',
    cache: 'public, max-age=604800',
  }]),
  // Screenshots for the landing page's demo shelf.
  ...(fs.existsSync(DEMO_DIR) ? fs.readdirSync(DEMO_DIR).filter((f) => f.endsWith('.jpg')).map((f) => [`/_shed/demos/${f}`, {
    body: fs.readFileSync(path.join(DEMO_DIR, f)), type: 'image/jpeg', cache: 'public, max-age=86400',
  }]) : []),
]);
function serveAsset(res, p) {
  const a = ASSETS.get(p);
  if (!a) return false;
  send(res, 200, a.body, { 'Content-Type': a.type, 'Cache-Control': a.cache, 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' });
  return true;
}

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const RESERVED = new Set(['www', 'api', 'app', 'apps', 'admin', 'login', 'auth', 'static', 'mail', 'shed']);
const NAME_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MEMBER_ROLES = ['none', 'viewer', 'editor', 'owner'];
const ACCESS_ROLES = ['none', 'viewer', 'editor'];

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
};

// A short code shown in the terminal and on the approval page, so people approve
// only the terminal in front of them. Derived from the device code; never stored.
export function deviceWords(deviceCode) {
  const h = createHash('sha256').update('shed-device:' + deviceCode).digest();
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const s = [...h.subarray(0, 8)].map((b) => A[b % 32]).join('');
  return s.slice(0, 4) + '-' + s.slice(4);
}

const LOGIN_HELP = {
  400: 'That doesn\'t look like a full email address. Check it and try again.',
  403: 'This Shed is invite-only, and that address isn\'t on the list. If someone shared an app with you, use the address they shared it with, or ask them to add you.',
  429: 'That\'s five links in ten minutes. Use the newest email, or wait a few minutes and try again.',
};

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createShed(opts = {}) {
  const base = new URL(opts.baseUrl || `http://localhost:${opts.port || 8080}`);
  const cfg = {
    dataDir: path.resolve(opts.dataDir || './shed-data'),
    baseHost: base.host.toLowerCase(),
    // Domains this Shed used to live on: pages and apps redirect here, the API and health check still answer.
    legacyHosts: (opts.legacyHosts || []).map((h) => String(h).trim().toLowerCase()).filter(Boolean),
    proto: base.protocol,
    secure: base.protocol === 'https:',
    orgDomain: (opts.orgDomain || '').toLowerCase() || null,
    dev: !!opts.dev,
    maxDeployBytes: opts.maxDeployBytes || 50 * 1024 * 1024,
    maxFiles: opts.maxFiles || 2000,
    maxRecordBytes: 256 * 1024,
    maxRecordsPerApp: opts.maxRecordsPerApp || 50000,
    maxDataBytesPerApp: opts.maxDataBytesPerApp || 100 * 1024 * 1024,
    keepVersions: opts.keepVersions || 20,
    allowedEmails: opts.allowedEmails || null, // optional (email) => boolean, for invite-only servers
    sendEmail: opts.sendEmail || defaultSendEmail,
    log: opts.log || ((...a) => console.log(...a)),
    // Behind a proxy (e.g. Fly's "fly-client-ip"), the header that carries the visitor's IP. Unset: the socket address.
    clientIpHeader: (opts.clientIpHeader || '').toLowerCase() || null,
    maxStreamsPerIp: opts.maxStreamsPerIp || 8,
    maxStreams: opts.maxStreams || 150,
    // Cloud Free: when set, anyone may sign up and publish within these limits (see plans.js).
    freePlan: opts.freePlan || null,
    admins: opts.adminEmails || null, // optional (email) => boolean: may delete any app, to take down abuse
    contact: opts.contact || 'https://emergentai.ca',
    // Telemetry: JSON log lines, and where alerts go (admin inboxes and/or a Slack or Discord webhook).
    logLine: opts.logLine || opts.log || ((line) => console.log(line)),
    alertEmails: opts.alertEmails || [],
    alertWebhook: opts.alertWebhook || null,
    requestLog: opts.requestLog ?? true,
  };
  fs.mkdirSync(path.join(cfg.dataDir, 'apps'), { recursive: true });
  const store = openStore(path.join(cfg.dataDir, 'shed.db'));
  const tel = createTelemetry({ db: store.db, cfg });
  tel.checkDisk();
  const subscribers = new Map(); // slug -> Map<res, anonymous?>
  const hits = new Map(); // rate-limit key -> [timestamps]
  const streamsByIp = new Map(); // ip -> open live-update streams
  let streamCount = 0;
  // Anonymous visitors to public apps never see members' emails: each becomes a stable pseudonym.
  const pseudoKey = randomBytes(32);
  const pseudonym = (email) => email ? 'person-' + createHmac('sha256', pseudoKey).update(email).digest('hex').slice(0, 8) : email;
  const redactRecord = (r) => r && { ...r, _meta: { ...r._meta, created_by: pseudonym(r._meta.created_by), updated_by: pseudonym(r._meta.updated_by) } };
  const redactEvent = (e) => ({ ...e, by: pseudonym(e.by), ...(e.record ? { record: redactRecord(e.record) } : {}) });

  const clientIp = (req) => String((cfg.clientIpHeader && req.headers[cfg.clientIpHeader]) || req.socket.remoteAddress || '').split(',')[0].trim();
  function limit(key, max, windowMs, message) {
    const recent = (hits.get(key) || []).filter((t) => t > Date.now() - windowMs);
    if (recent.length >= max) throw new HttpError(429, message);
    hits.set(key, [...recent, Date.now()]);
  }
  // Expired sign-in links, device codes, handoff codes and sessions are deleted, and old rate-limit entries dropped.
  const sweep = setInterval(() => {
    store.purgeExpired();
    tel.purge();
    tel.checkDisk();
    const cutoff = Date.now() - 60 * 60e3;
    for (const [k, v] of hits) if (!v.some((t) => t > cutoff)) hits.delete(k);
  }, 10 * 60e3);
  sweep.unref();

  const limitHit = (limit, user, app, status, message) => { tel.track('limit_hit', { user, app, meta: { limit } }); return new HttpError(status, message); };
  const platformUrl = (p = '/') => `${cfg.proto}//${cfg.baseHost}${p}`;
  const appUrl = (slug, p = '/') => `${cfg.proto}//${slug}.${cfg.baseHost}${p}`;
  const appDir = (slug) => path.join(cfg.dataDir, 'apps', slug);

  // ---------------------------------------------------------------- plans
  // 'free' (Cloud Free limits), 'team' (the server's limits) or 'self-hosted' (no plans at all).
  function planFor(user) {
    if (!cfg.freePlan) return 'self-hosted';
    if (!user) return 'team'; // an app whose creator is gone keeps the server's limits
    if (user.plan) return user.plan;
    return cfg.allowedEmails?.(user.email) ? 'team' : 'free';
  }
  function limitsFor(user) {
    const f = cfg.freePlan;
    if (planFor(user) === 'free') {
      return { apps: f.apps, deployBytes: f.deploy_mb * 1024 * 1024, recordsPerApp: f.records, dataBytesPerApp: f.data_mb * 1024 * 1024, keepVersions: f.versions };
    }
    return { apps: Infinity, deployBytes: cfg.maxDeployBytes, recordsPerApp: cfg.maxRecordsPerApp, dataBytesPerApp: cfg.maxDataBytesPerApp, keepVersions: cfg.keepVersions };
  }
  function planInfo(user) {
    const plan = planFor(user);
    const l = limitsFor(user);
    const mb = (b) => Math.round(b / 1024 / 1024);
    return {
      name: plan, label: { free: 'Cloud Free', team: 'Cloud (no limits)', 'self-hosted': 'Self-hosted' }[plan] || plan,
      limits: { apps: Number.isFinite(l.apps) ? l.apps : null, deploy_mb: mb(l.deployBytes), records_per_app: l.recordsPerApp, data_mb_per_app: mb(l.dataBytesPerApp), versions: l.keepVersions },
      usage: { apps: store.appsOwnedBy(user.id) },
      ...(plan === 'free' ? { upgrade_url: platformUrl('/pricing') } : {}),
    };
  }
  const freeNote = (user) => planFor(user) === 'free' ? ` Need more? ${platformUrl('/pricing')}` : '';

  function cookie(name, value, maxAgeSec) {
    return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${cfg.secure ? '; Secure' : ''}`;
  }

  // ------------------------------------------------------------------ platform
  async function platform(req, res, url) {
    const p = url.pathname;
    if (serveAsset(res, p)) return;
    const webUser = store.sessionUser(cookies(req).shed_session, 'web');

    if (p === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
      // The dashboard's data goes in the page, so it paints complete instead of a placeholder that fills in.
      return html(res, 200, webUser ? pages.dashboard(webUser, cfg, { onboarding: onboardingFor(webUser), apps: appsFor(webUser) }) : pages.home(cfg));
    }
    // An app's settings page. The page loads the app over the API, which does the access check.
    const appPath = p.match(/^\/apps\/([^/]+)\/?$/);
    if (appPath && SLUG_RE.test(appPath[1]) && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!webUser) return redirect(res, '/login?next=' + encodeURIComponent(p));
      return html(res, 200, pages.appPage(webUser, cfg, appPath[1]));
    }
    // Sign-in that starts from an app link names the app, so people know why they're here.
    const appFor = appFromNext;
    if (p === '/login' && req.method === 'GET') {
      const next = safeNext(url.searchParams.get('next'));
      return html(res, 200, pages.login(next, { appName: appFor(next) }));
    }
    if (p === '/login' && req.method === 'POST') {
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      const email = normEmail(form.get('email'));
      const next = safeNext(form.get('next'));
      try {
        const { link } = await startLogin(email, clientIp(req), { next });
        return html(res, 200, pages.sent(email, cfg.dev ? link : null, appFor(next)));
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        // Keep the person on the form, with what they typed and what to do next.
        return html(res, e.status, pages.login(next, { appName: appFor(next), email: form.get('email') || '', error: LOGIN_HELP[e.status] || e.message }));
      }
    }
    // GET only shows a confirm button, so link scanners in mail clients cannot
    // burn the token, and a terminal sign-in is approved deliberately.
    if (p === '/login/verify' && req.method === 'GET') {
      const t = url.searchParams.get('token') || '';
      const row = store.peekLoginToken(t);
      if (!row) return html(res, 400, pages.message('That sign-in link has expired or was already used.', '/login'));
      const next = safeNext(url.searchParams.get('next'));
      return html(res, 200, pages.confirm(t, next, row, row.device_code ? deviceWords(row.device_code) : null, appFromNext(next)));
    }
    if (p === '/login/verify' && req.method === 'POST') {
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      url.searchParams.set('next', form.get('next') || '/');
      const row = store.consumeLoginToken(form.get('token'));
      if (!row) return html(res, 400, pages.message('That sign-in link has expired or was already used.', '/login'));
      const isNew = !store.userByEmail(row.email);
      const user = store.ensureUser(row.email);
      const via = row.device_code ? 'cli' : appFromNext(form.get('next') || '') ? 'app_link' : 'web';
      if (isNew) tel.track('signup', { user, meta: { via } });
      tel.track('login', { user, meta: { via } });
      const t = store.createSession(user.id, 'web');
      res.setHeader('Set-Cookie', cookie('shed_session', t, 30 * 86400));
      if (row.device_code) {
        store.approveDevice(row.device_code, row.email, store.createSession(user.id, 'cli', null, 365 * 864e5));
        return html(res, 200, pages.terminalDone(user));
      }
      return redirect(res, safeNext(url.searchParams.get('next')));
    }
    if (p === '/logout' && req.method === 'POST') {
      store.deleteSession(cookies(req).shed_session);
      // App sessions live on other origins, so their cookies can't be cleared from here.
      // End them on the server instead; any browser still signed in to Shed gets a new one silently.
      if (webUser) store.deleteSessionsFor(webUser.id, 'app');
      res.setHeader('Set-Cookie', cookie('shed_session', '', 0));
      return redirect(res, '/');
    }
    // Hand the signed-in identity to an app origin with a one-time code.
    if (p === '/auth/app' && req.method === 'GET') {
      const slug = url.searchParams.get('app') || '';
      const next = safeNext(url.searchParams.get('next'));
      const app = store.app(slug);
      // The quiet check a public app makes on its first page load: not signed in to Shed means
      // straight back to the app, as a visitor, rather than a sign-in page they didn't ask for.
      if (!webUser && app && url.searchParams.get('quiet') === '1' && app.public_role !== 'none') return redirect(res, appUrl(slug, next));
      if (!webUser) return redirect(res, '/login?next=' + encodeURIComponent(url.pathname + url.search));
      if (!app) return html(res, 404, pages.message('No such app.'));
      const code = store.createAppCode(webUser.id, slug);
      return redirect(res, appUrl(slug, `/_shed/callback?code=${code}&next=${encodeURIComponent(next)}`));
    }
    // For uptime checks and Fly: the database answers and the disk isn't full.
    if (p === '/healthz' && (req.method === 'GET' || req.method === 'HEAD')) {
      let ok = true, db = 'ok';
      try { store.db.prepare('SELECT 1').get(); } catch (e) { ok = false; db = e.message; }
      const disk = tel.diskUsage();
      if (disk && disk.ratio > 0.97) ok = false;
      return send(res, ok ? 200 : 503, JSON.stringify({ ok, db, disk_used: disk ? Math.round(disk.ratio * 100) / 100 : null }), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    }
    if (p === '/admin' && req.method === 'GET') {
      if (!webUser) return redirect(res, '/login?next=/admin');
      if (!cfg.admins?.(webUser.email)) return html(res, 404, pages.message('Not found.'));
      return html(res, 200, adminPage(tel.usage({ days: 14 }), webUser, cfg));
    }
    if (p.startsWith('/api/')) return api(req, res, url, webUser);
    // Getting started: a page for people, and the same steps written for coding agents.
    if (p === '/start' && req.method === 'GET') return html(res, 200, pages.start(cfg, webUser));
    if (p === '/start.md' && req.method === 'GET') return send(res, 200, startMarkdown(cfg), { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    if (p === '/skill.md' && req.method === 'GET') return send(res, 200, skillMarkdown(cfg), { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    if (p === '/pricing' && req.method === 'GET') return html(res, 200, pages.pricing(cfg, webUser));
    if ((p === '/docs' || p.startsWith('/docs/')) && req.method === 'GET') {
      const slug = p.slice('/docs'.length).replace(/^\/|\/$/g, '');
      if (slug === 'llms.txt') return send(res, 200, llmsTxt(platformUrl('').replace(/\/$/, '')), { 'Content-Type': 'text/plain; charset=utf-8' });
      if (slug.endsWith('.md')) {
        const md = docsMarkdown(slug.slice(0, -3));
        if (md) return send(res, 200, md, { 'Content-Type': 'text/markdown; charset=utf-8' });
      }
      const page = docsPage(slug, webUser);
      if (page) return html(res, 200, page);
    }
    return html(res, 404, pages.message('Not found.'));
  }

  // Every check runs before anything is stored or sent, so refused attempts cost nothing.
  async function startLogin(email, ip, { next = '/', device = false } = {}) {
    if (!email) throw new HttpError(400, 'A valid email is required.');
    // Invite-only servers: allowed people may publish; anyone an app was shared with may still sign in to open it.
    const linkApp = store.app(appFromNext(next));
    const openToSignedIn = signinAllows(linkApp, email);
    if (!cfg.freePlan && cfg.allowedEmails && !cfg.allowedEmails(email) && !store.isMemberAnywhere(email) && !openToSignedIn) throw new HttpError(403, 'This server is invite-only.');
    limit('login-email:' + email, 5, 10 * 60e3, 'Too many sign-in emails. Try again in a few minutes.');
    limit('login-ip:' + ip, 20, 10 * 60e3, 'Too many sign-in emails. Try again in a few minutes.');
    const deviceCode = device ? store.createDevice(email) : null;
    const t = store.createLoginToken(email, deviceCode);
    const link = platformUrl(`/login/verify?token=${t}&next=${encodeURIComponent(next)}`);
    await cfg.sendEmail({ to: email, subject: 'Sign in to Shed', text: `Sign in to Shed:\n\n${link}\n\nThis link expires in 15 minutes.`, link, cfg });
    return { link, deviceCode };
  }

  // ----------------------------------------------------------------------- API
  async function api(req, res, url, webUser) {
    const p = url.pathname;
    const m = req.method;

    if (p === '/api/cli/login' && m === 'POST') {
      const { email: raw } = await readJson(req);
      const email = normEmail(raw);
      const { link, deviceCode } = await startLogin(email, clientIp(req), { device: true });
      return json(res, 200, { device_code: deviceCode, user_code: deviceWords(deviceCode), ...(cfg.dev ? { dev_link: link } : {}) });
    }
    if (p === '/api/cli/poll' && m === 'POST') {
      limit('poll-ip:' + clientIp(req), 120, 60e3, 'Polling too fast.');
      const { device_code } = await readJson(req);
      return json(res, 200, store.pollDevice(device_code));
    }

    // Everything else needs a user: a CLI bearer token, or the web session
    // plus a custom header (which a cross-site form cannot send).
    const bearer = (req.headers.authorization || '').match(/^Bearer (.+)$/)?.[1];
    const user = bearer ? store.sessionUser(bearer, 'cli')
      : req.headers['x-shed-csrf'] ? webUser : null;
    if (!user) throw new HttpError(401, `Sign in first: npx shedcloud login --server ${platformUrl().replace(/\/$/, '')}`);

    if (p === '/api/admin/usage' && m === 'GET') {
      if (!cfg.admins?.(user.email)) throw new HttpError(404, 'Not found.');
      return json(res, 200, tel.usage({ days: Number(url.searchParams.get('days')) || 14 }));
    }
    if (p === '/api/me' && m === 'GET') return json(res, 200, { email: user.email, server: platformUrl(), org_domain: cfg.orgDomain, plan: planInfo(user) });
    // The dashboard's getting-started checklist: what this person has done so far.
    if (p === '/api/onboarding' && m === 'GET') {
      return json(res, 200, onboardingFor(user));
    }
    if (p === '/api/apps' && m === 'GET') return json(res, 200, { apps: appsFor(user) });

    const match = p.match(/^\/api\/apps\/([^/]+)(\/[a-z]+)?$/);
    if (!match) throw new HttpError(404, 'Not found.');
    const [, slug, action = ''] = match;

    if (action === '/deploy' && m === 'POST') return deploy(req, res, slug, user);

    const app = store.app(slug);
    if (!app) throw new HttpError(404, `No app named "${slug}".`);
    const role = store.roleFor(app, user, cfg.orgDomain);
    if (rank(role) < rank('viewer') && !(m === 'DELETE' && cfg.admins?.(user.email))) throw new HttpError(404, `No app named "${slug}".`);

    if (action === '' && m === 'GET') {
      return json(res, 200, { ...describe(app, user), members: store.members(slug), versions: store.versions(slug), records: store.countRecords(slug) });
    }
    if (role !== 'owner' && !(action === '' && m === 'DELETE' && cfg.admins?.(user.email))) throw new HttpError(403, 'Only an owner can change this app.');

    if (action === '/share' && m === 'POST') {
      const body = await readJson(req);
      const changes = Array.isArray(body.members) ? body.members : [];
      for (const c of changes) {
        const email = normEmail(c.email);
        if (!email) throw new HttpError(400, `Not an email: ${c.email}`);
        if (!MEMBER_ROLES.includes(c.role)) throw new HttpError(400, `Role must be one of ${MEMBER_ROLES.join(', ')}.`);
      }
      for (const k of ['org_role', 'public_role', 'signin_role']) {
        if (body[k] !== undefined && !ACCESS_ROLES.includes(body[k])) throw new HttpError(400, `${k} must be one of ${ACCESS_ROLES.join(', ')}.`);
      }
      if (body.signin_domain !== undefined) body.signin_domain = checkDomain(body.signin_domain);
      // No company domain on this server (Shed Cloud): "everyone at my company" is signed-in
      // access for the creator's email domain, unless that's a personal one like gmail.com.
      if (body.org_role !== undefined && !cfg.orgDomain) {
        const role = body.org_role;
        delete body.org_role;
        if (role !== 'none') {
          const d = store.userById(app.owner_id).email.split('@')[1];
          if (PERSONAL_DOMAINS.has(d)) throw new HttpError(400, `"Everyone at your company" uses the app creator's email domain, and ${d} is a personal one: anyone can get an address there. Add people by email instead, or let anyone signed in with the link in (--signed-in ${role}).`);
          Object.assign(body, { signin_role: role, signin_domain: d });
        } else if (app.signin_domain) Object.assign(body, { signin_role: 'none', signin_domain: '' });
      }
      store.tx(() => {
        for (const c of changes) store.setMember(slug, normEmail(c.email), c.role);
        store.setAccess(slug, body);
      });
      const updated = store.app(slug);
      tel.track('share', { user, app: slug, meta: { added: changes.filter((c) => c.role !== 'none').length, invite: !!body.invite,
        ...Object.fromEntries(['org_role', 'signin_role', 'public_role'].filter((k) => body[k] !== undefined).map((k) => [k, body[k]])), domain: !!body.signin_domain } });
      const invited = [], devLinks = {}, failed = [];
      if (body.invite) {
        for (const c of changes) {
          const email = normEmail(c.email);
          if (c.role === 'none' || email === user.email) continue;
          limit('invite-sender:' + user.id, 50, 864e5, 'That\'s 50 invite emails today. Send the link yourself, or try again tomorrow.');
          limit(`invite:${slug}:${email}`, 3, 864e5, `${email} already got three invites to ${slug} today. Send them the link yourself.`);
          // A sign-in link for that address, good for a week, that ends inside the app.
          const t = store.createLoginToken(email, null, 7 * 864e5);
          const link = platformUrl(`/login/verify?token=${t}&next=${encodeURIComponent(`/auth/app?app=${slug}&next=/`)}`);
          const can = c.role === 'viewer' ? 'view' : 'view and edit';
          try {
            // false: this server has no email set up, so nothing went out.
            if (await cfg.sendEmail({ to: email, subject: `${user.email} shared "${updated.name}" with you`, link, cfg, kind: 'invite',
              text: `${user.email} shared "${updated.name}" with you on Shed. You can ${can} it.\n\nOpen it:\n${link}\n\nThe link signs you in as ${email} and works once, for 7 days. After that, open ${appUrl(slug)} and sign in with this address.\n\nNot expecting this? Ignore it: nothing happens unless you click.` }) === false && !cfg.dev) throw new Error('no email');
            invited.push(email);
            if (cfg.dev) devLinks[email] = link;
          } catch (e) {
            failed.push(email);
            if (e.message !== 'no email') tel.alert('email:invite', 'Invite emails are failing', { error: e.message }).catch(() => {});
          }
        }
        if (invited.length) tel.track('invite', { user, app: slug, meta: { count: invited.length } });
      }
      return json(res, 200, { ...describe(updated, user), members: store.members(slug), ...(body.invite ? { invited, invite_failed: failed } : {}), ...(cfg.dev && invited.length ? { dev_invite_links: devLinks } : {}) });
    }
    if (action === '/rollback' && m === 'POST') {
      const raw = (await readJson(req)).version;
      const version = Number(String(raw ?? '').replace(/^v/i, ''));
      const all = store.versions(slug).map((v) => v.version);
      if (!all.includes(version)) throw new HttpError(400, `No version ${raw ?? ''} of "${slug}". It has ${all.map((n) => 'v' + n).join(', ')}.`);
      store.setCurrentVersion(slug, version);
      tel.track('rollback', { user, app: slug, meta: { version } });
      return json(res, 200, describe(store.app(slug), user));
    }
    if (action === '' && m === 'DELETE') {
      if (app.owner_id !== user.id && !cfg.admins?.(user.email)) throw new HttpError(403, 'Only the creator can delete an app.');
      store.deleteApp(slug);
      tel.track('app_deleted', { user, app: slug, meta: { by_admin: app.owner_id !== user.id } });
      await fsp.rm(appDir(slug), { recursive: true, force: true });
      return json(res, 200, { deleted: slug });
    }
    throw new HttpError(404, 'Not found.');
  }

  function onboardingFor(user) {
    return { terminal: store.hasSession(user.id, 'cli'), deployed: store.appsOwnedBy(user.id) > 0, shared: store.sharedCount(user.id) > 0, plan: planInfo(user) };
  }
  function appsFor(user) {
    return store.appsFor(user, cfg.orgDomain).map((a) => ({ ...describe(a, user), members: store.members(a.slug).length }));
  }
  function describe(app, user) {
    return {
      slug: app.slug, name: app.name, url: appUrl(app.slug), version: app.current_version,
      role: store.roleFor(app, user, cfg.orgDomain), org_role: app.org_role, public_role: app.public_role, signin_role: app.signin_role,
      signin_domain: app.signin_domain || null, rules: app.rules ? JSON.parse(app.rules) : {},
      owner: store.userById(app.owner_id)?.email, updated_at: app.updated_at,
    };
  }

  async function deploy(req, res, slug, user) {
    if (!SLUG_RE.test(slug) || RESERVED.has(slug)) {
      throw new HttpError(400, 'App names are 1-40 lowercase letters, digits or dashes, and not a reserved word.');
    }
    let app = store.app(slug);
    if (!app && !cfg.freePlan && cfg.allowedEmails && !cfg.allowedEmails(user.email)) throw new HttpError(403, 'Publishing on this server is invite-only.');
    const role = app ? store.roleFor(app, user, cfg.orgDomain) : null;
    if (app && role !== 'owner') {
      // Someone who can already open the app is updating it, not grabbing its name.
      if (rank(role) >= rank('viewer')) {
        const owner = store.userById(app.owner_id)?.email || 'its owner';
        throw new HttpError(403, `Only owners can deploy "${slug}". You're ${role === 'editor' ? 'an editor' : 'a viewer'}. Ask ${owner} to make you an owner (npx shedcloud share ${slug} --add ${user.email}:owner), or deploy your own copy with --name.`);
      }
      throw new HttpError(403, `"${slug}" is taken. Pick another name with --name.`);
    }
    // Limits follow the app's creator, so an owner they added can update it but not grow it past its plan.
    const owner = app ? store.userById(app.owner_id) || user : user;
    const lim = limitsFor(owner);
    if (!app) {
      const have = store.appsOwnedBy(user.id);
      if (have >= lim.apps) {
        const mine = store.appsFor(user, null).filter((a) => a.owner_id === user.id).map((a) => a.slug);
        throw limitHit('apps', user, slug, 402, `Cloud Free includes ${lim.apps} apps, and you have ${have} (${mine.join(', ')}). Deploy a new version of one of them, or delete one you no longer need with: npx shedcloud rm <app> --yes.${freeNote(user)}`);
      }
    }
    // Read up to the server's own cap (base64 adds a third), so a deploy over the plan's limit gets a clear message, not a dropped connection.
    const body = await readJson(req, Math.max(lim.deployBytes, cfg.maxDeployBytes) * 1.4);
    const files = Array.isArray(body.files) ? body.files : [];
    if (!files.length) throw new HttpError(400, 'Nothing to deploy.');
    if (files.length > cfg.maxFiles) throw new HttpError(413, `Too many files (max ${cfg.maxFiles}).`);

    const decoded = files.map((f) => ({ path: safeRelPath(f.path), data: Buffer.from(String(f.data || ''), 'base64') }));
    const bytes = decoded.reduce((n, f) => n + f.data.length, 0);
    if (bytes > lim.deployBytes) {
      throw limitHit('deploy_size', user, slug, 413, `Deploy is too large: ${(bytes / 1048576).toFixed(1)} MB, and the limit is ${Math.round(lim.deployBytes / 1048576)} MB. Deploy only the built output (for example dist/), without source maps, videos or data files.${freeNote(owner)}`);
    }

    const tmp = path.join(cfg.dataDir, 'apps', `.tmp-${randomUUID()}`);
    try {
      for (const f of decoded) {
        const dest = path.join(tmp, f.path);
        await fsp.mkdir(path.dirname(dest), { recursive: true });
        await fsp.writeFile(dest, f.data);
      }
      const name = String(body.name || slug).slice(0, 80);
      const rules = body.rules === undefined ? undefined : parseRules(body.rules);
      const version = store.tx(() => {
        if (!app) app = store.createApp(slug, name, user.id);
        if (rules !== undefined) store.setRules(slug, rules);
        return store.addVersion(slug, user.email, decoded.length, bytes);
      });
      await fsp.mkdir(appDir(slug), { recursive: true });
      await fsp.rename(tmp, path.join(appDir(slug), `v${version}`));
      store.setCurrentVersion(slug, version);
      // Keep the newest versions; older ones are deleted so deploys can't fill the disk.
      for (const old of store.versions(slug).slice(lim.keepVersions)) {
        store.deleteVersion(slug, old.version);
        await fsp.rm(path.join(appDir(slug), `v${old.version}`), { recursive: true, force: true });
      }
      tel.track('deploy', { user, app: slug, meta: { version, files: decoded.length, bytes, first: version === 1 } });
      tel.log('info', 'deploy', { app: slug, version, files: decoded.length, bytes });
      return json(res, 200, { ...describe(store.app(slug), user), files: decoded.length, bytes });
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  }

  // ---------------------------------------------------------------------- apps
  async function appHost(req, res, url, slug) {
    // The design kit is served on every subdomain, so even "no app here" is styled.
    if (serveAsset(res, url.pathname)) return;
    const app = store.app(slug);
    if (!app && !store.sessionUser(cookies(req).shed_app, 'app', slug) && url.pathname !== '/_shed/login') {
      // To someone not signed in, a missing app and a private one look the same.
      if (req.method === 'GET' && !url.pathname.startsWith('/_shed/')) return redirect(res, `/_shed/login?next=${encodeURIComponent(url.pathname + url.search)}`);
      throw new HttpError(401, 'Sign in to use this app.');
    }
    if (!app && url.pathname === '/_shed/login') return redirect(res, platformUrl(`/auth/app?app=${slug}&next=/`));
    if (!app) return html(res, 404, pages.message(`There's no app called "${slug}" here.`, platformUrl(), { home: platformUrl(), linkText: 'Go to your apps', detail: 'Check the address for typos, or ask whoever sent it for a new link.' }));
    const c = cookies(req);
    const user = store.sessionUser(c.shed_app, 'app', slug);
    const role = store.roleFor(app, user, cfg.orgDomain);
    const p = url.pathname;

    if (p === '/_shed/sdk.js') return send(res, 200, SDK, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
    if (serveAsset(res, p)) return;
    if (p === '/_shed/callback') {
      const row = store.consumeAppCode(url.searchParams.get('code'), slug);
      if (!row) return html(res, 400, pages.message('That sign-in link has expired. Try again.', '/', { home: platformUrl() }));
      res.setHeader('Set-Cookie', cookie('shed_app', store.createSession(row.user_id, 'app', slug), 30 * 86400));
      return redirect(res, safeNext(url.searchParams.get('next')));
    }
    if (p === '/_shed/login') return redirect(res, platformUrl(`/auth/app?app=${slug}&next=${encodeURIComponent(safeNext(url.searchParams.get('next')))}`));
    if (p === '/_shed/logout') {
      // Other sites, sibling apps included, can't sign people out by linking here.
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Sign out from the app itself.');
      store.deleteSession(c.shed_app);
      res.setHeader('Set-Cookie', cookie('shed_app', '', 0));
      return redirect(res, '/');
    }

    // Someone signed in to Shed who opens a public app should be themselves there, not a stranger.
    // App sessions are per subdomain, so the first page load hops to Shed once to pick one up
    // (or comes straight back). Only real page loads in a browser: crawlers and fetches are served as is.
    if (!user && rank(role) >= rank('viewer') && req.method === 'GET' && !p.startsWith('/_shed/') && !c.shed_seen &&
        req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document') {
      res.setHeader('Set-Cookie', cookie('shed_seen', '1', 3600));
      return redirect(res, platformUrl(`/auth/app?app=${slug}&quiet=1&next=${encodeURIComponent(safeNext(p + url.search))}`));
    }

    if (rank(role) < rank('viewer')) {
      const wantsPage = req.method === 'GET' && !p.startsWith('/_shed/');
      if (!user && wantsPage) return redirect(res, `/_shed/login?next=${encodeURIComponent(p + url.search)}`);
      if (!user) throw new HttpError(401, 'Sign in to use this app.');
      return html(res, 403, pages.noAccess(user.email, app, store.userById(app.owner_id)?.email, platformUrl()));
    }

    const owner = store.userById(app.owner_id)?.email || null;
    if (p === '/_shed/me') return json(res, 200, { user: user ? { email: user.email } : null, role, app: { slug, name: app.name, owner: user ? owner : null, rules: app.rules ? JSON.parse(app.rules) : {} } });
    if (p === '/_shed/events') return events(req, res, slug, !user);
    if (p.startsWith('/_shed/db/')) return data(req, res, url, app, user, role);
    if (p.startsWith('/_shed/')) throw new HttpError(404, 'Not found.');
    if (req.method === 'GET' && (p === '/' || p.endsWith('.html') || !path.extname(p))) tel.appOpen(user, app, role);
    return serveFile(req, res, app, p);
  }

  async function data(req, res, url, app, user, role) {
    // A custom header forces a CORS preflight, which Shed never grants, so
    // pages on other origins (including sibling apps) cannot call this API.
    if (!req.headers['x-shed']) throw new HttpError(403, 'Missing X-Shed header. Use the Shed SDK.');
    const parts = url.pathname.slice('/_shed/db/'.length).split('/');
    const [collection, id] = parts;
    if (parts.length > 2 || !NAME_RE.test(collection || '') || (id !== undefined && !ID_RE.test(id))) {
      throw new HttpError(400, 'Collections and ids are letters, digits, _ and -.');
    }
    const slug = app.slug;
    const m = req.method;
    const by = user?.email || null;
    const lim = limitsFor(store.userById(app.owner_id));
    const show = user ? (r) => r : redactRecord; // what this person may see of _meta
    const needEdit = () => { if (rank(role) < rank('editor')) throw new HttpError(403, 'You can view this app but not change it.'); };
    // "author" rule: editors add records; only whoever created one (or an owner) changes or deletes it.
    const rule = app.rules ? JSON.parse(app.rules)[collection] : null;
    const needAuthor = (rec) => {
      if (rule !== 'author' || !rec || role === 'owner') return;
      if (!user || rec._meta.created_by !== user.email) throw new HttpError(403, `In "${collection}", only the person who added a record can change it.`);
    };

    if (m === 'GET' && !id) {
      const n = Math.trunc(Number(url.searchParams.get('limit')) || 1000);
      return json(res, 200, { records: store.listRecords(slug, collection, Math.max(1, Math.min(n, 5000))).map(show) });
    }
    if (m === 'GET') {
      const r = store.getRecord(slug, collection, id);
      return r ? json(res, 200, show(r)) : json(res, 404, { error: 'Not found.' });
    }
    needEdit();
    if (m === 'DELETE' && id) {
      needAuthor(store.getRecord(slug, collection, id));
      const ok = store.deleteRecord(slug, collection, id);
      if (ok) broadcast(slug, { op: 'delete', collection, id, by });
      return json(res, ok ? 200 : 404, ok ? { deleted: id } : { error: 'Not found.' });
    }
    const body = await readJson(req, cfg.maxRecordBytes);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'A record is a JSON object.');
    const { id: bodyId, _meta, ...fields } = body;
    let recId = id, merged = fields;
    if (m === 'POST' && !id) {
      if (rule === 'author' && bodyId && store.getRecord(slug, collection, String(bodyId))) throw new HttpError(409, `A record with id "${bodyId}" already exists in "${collection}".`);
      if (store.countRecords(slug) >= lim.recordsPerApp) throw limitHit('records', user, slug, 413, `This app has reached its record limit (${lim.recordsPerApp.toLocaleString('en-US')}). Delete records it no longer needs.`);
      recId = bodyId && ID_RE.test(String(bodyId)) ? String(bodyId) : randomUUID();
    } else if (m === 'PATCH' && id) {
      const cur = store.getRecord(slug, collection, id);
      if (!cur) throw new HttpError(404, 'Not found.');
      needAuthor(cur);
      const { id: _i, _meta: _m, ...old } = cur;
      merged = { ...old, ...fields };
    } else if (m === 'PUT' && id) {
      needAuthor(store.getRecord(slug, collection, id));
    } else {
      throw new HttpError(405, 'Method not allowed.');
    }
    if (store.dataBytes(slug) + JSON.stringify(merged).length > lim.dataBytesPerApp) throw limitHit('data', user, slug, 413, `This app has reached its data limit (${Math.round(lim.dataBytesPerApp / 1048576)} MB). Delete records it no longer needs.`);
    const rec = store.putRecord(slug, collection, recId, merged, by);
    broadcast(slug, { op: 'put', collection, id: recId, record: rec, by });
    return json(res, m === 'POST' ? 201 : 200, show(rec));
  }

  // Each open stream holds a connection, so a visitor gets a few and the server a fixed number.
  function events(req, res, slug, anonymous) {
    const ip = clientIp(req);
    if (streamCount >= cfg.maxStreams || (streamsByIp.get(ip) || 0) >= cfg.maxStreamsPerIp) throw new HttpError(429, 'Too many live connections. Close some tabs and reload.');
    streamCount++; streamsByIp.set(ip, (streamsByIp.get(ip) || 0) + 1);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    if (!subscribers.has(slug)) subscribers.set(slug, new Map());
    const subs = subscribers.get(slug);
    subs.set(res, anonymous);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
      clearInterval(ping); subs.delete(res);
      streamCount--; const n = (streamsByIp.get(ip) || 1) - 1;
      if (n > 0) streamsByIp.set(ip, n); else streamsByIp.delete(ip);
    });
  }

  function broadcast(slug, event) {
    const subs = subscribers.get(slug);
    if (!subs?.size) return;
    const full = `data: ${JSON.stringify(event)}\n\n`;
    let anon;
    for (const [res, anonymous] of subs) res.write(anonymous ? (anon ??= `data: ${JSON.stringify(redactEvent(event))}\n\n`) : full);
  }

  async function serveFile(req, res, app, pathname) {
    if (!app.current_version) return html(res, 404, pages.message('This app has not been deployed yet.', null, { home: platformUrl() }));
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
    const root = path.join(appDir(app.slug), `v${app.current_version}`);
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'Bad path.'); }
    let file = path.resolve(root, '.' + path.posix.normalize('/' + rel));
    if (file !== root && !file.startsWith(root + path.sep)) throw new HttpError(400, 'Bad path.');
    let st = await fsp.stat(file).catch(() => null);
    if (st?.isDirectory()) { file = path.join(file, 'index.html'); st = await fsp.stat(file).catch(() => null); }
    if (!st && !path.extname(file)) { file = path.join(root, 'index.html'); st = await fsp.stat(file).catch(() => null); } // SPA fallback
    if (!st?.isFile()) return html(res, 404, pages.message('Not found.', null, { home: platformUrl() }));
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
      // Other sites can't frame an app to trick people into clicking its buttons.
      'Content-Security-Policy': "frame-ancestors 'self'",
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  }

  // -------------------------------------------------------------------- server
  async function handle(req, res) {
    const t0 = process.hrtime.bigint();
    const host = String(req.headers.host || '').toLowerCase();
    let route = 'unknown';
    try { route = routeOf(host, cfg.baseHost, req.method, new URL(req.url, 'http://x').pathname); } catch { /* bad URL: stays unknown */ }
    res.on('close', () => {
      const s = Number(process.hrtime.bigint() - t0) / 1e9;
      tel.observe(route, res.statusCode, s);
      // Paths can hold tokens (/login/verify?token=...), so logs get the route name, never the URL.
      if (cfg.requestLog && route !== 'asset' && route !== 'health') tel.log('info', 'request', { method: req.method, route, status: res.statusCode, ms: Math.round(s * 1000) });
    });
    try {
      const url = new URL(req.url, `${cfg.proto}//${host || cfg.baseHost}`);
      if (cfg.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      const legacy = cfg.legacyHosts.find((h) => host === h || host.endsWith('.' + h));
      if (legacy) {
        // Saved CLI sign-ins point at the old domain, and fetch drops Authorization on a cross-origin
        // redirect, so the API is served in place. Everything else moves for good.
        if (host === legacy && (url.pathname.startsWith('/api/') || url.pathname === '/healthz')) return await platform(req, res, url);
        const sub = host.slice(0, host.length - legacy.length);
        return send(res, 308, '', { Location: `${cfg.proto}//${sub}${cfg.baseHost}${url.pathname}${url.search}` });
      }
      if (host === cfg.baseHost) return await platform(req, res, url);
      if (host.endsWith('.' + cfg.baseHost)) {
        const slug = host.slice(0, -cfg.baseHost.length - 1);
        if (SLUG_RE.test(slug)) return await appHost(req, res, url, slug);
      }
      return html(res, 404, pages.message(`Unknown host. Expected ${cfg.baseHost} or <app>.${cfg.baseHost}.`));
    } catch (err) {
      const status = err.status || 500;
      if (status >= 500) tel.serverError(err, { route, method: req.method, status });
      if (res.headersSent) return res.end();
      const wantsJson = (req.url || '').includes('/api/') || (req.url || '').includes('/_shed/') || req.headers.accept?.includes('json');
      return wantsJson ? json(res, status, { error: status === 500 ? 'Internal error.' : err.message })
        : html(res, status, pages.message(status === 500 ? 'Something went wrong.' : err.message, null,
          String(req.headers.host || '').toLowerCase() === cfg.baseHost ? {} : { home: platformUrl() }));
    }
  }

  const server = http.createServer(handle);
  let metricsServer = null;
  return {
    server, store, cfg, platformUrl, appUrl, telemetry: tel,
    // Prometheus metrics on their own port, so they're never public (Fly scrapes it privately).
    listenMetrics: (port, host) => new Promise((r) => {
      metricsServer = http.createServer((req, res) => {
        if (req.url !== '/metrics') return send(res, 404, 'Not found.');
        send(res, 200, tel.prometheus({ live_streams: streamCount }), { 'Content-Type': 'text/plain; version=0.0.4' });
      });
      metricsServer.listen(port, host, () => r(metricsServer.address().port));
    }),
    listen: (port = opts.port || 8080, host) => new Promise((r) => server.listen(port, host, () => r(server.address().port))),
    close: () => new Promise((r) => { clearInterval(sweep); for (const s of subscribers.values()) for (const res of s.keys()) res.end(); metricsServer?.close(); server.closeAllConnections?.(); server.close(() => { store.db.close(); r(); }); }),
  };
}

// ------------------------------------------------------------------- helpers
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function normEmail(e) {
  const s = String(e || '').trim().toLowerCase();
  return EMAIL_RE.test(s) && s.length <= 254 ? s : null;
}

// Domains anyone can sign up at: "everyone at gmail.com" would mean everyone.
const PERSONAL_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'ymail.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.de', 'gmx.net', 'web.de', 'mail.com',
  'yandex.com', 'yandex.ru', 'zoho.com', 'fastmail.com', 'hey.com', 'qq.com', '163.com', '126.com', 'tutanota.com', 'mail.ru']);

// "@Startup.com" -> "startup.com"; '' clears it.
export function checkDomain(d) {
  const s = String(d ?? '').trim().toLowerCase().replace(/^@/, '');
  if (!s) return '';
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) throw new HttpError(400, `"${d}" isn't an email domain. Use the part after the @, such as startup.com.`);
  if (PERSONAL_DOMAINS.has(s)) throw new HttpError(400, `${s} is a personal email domain: anyone can get an address there, so it wouldn't limit anything. Add people by email instead.`);
  return s;
}

// Only same-host relative paths: never "//evil.com" or "https://...".
// The app a sign-in started from (/auth/app?app=<slug>), or ''. Names the requested address,
// not a stored app, so sign-in pages don't reveal which apps exist.
function appFromNext(next) {
  const m = String(next || '').match(/^\/auth\/app\?(.*)$/);
  const slug = m ? new URLSearchParams(m[1]).get('app') || '' : '';
  return SLUG_RE.test(slug) ? slug : '';
}

export function safeNext(next) {
  const s = String(next || '/');
  return s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/\\') && !/[\r\n]/.test(s) ? s : '/';
}

// shed.json "rules": { "<collection>": "author" }. The only rule so far: editors add, authors change their own.
export function parseRules(r) {
  if (r === null) return null;
  if (typeof r !== 'object' || Array.isArray(r)) throw new HttpError(400, 'rules in shed.json is an object: { "collection": "author" }.');
  const out = {};
  for (const [k, v] of Object.entries(r)) {
    if (!NAME_RE.test(k)) throw new HttpError(400, `rules: "${k}" isn't a collection name.`);
    if (v !== 'author') throw new HttpError(400, `rules: "${k}" is "${v}"; the only rule is "author" (editors add records, only their author or an owner changes them).`);
    out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

export function safeRelPath(p) {
  const s = String(p || '');
  if (!s || s.includes('\0') || s.includes('\\') || s.startsWith('/')) throw new HttpError(400, `Bad file path: ${s}`);
  const parts = s.split('/');
  if (parts.some((x) => x === '..' || x === '.' || x === '')) throw new HttpError(400, `Bad file path: ${s}`);
  return parts.join('/');
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > limit) { reject(new HttpError(413, 'Request is too large.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, limit = 64 * 1024) {
  const buf = await readBody(req, limit);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString()); } catch { throw new HttpError(400, 'Body is not valid JSON.'); }
}

function send(res, status, body, headers = {}) { res.writeHead(status, headers); res.end(body); }
function json(res, status, obj) { send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json' }); }
function html(res, status, body) {
  send(res, status, body, {
    'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  });
}
function redirect(res, location) { send(res, 302, '', { Location: location }); }

async function defaultSendEmail({ to, subject, text, link, cfg, kind }) {
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.SHED_EMAIL_FROM || 'Shed <login@shed.local>', to, subject, text }),
    });
    if (!r.ok) throw new HttpError(502, 'Could not send the sign-in email.');
    return;
  }
  if (kind === 'alert') return false; // already in the log as level "alert"
  cfg.log(`${kind === 'invite' ? 'invite' : 'sign-in'} link for ${to}: ${link}${cfg.dev ? '' : '  (set RESEND_API_KEY to email it)'}`);
  return false;
}

export { token };
