// The Shed server: one process that hosts many apps.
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
import { randomUUID, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore, rank, token, signinAllows, TEAM_ROLES } from './store.js';
import { fieldsOf, PEOPLE_FIELDS } from './appdb.js';
import { recordRules, redactor } from './cell-ops.js';
import { createCells, cellCount } from './cells.js';
import { blobsFromEnv, backupStore } from './blobs.js';
import { createReplicator, prune, needsLook } from './replicate.js';
import { createSites, LETTERS } from './sites.js';
import { noteOf } from './cold.js';
import { Transform } from 'node:stream';
import { TEAM_DEFAULTS, SOLO_DEFAULTS } from './plans.js';
import { createGoogleSignIn, GOOGLE_PATH } from './google.js';
import * as pages from './pages.js';
import { docsPage, docsMarkdown, llmsTxt, DOCS_HOST, render as renderMarkdown } from './docs.js';
import { startMarkdown, skillMarkdown } from './start.js';
import { createTelemetry, routeOf } from './telemetry.js';
import { adminPage, personPage } from './admin.js';
import { createInsights } from './insights.js';
import { createFlags } from './flags.js';
import { robotsTxt, sitemapXml, seoHead, wantsMarkdown, isMarketingPath, INDEXNOW_KEY } from './seo.js';
import { compare } from './compare.js';
import { validGaId, analyticsSnippet, GA_CSP } from './analytics.js';
import { createTraffic, classify, isAgentFile, firstTouch, readFirst, cleanCampaign } from './traffic.js';
import { oursMatcher, sourceLabel, SOURCE_IDS } from './growth.js';
import { HttpError } from './errors.js';
import { createDomains, primaryDomain, flyCerts, normalizeHost, isApex, records as domainRecords, PER_PERSON } from './domains.js';
import { createStripe, upgradePage, confirmingPage, periodOf, ENDED, LAPSED } from './billing.js';
import { createOAuth } from './oauth.js';
import { createRemoteMcp } from './remote.js';
import { STORAGE_JS, SHARED_STORAGE_JS } from './wrap.js';
import { clientLabel } from './oauth.js';
import { verifyRegistration, verifyAssertion, PasskeyError, ALGS, b64u, deviceName } from './passkeys.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SDK_DIR = path.join(HERE, '..', 'sdk');
// The SDK: shed.js, then shed.integrations (integrations.js).
const SDK = Buffer.concat([fs.readFileSync(path.join(SDK_DIR, 'shed.js')), Buffer.from('\n'), fs.readFileSync(path.join(SDK_DIR, 'integrations.js'))]);
const DEMO_DIR = path.join(HERE, '..', 'site', 'demos');
// Public, cacheable design assets served on every host, so apps and Shed's own pages share one look.
const ASSETS = new Map([
  // window.storage for pages made as Claude artifacts (see wrap.js).
  ['/_shed/storage.js', { body: Buffer.from(STORAGE_JS), type: 'text/javascript; charset=utf-8', cache: 'public, max-age=300' }],
  ['/_shed/shared-storage.js', { body: Buffer.from(SHARED_STORAGE_JS), type: 'text/javascript; charset=utf-8', cache: 'public, max-age=300' }],
  // shadcn/ui for Claude artifacts: "@/components/ui/button" maps to /_shed/ui/components/ui/button, which re-exports this.
  ['/_shed/ui.js', { body: fs.readFileSync(path.join(SDK_DIR, 'ui.js')), type: 'text/javascript; charset=utf-8', cache: 'public, max-age=300' }],
  // Reports errors visitors' browsers hit to the app's maker and their AI (see sdk/watch.js). Put into every page.
  ['/_shed/watch.js', { body: fs.readFileSync(path.join(SDK_DIR, 'watch.js')), type: 'text/javascript; charset=utf-8', cache: 'public, max-age=300' }],
  ['/_shed/kit.css', { body: fs.readFileSync(path.join(SDK_DIR, 'kit.css')), type: 'text/css; charset=utf-8', cache: 'public, max-age=300' }],
  // Shed's icon, for its own pages on any host. The platform host also answers the root paths browsers ask for.
  ['/_shed/favicon.svg', { body: fs.readFileSync(path.join(SDK_DIR, 'favicon.svg')), type: 'image/svg+xml', cache: 'public, max-age=86400' }],
  ['/_shed/favicon.ico', { body: fs.readFileSync(path.join(SDK_DIR, 'favicon.ico')), type: 'image/x-icon', cache: 'public, max-age=86400' }],
  ['/_shed/apple-touch-icon.png', { body: fs.readFileSync(path.join(SDK_DIR, 'apple-touch-icon.png')), type: 'image/png', cache: 'public, max-age=86400' }],
  ...fs.readdirSync(path.join(SDK_DIR, 'fonts')).map((f) => [`/_shed/fonts/${f}`, {
    body: fs.readFileSync(path.join(SDK_DIR, 'fonts', f)),
    type: f.endsWith('.woff2') ? 'font/woff2' : 'text/plain; charset=utf-8',
    cache: 'public, max-age=604800',
  }]),
  // The landing page's customer story. Absent from a self-hosted copy without site/, which never shows it.
  ...(fs.existsSync(path.join(DEMO_DIR, '../emergentai.png')) ? [['/_shed/emergentai.png', { body: fs.readFileSync(path.join(DEMO_DIR, '../emergentai.png')), type: 'image/png', cache: 'public, max-age=86400' }]] : []),
  // Screenshots for the landing page's demo shelf.
  ...(fs.existsSync(DEMO_DIR) ? fs.readdirSync(DEMO_DIR).filter((f) => /\.(jpg|webp)$/.test(f)).map((f) => [`/_shed/demos/${f}`, {
    body: fs.readFileSync(path.join(DEMO_DIR, f)), type: f.endsWith('.webp') ? 'image/webp' : 'image/jpeg', cache: 'public, max-age=86400',
  }]) : []),
]);
const ROOT_ICONS = new Map([['/favicon.ico', '/_shed/favicon.ico'], ['/favicon.svg', '/_shed/favicon.svg'], ['/apple-touch-icon.png', '/_shed/apple-touch-icon.png'], ['/apple-touch-icon-precomposed.png', '/_shed/apple-touch-icon.png']]);
const UI_REEXPORT = Buffer.from("export * from '/_shed/ui.js';\n");
function serveAsset(res, p) {
  if (p.startsWith('/_shed/ui/') && /^\/_shed\/ui\/[a-z0-9/-]{1,80}(\.[jt]sx?)?$/.test(p)) {
    send(res, 200, UI_REEXPORT, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' });
    return true;
  }
  const a = ASSETS.get(p);
  if (!a) return false;
  send(res, 200, a.body, { 'Content-Type': a.type, 'Cache-Control': a.cache, 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' });
  return true;
}

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
// Addresses no new app or team may take: Shed's own pages, mail and DNS hosts, and names that
// would pass for Shed. An app that already has one of these keeps it (see deployFiles).
export const RESERVED = new Set([
  'www', 'domains', 'api', 'app', 'apps', 'admin', 'login', 'auth', 'static', 'mail', 'shed',
  'docs', 'doc', 'help', 'support', 'status', 'blog', 'news', 'mcp', 'oauth', 'connect', 'new', 'start', 'pricing', 'billing',
  'account', 'accounts', 'settings', 'dashboard', 'console', 'cdn', 'assets', 'img', 'images', 'media', 'files', 'download', 'downloads',
  'dev', 'staging', 'test', 'beta', 'demo', 'internal', 'security', 'abuse', 'legal', 'terms', 'privacy', 'about', 'contact',
  'team', 'teams', 'signin', 'signup', 'register', 'logout', 'sso', 'id', 'my', 'root',
  'mx', 'smtp', 'imap', 'pop', 'ftp', 'ns1', 'ns2', 'webmail', 'autodiscover',
  'feedback', 'metrics', 'health', 'healthz', 'emergentai', 'shedcloud', 'build', 'builder', 'shed-preview',
]);
// Reserved so they pass for Shed, which is why Shed's own admins may use them for Shed's own apps (demo.<apps domain>).
export const ADMIN_NAMES = new Set(['demo', 'status', 'blog', 'news', 'help', 'about', 'pricing', 'start', 'beta']);
const NAME_RE = /^[A-Za-z0-9_-]{1,64}$/;
// Rate-limit keys kept in memory at most (about 20 MB at the worst).
const MAX_LIMIT_KEYS = 100000;
// Live-update bytes a viewer may have waiting before it's disconnected.
const STREAM_BACKLOG = 1048576;
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
// Agents and the CLI add entries in batches of at most this many, in a request of at most ENTRIES_BODY_BYTES.
const MAX_ENTRIES_PER_CALL = 500;
const ENTRIES_BODY_BYTES = 8 * 1048576;
// Where a write came from when it isn't the app's own page: the connector, a local agent (shed mcp), the CLI.
const VIAS = ['ai', 'agent', 'cli'];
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

export { HttpError };

export function createShed(opts = {}) {
  const base = new URL(opts.baseUrl || `http://localhost:${opts.port || 8080}`);
  const cfg = {
    dataDir: path.resolve(opts.dataDir || './shed-data'),
    baseHost: base.host.toLowerCase(),
    // Where apps live, when not on subdomains of the platform: each app at <app>.<appsHost>. Hosting people's
    // pages on a domain of their own keeps them a different site from the platform, so one bad page can't get
    // the platform's domain blocked or toss cookies at it. Unset: apps are <app>.<baseHost>, as before.
    appsHost: (opts.appsUrl ? new URL(opts.appsUrl).host : base.host).toLowerCase(),
    // Domains this Shed used to live on: pages and apps redirect here, the API and health check still answer.
    // Custom domains (beta): who may use them is the custom_domains flag. domainTarget is the name a subdomain's CNAME points at (on Fly,
    // <app>.fly.dev); domainIps are the addresses a bare domain's A/AAAA records point at. See domains.js.
    domainTarget: opts.domainTarget || (opts.env?.FLY_APP_NAME ? `${opts.env.FLY_APP_NAME}.fly.dev` : null),
    domainIps: opts.domainIps || [],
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
    // Files people upload in an app (shed.files): all of one app's together, and the largest single file.
    maxFilesBytesPerApp: opts.maxFilesBytesPerApp || 1024 * 1024 * 1024,
    maxFileBytes: opts.maxFileBytes || 25 * 1024 * 1024,
    // On unless the server turns them off (SHED_UPLOADS=off). Where the bytes go: object storage when it's
    // configured (blobs.js), else the data folder.
    uploads: opts.uploads !== false,
    // "Email me new entries": how long Shed waits to gather entries into one email.
    notifyDelayMs: opts.notifyDelayMs ?? 2 * 60e3,
    keepVersions: opts.keepVersions || 20,
    allowedEmails: opts.allowedEmails || null, // optional (email) => boolean, for invite-only servers
    sendEmail: opts.sendEmail || defaultSendEmail,
    log: opts.log || ((...a) => console.log(...a)),
    // Behind a proxy (e.g. Fly's "fly-client-ip"), the header that carries the visitor's IP. Unset: the socket address.
    clientIpHeader: (opts.clientIpHeader || '').toLowerCase() || null,
    maxStreamsPerIp: opts.maxStreamsPerIp || 8,
    // Signed in, the limit is the person's: an office shares one address, and a page that uses other apps' data
    // opens a connection for each. The address still has a ceiling, so one place can't take the server.
    maxStreamsPerUser: opts.maxStreamsPerUser || 24,
    maxStreamsPerOffice: opts.maxStreamsPerOffice || 120,
    maxStreams: opts.maxStreams || 150,
    // One app can't take every live connection on the server.
    maxStreamsPerApp: opts.maxStreamsPerApp || 60,
    // Past this much of the disk used, free apps can't grow (teams and full plans still can), so free
    // sign-ups can never fill the volume and take every app down with it.
    freeDiskStop: opts.freeDiskStop || 0.8,
    // Sign-in and invite emails the whole server sends in an hour, so nobody can spend our sending quota and reputation.
    maxEmailsPerHour: opts.maxEmailsPerHour || 200,
    // Cloud Free: when set, anyone may sign up and publish within these limits (see plans.js).
    freePlan: opts.freePlan || null,
    // With a free plan: give free apps a short suffix (standup-k7f2), keeping plain names for teams and full plans.
    freeSuffix: !!opts.freeSuffix,
    // Cloud Team limits, for apps that belong to a team (on a server with a free plan; self-hosted teams have none).
    teamPlan: opts.teamPlan || TEAM_DEFAULTS,
    // "Continue with Google" (Better Auth): { clientId, clientSecret }. Off when unset.
    google: opts.google?.clientId && opts.google?.clientSecret ? opts.google : null,
    admins: opts.adminEmails || null, // optional (email) => boolean: may delete any app, to take down abuse
    // Test accounts the admin page leaves out of its numbers, like the admins (SHED_TEST_ACCOUNTS: addresses, * allowed).
    testAccounts: Array.isArray(opts.testAccounts) ? opts.testAccounts : [],
    // Where "Reach out to EmergentAI" goes: an email by default, so people write to us rather than land on a website.
    // Who runs this server, for "reach out" links (SHED_CONTACT). None by default: a self-hosted Shed
    // never points its people at EmergentAI.
    contact: opts.contact || null,
    // The public site (the homepage and /pricing), and what plans are called and cost. Off and neutral by
    // default; Shed Cloud sets them in its own config (SHED_SITE, SHED_FREE_NAME, SHED_TEAM_NAME, SHED_TEAM_PRICE).
    site: !!opts.site,
    // Google Analytics on the public pages, only when the operator gives a measurement id; opt-in for visitors (see analytics.js).
    gaId: validGaId(opts.gaId),
    planNames: { free: opts.freeName || 'Free plan', solo: opts.soloName || 'Solo', team: opts.teamName || 'Team plan' },
    // Solo (a person's own paid plan): its limits and price, shown only when Stripe has a Solo price.
    soloPlan: opts.soloPlan || SOLO_DEFAULTS,
    soloPrice: opts.soloPrice || null,
    teamPrice: opts.teamPrice || null,
    // What new teams pay for now, shown beside the usual price, and a line about it (SHED_TEAM_INTRO_PRICE, SHED_TEAM_INTRO_NOTE).
    teamIntroPrice: opts.teamIntroPrice || null,
    teamIntroNote: opts.teamIntroNote || null,
    // Paying for the team plan with Stripe (STRIPE_SECRET_KEY, STRIPE_PRICE_TEAM, STRIPE_WEBHOOK_SECRET).
    // Off when unset: the team plan is then switched on by an admin, as before.
    stripe: opts.stripe || null,
    // Where abuse reports can also go by email (shown on /abuse). The report form works without it.
    abuseEmail: opts.abuseEmail || null,
    // The operator's own privacy policy and terms (SHED_LEGAL_DIR: privacy.md and terms.md), served at
    // /privacy and /terms and linked in the footer. None by default: they're the operator's, not the software's.
    legal: loadLegal(opts.legalDir),
    // A password sign-in for one account, for app-directory reviewers who can't receive a sign-in email
    // (SHED_REVIEW_EMAIL and SHED_REVIEW_PASSWORD). Off unless both are set. Typing that email on the
    // sign-in page asks for the password instead of sending a link; no other account can use a password.
    reviewLogin: opts.reviewLogin?.email && opts.reviewLogin?.password && String(opts.reviewLogin.password).length >= 16
      ? { email: String(opts.reviewLogin.email).trim().toLowerCase(), password: String(opts.reviewLogin.password) } : null,
    // This server's plugin in Claude's directory (SHED_CLAUDE_PLUGIN_URL), for /connect: one click instead of
    // pasting the connector address. Only an https link on claude.ai counts. None by default: a listing
    // belongs to whoever published it, so a self-hosted Shed shows the custom-connector steps.
    claudePluginUrl: claudePlugin(opts.claudePluginUrl),
    // The same for ChatGPT (SHED_CHATGPT_APP_URL): this server's app in ChatGPT's directory, which any ChatGPT
    // plan can add. Only an https link on chatgpt.com counts. Without it, /connect says Free, Plus and Pro can't add Shed.
    chatgptAppUrl: listingUrl(opts.chatgptAppUrl, 'chatgpt.com'),
    // OpenAI's domain check for a ChatGPT app listing, served at /.well-known/openai-apps-challenge.
    openaiChallenge: opts.openaiChallenge ? String(opts.openaiChallenge).trim() : null,
    // Telemetry: JSON log lines, and where alerts go (admin inboxes and/or a Slack or Discord webhook).
    logLine: opts.logLine || opts.log || ((line) => console.log(line)),
    alertEmails: opts.alertEmails || [],
    alertWebhook: opts.alertWebhook || null,
    requestLog: opts.requestLog ?? true,
    // Threads that hold apps' data (cells.js). 0, the default here, does that work on the server's own thread;
    // `shed serve` uses SHED_CELLS, or one per spare core.
    cells: opts.cells ?? (process.env.SHED_CELLS ? cellCount(process.env.SHED_CELLS) : 0),
    // The longest one query on an app's data may run.
    queryMs: opts.queryMs ?? 2000,
    // Where continuous backups go (blobs.js backupTarget), or null; how often they ship; how many days back they reach.
    backups: opts.backups || null,
    backupFlushMs: opts.backupFlushMs || 5000,
    backupDays: opts.backupDays || 5,
    // Apps nobody uses move off a filling disk, when storage has them (cold.js). On when backups go to object storage.
    offload: opts.offload ?? (!!opts.backups && !opts.backups.dir),
    diskHigh: opts.diskHigh ?? 0.7, diskLow: opts.diskLow ?? 0.6, coldAfterMs: opts.coldAfterMs ?? 24 * 3600e3,
  };
  fs.mkdirSync(path.join(cfg.dataDir, 'apps'), { recursive: true });
  // Continuous backups (replicate.js): shed.db from this thread, each app's database from the cell that holds it.
  const backupBlobs = cfg.backups ? backupStore(cfg.backups) : null;
  const replicator = backupBlobs ? createReplicator({ blobs: backupBlobs, flushMs: cfg.backupFlushMs, log: (...a) => tel.log(...a) }) : null;
  const store = openStore(path.join(cfg.dataDir, 'shed.db'), { dataOpts: { queryMs: cfg.queryMs,
    ...(replicator && !cfg.cells ? { onOpen: (slug, db, file) => replicator.attach('apps/' + slug, db, file), onClose: (slug) => replicator.detach('apps/' + slug) } : {}) } });
  replicator?.attach('shed', store.db, path.join(cfg.dataDir, 'shed.db'), { always: true });
  store.data.closeAll(); // opened by an upgrade, perhaps; from here on the cells hold them
  const blobs = opts.blobs || blobsFromEnv(opts.env || {}, cfg.dataDir);
  // People's data is worked on in cells (cells.js), never here. Every call goes through onData.
  const pseudoKey = randomBytes(32);
  const cells = createCells({ count: cfg.cells, store, appsDir: path.join(cfg.dataDir, 'apps'), pseudoKey, queryMs: cfg.queryMs, log: (...a) => tel.log(...a), replicator, blobs: backupBlobs, backups: cfg.backups && { target: cfg.backups, flushMs: cfg.backupFlushMs }, ...opts.cellOpts });
  const sites = createSites({ appsDir: path.join(cfg.dataDir, 'apps'), store, blobs: backupBlobs, log: (...a) => tel.log(...a), room: () => spaceGuard(true, false) });
  const used = new Map(); // app -> when its data or pages were last asked for, since this server started
  const GROWS = new Set(['write', 'writeMany', 'addEntries', 'undo', 'report']);
  // Before anything that adds to the disk. Nearly full: make room first, and let whoever is adding wait for it. If that
  // didn't help, say so, rather than let SQLite fail half way and leave the accounts database without room to work.
  // Reading, and deleting to make room, go on regardless.
  let diskAt = 0, diskLevel = 0;
  async function spaceGuard(fresh = false, adding = true) {
    const look = () => { const d = tel.diskUsage(); diskAt = Date.now(); diskLevel = d ? Math.max(d.ratio, d.files || 0) : 0; };
    if (fresh || Date.now() - diskAt > (diskLevel > 0.8 ? 100 : 2000)) look();
    if (diskLevel <= 0.9) return;
    if (backupBlobs && cfg.offload) { await makeRoom().catch(() => { /* logged */ }); look(); }
    if (diskLevel > 0.95) throw new HttpError(507, `This Shed is out of space right now, so ${adding ? 'this wasn\'t saved. Nothing already saved is lost' : 'this app can\'t be opened. Its data is safe'}. Try again later.`);
  }
  async function onData(user, app, op, args) {
    if (op !== 'sample') used.set(app.slug, Date.now()); // a look at what someone has doesn't keep an app on the disk
    if (op === 'remove' || op === 'undo') args = { ...args, lim: dataLimits(app) }; // how much history to keep
    // An app that's off this disk is about to come back to it, so that needs room too.
    if (GROWS.has(op)) await spaceGuard(); else if (backupBlobs && !fs.existsSync(path.join(appDir(app.slug), 'data.db')) && fs.existsSync(noteOf(path.join(appDir(app.slug), 'data.db')))) await spaceGuard(true, false);
    try { return await cells.call(app, op, args); }
    catch (e) { if (e.limit) throw limitHit(e.limit, user, app.slug, e.status, e.message); if (/disk is full/.test(e.message)) throw new HttpError(507, 'This Shed ran out of space, so this wasn\'t saved. Nothing already saved is lost. Try again later.'); throw e; }
  }
  // What a cell needs to know about the person and the app to check a request: never more than this.
  const rulesOf = (app) => (app.rules ? JSON.parse(app.rules) : {});
  const whoIs = (user, role) => ({ email: user?.email || null, role });
  const dataLimits = (app) => { const l = limitsForApp(app); return { records: l.recordsPerApp, bytes: l.dataBytesPerApp }; };
  // Shed's own pages get the operator's privacy and terms links in their footer, when it has them.
  const legalLinks = Object.entries(cfg.legal).map(([slug, d]) => `<a href="/${slug}">${d.label}</a> · `).join('');
  const html = (res, status, body) => {
    const tagged = res.seo && status === 200 ? seoHead(body, res.seo.origin, res.seo.path) : body;
    const ga = cfg.gaId && res.seo && status === 200 && isMarketingPath(res.seo.path) && tagged.includes('</body>');
    if (ga) res.ga = true;
    sendHtml(res, status, (ga ? tagged.replace('</body>', `${analyticsSnippet(cfg.gaId)}</body>`) : tagged).replace('<!--sh-legal-->', legalLinks));
  };
  // Started once, on first use; a failure is logged and the button answers with an error, not a crash.
  let googleSignIn = null;
  const google = () => (googleSignIn ??= createGoogleSignIn({ ...cfg.google, baseUrl: `${base.protocol}//${base.host}`, dataDir: cfg.dataDir, secure: cfg.secure, quiet: !!opts.log }));
  if (cfg.google) google().catch((e) => cfg.log(`Google sign-in is off: ${e.message}`));
  const tel = createTelemetry({ db: store.db, cfg });
  // Certificates come from Fly (FLY_API_TOKEN + FLY_APP_NAME). Self-hosting elsewhere: SHED_CUSTOM_DOMAINS=on says a proxy in front makes them.
  // With neither, custom domains stay off for everyone, whatever the flag says (domainsReady).
  const domainCerts = opts.domainCerts !== undefined ? opts.domainCerts
    : (opts.env?.FLY_API_TOKEN && opts.env?.FLY_APP_NAME ? flyCerts({ token: opts.env.FLY_API_TOKEN, app: opts.env.FLY_APP_NAME, scheme: opts.env.FLY_API_AUTH }) : null);
  const domainsReady = !!domainCerts || !!opts.customDomains;
  // New domains move along only while the app's owner has the flag. A domain that is already live is not asked again.
  const domains = createDomains({ store, dnsLookup: opts.domainDns, log: (...a) => tel.log(...a), certs: domainCerts,
    mayAdvance: (row) => domainsReady && flagOnFor('custom_domains', store.app(row.app_slug)) });
  const stripe = createStripe(cfg.stripe || {});
  cfg.billing = stripe.enabled;
  cfg.soloBilling = stripe.solo;
  // What an admin does while viewing as someone is theirs, not the person's: their numbers stay true,
  // and the log says who looked. (Writes are refused anyway; this covers sign-ins, opens and the like.)
  const rawTrack = tel.track;
  tel.track = (kind, o = {}) => rawTrack(kind, o.user?.readOnly ? { ...o, user: o.user.actor, meta: { ...o.meta, viewing_as: o.user.email } } : o);
  const ours = oursMatcher({ isAdmin: (email) => !!cfg.admins?.(email), reviewEmail: cfg.reviewLogin?.email, patterns: cfg.testAccounts });
  const insights = createInsights({ db: store.db, now: cfg.now || Date.now, isAdmin: (email) => !!cfg.admins?.(email), ours });
  store.rollupReach(0, Math.floor(Date.now() / 864e5)); // anonymous visitor-days outlive the visits behind them
  tel.checkDisk();
  const subscribers = new Map(); // slug -> Map<res, anonymous?>
  const hits = new Map(); // rate-limit key -> [timestamps]
  const streamsBy = new Map(); // who (an address, or a signed-in person) -> open live-update streams
  let streamCount = 0;
  const redact = redactor(pseudoKey);

  // For rate limits: an IPv6 visitor is their /64, since anyone with one network has billions of addresses in it.
  const clientIp = (req) => {
    const ip = String((cfg.clientIpHeader && req.headers[cfg.clientIpHeader]) || req.socket.remoteAddress || '').split(',')[0].trim();
    return ip.includes(':') && !ip.startsWith('::ffff:') ? ipv6Prefix(ip) : ip;
  };
  function limit(key, max, windowMs, message) {
    const recent = (hits.get(key) || []).filter((t) => t > Date.now() - windowMs);
    if (recent.length >= max) throw new HttpError(429, message);
    // A bounded table: past this many keys, the oldest go first, so varied keys can't use up memory.
    if (!hits.has(key) && hits.size >= MAX_LIMIT_KEYS) hits.delete(hits.keys().next().value);
    hits.set(key, [...recent, Date.now()]);
  }
  // Visits to the public pages and the crawlers that read them, counted here (see traffic.js).
  const traffic = createTraffic({ db: store.db });
  // Expired sign-in links, device codes, handoff codes and sessions are deleted, and old rate-limit entries dropped.
  const sweep = setInterval(() => {
    store.purgeExpired();
    const today = Math.floor(Date.now() / 864e5);
    store.rollupReach(today - 4, today);
    store.purgeVisits(today - 90);
    traffic.purge(today - 400);
    tel.purge();
    tel.checkDisk();
    const cutoff = Date.now() - 60 * 60e3;
    for (const [k, v] of hits) if (!v.some((t) => t > cutoff)) hits.delete(k);
  }, 10 * 60e3);
  sweep.unref();

  // The Infra tab on /admin: the process, requests, database and storage, with the live-update streams open now.
  const infraNow = () => tel.infra({ streams: { open: streamCount, max: cfg.maxStreams, apps: [...subscribers.values()].filter((x) => x.size).length }, cells: cells.status().cells, slow_apps: cells.status().slow, room: { on: !!(backupBlobs && cfg.offload), ...moved }, backups: backupStatus(), pages_in_memory: sites.stats() });
  const limitHit = (limit, user, app, status, message) => { tel.track('limit_hit', { user, app, meta: { limit } }); return new HttpError(status, message); };
  const platformUrl = (p = '/') => `${cfg.proto}//${cfg.baseHost}${p}`;
  const appUrl = (slug, p = '/') => `${cfg.proto}//${slug}.${cfg.appsHost}${p}`;
  // The address people are shown, copy and share: the app's live custom domain if it has one, else its shedcloud.app address.
  // appUrl stays for what must keep the original host (platform paths like /_shed/*, redirects, the sign-in handoff).
  const appAddress = (slug, p = '/') => { const d = primaryDomain(store.customDomainsFor(slug)); return d ? `${cfg.proto}//${d.host}${p}` : appUrl(slug, p); };
  // Teams keep their address on the platform's domain: their pages are Shed's own, never anyone's upload.
  const teamUrl = (slug, p = '/') => `${cfg.proto}//${slug}.${cfg.baseHost}${p}`;
  const appDir = (slug) => path.join(cfg.dataDir, 'apps', slug);
  // Passkeys belong to the platform's own address: the RP ID is its hostname, and only its origin may use them.
  const passkeyRp = { origin: `${cfg.proto}//${cfg.baseHost}`, rpId: base.hostname.toLowerCase() };
  const MAX_PASSKEYS = 20;

  // ------------------------------------------------- AI apps: Claude, ChatGPT (oauth.js, remote.js)
  const origin = `${cfg.proto}//${cfg.baseHost}`;
  const mcpUrl = `${origin}/mcp`;
  const oauth = createOAuth({ store, cfg, origin, mcpUrl, html, json, send, redirect, readBody, limit, clientIp, tel, pages });
  // What the connector can do, as the person who connected it. Same checks as the API.
  const ops = {
    me: (user) => ({ email: user.email, plan: planInfo(user) }),
    apps: (user) => appsFor(user),
    teams: (user) => store.teamsFor(user.email).map((t) => ({ ...teamSummary(t), ...viewOpen(t.slug, user) })),
    app(user, slug, { owner = false } = {}) {
      const s = String(slug || '').trim().toLowerCase();
      const app = SLUG_RE.test(s) ? store.app(s) || ownSuffixedApp(user, s) : null;
      const role = app ? store.roleFor(app, user, cfg.orgDomain) : 'none';
      if (!app || rank(role) < rank('viewer')) throw new HttpError(404, `There's no app called "${slug}" that you can open. list_apps shows the user's apps.`);
      if (owner && role !== 'owner') throw new HttpError(403, `Only an owner of "${app.slug}" can do that, and the user is ${role === 'editor' ? 'an editor' : 'a viewer'}. Its owner is ${store.userById(app.owner_id)?.email || 'someone else'}.`);
      return app;
    },
    // A new app's address: the title's slug, or slug-2, slug-3... never someone else's (or the user's own) existing app.
    // A team's apps keep plain names, as they do from the CLI.
    freeSlug(base, user, team = null) {
      if (cfg.freeSuffix && user && !team && planFor(user) === 'free') {
        for (let n = 0; n < 50; n++) { const s = suffixed(user, base, n); if (!takenSlug(s)) return s; }
      }
      const b = RESERVED.has(base) ? base + '-app' : base;
      for (let i = 1; i < 1000; i++) {
        const s = i === 1 ? b : `${b.slice(0, 36).replace(/-+$/, '')}-${i}`;
        if (!store.app(s) && !store.team(s) && !RESERVED.has(s)) return s;
      }
      throw new HttpError(409, 'Pick a different title: that address is taken.');
    },
    deploy: (user, slug, body) => deployFiles(user, slug, body),
    settings: (user, app, body) => changeSettings(user, app, body),
    appUrl: (slug) => appAddress(slug),
    visits: (app) => visitsFor(app),
    settingsOf: (app, user) => settingsOut(app, user),
    problems: (app, opts) => onData(null, app, 'problems', opts),
    problemCounts: (app) => onData(null, app, 'problemCounts'),
    files: (app) => { const f = store.fileBytes(app.slug); return { count: f.c, bytes: f.n }; },
    share: (user, app, body) => shareApp(user, app, body),
    info: (user, app) => ({ ...describe(app, user), members: store.members(app.slug), versions: store.versions(app.slug), records: store.countRecords(app.slug) }),
    async code(app) {
      await sites.ensure(app);
      const root = path.join(appDir(app.slug), `v${app.current_version}`);
      const TEXT = /\.(html?|css|m?js|jsx|tsx?|json|svg|txt|md|csv)$/i;
      const files = [], skipped = [];
      const walk = async (dir, rel) => {
        for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) await walk(path.join(dir, e.name), r);
          else if (TEXT.test(e.name)) files.push({ path: r, text: await fsp.readFile(path.join(dir, e.name), 'utf8') });
          else skipped.push(r);
        }
      };
      await walk(root, '');
      files.sort((a, b) => (a.path === 'index.html' ? -1 : b.path === 'index.html' ? 1 : a.path.localeCompare(b.path)));
      // A page Shed made from a React component carries the component: hand that back, not the wrapper.
      const index = files.find((f) => f.path === 'index.html');
      const m = index?.text.match(/<script type="application\/json" id="shed-source">([\s\S]*?)<\/script>/);
      let react = null;
      if (m) try { react = JSON.parse(m[1]); } catch { /* not ours after all */ }
      return { files, react, skipped };
    },
    // Every file of the live version, as bytes (base64), for an admin or the owner to pull the source: GET /api/apps/<app>/code.
    async source(app) {
      await sites.ensure(app);
      const root = path.join(appDir(app.slug), `v${app.current_version}`);
      const files = [];
      const walk = async (dir, rel) => {
        for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) await walk(path.join(dir, e.name), r);
          else if (e.isFile()) files.push({ path: r, data: (await fsp.readFile(path.join(dir, e.name))).toString('base64') });
        }
      };
      await walk(root, '');
      files.sort((x, y) => x.path.localeCompare(y.path));
      return { app: app.slug, version: app.current_version, files };
    },
    // "Make it yours": the files behind a Shed link this person can open, to publish as an app of their own.
    // A folder with an app.html (a demo's take-away copy) gives just that page; otherwise the folder's files.
    // Anyone who can open the page can already read its code, so viewing is enough. Data is never copied.
    async copySource(user, link) {
      let u;
      try { u = new URL(/^https?:\/\//i.test(String(link).trim()) ? String(link).trim() : 'https://' + String(link).trim()); } catch { throw new HttpError(400, 'That isn\'t a link. Use the address of a Shed app, like ' + appUrl('demo', '/lunch/') + '.'); }
      const host = u.hostname.toLowerCase();
      const suffix = [cfg.appsHost, cfg.baseHost].map((h) => '.' + h.split(':')[0]).find((s) => host.endsWith(s));
      const slug = suffix ? host.slice(0, -suffix.length) : null;
      const app = slug && store.app(slug);
      if (!app || rank(store.roleFor(app, user, cfg.orgDomain)) < rank('viewer')) throw new HttpError(404, 'There\'s no Shed app at that link that this person can open.');
      const parts = decodeURIComponent(u.pathname).split('/').filter(Boolean);
      if (parts.length && /\.html?$/i.test(parts[parts.length - 1])) parts.pop();
      if (parts.some((s) => s === '..' || s.startsWith('.'))) throw new HttpError(400, 'That link points outside the app.');
      await sites.ensure(app);
      const root = path.join(appDir(app.slug), `v${app.current_version}`);
      const dir = path.join(root, ...parts);
      const take = path.join(dir, 'app.html');
      const files = [];
      if (fs.existsSync(take)) files.push({ path: 'index.html', data: (await fsp.readFile(take)).toString('base64') });
      else {
        if (!fs.existsSync(path.join(dir, 'index.html'))) throw new HttpError(404, 'There\'s no page at that link to copy.');
        const walk = async (d, rel) => {
          for (const e of await fsp.readdir(d, { withFileTypes: true })) {
            const r = rel ? `${rel}/${e.name}` : e.name;
            if (e.isDirectory()) await walk(path.join(d, e.name), r);
            else files.push({ path: r, data: (await fsp.readFile(path.join(d, e.name))).toString('base64') });
          }
        };
        await walk(dir, '');
      }
      return { app, files, rules: app.rules ? JSON.parse(app.rules) : null };
    },
    // What this person could read in the browser: private and anonymous collections follow their rules.
    data(user, app, collection, max) {
      return onData(user, app, 'collections', { rules: rulesOf(app), who: whoIs(user, store.roleFor(app, user, cfg.orgDomain)), collection, max });
    },
    // The data a new app of theirs could use (dataSource's rule: same creator or same team): names, counts and a few
    // entries to tell the fields from, never more than this person could read in the app itself.
    async connectable(user, team = null, { samples = true } = {}) {
      const apps = store.appsFor(user, cfg.orgDomain).filter((x) => x.owner_id === user.id || (team && x.team_slug === team.slug))
        .filter((x) => rank(store.roleFor(x, user, cfg.orgDomain)) >= rank('viewer'));
      const away = (x) => !fs.existsSync(path.join(appDir(x.slug), 'data.db')) && fs.existsSync(noteOf(path.join(appDir(x.slug), 'data.db')));
      // Publishing only checks for a repeated list: apps that have left the disk aren't fetched for that.
      const out = await Promise.all(apps.filter((x) => samples || !away(x)).map(async (x) => {
        const rules = x.rules ? JSON.parse(x.rules) : {}, role = store.roleFor(x, user, cfg.orgDomain);
        const cols = await onData(user, x, 'sample', { limit: samples ? 50 : 0 });
        return { slug: x.slug, name: x.name, team: x.team_slug || null, role, collections: cols.map((c) => {
          const rule = rules[c.name] || null, hidden = role !== 'owner' && (rule === 'private' || rule === 'anonymous');
          return { name: c.name, rule, hidden, count: hidden ? null : c.count, sample: hidden ? [] : c.sample };
        }) };
      }));
      return out.filter((x) => x.collections.length);
    },
    // Agents and the CLI add entries for the person: fill an app from a list, or record what they're told.
    // The same checks as the app's own page, plus one: nobody adds answers to an anonymous collection
    // except the people answering, so an owner can't fill their own survey.
    async addEntries(user, app, collection, records, via, { noReplace = false } = {}) {
      if (!NAME_RE.test(collection || '')) throw new HttpError(400, `A collection name is 1 to 64 letters, digits, _ or -, like "responses".`);
      if (!Array.isArray(records) || !records.length) throw new HttpError(400, 'records is a list of one or more JSON objects.');
      if (records.length > MAX_ENTRIES_PER_CALL) throw new HttpError(400, `That's ${records.length} entries. Send at most ${MAX_ENTRIES_PER_CALL} at a time.`);
      const role = store.roleFor(app, user, cfg.orgDomain), rules = rulesOf(app), who = whoIs(user, role);
      const { rule, needEdit } = recordRules(rules, who, collection);
      needEdit();
      if (rule === 'anonymous') throw new HttpError(403, `"${collection}" in ${app.slug} collects anonymous answers, so only the people answering can add to it. Entries can still be removed.`);
      freeDiskGuard(limitsForApp(app), user, app.slug);
      const done = await onData(user, app, 'addEntries', { rules, who, lim: dataLimits(app), collection, records, via, noReplace, maxRecordBytes: cfg.maxRecordBytes });
      for (const w of done) wrote(app, user, role, collection, rule, w, via);
      tel.track('entries_added', { user, app: app.slug, meta: { count: records.length, via } });
      const ids = (created) => done.filter((w) => w.created === created).map((w) => w.record.id);
      return { collection, added: ids(true), replaced: ids(false) };
    },
    // Change some fields of one entry and keep the rest.
    async updateEntry(user, app, collection, id, fields, via) {
      if (!NAME_RE.test(collection || '')) throw new HttpError(400, `"${collection}" isn't a collection in ${app.slug}.`);
      if (!ID_RE.test(String(id ?? ''))) throw new HttpError(400, 'id is the entry\'s id, as get_app_data shows it.');
      const role = store.roleFor(app, user, cfg.orgDomain), rules = rulesOf(app), who = whoIs(user, role);
      const { rule } = recordRules(rules, who, collection);
      if (rule === 'anonymous') throw new HttpError(403, `"${collection}" in ${app.slug} collects anonymous answers, which can't be changed. They can be removed.`);
      const w = await onData(user, app, 'write', { rules, who, lim: dataLimits(app), collection, method: 'PATCH', id: String(id), body: fields, via })
        .catch((e) => { throw e.status === 404 && e.message === 'Not found.' ? new HttpError(404, `There's no entry "${id}" in "${collection}".`) : e; });
      wrote(app, user, role, collection, rule, w, via);
      tel.track('entries_added', { user, app: app.slug, meta: { count: 1, via, update: true } });
      return w.record;
    },
    // Owners take entries out: a mistaken sign-up, a duplicate, something rude.
    async removeEntries(user, app, collection, ids, via = null) {
      if (!NAME_RE.test(collection || '')) throw new HttpError(400, `"${collection}" isn't a collection in ${app.slug}.`);
      const r = await onData(user, app, 'remove', { who: whoIs(user, 'owner'), collection, ids: ids.map(String), via });
      for (const id of r.removed) broadcast(app.slug, { op: 'delete', collection, id, by: user.email, author: user.email });
      if (r.removed.length) tel.track('entries_removed', { user, app: app.slug, meta: { count: r.removed.length } });
      return r;
    },
    // A query or totals for a chat: the same language as the page's c.query / c.group, under the same rules.
    async query(user, app, collection, qy) {
      if (!NAME_RE.test(collection || '')) throw new HttpError(400, `"${collection}" isn't a collection name.`);
      const { rule, owner } = recordRules(rulesOf(app), whoIs(user, store.roleFor(app, user, cfg.orgDomain)), collection);
      if (rule === 'anonymous' && !owner) throw new HttpError(403, `"${collection}" collects anonymous answers: only the app's owners can read them.`);
      const by = rule === 'private' && !owner ? user.email : undefined;
      const totals = qy.groupBy !== undefined || ['sum', 'avg', 'min', 'max'].some((k) => qy[k] !== undefined) || qy.count;
      return { rule, ...await onData(user, app, totals ? 'aggregate' : 'query', { collection, qy, by }) };
    },
    // The last 30 days of changes to an app's data, for its owners.
    history: (user, app, opts) => onData(user, app, 'history', opts),
    // Puts records back the way they were before the given changes (newest first), and tells open pages.
    async undo(user, app, changes, via = null) {
      const rules = rulesOf(app);
      const done = await onData(user, app, 'undo', { changes, email: user.email, via });
      for (const { result, collection, id, author, record } of done) {
        const rule = rules[collection] || null;
        if (result === 'removed') broadcast(app.slug, { op: 'delete', collection, id, by: user.email, author }, rule);
        else if (record) broadcast(app.slug, { op: 'put', collection, id, record, by: rule === 'anonymous' ? null : user.email, author: record._meta.created_by }, rule);
      }
      tel.track('data_undo', { user, app: app.slug, meta: { count: done.length, via } });
      return done.map(({ seq, collection, id, result }) => ({ seq, collection, id, result }));
    },
    rollback(user, app, raw) {
      const version = Number(String(raw ?? '').replace(/^v/i, ''));
      const all = store.versions(app.slug).map((v) => v.version);
      if (!all.includes(version)) throw new HttpError(400, `There's no version ${raw ?? ''} of "${app.slug}". It has ${all.map((n) => 'v' + n).join(', ')}.`);
      store.setCurrentVersion(app.slug, version);
      tel.track('rollback', { user, app: app.slug, meta: { version, via: 'ai' } });
      return describe(store.app(app.slug), user);
    },
    async remove(user, app) {
      if (app.owner_id !== user.id && store.teamRole(app.team_slug, user.email) !== 'admin') throw new HttpError(403, 'Only the person who made an app (or a team admin) can delete it.');
      const out = { slug: app.slug, versions: store.versions(app.slug).length, records: store.countRecords(app.slug) };
      await deleteWholeApp(app.slug);
      tel.track('app_deleted', { user, app: app.slug, meta: { via: 'ai' } });
      return out;
    },
  };
  const remote = createRemoteMcp({ ops, origin, tel, uploads: cfg.uploads });
  const MCP_CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Expose-Headers': 'www-authenticate' };
  async function mcpEndpoint(req, res) {
    if (req.method === 'OPTIONS') return send(res, 204, '', MCP_CORS);
    // No server-to-client stream: every answer comes back on the POST that asked.
    if (req.method !== 'POST') return send(res, 405, JSON.stringify({ error: 'Use POST.' }), { Allow: 'POST', 'Content-Type': 'application/json', ...MCP_CORS });
    const bearer = (req.headers.authorization || '').match(/^Bearer (.+)$/)?.[1];
    const user = bearer ? store.sessionUser(bearer, 'mcp') : null;
    if (!user) {
      return send(res, 401, JSON.stringify({ error: 'Connect Shed first: sign in to give this app access.' }), { 'Content-Type': 'application/json', ...MCP_CORS,
        'WWW-Authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"${bearer ? ', error="invalid_token"' : ''}, scope="shed"` });
    }
    let body;
    try { body = JSON.parse((await readBody(req, maxBodyFor(user))).toString()); }
    catch (e) { if (e.status === 413) throw e; return send(res, 400, JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }), { 'Content-Type': 'application/json', ...MCP_CORS }); }
    const batch = Array.isArray(body);
    const replies = (await Promise.all((batch ? body : [body]).map((m) => remote.message(user, m)))).filter(Boolean);
    if (!replies.length) return send(res, 202, '', MCP_CORS);
    return send(res, 200, JSON.stringify(batch ? replies : replies[0]), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...MCP_CORS });
  }

  // ---------------------------------------------------------------- plans
  // A person's own apps are on 'free' (Cloud Free limits), 'unlimited' (the server's limits) or
  // 'self-hosted' (no plans at all). Apps that belong to a team are on Cloud Team, whoever made them.
  // The plans an admin can give someone by hand, as [users.plan value, label]. '' is the default.
  function adminPlans() {
    return [['', `Default (${cfg.planNames.free}, or no limits on the allow list)`], ['solo', cfg.planNames.solo], ['unlimited', 'No limits']];
  }
  function planFor(user) {
    if (!cfg.freePlan) return 'self-hosted';
    if (!user) return 'unlimited'; // an app whose creator is gone keeps the server's limits
    if (user.plan) return user.plan === 'team' ? 'unlimited' : user.plan;
    return cfg.allowedEmails?.(user.email) ? 'unlimited' : 'free';
  }
  // Feature flags (flags.js). Judged by the person, or by an app's owner: flagOnFor(app).
  const flags = createFlags({ store, planOf: planFor });
  const flagOnFor = (name, app) => flags.onForApp(name, app);
  // Cloud Free apps get a short suffix (standup-k7f2), so a good name isn't first come, first served, and
  // no free app can pass for something official. The suffix comes from the person and the name, so deploying
  // "standup" again finds the same app. Team and unlimited apps keep the name as asked.
  const SUFFIX_CHARS = '23456789abcdefghjkmnpqrstuvwxyz';
  function suffixFor(user, base, n = 0) {
    const h = createHash('sha256').update(`shed-suffix:${user.id}:${base}:${n}`).digest();
    return Array.from(h.subarray(0, 4), (b) => SUFFIX_CHARS[b % SUFFIX_CHARS.length]).join('');
  }
  const suffixed = (user, base, n) => `${base.slice(0, 35).replace(/-+$/, '')}-${suffixFor(user, base, n)}`;
  const takenSlug = (s) => store.app(s) || store.team(s) || RESERVED.has(s);
  // A free person's own app by the name they gave it, without its suffix ("standup" for standup-k7f2).
  function ownSuffixedApp(user, base) {
    if (!cfg.freeSuffix || !user) return null; // whatever their plan now: the app keeps its address after an upgrade
    for (let n = 0; n < 10; n++) {
      const a = store.app(suffixed(user, base, n));
      if (a && a.owner_id === user.id) return a;
    }
    return null;
  }
  // The address a deploy from the CLI or the API goes to. Unchanged for an app the person can already open,
  // for team apps, and off Cloud Free; otherwise the person's own suffixed address for that name.
  function deploySlug(user, slug, team) {
    if (!cfg.freeSuffix || team) return slug;
    const app = store.app(slug);
    if (app && rank(store.roleFor(app, user, cfg.orgDomain)) >= rank('viewer')) return slug;
    if (planFor(user) !== 'free') return ownSuffixedApp(user, slug)?.slug || slug;
    const m = slug.match(/^(.+)-([a-z0-9]{4})$/);
    if (!app && m && [...Array(10).keys()].some((n) => suffixFor(user, m[1], n) === m[2])) return slug; // already theirs, e.g. from shed.json
    for (let n = 0; n < 10; n++) {
      const s = suffixed(user, slug, n), a = store.app(s);
      if (a ? a.owner_id === user.id : !takenSlug(s)) return s;
    }
    throw new HttpError(409, 'Pick a different name: that address is taken.');
  }
  const serverLimits = () => ({ apps: Infinity, deployBytes: cfg.maxDeployBytes, recordsPerApp: cfg.maxRecordsPerApp, dataBytesPerApp: cfg.maxDataBytesPerApp, keepVersions: cfg.keepVersions, members: Infinity,
    filesBytesPerApp: cfg.maxFilesBytesPerApp, fileBytes: cfg.maxFileBytes });
  function limitsFor(user) {
    const f = cfg.freePlan;
    if (planFor(user) === 'solo') {
      const s = cfg.soloPlan;
      return { apps: s.apps, deployBytes: Math.min(s.deploy_mb * 1048576, cfg.maxDeployBytes), recordsPerApp: Math.min(s.records, cfg.maxRecordsPerApp),
        dataBytesPerApp: Math.min(s.data_mb * 1048576, cfg.maxDataBytesPerApp), keepVersions: s.versions,
        filesBytesPerApp: Math.min(s.files_mb * 1048576, cfg.maxFilesBytesPerApp), fileBytes: cfg.maxFileBytes };
    }
    if (planFor(user) === 'free') {
      return { apps: f.apps, deployBytes: f.deploy_mb * 1024 * 1024, recordsPerApp: f.records, dataBytesPerApp: f.data_mb * 1024 * 1024, keepVersions: f.versions,
        filesBytesPerApp: Math.min((f.files_mb ?? 100) * 1048576, cfg.maxFilesBytesPerApp), fileBytes: Math.min(10 * 1048576, cfg.maxFileBytes) };
    }
    return serverLimits();
  }
  // Cloud Team's limits, never above the server's own.
  function teamLimits() {
    if (!cfg.freePlan) return serverLimits();
    const t = cfg.teamPlan;
    return { apps: t.apps, deployBytes: Math.min(t.deploy_mb * 1024 * 1024, cfg.maxDeployBytes), recordsPerApp: Math.min(t.records, cfg.maxRecordsPerApp),
      dataBytesPerApp: Math.min(t.data_mb * 1024 * 1024, cfg.maxDataBytesPerApp), keepVersions: t.versions, members: t.members,
      filesBytesPerApp: Math.min((t.files_mb ?? 1024) * 1048576, cfg.maxFilesBytesPerApp), fileBytes: cfg.maxFileBytes };
  }
  // An app's limits: its team's, or else its creator's.
  const limitsForApp = (app) => app.team_slug ? teamLimits() : limitsFor(store.userById(app.owner_id));
  const mb = (b) => Math.round(b / 1024 / 1024);
  const fin = (n) => Number.isFinite(n) ? n : null;
  function planInfo(user) {
    const plan = planFor(user);
    const l = limitsFor(user);
    return {
      name: plan, label: { free: cfg.planNames.free, solo: cfg.planNames.solo, unlimited: 'No limits', 'self-hosted': 'Self-hosted' }[plan] || plan,
      limits: { apps: fin(l.apps), deploy_mb: mb(l.deployBytes), records_per_app: l.recordsPerApp, data_mb_per_app: mb(l.dataBytesPerApp), ...(cfg.uploads ? { files_mb_per_app: mb(l.filesBytesPerApp) } : {}), versions: l.keepVersions },
      usage: { apps: store.appsOwnedBy(user.id) },
      teams: store.teamsFor(user.email).map((t) => ({ ...teamSummary(t), ...viewOpen(t.slug, user) })),
      ...(plan === 'free' && cfg.site ? { upgrade_url: platformUrl(upgradePath()) } : {}),
      // What the next plan up gives them, for the dashboard's upgrade prompts. Only where it can be bought on the spot.
      ...(plan === 'free' && stripe.solo ? { upgrade: { name: cfg.planNames.solo, price: cfg.soloPrice, apps: cfg.soloPlan.apps, data_mb: cfg.soloPlan.data_mb } } : {}),
      ...(plan === 'solo' ? { billing: billingOut(store.billing('solo:' + user.email)) } : {}),
    };
  }
  const upgradePath = () => (stripe.solo ? '/upgrade?plan=solo' : '/pricing');
  // A paid plan's state as its payer sees it: nothing that identifies them at Stripe.
  const billingOut = (b) => b ? { status: b.status, renews_at: b.cancel_at ? null : b.renews_at, ends_at: b.cancel_at } : null;
  // While viewing as someone, an app's or team's address must go through Shed first: the address on its own
  // would use whatever session this browser already has there (the admin's), not the viewed person's.
  const viewOpen = (slug, user) => user?.readOnly ? { open_url: platformUrl(`/auth/app?app=${slug}&next=/`) } : {};
  function teamSummary(t) {
    const l = teamLimits();
    return { slug: t.slug, name: t.name, url: teamUrl(t.slug), role: t.role || null, plan: cfg.freePlan ? cfg.planNames.team : 'Self-hosted', price: cfg.freePlan ? cfg.teamIntroPrice || cfg.teamPrice : null,
      usage: { apps: t.apps, members: t.members }, billing: store.billing(t.slug)?.status || null, plan_ends_at: store.billing(t.slug)?.cancel_at || null,
      limits: { apps: fin(l.apps), members: fin(l.members), deploy_mb: mb(l.deployBytes), records_per_app: l.recordsPerApp, data_mb_per_app: mb(l.dataBytesPerApp), versions: l.keepVersions } };
  }
  // The contact as people read it in a message: the address, not the mailto: link.
  const reachOut = cfg.contact ? `Reach out: ${cfg.contact.replace(/^mailto:/i, '')}` : 'Ask the people who run this Shed.';
  const isAdmin = (user) => !!(user && cfg.admins?.(user.email));

  // ------------------------------------------- view as someone (server admins, read only)
  // An admin can see Shed as one person sees it, to help them or to look into a report: their apps,
  // settings and data, exactly as they can. Nothing can be changed, and it lasts an hour at most.
  // The session is the person's, with the admin as its actor; it stops counting the moment the actor
  // is no longer an admin. Every start, stop and app opened is logged under the admin.
  const VIEW_TTL = 60 * 60e3;
  const READ_ONLY_MSG = (u) => `You're viewing Shed as ${u.email}, read only, so nothing can be changed. Stop viewing to make changes as yourself.`;
  function sessionUser(t, kind, slug = null) {
    const u = store.sessionUser(t, kind, slug);
    if (!u?.actor_id) return u;
    const actor = store.userById(u.actor_id);
    if (!actor || !isAdmin(actor)) return null;
    const { actor_id, ...person } = u;
    return { ...person, readOnly: true, actor };
  }
  // Free apps stop growing when the disk is nearly full; everything already there keeps working.
  function freeDiskGuard(lim, user, slug) {
    if (!cfg.freePlan || lim.deployBytes !== (cfg.freePlan.deploy_mb * 1048576)) return;
    const d = tel.diskUsage();
    if (d && d.ratio > cfg.freeDiskStop) {
      tel.alert('disk:free-stop', `Free apps can't grow: the disk is ${Math.round(d.ratio * 100)}% full`, { fix: 'Extend the volume: fly volumes extend <id> -s <GB>' }).catch(() => {});
      throw limitHit('disk', user, slug, 507, `This Shed is short on space for free apps right now, so this change wasn't saved. Your app and its data are fine. Try again later.${freeNote(user)}`);
    }
  }
  // Every email Shed sends to someone who didn't ask the server for it themselves counts here.
  function emailBudget() {
    try { limit('email-global', cfg.maxEmailsPerHour, 60 * 60e3, 'Shed is sending a lot of email right now. Try again in a few minutes.'); }
    catch (e) { tel.alert('email:global-cap', 'The hourly email cap was hit', { cap: cfg.maxEmailsPerHour }).catch(() => {}); throw e; }
  }
  // ------------------------------------------------- an app's own settings (owners set them)
  // embed: sites allowed to show the app in a frame.
  function appSettings(app) {
    let s = {};
    try { s = app?.settings ? JSON.parse(app.settings) : {}; } catch { s = {}; }
    return { embed: Array.isArray(s.embed) ? s.embed : [], connect: Array.isArray(s.connect) ? s.connect : [],
      gtm: typeof s.gtm === 'string' ? s.gtm : '', llms: typeof s.llms === 'string' ? s.llms : '' };
  }
  // A site to embed on: a host name, like "acme.com" or "www.acme.com". Never a path, a port or a wildcard.
  function embedHost(raw) {
    let h = String(raw || '').trim().toLowerCase();
    try { if (/^https?:\/\//.test(h)) h = new URL(h).hostname; } catch { /* checked below */ }
    h = h.replace(/\/.*$/, '').replace(/^\*\./, '');
    if (!/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h)) throw new HttpError(400, `"${raw}" isn't a website address. Use one like acme.com.`);
    return h;
  }
  const LLMS_MAX = 20 * 1024;
  // The Google Tag Manager ID that goes on an app's pages: only when the gtm flag is on for the app's owner.
  const gtmFor = (app) => { const id = appSettings(app).gtm; return id && flagOnFor('gtm', app) ? id : null; };
  function changeSettings(user, app, body) {
    // Owners only, here as well as in the routes that call this: the API, the app page and the AI connectors all come through it.
    if (store.roleFor(app, user, cfg.orgDomain) !== 'owner') throw new HttpError(403, 'Only an owner can change this app.');
    const cur = appSettings(app);
    const next = { embed: cur.embed, connect: cur.connect, gtm: cur.gtm, llms: cur.llms };
    // "Email new entries" is one switch per owner, kept apart from the app's settings. Any owner can set any owner's (notify_for: their email); without it, the caller's own.
    if (body.notify !== undefined) {
      const who = String(body.notify_for || user.email).trim().toLowerCase();
      if (!ownerEmails(app).includes(who)) throw new HttpError(400, `${who} isn't an owner of this app.`);
      store.setNotify(app.slug, store.ensureUser(who).id, !!body.notify);
    }
    if (body.embed !== undefined) {
      const list = Array.isArray(body.embed) ? body.embed : String(body.embed || '').split(/[\s,]+/);
      next.embed = [...new Set(list.filter((x) => String(x).trim()).map(embedHost))].slice(0, 10);
    }
    if (body.connect !== undefined) {
      // Other apps whose pages may use this app's data (each visitor still needs access here).
      const list = Array.isArray(body.connect) ? body.connect : String(body.connect || '').split(/[\s,]+/);
      next.connect = [...new Set(list.map((x) => String(x).trim().toLowerCase().replace(/^https?:\/\//, '').split('.')[0]).filter(Boolean))].slice(0, 20);
      for (const c of next.connect) if (!/^[a-z0-9-]{1,63}$/.test(c)) throw new HttpError(400, `"${c}" isn't an app name.`);
    }
    if (body.gtm_id !== undefined) {
      if (!flagOnFor('gtm', app)) throw new HttpError(403, "Google Tag Manager isn't available for this app yet. It is being rolled out gradually.");
      const id = String(body.gtm_id ?? '').trim().toUpperCase();
      if (id && !/^GTM-[A-Z0-9]{4,12}$/.test(id)) throw new HttpError(400, `"${String(body.gtm_id).trim().slice(0, 40)}" isn't a Google Tag Manager ID. It looks like GTM-ABC1234.`);
      next.gtm = id;
    }
    if (body.llms_txt !== undefined) {
      const text = String(body.llms_txt ?? '').replace(/\r\n?/g, '\n');
      if (Buffer.byteLength(text) > LLMS_MAX) throw new HttpError(400, `llms.txt can be up to ${LLMS_MAX / 1024} KB. This one is ${Math.ceil(Buffer.byteLength(text) / 1024)} KB.`);
      next.llms = text.trim() ? text : '';
    }
    store.setSettings(app.slug, { ...(next.embed.length ? { embed: next.embed } : {}), ...(next.connect.length ? { connect: next.connect } : {}),
      ...(next.gtm ? { gtm: next.gtm } : {}), ...(next.llms ? { llms: next.llms } : {}) });
    tel.track('app_settings', { user, app: app.slug, meta: { notify: store.notifyOn(app.slug, user.id), embed: next.embed.length, gtm: !!next.gtm, llms: !!next.llms } });
    return settingsOut(store.app(app.slug), user);
  }
  // What an owner sees (only owners are ever shown this). The Google Tag Manager ID is shown only while the flag is on.
  // notify_owners: every owner's email and whether new-entry emails go to them: the same list for every owner. notify is the caller's own row.
  function settingsOut(app, user) {
    const s = appSettings(app), gtm = flagOnFor('gtm', app);
    const on = new Set(notifyRecipients(app).map((u) => u.email));
    return { notify: !!user && store.notifyOn(app.slug, user.id), notify_email: user?.email || null, notify_owners: ownerEmails(app).map((email) => ({ email, on: on.has(email) })), embed: s.embed, connect: s.connect, llms_txt: s.llms, gtm_available: gtm, ...(gtm ? { gtm_id: s.gtm } : {}) };
  }

  // ------------------------------------------------- visits: who opened an app, for its owners
  const DAY_MS = 864e5;
  const visitKey = randomBytes(32);
  const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|slack|discord|telegram|curl|wget|python|headless/i;
  function recordVisit(req, app, user, role) {
    if (role === 'owner') return; // owners checking their own app aren't visitors
    if (BOTS.test(String(req.headers['user-agent'] || ''))) return;
    const dest = req.headers['sec-fetch-dest'];
    if (dest && dest !== 'document' && dest !== 'iframe') return;
    const day = Math.floor(Date.now() / DAY_MS);
    // Someone not signed in is a pseudonym that changes every day, from their network and browser: counted, never named.
    const visitor = user ? 'u:' + user.email : 'a:' + createHmac('sha256', visitKey).update(`${day}|${clientIp(req)}|${req.headers['user-agent'] || ''}`).digest('hex').slice(0, 16);
    try { store.visit(app.slug, day, visitor, user?.email || null); } catch { /* counting never breaks a page */ }
  }
  function visitsFor(app, days = 30) {
    const today = Math.floor(Date.now() / DAY_MS);
    const { days: rows, people, total } = store.visitStats(app.slug, today - days + 1);
    const byDay = new Map(rows.map((r) => [r.day, r]));
    return {
      days, visitors: total.visitors, views: total.views,
      daily: Array.from({ length: days }, (_, i) => { const d = today - days + 1 + i, r = byDay.get(d); return { date: new Date(d * DAY_MS).toISOString().slice(0, 10), visitors: r?.visitors || 0, views: r?.views || 0 }; }),
      people: people.map((p) => ({ email: p.email, views: p.views, last_at: p.last_at })),
    };
  }

  // ------------------------------------------------- "Email me new entries"
  // Entries from the app's own page, gathered for a couple of minutes into one email to each owner who turned this on for themselves.
  // Anyone who is no longer an owner is skipped, so removing an owner stops their emails.
  // Every owner's email: the creator, owners added in Sharing, and the admins of the app's team. Sorted, so everyone sees the same list.
  function ownerEmails(app) {
    const out = new Set();
    const creator = store.userById(app.owner_id);
    if (creator && store.roleFor(app, creator, cfg.orgDomain) === 'owner') out.add(creator.email);
    for (const m of store.members(app.slug)) if (m.role === 'owner') out.add(m.email);
    if (app.team_slug) for (const m of store.teamMembers(app.team_slug)) if (m.role === 'admin') out.add(m.email);
    return [...out].sort();
  }
  function notifyRecipients(app) {
    return store.notifyUserIds(app.slug).map((id) => store.userById(id)).filter((u) => u && store.roleFor(app, u, cfg.orgDomain) === 'owner');
  }
  const notes = new Map(); // slug -> { items: [], timer }
  function queueNotify(app, collection, rec, rule, by) {
    if (!store.notifyUserIds(app.slug).length) return;
    const n = notes.get(app.slug) || { items: [], timer: null };
    n.items.push({ collection, rec, rule, by });
    if (n.items.length > 50) n.items.shift();
    if (!n.timer) { n.timer = setTimeout(() => flushNotify(app.slug).catch((e) => tel.log('warn', 'notify', { app: app.slug, error: e.message })), cfg.notifyDelayMs); n.timer.unref?.(); }
    notes.set(app.slug, n);
  }
  const fieldText = (v) => {
    if (v && typeof v === 'object' && typeof v.url === 'string' && typeof v.name === 'string') return `${v.name} (${v.url})`;
    const t = typeof v === 'string' ? v : JSON.stringify(v);
    return t.length > 120 ? t.slice(0, 120) + '…' : t;
  };
  // The fields worth an email: blanks and the auto "at" submit time are left out, and the ones that say who to reply to come first.
  const LEAD = ['name', 'email', 'phone', 'details'];
  const blank = (v) => v === '' || v == null || (Array.isArray(v) && !v.length) || (typeof v === 'string' && !v.trim());
  function emailFields(rec) {
    const all = Object.entries(rec).filter(([k, v]) => k !== 'id' && k !== '_meta' && k !== 'at' && !blank(v));
    const rank = (k) => { const i = LEAD.indexOf(k.toLowerCase()); return i < 0 ? LEAD.length : i; };
    return all.map((e, i) => [e, i]).sort((a, b) => rank(a[0][0]) - rank(b[0][0]) || a[1] - b[1]).map(([e]) => e);
  }
  async function flushNotify(slug) {
    const n = notes.get(slug);
    notes.delete(slug);
    const app = store.app(slug);
    if (!n?.items.length || !app) return;
    const recipients = notifyRecipients(app);
    if (!recipients.length) return;
    const count = n.items.length;
    const lines = n.items.slice(-10).map(({ collection, rec, rule, by }) => {
      const fields = emailFields(rec).slice(0, 12).map(([k, v]) => `   ${k}: ${fieldText(v)}`).join('\n');
      return `• In "${collection}", from ${rule === 'anonymous' ? 'someone anonymous' : by || 'a visitor without an account'}\n${fields || '   (no fields)'}`;
    }).join('\n\n');
    const name = String(app.name).replace(/[\r\n]+/g, ' ');
    const page = platformUrl(`/apps/${slug}`);
    let sent = 0;
    for (const u of recipients) {
      // The daily limit is counted for each person, so one owner's emails never use up another's.
      try { limit(`notify:${slug}:${u.id}`, 24, DAY_MS, 'enough'); emailBudget(); } catch { continue; }
      try {
        await cfg.sendEmail({ to: u.email, subject: `${count} new entr${count === 1 ? 'y' : 'ies'} in ${name}`, link: page, cfg, kind: 'notify',
          text: `${count === 1 ? 'Someone added an entry' : `People added ${count} entries`} to "${name}" (${appAddress(slug)}).\n\n${lines}${count > 10 ? `\n\n…and ${count - 10} more.` : ''}\n\nSee them all, or turn off your emails about this app: ${page}` });
        sent++;
      } catch (e) { tel.log('warn', 'notify', { app: slug, error: e.message }); }
    }
    if (sent) tel.track('notify_sent', { app: slug, meta: { count, to: sent } });
  }

  // ------------------------------------------------- files people upload in an app (shed.files)
  const FILE_ID_RE = /^[a-f0-9-]{36}$/;
  // Shown in the browser; anything else downloads. Never HTML or SVG, which could run code on the app's address.
  const INLINE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'application/pdf', 'text/plain', 'text/csv',
    'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg', 'video/mp4', 'video/webm', 'video/quicktime']);
  // Each file's key in the blob store: <app>/files/<id>, which on disk is the app's own folder.
  const fileKey = (slug, id) => `${slug}/files/${id}`;
  // Deletes an app: its data, versions, uploads and address. Its folder is moved aside in the same step that frees the
  // name, so whoever takes the name next can never find the last app's data under it.
  async function deleteWholeApp(slug) {
    await domains.releaseApp(slug).catch(() => {});
    await removeAppFiles(slug);
    await cells.drop(slug);
    const aside = path.join(cfg.dataDir, 'apps', `.gone-${randomUUID()}`);
    try {
      try { fs.renameSync(appDir(slug), aside); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      store.deleteApp(slug);
      sites.forget(slug);
    } finally { cells.dropped(slug); }
    await fsp.rm(aside, { recursive: true, force: true });
  }
  async function removeAppFiles(slug) {
    if (blobs.kind === 'disk') return; // the app's folder goes, files and all
    for (const f of store.files(slug, undefined, 1e9)) await blobs.remove(fileKey(slug, f.id)).catch((e) => tel.log('warn', 'blob_remove', { app: slug, error: e.message }));
  }
  const fileOut = (app, f, showBy) => ({ id: f.id, name: f.name, type: f.type, size: f.size, url: appUrl(app.slug, `/_shed/files/${f.id}`), created_at: f.created_at, ...(showBy ? { created_by: f.created_by } : {}) });
  function cleanName(raw) {
    let n = '';
    try { n = decodeURIComponent(String(raw || '')); } catch { n = String(raw || ''); }
    n = n.replace(/[\u0000-\u001f\u007f/\\]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    return n || 'file';
  }
  async function filesRoute(req, res, url, app, user, role) {
    const slug = app.slug, m = req.method;
    const id = url.pathname.slice('/_shed/files'.length).replace(/^\//, '');
    const owner = role === 'owner';
    if (m === 'GET' && id) {
      // Anyone who can open the app can open a file whose link they have; links are long and random.
      if (!FILE_ID_RE.test(id)) throw new HttpError(404, 'Not found.');
      const f = store.file(slug, id);
      if (!f) throw new HttpError(404, 'That file isn\'t here any more.');
      const inline = INLINE_TYPES.has(f.type) && url.searchParams.get('download') === null;
      // In object storage: a link that works for a few minutes, so the bytes go straight to the browser.
      const link = blobs.url(fileKey(slug, f.id), { name: f.name, type: f.type, inline });
      if (link) { res.writeHead(302, { Location: link, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }); return res.end(); }
      const blob = await blobs.open(fileKey(slug, f.id));
      if (!blob) throw new HttpError(404, 'That file isn\'t here any more.');
      res.writeHead(200, {
        'Content-Type': inline ? f.type : 'application/octet-stream', 'Content-Length': blob.size,
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin',
      });
      if (req.method === 'HEAD') { blob.stream.destroy(); return res.end(); }
      return blob.stream.pipe(res);
    }
    if (!req.headers['x-shed']) throw new HttpError(403, 'Missing X-Shed header. Use the Shed SDK.');
    if (m === 'GET') {
      // Owners see every upload; others see their own. Pages share a file by saving its link in a record.
      const list = owner ? store.files(slug) : user ? store.files(slug, user.email) : [];
      return json(res, 200, { files: list.map((f) => fileOut(app, f, owner)) });
    }
    if (m === 'DELETE' && id) {
      const f = FILE_ID_RE.test(id) && store.file(slug, id);
      if (!f) throw new HttpError(404, 'Not found.');
      if (!owner && (!user || f.created_by !== user.email)) throw new HttpError(403, 'Only the person who uploaded a file, or an owner, can remove it.');
      store.deleteFile(slug, id);
      await blobs.remove(fileKey(slug, id));
      return json(res, 200, { deleted: id });
    }
    if (m === 'POST' && !id) {
      if (rank(role) < rank('editor')) throw new HttpError(403, 'You can view this app but not change it.');
      const lim = limitsForApp(app);
      limit('upload-ip:' + clientIp(req), 120, 10 * 60e3, 'That\'s a lot of uploads. Wait a few minutes and try again.');
      if (req.headers['content-length'] === undefined) throw new HttpError(411, 'Send the file with its size (Content-Length). shed.files.upload does.');
      const declared = Number(req.headers['content-length']);
      if (!Number.isSafeInteger(declared) || declared < 0) throw new HttpError(400, 'Bad Content-Length.');
      if (declared > lim.fileBytes) throw limitHit('file', user, slug, 413, `That file is ${Math.ceil(declared / 1048576)} MB. Files in this app can be up to ${mb(lim.fileBytes)} MB.`);
      const used = store.fileBytes(slug);
      if (used.n + (declared || 0) > lim.filesBytesPerApp) throw limitHit('files', user, slug, 413, `This app's uploads are full (${mb(lim.filesBytesPerApp)} MB). Remove files it no longer needs.`);
      freeDiskGuard(lim, user, slug);
      if (!declared) throw new HttpError(400, 'That file is empty.');
      const type = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim().toLowerCase().slice(0, 100) || 'application/octet-stream';
      // anonymous=1: no email kept with it, for anonymous forms.
      const anonymous = url.searchParams.get('anonymous') === '1';
      const f = { app_slug: slug, id: randomUUID(), name: cleanName(req.headers['x-shed-filename']), type, size: declared, created_by: anonymous ? null : user?.email || null, created_at: Date.now() };
      // Streamed to the store as it arrives: the server never holds a whole file in memory. A body that
      // turns out longer or shorter than it said is refused and nothing is kept.
      let seen = 0;
      const counted = new Transform({ transform(c, _e, cb) { seen += c.length; cb(seen > declared ? new HttpError(413, `Files in this app can be up to ${mb(lim.fileBytes)} MB.`) : null, c); } });
      req.setTimeout?.(10 * 60e3);
      try {
        req.on('close', () => { if (!req.complete) counted.destroy(new HttpError(400, 'The upload stopped part way. Try again.')); });
        await blobs.put(fileKey(slug, f.id), req.pipe(counted), { size: declared, type });
        if (seen !== declared) throw new HttpError(400, 'The upload stopped part way. Try again.');
      } catch (e) {
        await blobs.remove(fileKey(slug, f.id)).catch(() => {});
        if (e instanceof HttpError) throw e;
        tel.log('error', 'upload', { app: slug, error: e.message });
        throw new HttpError(502, 'The file couldn\'t be saved just now. Try again in a minute.');
      }
      store.addFile(f);
      tel.track('file_upload', { user, app: slug, meta: { bytes: f.size } });
      return json(res, 201, fileOut(app, f, false));
    }
    throw new HttpError(405, 'Method not allowed.');
  }

  // The most a deploy from this person can be: their own plan's limit, or their teams'. Bodies are read only up to
  // that (base64 adds a third, JSON a little), so a free account can't make the server hold the server-wide maximum.
  // Twice the limit, so a deploy that is a little over still gets a message that says by how much.
  const maxBodyFor = (user) => Math.max(limitsFor(user).deployBytes, store.teamsFor(user.email).length ? teamLimits().deployBytes : 0) * 2 * 1.4 + 64 * 1024;
  const freeNote = (user) => planFor(user) === 'free' && cfg.site ? ` Need more? ${platformUrl(upgradePath())}` : '';

  // Over HTTPS every Shed cookie carries the __Host- prefix: the browser then refuses one set with a
  // Domain, so an app on a sibling subdomain can't plant ("toss") a session on Shed or on another app.
  // Plain-http dev servers keep the bare names, since browsers only accept __Host- with Secure.
  const cookieName = (name) => cookieNameFor(name, cfg.secure);
  function cookie(name, value, maxAgeSec) {
    return `${cookieName(name)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${cfg.secure ? '; Secure' : ''}`;
  }
  const readCookies = (req) => {
    const c = cookies(req);
    return { shed_session: c[cookieName('shed_session')], shed_app: c[cookieName('shed_app')], shed_seen: c[cookieName('shed_seen')], shed_as: c[cookieName('shed_as')], shed_src: c[cookieName('shed_src')], shed_first: c[cookieName('shed_first')] };
  };

  // The usage numbers, with the funnel and "active" counted by the same rule as the Growth tab and the People stages.
  function usageNow(days, data = insights.people(), g = insights.growth(data).excluding) {
    const u = tel.usage({ days });
    u.funnel = { signed_up: g.funnel.signed_up, deployed: g.funnel.deployed, shared: g.funnel.shared, opened_by_someone_else: g.funnel.reached, reached: g.funnel.reached, real: g.funnel.real };
    u.active_users = g.active;
    return u;
  }

  // How a new person found us: the AI app whose sign-in sent them here, an app they were invited to, or the label in their cookie.
  function signupSource(req, next, via) {
    const m = String(next || '').match(/^\/oauth\/authorize\?(.*)$/);
    if (m) {
      const q = new URLSearchParams(m[1]), c = q.get('client_id') ? store.oauthClient(q.get('client_id')) : null;
      const l = clientLabel({ name: c?.name }, q.get('redirect_uri') || '');
      return l === 'ChatGPT' ? 'chatgpt' : l === 'Claude' ? 'claude' : 'other';
    }
    if (via === 'app_link') return 'shared-app';
    const k = readCookies(req).shed_src;
    return SOURCE_IDS.has(k) ? k : 'direct';
  }

  // ------------------------------------------------------------------ platform
  async function platform(req, res, url) {
    const p = url.pathname;
    if (serveAsset(res, p)) return;
    if (ROOT_ICONS.has(p) && (req.method === 'GET' || req.method === 'HEAD')) return serveAsset(res, ROOT_ICONS.get(p));
    const cookies = readCookies(req);
    const self = sessionUser(cookies.shed_session, 'web');
    // Where a first visit came from, as a coarse label in a cookie (never the referrer's address): used once, when they sign up.
    const sitePath = p.length > 1 ? p.replace(/\/$/, '') : p;
    const campaign = cleanCampaign(url.searchParams.get('utm_campaign'));
    const label0 = cfg.site && req.method === 'GET' && !self && (isMarketingPath(sitePath) || isAgentFile(p)) ? sourceLabel({ query: url.searchParams, referer: req.headers.referer, baseHost: cfg.baseHost.split(':')[0], appsHost: cfg.appsHost.split(':')[0] }) : null;
    if (cfg.site && req.method === 'GET' && !self && (isMarketingPath(sitePath) || isAgentFile(p))) {
      const dest = req.headers['sec-fetch-dest'];
      if (!dest || dest === 'document') {
        const day = Math.floor(Date.now() / DAY_MS);
        let refHost = ''; try { refHost = new URL(req.headers.referer || '').hostname.toLowerCase(); } catch { /* none */ }
        const own = refHost === cfg.baseHost.split(':')[0];
        traffic.record({ path: sitePath, ua: req.headers['user-agent'], src: label0 || 'direct', campaign, refHost: own ? '' : refHost,
          who: createHmac('sha256', visitKey).update(`${day}|${clientIp(req)}|${req.headers['user-agent'] || ''}`).digest('hex').slice(0, 16) });
      }
    }
    if (req.method === 'GET' && !self && !cookies.shed_src && (p === '/' || /^\/(start|pricing|connect|migrate)$/.test(p) || /^\/(docs|use-cases)(\/|$)/.test(p))) {
      const label = sourceLabel({ query: url.searchParams, referer: req.headers.referer, baseHost: cfg.baseHost.split(':')[0], appsHost: cfg.appsHost.split(':')[0] });
      if (label) res.setHeader('Set-Cookie', [...[].concat(res.getHeader('Set-Cookie') || []), cookie('shed_src', label, 30 * 86400)]);
    }
    // The page they first landed on and the campaign on the link, kept the same 30 days and only alongside a recorded source or campaign.
    if (req.method === 'GET' && !self && !cookies.shed_first && (label0 || campaign) && isMarketingPath(sitePath) && classify(req.headers['user-agent']).cls === 'human') {
      res.setHeader('Set-Cookie', [...[].concat(res.getHeader('Set-Cookie') || []), cookie('shed_first', firstTouch(sitePath, campaign), 30 * 86400)]);
    }
    // Search tags (canonical, Open Graph, JSON-LD) for the public marketing pages, for people who aren't signed in.
    if (cfg.site && req.method === 'GET' && !self) res.seo = { origin: platformUrl('').replace(/\/$/, ''), path: p.length > 1 ? p.replace(/\/$/, '') : p };
    // Viewing as someone: only in the admin's own browser, while the admin is signed in.
    const viewing = self && !self.readOnly && cookies.shed_as ? sessionUser(cookies.shed_as, 'web') : null;
    const webUser = viewing?.readOnly && viewing.actor.id === self.id ? viewing : self;
    if (p === '/admin/view-as' && req.method === 'POST') {
      sameSiteOnly(req);
      if (!isAdmin(self)) throw new HttpError(404, 'Not found.');
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      const who = String(form.get('person') || '');
      const person = store.userById(who) || store.userByEmail(normEmail(who));
      if (!person) return html(res, 404, pages.message('Nobody by that name.', '/admin#people', { linkText: 'All people' }));
      if (person.id === self.id) return redirect(res, '/');
      if (cookies.shed_as) store.deleteSession(cookies.shed_as);
      res.setHeader('Set-Cookie', cookie('shed_as', store.createSession(person.id, 'web', null, VIEW_TTL, self.id), VIEW_TTL / 1000));
      tel.track('view_as_start', { user: self, meta: { as: person.email } });
      return redirect(res, '/');
    }
    // An admin sets someone's plan by hand: users.plan only, never Stripe. '' puts them back on the default.
    if (p === '/admin/people/plan' && req.method === 'POST') {
      sameSiteOnly(req);
      if (!isAdmin(self) || !cfg.freePlan) throw new HttpError(404, 'Not found.');
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      const person = store.userById(String(form.get('person') || ''));
      if (!person) return html(res, 404, pages.message('Nobody by that name.', '/admin#people', { linkText: 'All people' }));
      const to = String(form.get('plan') || '');
      if (!adminPlans().some(([v]) => v === to)) throw new HttpError(400, `"${to}" isn't a plan.`);
      if ((person.plan || '') !== to) {
        store.setPlan(person.id, to || null);
        tel.track('plan_set', { user: person, meta: { from: person.plan || null, to: to || null, by: self.email } });
      }
      return redirect(res, `/admin/people/${encodeURIComponent(person.id)}`);
    }
    if (p === '/admin/view-as/stop' && req.method === 'POST') {
      sameSiteOnly(req);
      if (cookies.shed_as) store.deleteSession(cookies.shed_as);
      // The app sessions opened while viewing end too; the admin's own come back silently.
      if (self) store.deleteSessionsByActor(self.id);
      res.setHeader('Set-Cookie', cookie('shed_as', '', 0));
      if (webUser?.readOnly) tel.track('view_as_stop', { user: self, meta: { as: webUser.email } });
      return redirect(res, webUser?.readOnly ? `/admin/people/${encodeURIComponent(webUser.id)}` : '/admin');
    }
    // Read only means read only: no form, no API call and no sign-in step changes anything as them.
    if (webUser?.readOnly && req.method !== 'GET' && req.method !== 'HEAD' && p !== '/logout') {
      if (p.startsWith('/api/')) throw new HttpError(403, READ_ONLY_MSG(webUser));
      return html(res, 403, pages.message('Read only', null, { detail: READ_ONLY_MSG(webUser) }));
    }

    if (p === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
      // The dashboard's data goes in the page, so it paints complete instead of a placeholder that fills in.
      if (webUser) return html(res, 200, pages.dashboard(webUser, cfg, { onboarding: onboardingFor(webUser), apps: appsFor(webUser), welcome: url.searchParams.get('welcome') === 'solo' && planFor(webUser) === 'solo' }));
      // The public homepage only where the operator turns it on (SHED_SITE). A company's own Shed opens on its sign-in.
      return cfg.site ? html(res, 200, pages.home(cfg)) : redirect(res, '/login');
    }
    // An app's settings page. The page loads the app over the API, which does the access check.
    const appPath = p.match(/^\/apps\/([^/]+)\/?$/);
    if (appPath && SLUG_RE.test(appPath[1]) && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!webUser) return redirect(res, '/login?next=' + encodeURIComponent(p));
      return html(res, 200, pages.appPage(webUser, cfg, appPath[1]));
    }
    // A team's settings page (members, apps, limits); the API does the access check.
    const teamPath = p.match(/^\/teams\/([^/]+)\/?$/);
    if (teamPath && SLUG_RE.test(teamPath[1]) && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!webUser) return redirect(res, '/login?next=' + encodeURIComponent(p));
      return html(res, 200, pages.teamPage(webUser, cfg, teamPath[1]));
    }
    // Sign-in that starts from an app link names the app, so people know why they're here.
    const appFor = appFromNext;
    if (p === '/login' && req.method === 'GET') {
      const next = safeNext(url.searchParams.get('next'));
      const error = url.searchParams.get('google') ? 'Google sign-in didn\'t finish. Try again, or use the email link instead.' : '';
      return html(res, error ? 400 : 200, pages.login(next, { appName: appFor(next), google: !!cfg.google, error }));
    }
    // Better Auth: only Google's return trip is served. Every other Better Auth endpoint stays closed,
    // since Shed starts and finishes the sign-in itself and keeps no Better Auth session.
    if (p.startsWith(GOOGLE_PATH + '/')) {
      if (!cfg.google || p !== GOOGLE_PATH + '/callback/google' || req.method !== 'GET') throw new HttpError(404, 'Not found.');
      return (await google()).handle(req, res);
    }
    // "Continue with Google": a POST, so link prefetchers and other sites can't start it.
    if (p === '/login/google' && req.method === 'POST') {
      if (!cfg.google) throw new HttpError(404, 'Google sign-in is off on this server.');
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      const next = safeNext(form.get('next'));
      limit('google-ip:' + clientIp(req), 30, 10 * 60e3, 'Too many sign-in attempts. Try again in a few minutes.');
      const g = await google();
      const { url: to, cookies: set } = await g.start(`/login/google/done?next=${encodeURIComponent(next)}`, `/login?google=failed&next=${encodeURIComponent(next)}`);
      res.setHeader('Set-Cookie', set);
      return redirect(res, to);
    }
    if (p === '/login/google/done' && req.method === 'GET') {
      if (!cfg.google) throw new HttpError(404, 'Not found.');
      const next = safeNext(url.searchParams.get('next'));
      const { email: raw, cookies: clear } = await (await google()).finish(req);
      const email = normEmail(raw);
      const back = (msg, status) => { res.setHeader('Set-Cookie', clear); return html(res, status, pages.login(next, { appName: appFor(next), google: true, error: msg })); };
      if (!email) return back('Google didn\'t give us a verified email address. Try again, or use the email link instead.', 400);
      if (!mayUseServer(email, next)) return back(LOGIN_HELP[403], 403);
      const isNew = !store.userByEmail(email);
      const user = store.ensureUser(email);
      if (isNew) tel.track('signup', { user, meta: { via: 'google', src: signupSource(req, next, 'google'), ...readFirst(readCookies(req).shed_first) } });
      tel.track('login', { user, meta: { via: 'google' } });
      res.setHeader('Set-Cookie', [...clear, cookie('shed_session', store.createSession(user.id, 'web'), 30 * 86400)]);
      return redirect(res, next);
    }
    if (p === '/login' && req.method === 'POST') {
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      const email = normEmail(form.get('email'));
      const next = safeNext(form.get('next'));
      if (cfg.reviewLogin && email === cfg.reviewLogin.email) return html(res, 200, pages.reviewLogin(email, next));
      try {
        const { link, code } = await startLogin(email, clientIp(req), { next });
        return html(res, 200, pages.sent(email, cfg.dev ? link : null, appFor(next), next, { devCode: cfg.dev ? code : null }));
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        // Keep the person on the form, with what they typed and what to do next.
        return html(res, e.status, pages.login(next, { appName: appFor(next), email: form.get('email') || '', error: (e.status === 429 && e.message.includes('network') ? e.message : LOGIN_HELP[e.status]) || e.message }));
      }
    }
    // The reviewers' account (cfg.reviewLogin): its password, typed on the page above.
    if (p === '/login/password' && req.method === 'POST') {
      if (!cfg.reviewLogin) throw new HttpError(404, 'Not found.');
      sameSiteOnly(req);
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      const next = safeNext(form.get('next'));
      limit('review-ip:' + clientIp(req), 10, 15 * 60e3, 'Too many tries. Wait a few minutes and try again.');
      limit('review-all', 50, 60 * 60e3, 'Too many tries. Wait a while and try again.');
      const digest = (v) => createHash('sha256').update(String(v || '')).digest();
      if (normEmail(form.get('email')) !== cfg.reviewLogin.email || !timingSafeEqual(digest(form.get('password')), digest(cfg.reviewLogin.password))) {
        return html(res, 400, pages.reviewLogin(cfg.reviewLogin.email, next, 'That password didn\'t work.'));
      }
      const isNew = !store.userByEmail(cfg.reviewLogin.email);
      const user = store.ensureUser(cfg.reviewLogin.email);
      if (isNew) tel.track('signup', { user, meta: { via: 'review' } });
      tel.track('login', { user, meta: { via: 'review' } });
      res.setHeader('Set-Cookie', cookie('shed_session', store.createSession(user.id, 'web'), 30 * 86400));
      return redirect(res, next);
    }
    // Passkeys: the sign-in page asks for a challenge, the browser signs it, and the answer comes back here.
    // Any passkey the browser holds for Shed may answer (no email first), so the request names no one.
    if (p === '/login/passkey/options' && req.method === 'POST') {
      sameSiteOnly(req);
      limit('passkey-ip:' + clientIp(req), 120, 10 * 60e3, 'Too many sign-in attempts. Try again in a few minutes.');
      return json(res, 200, { challenge: store.createPasskeyChallenge('login'), rpId: passkeyRp.rpId, timeout: 300000, userVerification: 'required' });
    }
    if (p === '/login/passkey' && req.method === 'POST') {
      sameSiteOnly(req);
      limit('passkey-ip:' + clientIp(req), 120, 10 * 60e3, 'Too many sign-in attempts. Try again in a few minutes.');
      const body = await readJson(req, 32 * 1024);
      const next = safeNext(body.next);
      const pk = store.passkey(body.id);
      if (!pk) throw new HttpError(400, 'Shed doesn\'t know that passkey. It may have been removed: sign in with your email, then add it again.');
      const user = store.userById(pk.user_id);
      if (body.userHandle && body.userHandle !== b64u(Buffer.from(user.id))) throw new HttpError(400, 'That passkey belongs to another account.');
      let count;
      try { count = verifyAssertion(body, pk, { ...passkeyRp, challengeOk: (c) => store.consumePasskeyChallenge(c, 'login') }); }
      catch (e) { if (e instanceof PasskeyError) throw new HttpError(400, e.message); throw e; }
      if (!mayUseServer(user.email, next)) throw new HttpError(403, LOGIN_HELP[403]);
      store.usePasskey(pk.id, count);
      tel.track('login', { user, meta: { via: 'passkey' } });
      res.setHeader('Set-Cookie', cookie('shed_session', store.createSession(user.id, 'web'), 30 * 86400));
      return json(res, 200, { ok: true, next });
    }
    // Your account: your address and your passkeys.
    if (p === '/account' && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!webUser) return redirect(res, '/login?next=/account');
      return html(res, 200, pages.account(webUser, cfg, store.passkeysFor(webUser.id), { plan: planInfo(webUser), upgrade: upgradePath(), billing: (stripe.enabled || stripe.solo) && !!store.billing('solo:' + webUser.email)?.customer }));
    }
    // The six-digit code from the sign-in email, typed into the window that's waiting.
    if (p === '/login/code' && req.method === 'POST') {
      sameSiteOnly(req);
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      const email = normEmail(form.get('email'));
      const next = safeNext(form.get('next'));
      limit('login-code-ip:' + clientIp(req), 30, 15 * 60e3, 'Too many tries. Use the link in the email, or ask for a new one.');
      limit('login-code:' + (email || clientIp(req)), 8, 15 * 60e3, 'Too many tries. Use the link in the email, or ask for a new one.');
      const row = email && store.consumeLoginCode(email, form.get('code') || '');
      if (!row) return html(res, 400, pages.sent(email || '', null, appFor(next), next, { codeError: 'That code didn\'t work. Check the newest email from Shed, or use its link.' }));
      const isNew = !store.userByEmail(row.email);
      const user = store.ensureUser(row.email);
      if (isNew) tel.track('signup', { user, meta: { via: 'code', src: signupSource(req, next, 'code'), ...readFirst(readCookies(req).shed_first) } });
      tel.track('login', { user, meta: { via: 'code' } });
      res.setHeader('Set-Cookie', cookie('shed_session', store.createSession(user.id, 'web'), 30 * 86400));
      return redirect(res, next);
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
      sameSiteOnly(req);
      const form = new URLSearchParams((await readBody(req, 4096)).toString());
      url.searchParams.set('next', form.get('next') || '/');
      const row = store.consumeLoginToken(form.get('token'));
      if (!row) return html(res, 400, pages.message('That sign-in link has expired or was already used.', '/login'));
      const isNew = !store.userByEmail(row.email);
      const user = store.ensureUser(row.email);
      const via = row.device_code ? 'cli' : appFromNext(form.get('next') || '') ? 'app_link' : 'web';
      if (isNew) tel.track('signup', { user, meta: { via, src: signupSource(req, form.get('next') || '', via), ...readFirst(readCookies(req).shed_first) } });
      tel.track('login', { user, meta: { via } });
      const t = store.createSession(user.id, 'web');
      res.setHeader('Set-Cookie', cookie('shed_session', t, 30 * 86400));
      if (row.device_code) {
        store.approveDevice(row.device_code, row.email, store.createSession(user.id, 'cli', null, 365 * 864e5));
        return html(res, 200, pages.terminalDone(user));
      }
      // Connecting an AI app: its sign-in window is waiting (see pages.sent), so send people back to it.
      if (safeNext(url.searchParams.get('next')).startsWith('/oauth/authorize')) return html(res, 200, pages.connectSignedIn(user, safeNext(url.searchParams.get('next'))));
      return redirect(res, safeNext(url.searchParams.get('next')));
    }
    // The waiting sign-in window asks whether this browser is signed in yet.
    if (p === '/login/status' && req.method === 'GET') return send(res, 200, JSON.stringify({ signed_in: !!webUser }), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    if (p === '/logout' && req.method === 'POST') {
      // Signing out while viewing as someone stops that too.
      if (webUser?.readOnly) tel.track('view_as_stop', { user: self, meta: { as: webUser.email } });
      if (cookies.shed_as) store.deleteSession(cookies.shed_as);
      store.deleteSession(cookies.shed_session);
      // App sessions live on other origins, so their cookies can't be cleared from here.
      // End them on the server instead; any browser still signed in to Shed gets a new one silently.
      if (self) { store.deleteSessionsFor(self.id, 'app'); store.deleteSessionsByActor(self.id); }
      res.setHeader('Set-Cookie', [cookie('shed_session', '', 0), cookie('shed_as', '', 0)]);
      return redirect(res, '/');
    }
    // Hand the signed-in identity to an app origin (or a team's address) with a one-time code.
    if (p === '/auth/app' && req.method === 'GET') {
      const slug = url.searchParams.get('app') || '';
      const next = safeNext(url.searchParams.get('next'));
      const app = store.app(slug);
      // Back to a custom domain only if it's a live domain of this very app, so this can't send people anywhere else.
      const asked = String(url.searchParams.get('host') || '').toLowerCase();
      const custom = asked && app ? store.liveCustomDomain(asked) : null;
      const back = (p) => custom && custom.app_slug === slug ? `${cfg.proto}//${custom.host}${p}` : appUrl(slug, p);
      // The quiet check a public app makes on its first page load: not signed in to Shed means
      // straight back to the app, as a visitor, rather than a sign-in page they didn't ask for.
      if (!webUser && app && url.searchParams.get('quiet') === '1' && app.public_role !== 'none') return redirect(res, back(next));
      if (!webUser) return redirect(res, '/login?next=' + encodeURIComponent(url.pathname + url.search));
      if (!app && !store.team(slug)) return html(res, 404, pages.message('No such app.'));
      const code = store.createAppCode(webUser.id, slug, webUser.actor?.id || null);
      return redirect(res, app ? back(`/_shed/callback?code=${code}&next=${encodeURIComponent(next)}`) : teamUrl(slug, `/_shed/callback?code=${code}&next=${encodeURIComponent(next)}`));
    }
    if (p.startsWith('/admin') || p.startsWith('/api/admin')) store.settle(); // the counts they add up
    // For uptime checks and Fly: the database answers and the disk isn't full.
    if (p === '/healthz' && (req.method === 'GET' || req.method === 'HEAD')) {
      let ok = true, db = 'ok';
      try { store.db.prepare('SELECT 1').get(); } catch (e) { ok = false; db = e.message; }
      const disk = tel.diskUsage();
      const full = !!disk && disk.ratio > 0.97; // still worth keeping up: everything can be read, and a restart frees nothing
      return send(res, ok ? 200 : 503, JSON.stringify({ ok, db, ...(full ? { disk_full: true } : {}), disk_used: disk ? Math.round(disk.ratio * 100) / 100 : null }), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    }
    if (p === '/admin' && req.method === 'GET') {
      // The admin pages are always the admin's own, even while viewing as someone.
      if (!self) return redirect(res, '/login?next=/admin');
      if (!isAdmin(self)) return html(res, 404, pages.message('Not found.'));
      const peopleData = insights.people(), grow = insights.growth(peopleData);
      return html(res, 200, adminPage(usageNow(14, peopleData, grow.excluding), self, cfg, store.allTeams().map((t) => ({ ...teamSummary(t), created_at: t.created_at })), { items: store.recentFeedback(100), counts: store.feedbackCounts() },
        { people: peopleData, growth: grow, traffic: traffic.summary(30), apps: insights.apps(), feed: insights.feed(60), appUrl: (s) => appUrl(s), infra: infraNow(), flags: { list: flags.list(), log: store.flagLog(20), teams: Object.fromEntries(store.allTeams().map((t) => [t.slug, t.name])) } }));
    }
    const adminPerson = p.match(/^\/admin\/people\/([^/]+)$/);
    if (adminPerson && req.method === 'GET') {
      if (!self) return redirect(res, '/login?next=' + encodeURIComponent(p));
      if (!isAdmin(self)) return html(res, 404, pages.message('Not found.'));
      const person = insights.person(decodeURIComponent(adminPerson[1]));
      if (!person) return html(res, 404, pages.message('Nobody by that name.', '/admin#people', { linkText: 'All people' }));
      const u = person.id && store.userById(person.id);
      const paid = u && store.billing('solo:' + u.email);
      const plan = u && cfg.freePlan ? { options: adminPlans(), now: planInfo(u).label, paying: paid && paid.status !== 'canceled' ? paid.status : null } : null;
      return html(res, 200, personPage(person, self, { appUrl: (s) => appUrl(s), plan }));
    }
    // Feedback: anyone may send it, signed in or not. A plain form, so it works without JavaScript.
    // /abuse: the address to give anyone who needs to report an app (a stable link for abuse desks and lists).
    if ((p === '/feedback' || p === '/abuse') && req.method === 'GET') {
      const kind = p === '/abuse' ? 'abuse' : url.searchParams.get('kind') || 'idea';
      // "Report it" links on Shed's pages about an app name the app, so the report says which one.
      const reported = kind === 'abuse' && SLUG_RE.test(url.searchParams.get('app') || '') ? url.searchParams.get('app') : '';
      const page = reported ? appUrl(reported) : url.searchParams.get('from') ? safeNext(url.searchParams.get('from')) : '';
      return html(res, 200, pages.feedbackPage(webUser, { kind, page, contact: cfg.contact, abuseEmail: cfg.abuseEmail }));
    }
    if (p === '/feedback' && req.method === 'POST') {
      const form = new URLSearchParams((await readBody(req, 24 * 1024)).toString());
      const fields = { kind: form.get('kind') || 'idea', message: form.get('message') || '', email: form.get('email') || '', page: form.get('page') || '' };
      if (form.get('website')) return html(res, 200, pages.feedbackSent(webUser, fields.kind)); // a bot filled the hidden field
      try {
        await takeFeedback(fields, webUser, clientIp(req), 'web');
        return html(res, 200, pages.feedbackSent(webUser, fields.kind));
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        return html(res, e.status, pages.feedbackPage(webUser, { ...fields, error: e.message, contact: cfg.contact, abuseEmail: cfg.abuseEmail }));
      }
    }
    if (p === '/mcp') return mcpEndpoint(req, res);
    if (await oauth(req, res, url, webUser)) return;
    // The admin API is the admin's own, like the admin pages; everything else is the person being viewed.
    // Stripe calls this with no session: its signature is the authentication.
    if (p === '/api/billing/webhook' && req.method === 'POST' && stripe.enabled) {
      const raw = (await readBody(req, 256 * 1024)).toString();
      let ev;
      try { ev = stripe.event(raw, req.headers['stripe-signature']); } catch (e) { return send(res, e.status || 400, JSON.stringify({ error: e.message }), { 'Content-Type': 'application/json' }); }
      billingEvent(ev);
      return send(res, 200, '{"received":true}', { 'Content-Type': 'application/json' });
    }
    if (p.startsWith('/api/')) return api(req, res, url, p.startsWith('/api/admin/') ? self : webUser);
    // For people in a chat: connect Shed to Claude. (/new, the old paste page, is gone: its links land here.)
    if (p === '/connect' && req.method === 'GET') return html(res, 200, pages.connect(cfg, webUser, webUser ? connectionsFor(webUser) : []));
    if (p === '/migrate' && req.method === 'GET') return html(res, 200, pages.migrate(cfg, webUser));
    if (p === '/new' && req.method === 'GET') return redirect(res, '/connect');
    // Moving from ChatGPT Sites or Claude artifacts: one click opens that chat with the steps written out.
    if (p === '/migrate' && req.method === 'GET') return html(res, 200, pages.migrate(cfg, webUser, mcpUrl));
    // The AI builder was removed (December 2026). Old links to it land on Connect Claude.
    if (/^\/build(\/|$)/.test(p) && (req.method === 'GET' || req.method === 'HEAD')) return redirect(res, '/connect');
    // Getting started: a page for people, and the same steps written for coding agents.
    if (p === '/start' && req.method === 'GET') return html(res, 200, pages.start(cfg, webUser));
    // llms.txt lives at the root by convention; the same file is also at /docs/llms.txt.
    if (p === '/llms.txt' && req.method === 'GET') {
      const site = cfg.baseHost === DOCS_HOST ? null : { origin: platformUrl('').replace(/\/$/, ''), host: cfg.baseHost, appsHost: cfg.appsHost };
      return send(res, 200, llmsTxt(platformUrl('').replace(/\/$/, ''), site), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    }
    if (cfg.site && req.method === 'GET') {
      const origin = platformUrl('').replace(/\/$/, '');
      if (p === '/robots.txt') return send(res, 200, robotsTxt(origin), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
      if (p === '/sitemap.xml') return send(res, 200, sitemapXml(origin), { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
      if (p === `/${INDEXNOW_KEY}.txt`) return send(res, 200, INDEXNOW_KEY, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    if (p === '/start.md' && req.method === 'GET') return send(res, 200, startMarkdown(cfg), { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    if (p === '/skill.md' && req.method === 'GET') return send(res, 200, skillMarkdown(cfg), { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    if (p === '/pricing' && req.method === 'GET' && cfg.site) return html(res, 200, pages.pricing(cfg, webUser, webUser ? planFor(webUser) : null));
    // Use cases: the jobs, each with a live demo. Only on Shed Cloud's public site, where the demos are.
    if (p === '/use-cases' && req.method === 'GET' && cfg.site) return html(res, 200, pages.useCases(cfg, webUser));
    // Honest side-by-sides with the two things people move from.
    if (p.startsWith('/compare/') && req.method === 'GET' && cfg.site) {
      const page = compare(cfg, webUser, p.slice('/compare/'.length).replace(/\/$/, ''));
      if (page) return html(res, 200, page);
    }
    if (p.startsWith('/use-cases/') && req.method === 'GET' && cfg.site) {
      const page = pages.useCasePage(cfg, webUser, p.slice('/use-cases/'.length).replace(/\/$/, ''));
      if (page) return html(res, 200, page);
    }
    // ---- Paying for a team: /upgrade (name it), Stripe's page, /upgrade/done (make it), the webhook (keep it current).
    if (p === '/upgrade' && req.method === 'GET' && stripe.enabled) {
      const solo = url.searchParams.get('plan') === 'solo' && stripe.solo;
      if (!webUser) return redirect(res, '/login?next=' + encodeURIComponent(p + url.search));
      const plan = planFor(webUser), cancelled = url.searchParams.has('cancelled');
      if (!webUser.readOnly) tel.track(cancelled ? 'checkout_cancelled' : 'upgrade_viewed', { user: webUser, meta: { plan: solo ? 'solo' : 'team', from: String(url.searchParams.get('from') || '').slice(0, 20) || undefined } });
      return html(res, 200, upgradePage(webUser, cfg, { solo, plan, canSolo: stripe.solo && plan === 'free', cancelled, apps: store.appsOwnedBy(webUser.id),
        name: String(url.searchParams.get('name') || '').slice(0, 80), slug: String(url.searchParams.get('slug') || '').slice(0, 40) }));
    }
    if (p === '/upgrade/done' && req.method === 'GET' && stripe.enabled) {
      if (!webUser) return redirect(res, '/login?next=' + encodeURIComponent(p + url.search));
      const id = String(url.searchParams.get('session_id') || '').slice(0, 200);
      if (!/^cs_\w+$/.test(id)) return redirect(res, '/');
      const s = await stripe.session(id).catch((e) => { tel.log('error', 'stripe session', { error: e.message }); return e.refused ? 'unknown' : null; });
      if (s === 'unknown') return redirect(res, '/');
      // Stripe didn't answer: say so calmly and look again. The webhook switches the plan on in the meantime.
      if (!s && planFor(webUser) === 'solo') return redirect(res, '/?welcome=solo');
      if (!s) return html(res, 200, confirmingPage(webUser, cfg, id, Math.max(0, parseInt(url.searchParams.get('try'), 10) || 0)));
      const solo = s.metadata?.kind === 'solo';
      if (s.status !== 'complete' && s.payment_status !== 'paid') return redirect(res, `/upgrade?${solo ? 'plan=solo&' : ''}cancelled=1`);
      // An old link to a plan that has since ended switches nothing back on.
      if (ENDED.has(s.subscription?.status)) return redirect(res, '/account');
      if (solo) return redirect(res, provisionSolo(s) ? '/?welcome=solo' : '/account');
      const team = provisionTeam(s), asked = s.metadata?.team_slug;
      return redirect(res, `/teams/${encodeURIComponent(team.slug)}?welcome=${s.metadata?.restart ? 'back' : '1'}${asked && asked !== team.slug ? '&asked=' + encodeURIComponent(asked) : ''}`);
    }
    if ((p === '/privacy' || p === '/terms') && req.method === 'GET' && cfg.legal[p.slice(1)]) {
      const d = cfg.legal[p.slice(1)];
      return html(res, 200, pages.layout(d.title, `${LEGAL_CSS}<article class="narrow legal"><h1 class="h-msg">${pages.esc(d.title)}</h1>${d.html}</article>`, webUser));
    }
    if (p === '/.well-known/openai-apps-challenge' && req.method === 'GET' && cfg.openaiChallenge) return send(res, 200, cfg.openaiChallenge, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    if ((p === '/docs' || p.startsWith('/docs/')) && req.method === 'GET') {
      const slug = p.slice('/docs'.length).replace(/^\/|\/$/g, '');
      // The docs are written with Shed Cloud's addresses; any other server shows its own.
      const site = cfg.baseHost === DOCS_HOST ? null : { origin: platformUrl('').replace(/\/$/, ''), host: cfg.baseHost, appsHost: cfg.appsHost };
      if (slug === 'llms.txt') return send(res, 200, llmsTxt(platformUrl('').replace(/\/$/, ''), site), { 'Content-Type': 'text/plain; charset=utf-8' });
      if (slug.endsWith('.md')) {
        const md = docsMarkdown(slug.slice(0, -3), site);
        if (md) return send(res, 200, md, { 'Content-Type': 'text/markdown; charset=utf-8' });
      }
      // Docs pages differ by what the client asks for, so caches must keep them apart.
      res.setHeader('Vary', 'Accept');
      if (wantsMarkdown(req.headers.accept)) {
        const md = docsMarkdown(slug || 'index', site);
        if (md) return send(res, 200, md, { 'Content-Type': 'text/markdown; charset=utf-8', Vary: 'Accept' });
      }
      const page = docsPage(slug, webUser, site, cfg);
      if (page) return html(res, 200, page);
    }
    return html(res, 404, pages.message('Not found.'));
  }

  // Invite-only servers: allowed people may publish; anyone an app or team was shared with may still sign in.
  function mayUseServer(email, next = '/') {
    if (cfg.freePlan || !cfg.allowedEmails || cfg.allowedEmails(email)) return true;
    return store.isMemberAnywhere(email) || store.isTeamMemberAnywhere(email) || signinAllows(store.app(appFromNext(next)), email);
  }

  // Every check runs before anything is stored or sent, so refused attempts cost nothing.
  async function startLogin(email, ip, { next = '/', device = false } = {}) {
    if (!email) throw new HttpError(400, 'A valid email is required.');
    // Invite-only servers: allowed people may publish; anyone an app was shared with may still sign in to open it.
    if (!mayUseServer(email, next)) throw new HttpError(403, 'This server is invite-only.');
    limit('login-ip:' + ip, 20, 10 * 60e3, 'A lot of people on this network asked for sign-in links just now. Wait a few minutes and try again.');
    limit('login-email:' + email, 5, 10 * 60e3, 'Too many sign-in emails. Try again in a few minutes.');
    // People who already have an account always get their sign-in email; only new addresses count against the cap.
    if (!store.userByEmail(email)) emailBudget();
    const deviceCode = device ? store.createDevice(email) : null;
    const t = store.createLoginToken(email, deviceCode);
    const link = platformUrl(`/login/verify?token=${t}&next=${encodeURIComponent(next)}`);
    // Browser sign-ins also get a code, for when the email opens somewhere else (a phone's Mail app, say).
    const code = device ? null : store.addLoginCode(t, email);
    await cfg.sendEmail({ to: email, subject: code ? `Sign in to Shed: ${code.slice(0, 3)} ${code.slice(3)}` : 'Sign in to Shed',
      text: `Sign in to Shed:\n\n${link}\n\n${code ? `Or type this code: ${code.slice(0, 3)} ${code.slice(3)}\n\n` : ''}${code ? 'They work' : 'It works'} for 15 minutes.`, link, code, cfg });
    return { link, deviceCode, code };
  }

  // One path for the web form and `shed feedback`: check it, keep it, and tell whoever gets alerts.
  async function takeFeedback({ kind, message, email, page }, user, ip, via) {
    if (!pages.FEEDBACK_KINDS[kind]) throw new HttpError(400, 'Choose what kind of feedback this is.');
    message = String(message || '').trim();
    if (message.length < 3) throw new HttpError(400, 'Write a few words, so we know what you mean.');
    if (message.length > 4000) throw new HttpError(400, 'That\'s a lot to take in at once. Keep it under 4,000 characters, or send it in parts.');
    const from = user ? user.email : normEmail(email) || null;
    if (!user && email && !from) throw new HttpError(400, 'That email address doesn\'t look right. Fix it, or leave it empty.');
    limit('feedback-ip:' + ip, 10, 60 * 60e3, 'You\'ve sent a lot of feedback this hour. Thank you! Try again a little later.');
    const f = store.addFeedback({ kind, message: message.slice(0, 4000), email: from, page: page ? String(page).slice(0, 200) : null, via });
    tel.track('feedback', { user, meta: { kind, via } });
    const label = pages.FEEDBACK_KINDS[kind][0];
    tel.notify(`[Shed feedback] ${label}${from ? ' from ' + from : ''}`, `💬 ${label}${from ? ' from ' + from : ' (anonymous)'}${f.page ? ' · on ' + f.page : ''}\n\n${f.message}\n\nAll feedback: ${platformUrl('/admin#feedback')}`).catch(() => {});
    return f;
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
      return json(res, 200, usageNow(Number(url.searchParams.get('days')) || 14));
    }
    if (p === '/api/admin/growth' && m === 'GET') {
      if (!isAdmin(user)) throw new HttpError(404, 'Not found.');
      return json(res, 200, insights.growth());
    }
    if (p === '/api/admin/traffic' && m === 'GET') {
      if (!isAdmin(user)) throw new HttpError(404, 'Not found.');
      return json(res, 200, traffic.summary(Math.min(90, Number(url.searchParams.get('days')) || 30)));
    }
    if (p === '/api/admin/people' && m === 'GET') {
      if (!isAdmin(user)) throw new HttpError(404, 'Not found.');
      return json(res, 200, insights.people({ days: Math.min(90, Number(url.searchParams.get('days')) || 14) }));
    }
    if (p === '/api/admin/infra' && m === 'GET') {
      if (!isAdmin(user)) throw new HttpError(404, 'Not found.');
      return json(res, 200, infraNow());
    }
    // Feature flags: who each is on for. Admins only, like the rest of /admin.
    if (p === '/api/admin/flags' && m === 'GET') {
      if (!isAdmin(user)) throw new HttpError(404, 'Not found.');
      return json(res, 200, { flags: flags.list(), log: store.flagLog() });
    }
    const flagSet = p.match(/^\/api\/admin\/flags\/([a-z0-9_]+)$/);
    if (flagSet && m === 'POST') {
      if (!isAdmin(user) || user.readOnly) throw new HttpError(404, 'Not found.');
      if (!flags.list().some((f) => f.name === flagSet[1])) throw new HttpError(404, 'No such flag.');
      const body = await readJson(req, 64 * 1024);
      let r;
      try { r = flags.set(flagSet[1], body, user.email); } catch (e) { throw new HttpError(400, e.message); }
      tel.track('flag_set', { user, meta: { flag: flagSet[1], from: r.was, to: r.now } });
      return json(res, 200, { flags: flags.list(), log: store.flagLog() });
    }
    // The Flags tab's pickers: people and teams that match what was typed.
    if (p === '/api/admin/find' && m === 'GET') {
      if (!isAdmin(user)) throw new HttpError(404, 'Not found.');
      const text = String(url.searchParams.get('q') || '').trim().slice(0, 80);
      if (!text) return json(res, 200, { results: [] });
      return json(res, 200, { results: url.searchParams.get('kind') === 'team' ? store.findTeams(text).map((t) => ({ value: t.slug, label: t.name })) : store.findEmails(text).map((e) => ({ value: e, label: e })) });
    }
    const apiPerson = p.match(/^\/api\/admin\/people\/([^/]+)$/);
    if (apiPerson && m === 'GET') {
      if (!isAdmin(user)) throw new HttpError(404, 'Not found.');
      const person = insights.person(decodeURIComponent(apiPerson[1]));
      if (!person) throw new HttpError(404, 'Nobody by that name.');
      return json(res, 200, person);
    }
    if (p === '/api/feedback' && m === 'POST') {
      const body = await readJson(req, 24 * 1024);
      const f = await takeFeedback({ kind: body.kind || 'idea', message: body.message, page: body.page }, user, clientIp(req), bearer ? 'cli' : 'web');
      return json(res, 201, { id: f.id, kind: f.kind, received: true });
    }
    const fbDone = p.match(/^\/api\/admin\/feedback\/([0-9a-f-]{36})$/);
    if (fbDone && m === 'POST') {
      if (!isAdmin(user)) throw new HttpError(404, 'Not found.');
      if (!store.setFeedbackDone(fbDone[1], !!(await readJson(req)).done)) throw new HttpError(404, 'No such feedback.');
      return json(res, 200, { ok: true });
    }
    if (p === '/api/me' && m === 'GET') return json(res, 200, { email: user.email, server: platformUrl(), org_domain: cfg.orgDomain, plan: planInfo(user) });
    // The dashboard's getting-started checklist: what this person has done so far.
    if (p === '/api/onboarding' && m === 'GET') {
      return json(res, 200, onboardingFor(user));
    }
    if (p === '/api/apps' && m === 'GET') return json(res, 200, { apps: appsFor(user) });
    // AI apps this person connected, and disconnecting one.
    if (p === '/api/connections' && m === 'GET') return json(res, 200, { connections: connectionsFor(user) });
    const conn = p.match(/^\/api\/connections\/(.+)$/);
    if (conn && m === 'DELETE') {
      if (!store.disconnect(user.id, decodeSeg(conn[1]))) throw new HttpError(404, 'No such connection.');
      tel.track('ai_disconnect', { user });
      return json(res, 200, { ok: true });
    }
    if (p === '/api/billing/checkout' && m === 'POST') {
      if (!stripe.enabled) throw new HttpError(404, 'Not found.');
      if (user.readOnly) throw new HttpError(403, 'Read only.');
      const body = await readJson(req);
      limit('checkout:' + user.email, 20, 60 * 60e3, 'Too many tries. Wait a few minutes.');
      const done = platformUrl('/upgrade/done') + '?session_id={CHECKOUT_SESSION_ID}';
      const brand = { name: 'Shed', icon: cfg.secure ? platformUrl('/_shed/apple-touch-icon.png') : undefined };
      if (body.plan === 'solo') {
        if (!stripe.solo) throw new HttpError(404, 'Not found.');
        if (planFor(user) === 'solo') throw new HttpError(409, `You're already on ${cfg.planNames.solo}.`);
        if (planFor(user) !== 'free') throw new HttpError(409, `Your account already has more room than ${cfg.planNames.solo} gives.`);
        const s = await stripe.checkout({ brand, kind: 'solo', email: user.email, customer: store.billing('solo:' + user.email)?.customer, planName: cfg.planNames.solo, successUrl: done, cancelUrl: platformUrl('/upgrade?plan=solo&cancelled=1') });
        tel.track('checkout_started', { user, meta: { plan: 'solo' } });
        return json(res, 200, { url: s.url });
      }
      // A team whose plan ended starts paying again: same team, same address.
      if (body.team) {
        const { team } = teamFor(String(body.team), user, { admin: true });
        const b = store.billing(team.slug);
        if (!b || !ENDED.has(b.status)) throw new HttpError(409, `${team.name} doesn't need a new plan.`);
        const back = platformUrl(`/teams/${team.slug}`);
        const s = await stripe.checkout({ brand, email: user.email, slug: team.slug, name: team.name, restart: true, planName: cfg.planNames.team, successUrl: done, cancelUrl: back });
        tel.track('checkout_started', { user, meta: { team: team.slug, restart: true } });
        return json(res, 200, { url: s.url });
      }
      const slug = String(body.slug || '').trim().toLowerCase();
      checkTeamSlug(slug);
      const name = String(body.name || slug).trim().slice(0, 80) || slug;
      const s = await stripe.checkout({ brand, email: user.email, slug, name, planName: cfg.planNames.team, successUrl: done, cancelUrl: platformUrl('/upgrade') + '?' + new URLSearchParams({ cancelled: '1', name, slug }) });
      tel.track('checkout_started', { user, meta: { team: slug } });
      return json(res, 200, { url: s.url });
    }
    // Is this team address free? Asked while someone types it, so it's settled before they pay.
    if (p === '/api/billing/address' && m === 'GET') {
      if (!stripe.enabled) throw new HttpError(404, 'Not found.');
      limit('address:' + user.email, 300, 60 * 60e3, 'Too many tries. Wait a few minutes.');
      checkTeamSlug(String(url.searchParams.get('slug') || ''));
      return json(res, 200, { ok: true });
    }
    // A person's own plan (Solo): Stripe's portal to change the card, see invoices or cancel.
    if (p === '/api/billing/portal' && m === 'POST') {
      const b = store.billing('solo:' + user.email);
      if (!stripe.enabled || !b?.customer) throw new HttpError(404, 'You don\'t pay for a plan of your own.');
      const s = await stripe.portal(b.customer, platformUrl('/account'));
      return json(res, 200, { url: s.url });
    }
    const portal = p.match(/^\/api\/teams\/([^/]+)\/billing$/);
    if (portal && m === 'POST') {
      teamFor(portal[1], user, { admin: true });
      const b = store.billing(portal[1]);
      if (!stripe.enabled || !b?.customer) throw new HttpError(404, 'This team isn\'t paid through Stripe.');
      const s = await stripe.portal(b.customer, platformUrl(`/teams/${portal[1]}`));
      return json(res, 200, { url: s.url });
    }
    if (p === '/api/teams' || p.startsWith('/api/teams/')) return teamsApi(req, res, url, user);
    // Passkeys: list, add (options, then the browser's answer), rename, remove.
    if (p === '/api/passkeys' && m === 'GET') return json(res, 200, { passkeys: store.passkeysFor(user.id).map(passkeyOut) });
    if (p === '/api/passkeys/options' && m === 'POST') {
      const mine = store.passkeysFor(user.id);
      if (mine.length >= MAX_PASSKEYS) throw new HttpError(400, `You have ${MAX_PASSKEYS} passkeys, the most one account can have. Remove one you no longer use first.`);
      return json(res, 200, {
        challenge: store.createPasskeyChallenge('register', user.id), timeout: 300000, attestation: 'none',
        rp: { id: passkeyRp.rpId, name: 'Shed' },
        user: { id: b64u(Buffer.from(user.id)), name: user.email, displayName: user.email },
        pubKeyCredParams: ALGS.map((alg) => ({ type: 'public-key', alg })),
        excludeCredentials: mine.map((k) => ({ type: 'public-key', id: k.id, transports: JSON.parse(k.transports || '[]') })),
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      });
    }
    if (p === '/api/passkeys' && m === 'POST') {
      const body = await readJson(req, 32 * 1024);
      let k;
      try { k = verifyRegistration(body, { ...passkeyRp, challengeOk: (c) => store.consumePasskeyChallenge(c, 'register', user.id) }); }
      catch (e) { if (e instanceof PasskeyError) throw new HttpError(400, e.message); throw e; }
      if (store.passkey(k.id)) throw new HttpError(409, 'That passkey is already on Shed.');
      if (store.passkeysFor(user.id).length >= MAX_PASSKEYS) throw new HttpError(400, `You have ${MAX_PASSKEYS} passkeys, the most one account can have.`);
      store.addPasskey(user.id, k, passkeyName(body.name) || deviceName(req.headers['user-agent']));
      tel.track('passkey_added', { user });
      return json(res, 201, { passkey: passkeyOut(store.passkeysFor(user.id).find((x) => x.id === k.id)) });
    }
    const pkPath = p.match(/^\/api\/passkeys\/([A-Za-z0-9_-]{1,1400})$/);
    if (pkPath && m === 'PATCH') {
      const name = passkeyName((await readJson(req)).name);
      if (!name) throw new HttpError(400, 'Give the passkey a name, such as "Work laptop".');
      if (!store.renamePasskey(user.id, pkPath[1], name)) throw new HttpError(404, 'No such passkey.');
      return json(res, 200, { ok: true });
    }
    if (pkPath && m === 'DELETE') {
      if (!store.deletePasskey(user.id, pkPath[1])) throw new HttpError(404, 'No such passkey.');
      tel.track('passkey_removed', { user });
      return json(res, 200, { ok: true });
    }

    // An app's entries, for its settings page: read what people entered, and remove one.
    // Agents and the CLI also add entries (POST .../entries/<collection>) and change one (PATCH .../entries/<collection>/<id>).
    const entries = p.match(/^\/api\/apps\/([^/]+)\/entries(?:\/([^/]+)(?:\/([^/]+))?)?$/);
    if (entries) {
      const app = ops.app(user, entries[1], { owner: m === 'DELETE' });
      const [col, id] = [entries[2], entries[3]].map((x) => x === undefined ? x : decodeSeg(x));
      const via = (b) => VIAS.includes(b?.via) ? b.via : 'cli';
      if (m === 'GET' && !col) return json(res, 200, { collections: await ops.data(user, app, null, 1000) });
      if (m === 'GET' && col && !id) return json(res, 200, { collections: await ops.data(user, app, col, 5000) });
      if (m === 'DELETE' && id) return json(res, 200, await ops.removeEntries(user, app, col, [id]));
      if (m === 'POST' && col && !id) { const b = await readJson(req, ENTRIES_BODY_BYTES); return json(res, 200, await ops.addEntries(user, app, col, b?.records, via(b))); }
      if (m === 'PATCH' && id) { const b = await readJson(req, cfg.maxRecordBytes); return json(res, 200, await ops.updateEntry(user, app, col, id, b?.fields, via(b))); }
      throw new HttpError(405, 'Method not allowed.');
    }
    // An owner removes an upload from the app's page in Shed.
    const fileDel = p.match(/^\/api\/apps\/([^/]+)\/files\/([a-f0-9-]{36})$/);
    if (fileDel && m === 'DELETE') {
      const app = ops.app(user, fileDel[1], { owner: true });
      if (!store.deleteFile(app.slug, fileDel[2])) throw new HttpError(404, 'No such file.');
      await blobs.remove(fileKey(app.slug, fileDel[2]));
      return json(res, 200, { deleted: fileDel[2] });
    }
    // Custom domains (beta): /api/apps/<app>/domains, .../domains/<host>, .../domains/<host>/check
    const dom = p.match(/^\/api\/apps\/([^/]+)\/domains(?:\/([^/]+?)(\/check)?)?$/);
    if (dom) return await domainsApi(req, res, user, ops.app(user, dom[1], { owner: true }), dom[2] ? decodeURIComponent(dom[2]).toLowerCase() : null, !!dom[3]);
    const match = p.match(/^\/api\/apps\/([^/]+)(\/[a-z]+)?$/);
    if (!match) throw new HttpError(404, 'Not found.');
    const [, asked, action = ''] = match;

    if (action === '/deploy' && m === 'POST') return deploy(req, res, asked, user);

    // "standup" finds a free person's standup-k7f2, so commands can use the name they gave it.
    const app = store.app(asked) || ownSuffixedApp(user, asked);
    const slug = app ? app.slug : asked;
    if (!app) throw new HttpError(404, `No app named "${slug}".`);
    const role = store.roleFor(app, user, cfg.orgDomain);
    const adminRead = action === '/code' && m === 'GET' && cfg.admins?.(user.email); // read-only, for the factory's source pull
    if (rank(role) < rank('viewer') && !adminRead && !(m === 'DELETE' && cfg.admins?.(user.email))) throw new HttpError(404, `No app named "${slug}".`);
    if (action === '/code' && m === 'GET') {
      if (!app.current_version) throw new HttpError(404, `"${slug}" has not been deployed yet.`);
      if (role !== 'owner' && !adminRead) throw new HttpError(403, 'Only an owner can read an app\'s code.');
      return json(res, 200, await ops.source(app));
    }

    if (action === '' && m === 'GET') {
      const own = role === 'owner';
      const f = store.fileBytes(slug);
      return json(res, 200, { ...describe(app, user), members: store.members(slug), versions: store.versions(slug), records: store.countRecords(slug),
        ...(cfg.uploads ? { files: { count: f.c, bytes: f.n, ...(own ? { recent: store.files(slug, undefined, 50).map((x) => fileOut(app, x, true)) } : {}) } } : {}),
        ...(own ? { settings: settingsOut(app, user), visits: visitsFor(app), custom_domains: domainsOut(app) } : {}) });
    }
    // Everything people entered, and what they uploaded, as one file to keep or to move elsewhere.
    if (action === '/export' && m === 'GET') {
      if (role !== 'owner') throw new HttpError(403, 'Only an owner can download everything.');
      const body = await onData(user, app, 'export', { app: { name: app.name, slug, url: appAddress(slug), exported_at: new Date().toISOString(), version: app.current_version, rules: rulesOf(app) },
        files: cfg.uploads ? store.files(slug, undefined, 1e9).map((x) => fileOut(app, x, true)) : null });
      tel.track('export', { user, app: slug });
      return send(res, 200, body, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${slug}-${new Date().toISOString().slice(0, 10)}.json"`, 'Cache-Control': 'no-store' });
    }
    if (role !== 'owner' && !(action === '' && m === 'DELETE' && cfg.admins?.(user.email))) throw new HttpError(403, 'Only an owner can change this app.');

    if (action === '/team' && m === 'POST') {
      const t = (await readJson(req)).team;
      return json(res, 200, describe(moveApp(app, user, t === null || t === undefined || t === '' ? null : String(t).trim().toLowerCase()), user));
    }
    if (action === '/share' && m === 'POST') return json(res, 200, await shareApp(user, app, await readJson(req)));
    if (action === '/settings' && m === 'POST') return json(res, 200, changeSettings(user, app, await readJson(req)));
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
      const teamAdmin = store.teamRole(app.team_slug, user.email) === 'admin';
      if (app.owner_id !== user.id && !teamAdmin && !cfg.admins?.(user.email)) throw new HttpError(403, 'Only the creator (or a team admin) can delete an app.');
      await deleteWholeApp(slug);
      tel.track('app_deleted', { user, app: slug, meta: { by_admin: app.owner_id !== user.id && !teamAdmin, by_team_admin: app.owner_id !== user.id && teamAdmin } });
      return json(res, 200, { deleted: slug });
    }
    throw new HttpError(404, 'Not found.');
  }

  // Change who can open an app. The caller has checked that user owns it. Shared by the API and the AI-app connector.
  async function shareApp(user, app, body) {
    const slug = app.slug;
    const changes = Array.isArray(body.members) ? body.members : [];
    for (const c of changes) {
      const email = normEmail(c.email);
      if (!email) throw new HttpError(400, `Not an email: ${c.email}`);
      if (!MEMBER_ROLES.includes(c.role)) throw new HttpError(400, `Role must be one of ${MEMBER_ROLES.join(', ')}.`);
    }
    for (const k of ['org_role', 'public_role', 'signin_role', 'team_role']) {
      if (body[k] !== undefined && !ACCESS_ROLES.includes(body[k])) throw new HttpError(400, `${k} must be one of ${ACCESS_ROLES.join(', ')}.`);
    }
    if (body.team_role !== undefined && !app.team_slug) throw new HttpError(400, `${slug} isn't in a team. Move it into one first: npx shedcloud team move ${slug} <team>`);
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
      if (body.team_role !== undefined) store.setTeamRole(slug, body.team_role);
    });
    const updated = store.app(slug);
    tel.track('share', { user, app: slug, meta: { added: changes.filter((c) => c.role !== 'none').length, invite: !!body.invite,
      ...Object.fromEntries(['org_role', 'signin_role', 'public_role', 'team_role'].filter((k) => body[k] !== undefined).map((k) => [k, body[k]])), domain: !!body.signin_domain } });
    const invited = [], devLinks = {}, failed = [];
    if (body.invite) {
      for (const c of changes) {
        const email = normEmail(c.email);
        if (c.role === 'none' || email === user.email) continue;
        limit('invite-sender:' + user.id, 50, 864e5, 'That\'s 50 invite emails today. Send the link yourself, or try again tomorrow.');
        limit(`invite:${slug}:${email}`, 3, 864e5, `${email} already got three invites to ${slug} today. Send them the link yourself.`);
        emailBudget();
        // A sign-in link for that address, good for a week, that ends inside the app.
        const t = store.createLoginToken(email, null, 7 * 864e5);
        const link = platformUrl(`/login/verify?token=${t}&next=${encodeURIComponent(`/auth/app?app=${slug}&next=/`)}`);
        const can = c.role === 'viewer' ? 'view' : 'view and edit';
        try {
          // false: this server has no email set up, so nothing went out.
          if (await cfg.sendEmail({ to: email, subject: `${user.email} shared an app with you on Shed`, link, cfg, kind: 'invite',
            text: `${user.email} shared an app with you on Shed: "${String(updated.name).replace(/[\r\n]+/g, ' ')}". You can ${can} it.\n\n${link}\n\nThis link is yours alone and works once, for 7 days. After that, sign in at ${appAddress(slug)} with this address.\n\nNot expecting this? Ignore it.` }) === false && !cfg.dev) throw new Error('no email');
          invited.push(email);
          if (cfg.dev) devLinks[email] = link;
        } catch (e) {
          failed.push(email);
          if (e.message !== 'no email') tel.alert('email:invite', 'Invite emails are failing', { error: e.message }).catch(() => {});
        }
      }
      if (invited.length) tel.track('invite', { user, app: slug, meta: { count: invited.length } });
    }
    return { ...describe(updated, user), members: store.members(slug), ...(body.invite ? { invited, invite_failed: failed } : {}), ...(cfg.dev && invited.length ? { dev_invite_links: devLinks } : {}) };
  }

  function connectionsFor(user) {
    return store.connections(user.id).map((c) => ({ id: c.client_id, name: clientLabel({ name: c.name, redirect_uris: c.redirect_uris ? JSON.parse(c.redirect_uris) : [] }), expires_at: c.expires_at }));
  }
  function onboardingFor(user) {
    return { terminal: store.hasSession(user.id, 'cli'), connected: store.hasSession(user.id, 'mcp_refresh'), deployed: store.appsOwnedBy(user.id) > 0, shared: store.sharedCount(user.id) > 0, passkeys: store.passkeysFor(user.id).length, plan: planInfo(user) };
  }
  function appsFor(user) {
    return store.appsFor(user, cfg.orgDomain).map((a) => ({ ...describe(a, user), members: store.members(a.slug).length }));
  }
  // ---------------------------------------------------------------- custom domains (beta)
  const domainOut = (r) => ({ host: r.host, status: r.status, reason: r.reason || null, url: `${cfg.proto}//${r.host}`, created_at: r.created_at, verified_at: r.verified_at || null,
    ...(r.status === 'live' ? {} : { records: domainRecords(r.host, r.token, cfg) }) });
  // What an owner sees. available: they may add a domain now (the flag is on for this app's owner and this Shed can get certificates).
  // A flag turned off later hides the box only when there are no domains; existing ones stay listed so they can be seen and removed.
  function domainsOut(app) {
    const list = store.customDomainsFor(app.slug).map(domainOut), on = flagOnFor('custom_domains', app);
    return { beta: true, enabled: on || list.length > 0, available: on && domainsReady, ...(on && !domainsReady ? { unavailable: 'Custom domains aren’t set up on this Shed yet. Nothing is wrong with your app.' } : {}),
      ...(!on && list.length ? { paused: 'Custom domains are no longer switched on for this app. Domains that are live keep working; you can remove them.' } : {}), domains: list, original_url: appUrl(app.slug) };
  }
  async function domainsApi(req, res, user, app, host, check) {
    const m = req.method;
    // Seeing and removing: whenever the app has domains. Adding and re-checking: only while the flag is on for the app's owner.
    const on = flagOnFor('custom_domains', app);
    if (!on && !store.customDomainsFor(app.slug).length) throw new HttpError(404, 'Custom domains aren’t available for this app yet. They are being rolled out gradually.');
    if (!host && m === 'GET') return json(res, 200, domainsOut(app));
    const need = () => {
      if (!on) throw new HttpError(403, 'Custom domains aren’t available for this app yet. They are being rolled out gradually.');
      if (!domainsReady) throw new HttpError(503, 'Custom domains aren’t set up on this Shed yet (it has no way to get certificates). Nothing is wrong with your app.');
    };
    if (!host && m === 'POST') {
      need();
      limit(`domain-add:${user.id}`, 20, 3600e3, 'Too many domains added. Try again in an hour.');
      let h;
      try { h = normalizeHost((await readJson(req)).host, { reserved: [cfg.baseHost, cfg.appsHost, ...cfg.legacyHosts, 'shedcloud.dev', 'shedcloud.app'] }); }
      catch (e) { throw e.status ? e : new HttpError(400, e.message); }
      if (isApex(h) && !cfg.domainIps.length) throw new HttpError(400, `A bare domain like ${h} isn't set up on this Shed yet. Use www.${h} (or another name with something in front of it).`);
      let row;
      try { row = await domains.claim({ host: h, app, owner: user, maxPerPerson: PER_PERSON }); }
      catch (e) { throw new HttpError(e.status || 500, e.message); }
      tel.track('domain_add', { user, app: app.slug, meta: { apex: !h.startsWith('www.') } });
      await domains.advance(row).catch(() => {}); // the owner may have added the records first
      return json(res, 200, domainsOut(app));
    }
    const row = store.customDomain(host);
    if (!row || row.app_slug !== app.slug) throw new HttpError(404, `${host} isn’t connected to this app.`);
    if (check && m === 'POST') { need(); limit(`domain-check:${host}`, 20, 600e3, 'Checked a lot just now. Give DNS a few minutes.'); await domains.advance(row); return json(res, 200, domainsOut(app)); }
    if (!check && m === 'DELETE') { await domains.remove(host); tel.track('domain_remove', { user, app: app.slug }); return json(res, 200, domainsOut(app)); }
    throw new HttpError(405, 'Method not allowed.');
  }

  function describe(app, user) {
    return {
      slug: app.slug, name: app.name, url: appAddress(app.slug), ...viewOpen(app.slug, user), version: app.current_version,
      role: store.roleFor(app, user, cfg.orgDomain), org_role: app.org_role, public_role: app.public_role, signin_role: app.signin_role,
      signin_domain: app.signin_domain || null, rules: app.rules ? JSON.parse(app.rules) : {},
      team: app.team_slug || null, team_role: app.team_slug ? app.team_role : null,
      owner: store.userById(app.owner_id)?.email, updated_at: app.updated_at,
    };
  }

  // ---------------------------------------------------------------- teams (Cloud Team)
  // A Shed admin switches a team on for an organization and names its first admin.
  // Team admins add and remove people; members deploy into the team and open its apps.
  function teamFor(slug, user, { admin = false } = {}) {
    const team = store.team(slug);
    const role = team ? store.teamRole(slug, user.email) : null;
    if (!team || (!role && !isAdmin(user))) throw new HttpError(404, `No team named "${slug}".`);
    if (admin && role !== 'admin' && !isAdmin(user)) throw new HttpError(403, `Only an admin of ${team.name} can change the team.`);
    return { team, role };
  }
  function teamDetail(team, user) {
    const counts = { role: store.teamRole(team.slug, user.email), apps: store.teamAppCount(team.slug), members: store.teamMembers(team.slug).length };
    return { ...teamSummary({ ...team, ...counts }), ...viewOpen(team.slug, user), members: store.teamMembers(team.slug),
      apps: store.teamApps(team.slug).map((a) => ({ ...describe(a, user), members: store.members(a.slug).length })) };
  }
  // A paid checkout becomes a team, once: the payer is its admin. If its address went to someone else
  // in the meantime, the team gets a free one nearby rather than failing after payment.
  function provisionTeam(s) {
    const md = s.metadata || {};
    const email = normEmail(md.email || s.customer_details?.email || s.customer_email);
    const customer = typeof s.customer === 'string' ? s.customer : s.customer?.id || null;
    const subscription = typeof s.subscription === 'string' ? s.subscription : s.subscription?.id || null;
    const period = periodOf(s.subscription);
    const known = store.billingBySubscription(subscription);
    if (known && store.team(known.team_slug)) {
      if (period) store.setBilling(known.team_slug, { status: known.status, ...period });
      return store.team(known.team_slug);
    }
    if (md.restart && store.team(md.team_slug)) {
      const team = store.team(md.team_slug);
      store.setBilling(team.slug, { customer, subscription, status: 'active', email, renews_at: null, cancel_at: null, ...period });
      tel.track('team_restarted', { user: store.userByEmail(email), meta: { team: team.slug } });
      tel.notify(`[Shed] Team is paying again: ${team.name}`, `💳 ${email} restarted ${team.name} (${team.slug}) on ${cfg.planNames.team}.`).catch(() => {});
      return team;
    }
    let slug = String(md.team_slug || '').toLowerCase();
    if (!SLUG_RE.test(slug) || RESERVED.has(slug)) slug = 'team';
    const base = slug;
    for (let i = 0; store.team(slug) || store.app(slug); i++) slug = `${base.slice(0, 34)}-${randomBytes(2).toString('hex')}`;
    const team = store.createTeam(slug, String(md.team_name || slug).slice(0, 80), store.ensureUser(email), email);
    store.setBilling(slug, { customer, subscription, status: 'active', email, ...period });
    tel.track('team_created', { user: store.userByEmail(email), meta: { team: slug, via: 'stripe' } });
    tel.notify(`[Shed] New paid team: ${team.name}`, `💳 ${email} started ${team.name} (${slug}) on ${cfg.planNames.team}.`).catch(() => {});
    const page = platformUrl(`/teams/${slug}`), l = cfg.teamPlan;
    planEmail(email, `${team.name} is ready on Shed`, page, `${team.name} is on ${cfg.planNames.team}${cfg.teamIntroPrice || cfg.teamPrice ? ` (${cfg.teamIntroPrice || cfg.teamPrice})` : ''}, with room for ${l.apps} shared apps and ${l.members} people.\n\nYour team's address: ${teamUrl(slug)}\n\nWhat to do next:\n1. Add people: ${page}\n2. Tell your AI "Put this on Shed for ${team.name}."\n\nTo change your card, see invoices or cancel, choose Billing on your team's page.`);
    return team;
  }
  // A paid Solo checkout: the person's own apps get Solo limits. Billing is kept under "solo:<email>".
  function provisionSolo(s) {
    const email = normEmail(s.metadata?.email || s.customer_details?.email || s.customer_email);
    const user = store.ensureUser(email);
    const customer = typeof s.customer === 'string' ? s.customer : s.customer?.id || null;
    const subscription = typeof s.subscription === 'string' ? s.subscription : s.subscription?.id || null;
    const was = store.billing('solo:' + email), period = periodOf(s.subscription);
    // Seen before (Stripe retries, and people reload the page they came back to): only its dates can be news.
    // A plan that has ended stays ended, however often an old checkout is replayed.
    if (was && subscription && was.subscription === subscription) {
      if (ENDED.has(was.status)) return false;
      if (period) store.setBilling('solo:' + email, { status: was.status, ...period });
      return true;
    }
    if (was && !ENDED.has(was.status)) tel.notify(`[Shed] Paid twice for ${cfg.planNames.solo}: ${email}`, `⚠️ ${email} now has two ${cfg.planNames.solo} subscriptions: ${was.subscription} and ${subscription}. Cancel and refund the first one in Stripe.`).catch(() => {});
    const first = was?.status !== 'active' || user.plan !== 'solo';
    store.setBilling('solo:' + email, { customer, subscription, status: 'active', email, renews_at: null, cancel_at: null, ...period });
    if (user.plan !== 'unlimited') store.setPlan(user.id, 'solo');
    if (first) {
      tel.track('plan_solo', { user, meta: { via: 'stripe' } });
      tel.notify(`[Shed] New ${cfg.planNames.solo}: ${email}`, `💳 ${email} is on ${cfg.planNames.solo}.`).catch(() => {});
      const l = cfg.soloPlan;
      planEmail(email, `You're on ${cfg.planNames.solo}`, platformUrl('/'), `Thank you. You're on ${cfg.planNames.solo}${cfg.soloPrice ? ` (${cfg.soloPrice})` : ''}, with room for ${l.apps} apps and ${l.data_mb} MB of data in each.\n\nEverything you'd already made is where you left it, at the same links. To add another app, tell your AI "Put this on Shed."\n\nYour apps: ${platformUrl('/')}\nChange your card, see invoices or cancel: ${platformUrl('/account')}`);
    }
    return true;
  }
  // Tells someone what they just bought. The plan is on whether or not the email arrives.
  function planEmail(to, subject, link, text) {
    Promise.resolve().then(() => cfg.sendEmail({ to, subject: subject.replace(/[\r\n]+/g, ' '), text, link, cfg, kind: 'plan' })).catch((e) => tel.log('error', 'plan email', { error: e.message }));
  }
  function billingEvent(ev) {
    const o = ev?.data?.object || {};
    if (ev.type === 'checkout.session.completed' && o.mode === 'subscription' && (o.payment_status === 'paid' || o.status === 'complete')) {
      if (o.metadata?.kind === 'solo') provisionSolo(o); else provisionTeam(o);
    }
    if (ev.type === 'customer.subscription.updated' || ev.type === 'customer.subscription.deleted') {
      const b = store.billingBySubscription(o.id) || (o.metadata?.team_slug && store.billing(o.metadata.team_slug));
      if (!b) return;
      const status = ev.type === 'customer.subscription.deleted' ? 'canceled' : String(o.status || 'active');
      store.setBilling(b.team_slug, { status, ...(status === 'canceled' ? { renews_at: null, cancel_at: null } : periodOf(o)) });
      // Solo ends when the subscription does (it cancels at the end of the paid period): back to Free limits.
      // Nothing is deleted; apps past the free allowance keep working, new ones wait.
      if (b.team_slug.startsWith('solo:')) {
        const u = store.userByEmail(b.team_slug.slice(5));
        if (u?.plan === 'solo' && status === 'canceled') store.setPlan(u.id, null);
        return;
      }
      if (LAPSED.has(status)) tel.notify(`[Shed] Team payment ${status}: ${b.team_slug}`, `⚠️ ${b.team_slug}'s subscription is ${status}. Nothing was switched off. Decide what to do: /admin`).catch(() => {});
    }
  }
  function checkTeamSlug(slug) {
    if (!SLUG_RE.test(slug) || RESERVED.has(slug)) throw new HttpError(400, 'A team address is 1-40 lowercase letters, digits or dashes, and not a reserved word.');
    if (store.team(slug) || store.app(slug)) throw new HttpError(409, `${slug}.${cfg.baseHost} is taken. Pick another address.`);
  }

  async function teamsApi(req, res, url, user) {
    const m = req.method;
    const [, slug, action = ''] = url.pathname.match(/^\/api\/teams(?:\/([^/]+))?(\/[a-z]+)?$/) || [];
    if (!slug && m === 'GET') {
      return json(res, 200, { teams: store.teamsFor(user.email).map((t) => ({ ...teamSummary(t), ...viewOpen(t.slug, user) })), ...(isAdmin(user) ? { all: store.allTeams().map(teamSummary) } : {}) });
    }
    if (!slug && m === 'POST') {
      if (!isAdmin(user)) throw new HttpError(403, `Teams are switched on by this server's admins. ${reachOut}`);
      const body = await readJson(req);
      const tslug = String(body.slug || '').trim().toLowerCase();
      checkTeamSlug(tslug);
      const name = String(body.name || tslug).trim().slice(0, 80) || tslug;
      const adminEmail = body.admin === undefined ? user.email : normEmail(body.admin);
      if (!adminEmail) throw new HttpError(400, `The team's admin needs to be an email address: ${body.admin}`);
      const team = store.createTeam(tslug, name, store.ensureUser(user.email), adminEmail);
      tel.track('team_created', { user, meta: { team: tslug } });
      return json(res, 201, teamDetail(team, user));
    }
    if (!slug) throw new HttpError(404, 'Not found.');
    if (action === '' && m === 'GET') return json(res, 200, teamDetail(teamFor(slug, user).team, user));
    if (action === '' && m === 'PATCH') {
      const { team } = teamFor(slug, user, { admin: true });
      const name = String((await readJson(req)).name || '').trim().slice(0, 80);
      if (!name) throw new HttpError(400, 'A team needs a name.');
      store.renameTeam(slug, name);
      return json(res, 200, teamDetail({ ...team, name }, user));
    }
    if (action === '' && m === 'DELETE') {
      const { team } = teamFor(slug, user);
      if (!isAdmin(user)) throw new HttpError(403, `Only this server's admins can switch a team off. ${reachOut}`);
      const n = store.teamAppCount(slug);
      if (n) throw new HttpError(409, `${team.name} still has ${n} app${n === 1 ? '' : 's'}. Delete them, or move them out with: npx shedcloud team move <app> --personal`);
      store.deleteTeam(slug);
      store.db.prepare("DELETE FROM sessions WHERE kind = 'app' AND app_slug = ?").run(slug);
      tel.track('team_deleted', { user, meta: { team: slug } });
      return json(res, 200, { deleted: slug });
    }
    if (action === '/members' && m === 'POST') {
      const { team } = teamFor(slug, user, { admin: true });
      const body = await readJson(req);
      const changes = (Array.isArray(body.members) ? body.members : []).map((c) => ({ email: normEmail(c.email), raw: c.email, role: c.role || 'member' }));
      for (const c of changes) {
        if (!c.email) throw new HttpError(400, `Not an email: ${c.raw}`);
        if (c.role !== 'none' && !TEAM_ROLES.includes(c.role)) throw new HttpError(400, `A team role is one of ${TEAM_ROLES.join(', ')}, or none to remove.`);
      }
      const lim = teamLimits();
      store.tx(() => {
        for (const c of changes) store.setTeamMember(slug, c.email, c.role);
        const n = store.teamMembers(slug).length;
        if (n > lim.members) throw limitHit('team_members', user, null, 402, `${team.name} can have ${lim.members} members on ${cfg.planNames.team}, and this would make ${n}. Need more? ${reachOut}`);
        if (!store.teamAdmins(slug)) throw new HttpError(400, `${team.name} needs at least one admin. Make someone else an admin first.`);
      });
      tel.track('team_members', { user, meta: { team: slug, added: changes.filter((c) => c.role !== 'none').length, removed: changes.filter((c) => c.role === 'none').length } });
      // Someone taken off the team loses its address at once, not when their session ends.
      for (const c of changes.filter((x) => x.role === 'none')) {
        const gone = store.userByEmail(c.email);
        if (gone) store.db.prepare("DELETE FROM sessions WHERE kind = 'app' AND app_slug = ? AND user_id = ?").run(slug, gone.id);
      }
      const invited = [], failed = [];
      if (body.invite) {
        for (const c of changes) {
          if (c.role === 'none' || c.email === user.email) continue;
          limit('invite-sender:' + user.id, 50, 864e5, 'That\'s 50 invite emails today. Send the link yourself, or try again tomorrow.');
          limit(`invite:${slug}:${c.email}`, 3, 864e5, `${c.email} already got three invites to ${slug} today. Send them the link yourself.`);
          emailBudget();
          const t = store.createLoginToken(c.email, null, 7 * 864e5);
          const link = platformUrl(`/login/verify?token=${t}&next=${encodeURIComponent(`/auth/app?app=${slug}&next=/`)}`);
          try {
            if (await cfg.sendEmail({ to: c.email, subject: `${user.email} added you to ${team.name} on Shed`, link, cfg, kind: 'invite',
              text: `${user.email} added you to the team "${team.name}" on Shed.\n\n${link}\n\nThis link is yours alone and works once, for 7 days. After that, sign in at ${teamUrl(slug)} with this address.\n\nNot expecting this? Ignore it.` }) === false && !cfg.dev) throw new Error('no email');
            invited.push(c.email);
          } catch (e) {
            failed.push(c.email);
            if (e.message !== 'no email') tel.alert('email:invite', 'Invite emails are failing', { error: e.message }).catch(() => {});
          }
        }
      }
      return json(res, 200, { ...teamDetail(team, user), ...(body.invite ? { invited, invite_failed: failed } : {}) });
    }
    throw new HttpError(404, 'Not found.');
  }

  // Into a team (counts against the team's apps) or back out to its creator (counts against theirs).
  function moveApp(app, user, to) {
    if (to === app.team_slug) return app;
    if (app.team_slug && store.teamRole(app.team_slug, user.email) !== 'admin' && app.owner_id !== user.id && !isAdmin(user)) {
      throw new HttpError(403, `Only ${app.slug}'s creator or an admin of its team can move it.`);
    }
    if (!app.team_slug && app.owner_id !== user.id && !isAdmin(user)) throw new HttpError(403, `Only ${app.slug}'s creator can move it into a team.`);
    if (to) {
      const { team } = teamFor(to, user);
      const lim = teamLimits();
      const have = store.teamAppCount(to);
      if (have >= lim.apps) throw limitHit('team_apps', user, app.slug, 402, `${team.name} has ${have} of ${lim.apps} apps on ${cfg.planNames.team}. Delete one it no longer needs, or ask for more: ${reachOut}`);
      checkFits(app, lim);
    } else {
      const owner = store.userById(app.owner_id);
      const lim = limitsFor(owner);
      const have = store.appsOwnedBy(app.owner_id);
      if (have >= lim.apps) throw limitHit('apps', user, app.slug, 402, `${owner.email} already has ${have} of ${lim.apps} apps of their own, so ${app.slug} can't leave the team. Delete one of theirs first.`);
      checkFits(app, lim);
    }
    store.setAppTeam(app.slug, to);
    tel.track('app_moved', { user, app: app.slug, meta: { from: app.team_slug, to } });
    return store.app(app.slug);
  }
  // Moving an app doesn't sneak it past the limits of where it's going.
  function checkFits(app, lim) {
    const recs = store.countRecords(app.slug), bytes = store.dataBytes(app.slug);
    if (recs > lim.recordsPerApp || bytes > lim.dataBytesPerApp) throw new HttpError(413, `${app.slug} has more data (${recs.toLocaleString('en-US')} records, ${(bytes / 1048576).toFixed(1)} MB) than its new plan allows per app (${lim.recordsPerApp.toLocaleString('en-US')} records, ${mb(lim.dataBytesPerApp)} MB).`);
  }

  async function deploy(req, res, slug, user) {
    // Read up to the server's own cap (base64 adds a third), so a deploy over the plan's limit gets a clear message, not a dropped connection.
    const body = await readJson(req, maxBodyFor(user));
    const team = body.team ? String(body.team).trim().toLowerCase() : null;
    return json(res, 200, await deployFiles(user, SLUG_RE.test(slug) ? deploySlug(user, slug, team) : slug, body));
  }

  // A deploy: { files: [{ path, data (base64) }], name?, team?, rules? }. Shared by the API and the AI-app connector.
  async function deployFiles(user, slug, body) {
    // A name reserved after an app took it stays its owner's: only new apps are refused.
    const forShed = ADMIN_NAMES.has(slug) && !!cfg.admins?.(user.email);
    if (!SLUG_RE.test(slug) || (RESERVED.has(slug) && !store.app(slug) && !forShed)) {
      throw new HttpError(400, 'App names are 1-40 lowercase letters, digits or dashes, and not a reserved word.');
    }
    if (!store.app(slug) && store.team(slug)) throw new HttpError(403, `"${slug}" is a team's address. Pick another name with --name.`);
    // A deploy may name a team (--team, or "team" in shed.json): new apps are made there, and an
    // existing app of yours moves there. Members of the team may publish even on an invite-only server.
    const teamSlug = body.team ? String(body.team).trim().toLowerCase() : null;
    const team = teamSlug ? teamFor(teamSlug, user).team : null;
    if (team && !store.teamRole(team.slug, user.email)) throw new HttpError(403, `You're not a member of ${team.name}, so you can't deploy into it.`);
    let app = store.app(slug);
    if (!app && !team && !cfg.freePlan && cfg.allowedEmails && !cfg.allowedEmails(user.email)) throw new HttpError(403, 'Publishing on this server is invite-only.');
    const role = app ? store.roleFor(app, user, cfg.orgDomain) : null;
    if (app && role !== 'owner') {
      // Someone who can already open the app is updating it, not grabbing its name.
      if (rank(role) >= rank('viewer')) {
        const owner = store.userById(app.owner_id)?.email || 'its owner';
        throw new HttpError(403, `Only owners can deploy "${slug}". You're ${role === 'editor' ? 'an editor' : 'a viewer'}. Ask ${owner} to make you an owner (npx shedcloud share ${slug} --add ${user.email}:owner), or deploy your own copy with --name.`);
      }
      throw new HttpError(403, `"${slug}" is taken. Pick another name with --name.`);
    }
    if (app && team && app.team_slug && app.team_slug !== team.slug) throw new HttpError(409, `${slug} is in the team ${app.team_slug}. To move it: npx shedcloud team move ${slug} ${team.slug}`);
    // An existing personal app named with --team moves into the team first, if the team has room.
    if (app && team && !app.team_slug && role === 'owner') app = moveApp(app, user, team.slug);
    // Limits follow the app's team, or else its creator, so an owner they added can update it but not grow it past its plan.
    const owner = app ? store.userById(app.owner_id) || user : user;
    const lim = app ? limitsForApp(app) : team ? teamLimits() : limitsFor(user);
    if (!app && team) {
      const have = store.teamAppCount(team.slug);
      if (have >= lim.apps) throw limitHit('team_apps', user, slug, 402, `${team.name} has ${have} of ${lim.apps} apps on ${cfg.planNames.team}. Deploy a new version of one of them, or delete one it no longer needs. Need more? ${reachOut}`);
    } else if (!app) {
      const have = store.appsOwnedBy(user.id);
      if (have >= lim.apps) {
        const mine = store.personalApps(user.id);
        const teams = store.teamsFor(user.email);
        const label = planInfo(user).label;
        const hit = limitHit('apps', user, slug, 402, `${label} includes ${lim.apps} apps, and you have ${have} (${mine.join(', ')}). Deploy a new version of one of them, or delete one you no longer need with: npx shedcloud rm <app> --yes.${teams.length ? ` Or deploy it into your team: --team ${teams[0].slug}` : ''}${freeNote(user)}`);
        // The same news for a chat: no commands, and no pricing (AI app directories don't allow it).
        hit.chat = `The user's ${label} plan includes ${lim.apps} apps, and they have ${have}: ${mine.join(', ')}. Nothing was published, and the apps they have are fine. Tell them, and offer to put this in one of those apps instead, or to delete one they no longer need. They can see their plan on their account page on Shed's website.`;
        throw hit;
      }
    }
    const files = Array.isArray(body.files) ? body.files : [];
    if (!files.length) throw new HttpError(400, 'Nothing to deploy.');
    if (files.length > cfg.maxFiles) throw new HttpError(413, `Too many files (max ${cfg.maxFiles}).`);

    const decoded = files.map((f) => ({ path: safeRelPath(f.path), data: Buffer.from(String(f.data || ''), 'base64') }));
    const seen = new Set(decoded.map((f) => f.path));
    for (const f of decoded) {
      const parts = f.path.split('/');
      for (let i = 1; i < parts.length; i++) if (seen.has(parts.slice(0, i).join('/'))) throw new HttpError(400, `${parts.slice(0, i).join('/')} is both a file and a folder.`);
    }
    if (seen.size !== decoded.length) throw new HttpError(400, 'The same file path appears twice.');
    if (decoded.some((f) => f.path.length > 1024 || f.path.split('/').some((x) => Buffer.byteLength(x) > 255))) throw new HttpError(400, 'A file path is too long.');
    const bytes = decoded.reduce((n, f) => n + f.data.length, 0);
    if (bytes > lim.deployBytes) {
      throw limitHit('deploy_size', user, slug, 413, `Deploy is too large: ${(bytes / 1048576).toFixed(1)} MB, and the limit is ${Math.round(lim.deployBytes / 1048576)} MB. Deploy only the built output (for example dist/), without source maps, videos or data files.${app?.team_slug || team ? '' : freeNote(owner)}`);
    }

    freeDiskGuard(lim, user, slug);
    await spaceGuard(true);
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
        if (!app) { app = store.createApp(slug, name, user.id); if (team) store.setAppTeam(slug, team.slug); }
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
        sites.removeCopy(app, old.version)?.catch(() => { /* tidied later */ });
      }
      sites.save(app, version, decoded).catch((e) => tel.log('warn', 'code_backup', { app: slug, version, error: e.message })); // tried again by look()
      makeRoom().catch(() => { /* logged; tried again in a minute */ });
      tel.track('deploy', { user, app: slug, meta: { version, files: decoded.length, bytes, first: version === 1 } });
      tel.log('info', 'deploy', { app: slug, version, files: decoded.length, bytes });
      return { ...describe(store.app(slug), user), files: decoded.length, bytes };
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  }

  // ---------------------------------------------------------------------- apps
  async function appHost(req, res, url, slug, customHost = null) {
    // On a custom domain, signing in comes back to that domain, not the app's Shed address.
    const via = customHost ? `&host=${encodeURIComponent(customHost)}` : '';
    // The design kit is served on every subdomain, so even "no app here" is styled.
    if (serveAsset(res, url.pathname)) return;
    const app = store.app(slug);
    if (!app && store.team(slug)) return teamHost(req, res, url, store.team(slug));
    // Once an app has a live custom domain, that is its address: pages on its Shed address move there for good. /_shed/ stays
    // (the SDK, its data, sign-in and callbacks, and embeds of the old address keep working), as do the design assets served above.
    if (app && !customHost && !url.pathname.startsWith('/_shed/') && (req.method === 'GET' || req.method === 'HEAD')) {
      const main = mainDomain(slug);
      if (main) return sendMoved(req, res, `${cfg.proto}//${main.host}${url.pathname}${url.search}`);
    }
    if (!app && !sessionUser(readCookies(req).shed_app, 'app', slug) && url.pathname !== '/_shed/login') {
      // To someone not signed in, a missing app and a private one look the same.
      if (req.method === 'GET' && !url.pathname.startsWith('/_shed/')) return redirect(res, `/_shed/login?next=${encodeURIComponent(url.pathname + url.search)}`);
      throw new HttpError(401, 'Sign in to use this app.');
    }
    if (!app && url.pathname === '/_shed/login') return redirect(res, platformUrl(`/auth/app?app=${slug}&next=/${via}`));
    if (!app) return html(res, 404, pages.message(`There's no app called "${slug}" here.`, platformUrl(), { home: platformUrl(), linkText: 'Go to your apps', detail: 'Check the address for typos, or ask whoever sent it for a new link.' }));
    const c = readCookies(req);
    const user = sessionUser(c.shed_app, 'app', slug);
    const role = store.roleFor(app, user, cfg.orgDomain);
    const p = url.pathname;

    if (p === '/_shed/sdk.js') return send(res, 200, SDK, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
    if (serveAsset(res, p)) return;
    if (p === '/_shed/callback') {
      const row = store.consumeAppCode(url.searchParams.get('code'), slug);
      if (!row) return html(res, 400, pages.message('That sign-in link has expired. Try again.', '/', { home: platformUrl() }));
      res.setHeader('Set-Cookie', cookie('shed_app', store.createSession(row.user_id, 'app', slug, row.actor_id ? VIEW_TTL : undefined, row.actor_id || null), row.actor_id ? VIEW_TTL / 1000 : 30 * 86400));
      return redirect(res, safeNext(url.searchParams.get('next')));
    }
    if (p === '/_shed/login') return redirect(res, platformUrl(`/auth/app?app=${slug}&next=${encodeURIComponent(safeNext(url.searchParams.get('next')))}${via}`));
    if (p === '/_shed/logout') {
      // Other sites, sibling apps included, can't sign people out by linking here.
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Sign out from the app itself.');
      store.deleteSession(c.shed_app);
      res.setHeader('Set-Cookie', cookie('shed_app', '', 0));
      // "Use another account": straight to Shed's sign-in page. Going back to the app would sign the
      // same person in again, silently, from their Shed session.
      if (url.searchParams.get('switch') === '1') return redirect(res, platformUrl(`/login?next=${encodeURIComponent(`/auth/app?app=${slug}&next=/${via}`)}`));
      return redirect(res, '/');
    }

    // Someone signed in to Shed who opens a public app should be themselves there, not a stranger.
    // App sessions are per subdomain, so the first page load hops to Shed once to pick one up
    // (or comes straight back). Only real page loads in a browser: crawlers and fetches are served as is.
    if (!user && rank(role) >= rank('viewer') && req.method === 'GET' && !p.startsWith('/_shed/') && !c.shed_seen &&
        req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document') {
      res.setHeader('Set-Cookie', cookie('shed_seen', '1', 3600));
      return redirect(res, platformUrl(`/auth/app?app=${slug}&quiet=1&next=${encodeURIComponent(safeNext(p + url.search))}${via}`));
    }

    if (rank(role) < rank('viewer')) {
      const wantsPage = req.method === 'GET' && !p.startsWith('/_shed/');
      if (!user && wantsPage) return redirect(res, `/_shed/login?next=${encodeURIComponent(p + url.search)}`);
      if (!user) throw new HttpError(401, 'Sign in to use this app.');
      return html(res, 403, pages.noAccess(user.email, app, store.userById(app.owner_id)?.email, platformUrl()));
    }

    const owner = store.userById(app.owner_id)?.email || null;
    if (p === '/_shed/me') return json(res, 200, { user: user ? { email: user.email } : null, role, ...(user?.readOnly ? { read_only: true } : {}), app: { slug, name: app.name, owner: user ? owner : null, rules: app.rules ? JSON.parse(app.rules) : {} } });
    if (p === '/_shed/events') {
      const src = dataSource(url, app, user, role);
      return events(req, res, src.app.slug, { anonymous: !user, email: user?.email || null, owner: src.role === 'owner' });
    }
    if (p.startsWith('/_shed/db/')) { const src = dataSource(url, app, user, role); return data(req, res, url, src.app, user, src.role); }
    if (cfg.uploads && (p === '/_shed/files' || p.startsWith('/_shed/files/'))) return filesRoute(req, res, url, app, user, role);
    if (p === '/_shed/problems' && req.method === 'POST') {
      // Owners testing their own app count too: "it's broken for me" is the first report that matters.
      limit(`problems:${slug}:${clientIp(req)}`, 30, 10 * 60e3, 'Too many reports.');
      const b = await readJson(req, 8 * 1024);
      const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
      const kind = ['error', 'load', 'promise', 'console', 'blank'].includes(b.kind) ? b.kind : null;
      const message = str(b.message, 300).trim();
      if (kind && message && !user?.readOnly) {
        const day = Math.floor(Date.now() / DAY_MS);
        const visitor = user ? 'u:' + user.email : 'a:' + createHmac('sha256', visitKey).update(`${day}|${clientIp(req)}|${req.headers['user-agent'] || ''}`).digest('hex').slice(0, 16);
        await onData(user, app, 'report', { visitor, problem: { version: app.current_version, kind, message, source: str(b.source, 300), line: Number.isSafeInteger(b.line) ? b.line : null,
            col: Number.isSafeInteger(b.col) ? b.col : null, stack: str(b.stack, 1200), page: str(b.page, 200).split('?')[0], browser: str(b.browser, 40) } }).catch(() => { /* a report never breaks anything */ });
      }
      return send(res, 204, '');
    }
    if (p.startsWith('/_shed/')) throw new HttpError(404, 'Not found.');
    if (req.method === 'GET' && (p === '/' || p.endsWith('.html') || !path.extname(p))) {
      // An admin viewing as the person isn't one of the app's visitors: log who looked, and don't count it.
      if (user?.readOnly) tel.track('view_as_open', { user, app, meta: { role } });
      else { tel.appOpen(user, app, role); recordVisit(req, app, user, role); }
    }
    // The owner's own llms.txt, for an app open to anyone with the link: it wins over a file in the app's folder.
    if (p === '/llms.txt' && (req.method === 'GET' || req.method === 'HEAD') && app.public_role !== 'none') {
      const text = appSettings(app).llms;
      if (text) return llmsFile(req, res, text);
    }
    return serveFile(req, res, app, p, customHost);
  }
  function llmsFile(req, res, text) {
    const body = Buffer.from(text), etag = `W/"${createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`;
    const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=60', ETag: etag, 'X-Content-Type-Options': 'nosniff' };
    if (String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim() === etag)) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, { ...headers, 'Content-Length': body.length });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }

  // A team's own address (<team>.<server>): its members see the team's apps in one place.
  // Signed in the same way as an app: a one-time code from the platform, then a session for this host only.
  function teamHost(req, res, url, team) {
    const slug = team.slug, p = url.pathname, c = readCookies(req);
    if (p === '/_shed/callback') {
      const row = store.consumeAppCode(url.searchParams.get('code'), slug);
      if (!row) return html(res, 400, pages.message('That sign-in link has expired. Try again.', '/', { home: platformUrl() }));
      res.setHeader('Set-Cookie', cookie('shed_app', store.createSession(row.user_id, 'app', slug, row.actor_id ? VIEW_TTL : undefined, row.actor_id || null), row.actor_id ? VIEW_TTL / 1000 : 30 * 86400));
      return redirect(res, '/');
    }
    if (p === '/_shed/login') return redirect(res, platformUrl(`/auth/app?app=${slug}&next=/`));
    if (p === '/_shed/logout') {
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Sign out from the page itself.');
      store.deleteSession(c.shed_app);
      res.setHeader('Set-Cookie', cookie('shed_app', '', 0));
      return redirect(res, platformUrl());
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
    if (p !== '/') return redirect(res, '/');
    const user = sessionUser(c.shed_app, 'app', slug);
    if (!user) return redirect(res, '/_shed/login');
    const role = store.teamRole(slug, user.email);
    if (!role) return html(res, 403, pages.message(`You're not on ${team.name}.`, platformUrl(), { home: platformUrl(), linkText: 'Go to your apps', detail: `You're signed in as ${user.email}. Ask one of the team's admins to add that address.` }));
    const apps = store.teamApps(slug).filter((a) => rank(store.roleFor(a, user, cfg.orgDomain)) >= rank('viewer')).map((a) => describe(a, user));
    return html(res, 200, pages.teamHome(team, user, role, apps, store.teamMembers(slug), platformUrl(), cfg));
  }

  // Connected apps: a page can use another app's data with ?app=<slug>. What it may do there is the
  // lesser of the person's role in this app and in that one, under that app's own collection rules.
  // The other app must be the same creator's, in the same team, or have named this app in its settings.
  function dataSource(url, app, user, role) {
    const other = url.searchParams.get('app');
    if (!other || other === app.slug) return { app, role };
    const src = /^[a-z0-9-]{1,63}$/.test(other) ? store.app(other) : null;
    const linked = src && (src.owner_id === app.owner_id || (src.team_slug && src.team_slug === app.team_slug) || appSettings(src).connect.includes(app.slug));
    if (!linked) throw new HttpError(404, `This app can't use "${other}"'s data. Its owner can allow it in that app's settings.`);
    const theirs = store.roleFor(src, user, cfg.orgDomain);
    const eff = rank(theirs) < rank(role) ? theirs : role;
    if (rank(eff) < rank('viewer')) throw new HttpError(user ? 403 : 401, user ? `You don't have access to "${other}".` : 'Sign in to use this app.');
    return { app: src, role: eff };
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
    if (user?.readOnly && m !== 'GET' && m !== 'HEAD') throw new HttpError(403, READ_ONLY_MSG(user));
    const by = user?.email || null;
    const rules = rulesOf(app), who = whoIs(user, role);
    const { rule, owner, needEdit } = recordRules(rules, who, collection);
    const text = (body) => send(res, 200, body, { 'Content-Type': 'application/json' });
    if (m === 'GET' && !id && (url.searchParams.has('q') || url.searchParams.has('agg'))) {
      // A query or a count: the server filters, sorts and pages, inside this collection's rules.
      const agg = url.searchParams.has('agg');
      let qy;
      try { qy = JSON.parse(url.searchParams.get(agg ? 'agg' : 'q') || '{}'); } catch { throw new HttpError(400, 'A query is JSON: { where, orderBy, limit, offset }.'); }
      if (!qy || typeof qy !== 'object' || Array.isArray(qy)) throw new HttpError(400, 'A query is JSON: { where, orderBy, limit, offset }.');
      // Someone not signed in sees no one's email, so they can't search or sort by one either.
      if (!user && [...fieldsOf(qy)].some((f) => PEOPLE_FIELDS.has(f))) throw new HttpError(403, 'Sign in to search by who added an entry.');
      if (rule === 'anonymous' && !owner) return json(res, 200, agg ? (qy.groupBy !== undefined ? { groups: [] } : { count: 0 }) : { records: [], next: null });
      if (rule === 'private' && !owner && !user) return json(res, 200, agg ? (qy.groupBy !== undefined ? { groups: [] } : { count: 0 }) : { records: [], next: null });
      const by = rule === 'private' && !owner ? user.email : undefined;
      if (agg) return json(res, 200, await onData(user, app, 'aggregate', { collection, qy, by }));
      return text(await onData(user, app, 'query', { collection, qy, by, redact: !user, json: true }));
    }
    if (m === 'GET' && !id) {
      const n = Math.trunc(Number(url.searchParams.get('limit')) || 1000);
      if (rule === 'anonymous' && !owner) return json(res, 200, { records: [] });
      if (rule === 'private' && !owner && !user) return json(res, 200, { records: [] });
      return text(await onData(user, app, 'list', { collection, by: rule === 'private' && !owner ? user.email : undefined, limit: Math.max(1, Math.min(n, 5000)), redact: !user, json: true }));
    }
    if (m === 'GET') {
      const r = await onData(user, app, 'get', { rules, who, collection, id, redact: !user });
      return r ? json(res, 200, r) : json(res, 404, { error: 'Not found.' });
    }
    needEdit();
    if (m === 'DELETE' && id) {
      const ok = (await onData(user, app, 'remove', { rules, who, collection, ids: [id] })).removed.length > 0;
      if (ok) broadcast(slug, { op: 'delete', collection, id, by, author: by }, rule);
      return json(res, ok ? 200 : 404, ok ? { deleted: id } : { error: 'Not found.' });
    }
    if (m === 'POST' && !id && url.searchParams.get('many') === '1') {
      // Many records at once (an import, a seeded list): all of them or none, checked against the limits first.
      const list = await readJson(req, ENTRIES_BODY_BYTES, { list: true });
      if (!Array.isArray(list) || !list.length || list.length > MAX_ENTRIES_PER_CALL) throw new HttpError(400, `Send a list of 1 to ${MAX_ENTRIES_PER_CALL} records.`);
      list.forEach((r, i) => {
        if (!r || typeof r !== 'object' || Array.isArray(r)) throw new HttpError(400, `Record ${i + 1} isn't a JSON object.`);
        if (JSON.stringify(r).length > cfg.maxRecordBytes) throw new HttpError(413, `Record ${i + 1} is over ${Math.round(cfg.maxRecordBytes / 1024)} KB.`);
      });
      freeDiskGuard(limitsForApp(app), user, slug);
      const done = await onData(user, app, 'writeMany', { rules, who, lim: dataLimits(app), collection, list });
      for (const w of done) wrote(app, user, role, collection, rule, w);
      return json(res, 201, { records: done.map((w) => (user ? w.record : redact.record(w.record))) });
    }
    const body = await readJson(req, cfg.maxRecordBytes);
    freeDiskGuard(limitsForApp(app), user, slug);
    const w = await onData(user, app, 'write', { rules, who, lim: dataLimits(app), collection, method: m, id, body });
    wrote(app, user, role, collection, rule, w);
    return json(res, m === 'POST' ? 201 : 200, user ? w.record : redact.record(w.record));
  }

  // After a write: tell open pages, and, for a new entry from the app's own page (by anyone, an owner too), the owners who asked for an email.
  function wrote(app, user, role, collection, rule, { record, created }, via = null) {
    const author = user?.email || null, by = rule === 'anonymous' ? null : author;
    broadcast(app.slug, { op: 'put', collection, id: record.id, record, by, author }, rule);
    if (created && !via) queueNotify(app, collection, record, rule, by);
  }

  // Each open stream holds a connection, so a visitor gets a few and the server a fixed number.
  function events(req, res, slug, viewer) {
    const ip = clientIp(req), open = (k) => streamsBy.get(k) || 0;
    // Visitors and signed-in people are counted apart, so neither uses up the other's share of an address.
    const limits = viewer.email ? [['u:' + viewer.email, cfg.maxStreamsPerUser], ['o:' + ip, cfg.maxStreamsPerOffice]] : [['ip:' + ip, cfg.maxStreamsPerIp]];
    if (streamCount >= cfg.maxStreams || limits.some(([k, max]) => open(k) >= max) || (subscribers.get(slug)?.size || 0) >= cfg.maxStreamsPerApp) throw new HttpError(429, 'Too many live connections. Close some tabs and reload.');
    streamCount++; for (const [k] of limits) streamsBy.set(k, open(k) + 1);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    if (!subscribers.has(slug)) subscribers.set(slug, new Map());
    const subs = subscribers.get(slug);
    subs.set(res, { ...viewer, slot: nextSlot = (nextSlot + 1) % 25 });
    req.on('close', () => {
      subs.delete(res);
      if (!subs.size && subscribers.get(slug) === subs) subscribers.delete(slug);
      streamCount--;
      for (const [k] of limits) { const n = open(k) - 1; if (n > 0) streamsBy.set(k, n); else streamsBy.delete(k); }
    });
  }

  // One clock keeps every stream open, a slice of them each second, so thousands of tabs don't mean thousands of timers
  // or one big burst of writes.
  let beat = 0, nextSlot = 0;
  const pings = setInterval(() => {
    beat = (beat + 1) % 25;
    for (const subs of subscribers.values()) for (const res of subs.keys()) if (subs.get(res).slot === beat) res.write(': ping\n\n');
  }, 1000);
  pings.unref();

  // rule: the collection's rule. Private and anonymous records only go to owners (and, if private, their author).
  function broadcast(slug, event, rule = null) {
    const subs = subscribers.get(slug);
    if (!subs?.size) return;
    // author decides who receives a private record; it is never sent, since it is an email even when by isn't.
    const { author: _author, ...out } = event;
    const full = `data: ${JSON.stringify(out)}\n\n`;
    let anon;
    for (const [res, v] of subs) {
      if (rule === 'anonymous' && !v.owner) continue;
      if (rule === 'private' && !v.owner && (!v.email || v.email !== event.author)) continue;
      // A viewer that isn't reading (a stalled tab, or someone doing it on purpose) would make the server
      // hold every update for it. Past 1 MB waiting, it's disconnected; its page reconnects and reloads.
      if (res.writableLength > STREAM_BACKLOG) { res.destroy(); subs.delete(res); continue; }
      res.write(v.anonymous ? (anon ??= `data: ${JSON.stringify(redact.event(out))}\n\n`) : full);
    }
  }

  async function serveFile(req, res, app, pathname, customHost = null) {
    if (!app.current_version) return html(res, 404, pages.message('This app has not been deployed yet.', null, { home: platformUrl() }));
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'Bad path.'); }
    used.set(app.slug, Date.now());
    const f = await sites.read(app, rel);
    if (!f) return html(res, 404, pages.message('Not found.', null, { home: platformUrl() }));
    // Google Tag Manager goes on the app's own HTML pages when its owner set an ID and the gtm flag is on for them (never on a
    // file fetched by a script). The page is re-made and kept; its ETag follows the new bytes, so it changes with the ID.
    // On a custom domain a page also says that this address is the real one (a canonical tag), unless the page already names one.
    let page = f;
    const dest = req.headers['sec-fetch-dest'], isPage = f.body && (f.ext === '.html' || f.ext === '.htm');
    const forPage = !dest || ['document', 'iframe', 'frame'].includes(dest);
    const ask = isPage ? gtmFor(app) : null;
    const gtm = ask && forPage ? ask : null;
    const canon = customHost && isPage && forPage ? `${cfg.proto}//${customHost}${pathname.replace(/index\.html?$/, '')}` : null;
    if (gtm || canon) page = await sites.derive(f, [gtm && 'gtm:' + gtm, canon && 'canon:' + canon].filter(Boolean).join('|'), (text) => withCanonical(gtm ? withGtm(text, gtm) : text, canon));
    const { body, encoding } = page.body ? sites.pick(page, req.headers['accept-encoding']) : { body: null, encoding: null };
    const headers = {
      // no-cache: the browser keeps a copy and asks each time whether it's still the one (ETag), so a new version shows at once.
      'Cache-Control': 'no-cache', ETag: page.etag, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
      ...(f.br || ask || canon ? { Vary: [f.br && 'Accept-Encoding', (ask || canon) && 'Sec-Fetch-Dest'].filter(Boolean).join(', ') } : {}),
      // Other sites can't frame an app to trick people into clicking its buttons, except the sites its owner named.
      'Content-Security-Policy': `frame-ancestors 'self'${appSettings(app).embed.map((h) => ` https://${h}`).join('')}`,
    };
    if (String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim() === page.etag)) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[f.ext] || 'application/octet-stream', 'Content-Length': body ? body.length : f.size, ...(encoding ? { 'Content-Encoding': encoding } : {}), ...headers });
    if (req.method === 'HEAD') return res.end();
    if (body) return res.end(body);
    fs.createReadStream(f.file).on('error', () => res.destroy()).pipe(res);
  }

  // ------------------------------------------------------------------- backups
  // How the backups are doing, across this thread and every cell.
  function backupStatus() {
    if (!cfg.backups) return { on: false };
    const parts = [replicator.status(), ...(cells.count ? cells.status().backups : [])];
    return { on: true, behind_ms: Math.max(...parts.map((b) => b.behind_ms)), failing: parts.reduce((n, b) => n + b.failing, 0),
      last_error: parts.find((b) => b.last_error)?.last_error || null, shipped_bytes: parts.reduce((n, b) => n + b.shipped_bytes, 0), checked: lastLook };
  }
  // Soon after starting, then every six hours: give a backup to anything without one, and remove what's past its days.
  let lastLook = null;
  async function look() {
    if (!cfg.backups) return;
    try {
      const missing = [];
      for (const a of store.db.prepare('SELECT slug FROM apps').all()) if (await needsLook(path.join(appDir(a.slug), 'data.db'))) missing.push(a.slug);
      await cells.back(missing);
      let held = 0; const leaving = new Set(); // deleted apps whose backups are still within their days
      const pruned = await prune(backupBlobs, { keepDays: cfg.backupDays, parts: ['shed/', ...LETTERS.map((l) => 'apps/' + l)], seen: (name, c) => { held++; if (c.deleted.length) leaving.add(name.slice(5)); } });
      const code = await sites.tidy({ kept: (slug) => leaving.has(slug) });
      lastLook = { at: new Date().toISOString(), databases: held, opened: missing.length, pruned, code_saved: code.saved, code_removed: code.removed };
      tel.log('info', 'backup_look', lastLook);
    } catch (e) { tel.log('error', 'backup_look', { error: e.message }); tel.alert('backup:look', 'Checking the backups failed', { error: e.message }).catch(() => {}); }
  }
  // Keeps the disk from filling up, however many apps there are. Past 70% of its bytes or its file slots, the apps
  // used least recently move off it until it's under 60%: first their old versions, then their pages and data.
  // Storage has all of it already, and each comes back when someone uses it (sites.js, cold.js).
  let making = null, moved = { apps: 0, versions: 0, bytes: 0, at: null };
  const makeRoom = (o) => (making ||= room(o).finally(() => { making = null; }));
  async function room({ high = cfg.diskHigh, low = cfg.diskLow, idleMs = cfg.coldAfterMs } = {}) {
    if (!backupBlobs || !cfg.offload) return moved;
    const level = () => { const d = tel.diskUsage(); return d ? Math.max(d.ratio, d.files || 0) : 0; };
    const full = level();
    if (full <= high) return moved;
    store.settle();
    const was = { ...moved }, seen = new Map(store.db.prepare('SELECT app_slug, MAX(last_at) AS at FROM visits GROUP BY app_slug').all().map((r) => [r.app_slug, r.at]));
    const list = store.db.prepare('SELECT slug, created_at, updated_at, current_version FROM apps').all()
      .map((a) => ({ ...a, at: Math.max(a.updated_at || a.created_at, seen.get(a.slug) || 0, used.get(a.slug) || 0) })).sort((a, b) => a.at - b.at);
    // A day unused is normal. When it's getting tight, a minute is enough, and then a second: the least recently used still go first.
    const idle = (a) => Date.now() - Math.max(a.at, used.get(a.slug) || 0) > Math.min(idleMs, full > 0.9 ? 1000 : full > 0.85 ? 60e3 : Infinity);
    const step = async (a, fn) => { try { await fn(); } catch (e) { tel.log('warn', 'make_room', { app: a.slug, error: e.message }); } };
    const code = (a, v) => step(a, async () => { const n = await sites.cool(a, v); if (n) { moved.versions++; moved.bytes += n; } });
    for (const a of list) {
      if (level() <= low) break;
      for (const { version } of store.versions(a.slug)) if (version !== a.current_version) await code(a, version);
    }
    for (const a of list) {
      if (level() <= low) break;
      if (!idle(a) || !store.app(a.slug)) continue;
      await code(a, a.current_version);
      if (fs.existsSync(path.join(appDir(a.slug), 'data.db'))) await step(a, async () => {
        const r = await cells.cool(a.slug);
        if (r.freed) { moved.apps++; moved.bytes += r.freed; } else if (r.wrong) tel.alert('backup:differs', `The backup of ${a.slug} isn't the same as its data`, { fix: 'Its data is safe on this disk and was left there. Look at its backup.' }).catch(() => {});
      });
    }
    moved.at = new Date().toISOString();
    tel.log('info', 'make_room', { apps: moved.apps - was.apps, versions: moved.versions - was.versions, bytes: moved.bytes - was.bytes, level: Math.round(level() * 100) / 100 });
    return moved;
  }
  // Files that mostly hold the room of deleted entries are written out again, smaller.
  async function compactAll() {
    for (const a of store.db.prepare('SELECT slug FROM apps').all()) {
      const st = await fsp.stat(path.join(appDir(a.slug), 'data.db')).catch(() => null);
      if (st?.size > 16 * 1048576) await cells.compact(a.slug).catch((e) => tel.log('warn', 'compact', { app: a.slug, error: e.message }));
    }
  }
  const timers = [setInterval(() => compactAll(), 24 * 3600e3), setInterval(() => makeRoom().catch((e) => tel.log('error', 'make_room', { error: e.message })), 60e3)];
  if (cfg.backups) {
    timers.push(setTimeout(look, 20e3), setInterval(look, 6 * 3600e3), setInterval(() => {
      const b = backupStatus();
      if (b.behind_ms > 10 * 60e3) tel.alert('backup:behind', `Backups are ${Math.round(b.behind_ms / 60e3)} minutes behind`, { error: b.last_error || 'slow', fix: 'Check object storage. People are still being served; this machine has the only copy of the newest changes.' }).catch(() => {});
    }, 60e3));
  }
  timers.push(setInterval(() => domains.tick().catch((e) => tel.log('warn', 'domains_tick', { error: e.message })), 60e3));
  for (const t of timers) t.unref();

  // The address an app's own domains agree on: the first one added that is live. The Shed address and the twin send people there.
  const mainDomain = (slug) => primaryDomain(store.customDomainsFor(slug));
  const sendMoved = (req, res, to) => send(res, req.method === 'GET' || req.method === 'HEAD' ? 301 : 308, '', { Location: to });
  // -------------------------------------------------------------------- server
  async function handle(req, res) {
    const t0 = process.hrtime.bigint();
    const host = String(req.headers.host || '').toLowerCase();
    let route = 'unknown';
    try { route = routeOf(host, cfg.baseHost, req.method, new URL(req.url, 'http://x').pathname, cfg.appsHost); } catch { /* bad URL: stays unknown */ }
    const custom = route === 'unknown_host' ? store.liveCustomDomain(host) : null;
    if (custom) { try { route = routeOf('x.' + cfg.appsHost, cfg.baseHost, req.method, new URL(req.url, 'http://x').pathname, cfg.appsHost); } catch { /* stays unknown */ } }
    res.on('close', () => {
      const s = Number(process.hrtime.bigint() - t0) / 1e9;
      tel.observe(route, res.statusCode, s);
      // Paths can hold tokens (/login/verify?token=...), so logs get the route name, never the URL.
      if (cfg.requestLog && route !== 'asset' && route !== 'health') tel.log('info', 'request', { method: req.method, route, status: res.statusCode, ms: Math.round(s * 1000) });
    });
    try {
      const url = new URL(req.url, `${cfg.proto}//${host || cfg.baseHost}`);
      // includeSubDomains only on Shed's own domains: on a customer's domain it would force HTTPS onto their other subdomains.
      const ours = [cfg.baseHost, cfg.appsHost, ...cfg.legacyHosts].some((h) => host === h || host.endsWith('.' + h));
      if (cfg.secure) res.setHeader('Strict-Transport-Security', ours ? 'max-age=31536000; includeSubDomains' : 'max-age=31536000');
      const legacy = cfg.legacyHosts.find((h) => host === h || host.endsWith('.' + h));
      if (legacy) {
        // Saved CLI sign-ins point at the old domain, and fetch drops Authorization on a cross-origin
        // redirect, so the API is served in place. Everything else moves for good.
        if (host === legacy && (url.pathname.startsWith('/api/') || url.pathname === '/healthz')) return await platform(req, res, url);
        const sub = host === legacy ? '' : host.slice(0, -legacy.length - 1);
        const to = !sub ? platformUrl() : store.team(sub) ? teamUrl(sub) : appUrl(sub);
        return send(res, 308, '', { Location: `${to.slice(0, -1)}${url.pathname}${url.search}` });
      }
      if (host === cfg.baseHost) return await platform(req, res, url);
      const split = cfg.appsHost !== cfg.baseHost;
      // With apps on their own domain, the bare apps domain is just a way into Shed.
      if (split && host === cfg.appsHost) return send(res, 308, '', { Location: platformUrl() });
      const under = (h) => host.endsWith('.' + h) && SLUG_RE.test(host.slice(0, -h.length - 1)) ? host.slice(0, -h.length - 1) : null;
      const onApps = under(cfg.appsHost), onBase = under(cfg.baseHost);
      if (!split && onBase) return await appHost(req, res, url, onBase);
      if (split && onApps) {
        // A team's address is on the platform's domain: send it there.
        if (!store.app(onApps) && store.team(onApps)) return send(res, 308, '', { Location: `${teamUrl(onApps).slice(0, -1)}${url.pathname}${url.search}` });
        return await appHost(req, res, url, onApps);
      }
      if (split && onBase) {
        if (store.team(onBase) && !store.app(onBase)) return await appHost(req, res, url, onBase);
        // An app's old address, from before apps moved to their own domain: the same page there, for good.
        return send(res, 308, '', { Location: `${appUrl(onBase).slice(0, -1)}${url.pathname}${url.search}` });
      }
      if (custom) {
        // An app's www and bare names: the one added second sends people to the first (the main address).
        const main = mainDomain(custom.app_slug);
        if (main && main.host !== host) return sendMoved(req, res, `${cfg.proto}//${main.host}${url.pathname}${url.search}`);
        return await appHost(req, res, url, custom.app_slug, host);
      }
      return html(res, 404, pages.message(`Unknown host. Expected ${cfg.baseHost} or <app>.${cfg.appsHost}.`));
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

  const gauges = () => {
    const b = backupStatus(), c = cells.status().cells;
    return { cells_busy_max: Math.max(0, ...c.map((x) => x.busy)), cells_waiting: c.reduce((n, x) => n + x.waiting, 0), cells_restarts: c.reduce((n, x) => n + x.restarts, 0),
      ...(b.on ? { backup_behind_seconds: Math.round(b.behind_ms / 1000), backup_failing: b.failing } : {}) };
  };
  const server = http.createServer(handle);
  let metricsServer = null;
  return {
    server, store, flags, blobs, cells, cfg, platformUrl, appUrl, telemetry: tel,
    rateLimitKeys: () => hits.size,
    // Prometheus metrics on their own port, so they're never public (Fly scrapes it privately).
    listenMetrics: (port, host) => new Promise((r) => {
      metricsServer = http.createServer((req, res) => {
        if (req.url !== '/metrics') return send(res, 404, 'Not found.');
        store.settle();
        send(res, 200, tel.prometheus({ live_streams: streamCount, ...gauges() }), { 'Content-Type': 'text/plain; version=0.0.4' });
      });
      metricsServer.listen(port, host, () => r(metricsServer.address().port));
    }),
    listen: (port = opts.port || 8080, host) => new Promise((r, fail) => {
      // Can't listen (the port is taken): the cells stop too, or the process would stay up, serving nobody.
      const no = (e) => cells.close().catch(() => {}).then(() => fail(e));
      server.once('error', no);
      server.listen(port, host, () => { server.off('error', no); r(server.address().port); });
    }),
    close: () => new Promise((r) => { clearInterval(sweep); clearInterval(pings); timers.forEach(clearTimeout); tel.stop(); googleSignIn?.then((g) => g.close(), () => {}); for (const s of subscribers.values()) for (const res of s.keys()) res.end(); metricsServer?.close(); server.closeAllConnections?.(); server.close(async () => { await cells.close(); store.data.closeAll(); store.settle(); replicator?.detach('shed'); await replicator?.close(); store.db.close(); r(); }); }),
    look, makeRoom, compactAll, backupStatus, sites, domains,
  };
}

// ------------------------------------------------------------------- helpers
// The first four groups of an IPv6 address (its /64), expanding "::".
export function ipv6Prefix(ip) {
  const [head, tail = ''] = ip.toLowerCase().split('%')[0].split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
// The cookie a logical name is sent as: __Host-<name> over HTTPS, the bare name over plain http.
export function cookieNameFor(name, secure) {
  return secure ? `__Host-${name}` : name;
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

const passkeyName = (n) => String(n ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 60);
const passkeyOut = (k) => ({ id: k.id, name: k.name, created_at: k.created_at, last_used_at: k.last_used_at });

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
  return s.startsWith('/') && !/[\x00-\x1f\x7f\\]/.test(s) && !s.startsWith('//') ? s : '/';
}

// shed.json "rules": { "<collection>": "author" }. The only rule so far: editors add, authors change their own.
// Who may see and change a collection's records, beyond viewer/editor:
//   author     everyone reads; editors add; only a record's author (or an owner) changes it
//   private    each person reads and changes only what they added; owners read all (forms, sign-ups)
//   anonymous  people add; only owners read; no email is stored with the record (surveys)
export const RULES = ['author', 'private', 'anonymous'];
export function parseRules(r) {
  if (r === null) return null;
  if (typeof r !== 'object' || Array.isArray(r)) throw new HttpError(400, 'rules in shed.json is an object: { "collection": "author" }.');
  const out = {};
  for (const [k, v] of Object.entries(r)) {
    if (!NAME_RE.test(k)) throw new HttpError(400, `rules: "${k}" isn't a collection name.`);
    if (!RULES.includes(v)) throw new HttpError(400, `rules: "${k}" is "${v}". Rules are "author" (editors add records; only their author or an owner changes them), "private" (people see only the records they added; owners see all) or "anonymous" (people add records; only owners see them, and no one's email is kept).`);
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

// Large bodies (deploys) are parsed in memory, which takes several times their size: on a small machine,
// a few at once would run it out of memory. Only one large body is read at a time; others wait their turn.
const BIG_BODY = 2 * 1048576;
let bigQueue = Promise.resolve();
async function readBody(req, limit) {
  const declared = Number(req.headers['content-length']);
  if (declared > limit) {
    // Answer, then hang up: reading (even to throw away) megabytes nobody will use costs memory and bandwidth.
    const sock = req.socket;
    req.resume();
    setImmediate(() => sock.destroySoon());
    throw new HttpError(413, 'Request is too large.');
  }
  if (limit <= BIG_BODY || (declared && declared <= BIG_BODY)) return readBodyNow(req, limit);
  // A slow sender can't hold the line: each large body has two minutes to arrive.
  const turn = bigQueue.then(() => readBodyNow(req, limit, 120e3));
  // The next large body waits until this one is read and its caller has parsed it (synchronously, right after).
  bigQueue = turn.then(() => new Promise((r) => setImmediate(r)), () => {});
  return turn;
}
function readBodyNow(req, limit, timeoutMs = 0) {
  return new Promise((resolve, reject) => {
    // Someone who gave up while waiting their turn: nothing left to read.
    if (req.destroyed) return reject(new HttpError(400, 'The request was closed.'));
    const chunks = [];
    let n = 0;
    const timer = timeoutMs ? setTimeout(() => { reject(new HttpError(408, 'The upload took too long. Try again.')); req.destroy(); }, timeoutMs) : null;
    req.on('close', () => clearTimeout(timer));
    req.on('data', (c) => {
      n += c.length;
      if (n > limit) { reject(new HttpError(413, 'Request is too large.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, limit = 64 * 1024, { list = false } = {}) {
  const buf = await readBody(req, limit);
  if (!buf.length) return {};
  let v;
  try { v = JSON.parse(buf.toString()); } catch { throw new HttpError(400, 'Body is not valid JSON.'); }
  if (list && Array.isArray(v)) return v;
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'Body must be a JSON object.');
  return v;
}
// Finishing a sign-in only from Shed's own pages: another site can't sign a visitor in as someone else (login CSRF).
function sameSiteOnly(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Finish signing in on Shed itself.');
}
// A path segment from the URL; a malformed escape is the caller's mistake (400), not a server error.
function decodeSeg(x) {
  try { return decodeURIComponent(x); } catch { throw new HttpError(400, 'Bad path.'); }
}

// <link rel="canonical"> in the head, unless the page already has one (the owner's own wins). href is already a full address.
export function withCanonical(text, href) {
  if (!href || /<link\b[^>]*\brel\s*=\s*["']?canonical/i.test(text)) return text;
  const tag = `<link rel="canonical" href="${href.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c])}">`;
  const m = text.match(/<\/head\s*>/i) || text.match(/<head(\s[^>]*)?>/i);
  if (!m) return text; // a fragment with no head: nothing to put it in
  const at = /^<\//.test(m[0]) ? m.index : m.index + m[0].length;
  return text.slice(0, at) + tag + text.slice(at);
}
// Google's standard container snippet, in the head, and its noscript iframe, first thing in the body. id is already checked (GTM-XXXX).
export function withGtm(text, id) {
  const head = `<!-- Google Tag Manager --><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');</script><!-- End Google Tag Manager -->`;
  const body = `<!-- Google Tag Manager (noscript) --><noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${id}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript><!-- End Google Tag Manager (noscript) -->`;
  // Right after <head>, else <html>, else the doctype, else the very start (never before a doctype: that puts the page in quirks mode).
  const m = text.match(/<head(\s[^>]*)?>/i) || text.match(/<html(\s[^>]*)?>/i) || text.match(/^\s*<!doctype[^>]*>/i);
  const at = m ? m.index + m[0].length : 0;
  let out = text.slice(0, at) + head + text.slice(at);
  const b = out.match(/<body(\s[^>]*)?>/i);
  if (b) out = out.slice(0, b.index + b[0].length) + body + out.slice(b.index + b[0].length);
  return out;
}
function send(res, status, body, headers = {}) { res.writeHead(status, headers); res.end(body); }
function json(res, status, obj) { send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json' }); }
const html = (res, status, body) => sendHtml(res, status, body.replace('<!--sh-legal-->', ''));

// SHED_LEGAL_DIR's privacy.md and terms.md, read once at start. Missing files are simply not served.
const LEGAL = { privacy: 'Privacy', terms: 'Terms' };
const LEGAL_CSS = `<style>.legal { max-width: 68ch } .legal h2 { margin-top: 2em } .legal .anchor { display: none } .legal table { border-collapse: collapse; width: 100%; margin: 1em 0 } .legal th, .legal td { text-align: left; vertical-align: top; padding: 8px 10px 8px 0; border-bottom: 1px solid var(--hair) } .legal li + li { margin-top: .3em }</style>`;
function loadLegal(dir) {
  const out = {};
  if (!dir) return out;
  for (const [slug, label] of Object.entries(LEGAL)) {
    let md;
    try { md = fs.readFileSync(path.join(dir, slug + '.md'), 'utf8'); } catch { continue; }
    const d = renderMarkdown(md.replace(/<!--[\s\S]*?-->/g, '').trim() + '\n');
    out[slug] = { label, title: d.title || label, html: d.html };
  }
  return out;
}
function sendHtml(res, status, body) {
  const ga = res.ga;
  send(res, status, body, {
    'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': ga ? `default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' ${GA_CSP.script}; connect-src 'self' ${GA_CSP.connect}; img-src 'self' ${GA_CSP.img}; frame-ancestors 'none'` : "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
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
  if (kind === 'plan') { cfg.log(`plan email for ${to}: ${subject}`); return false; }
  cfg.log(`${kind === 'invite' ? 'invite' : 'sign-in'} link for ${to}: ${link}${cfg.dev ? '' : '  (set RESEND_API_KEY to email it)'}`);
  return false;
}

export { token };

// SHED_CLAUDE_PLUGIN_URL, kept only if it's an https link on claude.ai, without tracking parameters.
function claudePlugin(raw) { return listingUrl(raw, 'claude.ai'); }

// A directory listing's link, kept only if it's https on the given host, without tracking parameters.
function listingUrl(raw, host) {
  if (!raw) return null;
  try {
    const u = new URL(String(raw).trim());
    if (u.protocol !== 'https:' || u.hostname !== host) return null;
    u.search = ''; u.hash = '';
    return u.href;
  } catch { return null; }
}
