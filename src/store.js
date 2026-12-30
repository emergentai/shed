// The control database: accounts, sessions, sharing, teams and versions, in one SQLite file. What people put in
// their apps isn't here: each app has a file of its own (appdata.js).
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { createAppData } from './appdata.js';

export const ROLES = ['none', 'viewer', 'editor', 'owner'];
export const rank = (role) => Math.max(0, ROLES.indexOf(role));
export const hash = (s) => createHash('sha256').update(s).digest('hex');
export const token = (bytes = 24) => randomBytes(bytes).toString('base64url');

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, app_slug TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, device_code TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS devices (
  code_hash TEXT PRIMARY KEY, email TEXT NOT NULL, cli_token TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS app_codes (
  code_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, app_slug TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS apps (
  slug TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id),
  org_role TEXT NOT NULL DEFAULT 'none', public_role TEXT NOT NULL DEFAULT 'none',
  current_version INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS versions (
  app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, version INTEGER NOT NULL,
  created_by TEXT NOT NULL, created_at INTEGER NOT NULL, files INTEGER NOT NULL, bytes INTEGER NOT NULL,
  PRIMARY KEY (app_slug, version));
CREATE TABLE IF NOT EXISTS members (
  app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, email TEXT NOT NULL, role TEXT NOT NULL,
  PRIMARY KEY (app_slug, email));
CREATE TABLE IF NOT EXISTS records (
  app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL,
  data TEXT NOT NULL, created_by TEXT, updated_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (app_slug, collection, id));
CREATE TABLE IF NOT EXISTS oauth_clients (
  client_id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, scope TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS teams (
  slug TEXT PRIMARY KEY, name TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS team_members (
  team_slug TEXT NOT NULL REFERENCES teams(slug) ON DELETE CASCADE, email TEXT NOT NULL, role TEXT NOT NULL, added_at INTEGER NOT NULL,
  PRIMARY KEY (team_slug, email));
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, message TEXT NOT NULL, email TEXT, page TEXT, via TEXT NOT NULL,
  created_at INTEGER NOT NULL, done_at INTEGER);
-- A team's paid plan, as Stripe last told us: who pays (customer), which subscription, and its state.
CREATE TABLE IF NOT EXISTS billing (
  team_slug TEXT PRIMARY KEY, customer TEXT, subscription TEXT, status TEXT NOT NULL, email TEXT, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS billing_subscription ON billing(subscription);
-- When a paid plan next renews, and when it ends if it's been cancelled. Its own table, so the version before this one still runs on the same database.
CREATE TABLE IF NOT EXISTS billing_periods (team_slug TEXT PRIMARY KEY, renews_at INTEGER, cancel_at INTEGER);
CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, public_key TEXT NOT NULL, alg INTEGER NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0, transports TEXT, name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER);
CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);
CREATE TABLE IF NOT EXISTS files (
  app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
  size INTEGER NOT NULL, created_by TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (app_slug, id));
CREATE TABLE IF NOT EXISTS visits (
  app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, day INTEGER NOT NULL, visitor TEXT NOT NULL, email TEXT,
  views INTEGER NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY (app_slug, day, visitor));
-- Anonymous visitor-days per app and day: how many different pseudonyms, kept after the visits table is purged. Counts only; no pseudonym is kept.
CREATE TABLE IF NOT EXISTS reach_days (
  app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, day INTEGER NOT NULL, visitors INTEGER NOT NULL, PRIMARY KEY (app_slug, day));
-- What each app's own database holds, per author ('' for no one), kept here so admin pages can add up across apps
-- without opening every app's file. Recounted from the app's file whenever the server first opens it.
CREATE TABLE IF NOT EXISTS record_stats (
  app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, created_by TEXT NOT NULL, n INTEGER NOT NULL, bytes INTEGER NOT NULL,
  PRIMARY KEY (app_slug, created_by));
-- Feature flags (flags.js): who each is on for, as JSON, and a log of every change.
CREATE TABLE IF NOT EXISTS flags (name TEXT PRIMARY KEY, audience TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS flag_log (id INTEGER PRIMARY KEY AUTOINCREMENT, flag TEXT NOT NULL, at INTEGER NOT NULL, by TEXT NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS passkey_challenges (
  challenge_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT, expires_at INTEGER NOT NULL);
-- Custom domains (beta): an app served from its owner's own domain. See domains.js.
CREATE TABLE IF NOT EXISTS custom_domains (
  host TEXT PRIMARY KEY, app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, owner_id TEXT NOT NULL,
  token TEXT NOT NULL, status TEXT NOT NULL, reason TEXT, created_at INTEGER NOT NULL, verified_at INTEGER,
  last_check_at INTEGER, lapsed_at INTEGER);
CREATE INDEX IF NOT EXISTS custom_domains_app ON custom_domains(app_slug);
CREATE INDEX IF NOT EXISTS custom_domains_owner ON custom_domains(owner_id);
`;

export const TEAM_ROLES = ['member', 'admin'];

// appsDir: where each app's folder is; its data is in <appsDir>/<slug>/data.db (see appdb.js).
export function openStore(file, { appsDir = path.join(path.dirname(file), 'apps'), dataOpts = {} } = {}) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  // Added in 0.3: a user's plan. NULL means "whatever the server's default is".
  const hasCol = (t, c) => !!db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = ?`).get(c);
  if (!hasCol('users', 'plan')) db.exec('ALTER TABLE users ADD COLUMN plan TEXT');
  // Added in 0.3: access for anyone signed in who has the link, and per-collection write rules.
  if (!hasCol('apps', 'signin_role')) db.exec("ALTER TABLE apps ADD COLUMN signin_role TEXT NOT NULL DEFAULT 'none'");
  if (!hasCol('apps', 'rules')) db.exec('ALTER TABLE apps ADD COLUMN rules TEXT');
  // Added in 0.4: limit signed-in link access to one email domain ("anyone at startup.com").
  // Added in 0.7: a six-digit code in the sign-in email, for when the link opens in another browser.
  if (!hasCol('login_tokens', 'code_hash')) db.exec('ALTER TABLE login_tokens ADD COLUMN code_hash TEXT');
  if (!hasCol('apps', 'signin_domain')) db.exec('ALTER TABLE apps ADD COLUMN signin_domain TEXT');
  // Added in 0.6: Cloud Team. An app may belong to a team, whose members get team_role on it.
  if (!hasCol('apps', 'team_slug')) db.exec('ALTER TABLE apps ADD COLUMN team_slug TEXT REFERENCES teams(slug)');
  if (!hasCol('apps', 'team_role')) db.exec("ALTER TABLE apps ADD COLUMN team_role TEXT NOT NULL DEFAULT 'editor'");
  // Where the last write to a record came from, when it wasn't the app's own page: 'ai' (the connector), 'agent' (local MCP) or 'cli'.
  if (!hasCol('records', 'updated_via')) db.exec('ALTER TABLE records ADD COLUMN updated_via TEXT');
  // Added in 0.10: an admin viewing Shed as someone else, read only. actor_id is the admin; the session is the person's.
  if (!hasCol('sessions', 'actor_id')) db.exec('ALTER TABLE sessions ADD COLUMN actor_id TEXT');
  if (!hasCol('app_codes', 'actor_id')) db.exec('ALTER TABLE app_codes ADD COLUMN actor_id TEXT');
  // Added in 0.11: an app's own settings, set by its owners: { notify, embed }. See server.js appSettings.
  if (!hasCol('apps', 'settings')) db.exec('ALTER TABLE apps ADD COLUMN settings TEXT');
  // Added in 0.12: "Email me new entries" is each owner's own: a row per (app, owner). The old app-wide switch (settings.notify) belonged to the creator, so it moves to their row.
  db.exec(`CREATE TABLE IF NOT EXISTS app_notify (
    app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, user_id TEXT NOT NULL, email_new_entries INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (app_slug, user_id))`);
  for (const a of db.prepare('SELECT slug, owner_id, settings FROM apps WHERE settings IS NOT NULL').all()) {
    let s; try { s = JSON.parse(a.settings); } catch { continue; }
    if (!s || typeof s !== 'object' || !('notify' in s)) continue;
    if (s.notify) db.prepare('INSERT OR IGNORE INTO app_notify (app_slug, user_id, email_new_entries) VALUES (?, ?, 1)').run(a.slug, a.owner_id);
    delete s.notify;
    db.prepare('UPDATE apps SET settings = ? WHERE slug = ?').run(Object.keys(s).length ? JSON.stringify(s) : null, a.slug);
  }
  // So a page, a sign-in or the ten-minute sweep costs the same with a hundred thousand people as with thirty.
  db.exec(`CREATE INDEX IF NOT EXISTS apps_owner ON apps(owner_id);
    CREATE INDEX IF NOT EXISTS apps_team ON apps(team_slug) WHERE team_slug IS NOT NULL;
    CREATE INDEX IF NOT EXISTS members_email ON members(email);
    CREATE INDEX IF NOT EXISTS team_members_email ON team_members(email);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id, kind);
    CREATE INDEX IF NOT EXISTS sessions_app ON sessions(app_slug, kind) WHERE app_slug IS NOT NULL;
    CREATE INDEX IF NOT EXISTS sessions_actor ON sessions(actor_id) WHERE actor_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS login_tokens_expires ON login_tokens(expires_at);
    CREATE INDEX IF NOT EXISTS login_tokens_email ON login_tokens(email);
    CREATE INDEX IF NOT EXISTS visits_day ON visits(day);
    CREATE INDEX IF NOT EXISTS visits_email ON visits(email) WHERE email IS NOT NULL;`);
  // Before 0.6 the no-limits plan was stored as 'team'; that name now means Cloud Team, which comes from membership.
  db.exec("UPDATE users SET plan = 'unlimited' WHERE plan = 'team'");
  // Statements are prepared once and kept: a page view runs half a dozen of them.
  const kept = new Map();
  const q = (sql) => { let st = kept.get(sql); if (!st) { st = db.prepare(sql); if (kept.size < 500) kept.set(sql, st); } return st; };
  const wrongCodes = new Map(); // email -> wrong sign-in codes since the last good one or the last reset
  const now = () => Date.now();
  const like = (s) => String(s).replace(/[\\%_]/g, (c) => '\\' + c); // for LIKE ... ESCAPE '\'

  // ---- each app's own data (appdata.js), and the counts kept here
  // Two things change with nearly every request: how much data each app holds, and who opened it. They're added up in
  // memory and written together about once a second, so a busy page costs the accounts database one write, not thousands,
  // and nobody's page waits for a disk. Whatever reads them calls settle() first. If the server dies, at most a second
  // of visits goes uncounted; the data counts are taken again when the app's data is next opened.
  let inTx = false, timer = null;
  const counts = new Map(); // app -> { full: replaces what's stored, by: Map(person -> { n, bytes }) }
  const visits = new Map(); // "app day visitor" -> [app, day, visitor, email, views, last_at]
  const later = () => {
    if (timer) return;
    // A full disk, say: what's counted is kept, and tried again.
    timer = setTimeout(() => { timer = null; try { store.settle(); } catch { later(); } }, 1000);
    timer.unref();
  };
  function applyStats(slug, c) {
    let p = counts.get(slug);
    if (c.full || !p) counts.set(slug, (p = { full: !!c.full, by: new Map() }));
    for (const r of c.full || [c]) { const t = p.by.get(r.by); if (t) { t.n += r.n; t.bytes += r.bytes; } else p.by.set(r.by, { n: r.n, bytes: r.bytes }); }
    later();
  }
  function settle() {
    clearTimeout(timer); timer = null;
    if (!counts.size && !visits.size) return;
    const write = () => {
      for (const [slug, p] of counts) {
        if (p.full) q('DELETE FROM record_stats WHERE app_slug = ?').run(slug);
        for (const [by, r] of p.by) q(`INSERT INTO record_stats SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM apps WHERE slug = ?)
          ON CONFLICT DO UPDATE SET n = n + excluded.n, bytes = bytes + excluded.bytes`).run(slug, by, r.n, r.bytes, slug);
      }
      for (const v of visits.values()) q(`INSERT INTO visits SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM apps WHERE slug = ?)
        ON CONFLICT DO UPDATE SET views = views + excluded.views, last_at = excluded.last_at`).run(...v, v[0]);
    };
    if (inTx) write(); else store.tx(write);
    counts.clear(); visits.clear();
  }
  const data = createAppData({ appsDir, onStats: applyStats, ...dataOpts });

  const store = {
    db,
    tx(fn) {
      db.exec('BEGIN'); inTx = true;
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch { /* SQLite already did, as it does on a full disk */ } throw e; } finally { inTx = false; }
    },

    // ---- users & sessions
    userByEmail(email) { return q('SELECT * FROM users WHERE email = ?').get(email); },
    userById(id) { return q('SELECT * FROM users WHERE id = ?').get(id); },
    ensureUser(email) {
      const u = store.userByEmail(email);
      if (u) return u;
      const user = { id: randomUUID(), email, created_at: now() };
      q('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)').run(user.id, email, user.created_at);
      return user;
    },
    createSession(userId, kind, appSlug = null, ttlMs = 30 * 864e5, actorId = null) {
      const t = token();
      q('INSERT INTO sessions (token_hash, user_id, kind, app_slug, expires_at, actor_id) VALUES (?, ?, ?, ?, ?, ?)').run(hash(t), userId, kind, appSlug, now() + ttlMs, actorId);
      return t;
    },
    sessionUser(t, kind, appSlug = null) {
      if (!t) return null;
      const s = q('SELECT * FROM sessions WHERE token_hash = ? AND kind = ?').get(hash(t), kind);
      if (!s || s.expires_at < now() || (appSlug !== null && s.app_slug !== appSlug)) return null;
      const u = store.userById(s.user_id);
      // A session an admin opened to view as this person carries the admin; the server decides what it may do.
      return u ? (s.actor_id ? { ...u, actor_id: s.actor_id } : u) : null;
    },
    deleteSessionsByActor(actorId) { q('DELETE FROM sessions WHERE actor_id = ?').run(actorId); },
    deleteSession(t) { if (t) q('DELETE FROM sessions WHERE token_hash = ?').run(hash(t)); },
    purgeExpired() {
      const t = now();
      for (const table of ['sessions', 'login_tokens', 'devices', 'app_codes', 'oauth_codes', 'passkey_challenges']) q(`DELETE FROM ${table} WHERE expires_at < ?`).run(t);
    },
    setPlan(userId, plan) { q('UPDATE users SET plan = ? WHERE id = ?').run(plan, userId); },
    hasSession(userId, kind) { return !!q('SELECT 1 FROM sessions WHERE user_id = ? AND kind = ? LIMIT 1').get(userId, kind); },
    deleteSessionsFor(userId, kind) { q('DELETE FROM sessions WHERE user_id = ? AND kind = ?').run(userId, kind); },

    // ---- magic links, CLI device codes, app handoff codes (all single-use)
    createLoginToken(email, deviceCode = null, ttlMs = 15 * 60e3) {
      const t = token();
      q('INSERT INTO login_tokens (token_hash, email, device_code, expires_at) VALUES (?, ?, ?, ?)').run(hash(t), email, deviceCode, now() + ttlMs);
      return t;
    },
    // A code typed in instead of clicking the link: same sign-in, used once. Six digits, so callers rate-limit tries.
    addLoginCode(t, email) {
      const code = String(randomBytes(4).readUInt32BE() % 1e6).padStart(6, '0');
      q('UPDATE login_tokens SET code_hash = ? WHERE token_hash = ?').run(hash(email + ':' + code), hash(t));
      return code;
    },
    // Five wrong codes for an address and every code sent to it stops working (its links still do).
    consumeLoginCode(email, code) {
      const row = q('SELECT * FROM login_tokens WHERE email = ? AND code_hash = ? AND device_code IS NULL').get(email, hash(email + ':' + String(code).replace(/\D/g, '')));
      if (!row) {
        const n = (wrongCodes.get(email) || 0) + 1;
        if (n >= 5) { q('UPDATE login_tokens SET code_hash = NULL WHERE email = ?').run(email); wrongCodes.delete(email); }
        else wrongCodes.set(email, n);
        return null;
      }
      wrongCodes.delete(email);
      q('DELETE FROM login_tokens WHERE token_hash = ?').run(row.token_hash);
      return row.expires_at < now() ? null : row;
    },
    peekLoginToken(t) {
      const row = q('SELECT email, device_code, expires_at FROM login_tokens WHERE token_hash = ?').get(hash(t || ''));
      return row && row.expires_at >= now() ? row : null;
    },
    consumeLoginToken(t) {
      const row = q('SELECT * FROM login_tokens WHERE token_hash = ?').get(hash(t || ''));
      if (!row) return null;
      q('DELETE FROM login_tokens WHERE token_hash = ?').run(row.token_hash);
      return row.expires_at < now() ? null : row;
    },
    createDevice(email) {
      const code = token();
      q('INSERT INTO devices VALUES (?, ?, NULL, ?)').run(hash(code), email, now() + 15 * 60e3);
      return code;
    },
    approveDevice(code, email, cliToken) {
      const r = q('UPDATE devices SET cli_token = ? WHERE code_hash = ? AND email = ? AND expires_at > ?')
        .run(cliToken, hash(code), email, now());
      return r.changes === 1;
    },
    pollDevice(code) {
      const row = q('SELECT * FROM devices WHERE code_hash = ?').get(hash(code || ''));
      if (!row || row.expires_at < now()) return { status: 'expired' };
      if (!row.cli_token) return { status: 'pending' };
      q('DELETE FROM devices WHERE code_hash = ?').run(row.code_hash);
      return { status: 'approved', token: row.cli_token, email: row.email };
    },
    createAppCode(userId, slug, actorId = null) {
      const c = token();
      q('INSERT INTO app_codes (code_hash, user_id, app_slug, expires_at, actor_id) VALUES (?, ?, ?, ?, ?)').run(hash(c), userId, slug, now() + 60e3, actorId);
      return c;
    },
    consumeAppCode(c, slug) {
      const row = q('SELECT * FROM app_codes WHERE code_hash = ?').get(hash(c || ''));
      if (!row) return null;
      q('DELETE FROM app_codes WHERE code_hash = ?').run(row.code_hash);
      return row.expires_at < now() || row.app_slug !== slug ? null : row;
    },

    // ---- passkeys (see passkeys.js). A challenge is single-use and lasts five minutes; 'register' ones belong to a user.
    createPasskeyChallenge(kind, userId = null) {
      const c = token(32);
      q('INSERT INTO passkey_challenges VALUES (?, ?, ?, ?)').run(hash(c), kind, userId, now() + 5 * 60e3);
      return c;
    },
    consumePasskeyChallenge(c, kind, userId = null) {
      const row = q('SELECT * FROM passkey_challenges WHERE challenge_hash = ?').get(hash(String(c || '')));
      if (!row) return false;
      q('DELETE FROM passkey_challenges WHERE challenge_hash = ?').run(row.challenge_hash);
      return row.kind === kind && row.user_id === userId && row.expires_at >= now();
    },
    passkey(id) { return q('SELECT * FROM passkeys WHERE id = ?').get(String(id || '')); },
    passkeysFor(userId) { return q('SELECT id, name, transports, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at').all(userId); },
    addPasskey(userId, { id, publicKey, alg, signCount, transports }, name) {
      q('INSERT INTO passkeys (id, user_id, public_key, alg, sign_count, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, userId, publicKey, alg, signCount, JSON.stringify(transports || []), name, now());
    },
    usePasskey(id, signCount) { q('UPDATE passkeys SET sign_count = ?, last_used_at = ? WHERE id = ?').run(signCount, now(), id); },
    renamePasskey(userId, id, name) { return q('UPDATE passkeys SET name = ? WHERE id = ? AND user_id = ?').run(name, id, userId).changes === 1; },
    deletePasskey(userId, id) { return q('DELETE FROM passkeys WHERE id = ? AND user_id = ?').run(id, userId).changes === 1; },

    // ---- apps, versions, sharing
    // ---- OAuth for Claude, ChatGPT and other AI apps (see oauth.js). Access and refresh tokens are
    // sessions of kind 'mcp' and 'mcp_refresh', with the client id kept in app_slug.
    oauthClient(id) {
      const c = q('SELECT * FROM oauth_clients WHERE client_id = ?').get(id || '');
      return c ? { ...c, redirect_uris: JSON.parse(c.redirect_uris) } : null;
    },
    saveOAuthClient(id, name, redirectUris) {
      q('INSERT INTO oauth_clients VALUES (?, ?, ?, ?) ON CONFLICT(client_id) DO UPDATE SET name = excluded.name, redirect_uris = excluded.redirect_uris')
        .run(id, name, JSON.stringify(redirectUris), now());
    },
    createOAuthCode(clientId, userId, redirectUri, challenge, scope) {
      const c = token();
      q('INSERT INTO oauth_codes VALUES (?, ?, ?, ?, ?, ?, ?)').run(hash(c), clientId, userId, redirectUri, challenge, scope, now() + 5 * 60e3);
      return c;
    },
    consumeOAuthCode(c) {
      const row = q('SELECT * FROM oauth_codes WHERE code_hash = ?').get(hash(c || ''));
      if (!row) return null;
      q('DELETE FROM oauth_codes WHERE code_hash = ?').run(row.code_hash);
      return row.expires_at < now() ? null : row;
    },
    // Refresh tokens rotate: using one deletes it. Returns { user, client_id } or null.
    consumeRefreshToken(t) {
      const s = q("SELECT * FROM sessions WHERE token_hash = ? AND kind = 'mcp_refresh'").get(hash(t || ''));
      if (!s) return null;
      q('DELETE FROM sessions WHERE token_hash = ?').run(s.token_hash);
      const user = s.expires_at < now() ? null : store.userById(s.user_id);
      return user ? { user, client_id: s.app_slug } : null;
    },
    mcpClientOf(t) { return t ? q("SELECT app_slug FROM sessions WHERE token_hash = ? AND kind = 'mcp'").get(hash(t))?.app_slug || null : null; },
    // The AI apps this person has connected: one row per client, newest first.
    connections(userId) {
      return q(`SELECT s.app_slug AS client_id, COALESCE(c.name, s.app_slug) AS name, c.redirect_uris, MAX(s.expires_at) AS expires_at
        FROM sessions s LEFT JOIN oauth_clients c ON c.client_id = s.app_slug
        WHERE s.user_id = ? AND s.kind = 'mcp_refresh' AND s.expires_at > ? GROUP BY s.app_slug ORDER BY MAX(s.expires_at) DESC`).all(userId, now());
    },
    disconnect(userId, clientId) {
      return q("DELETE FROM sessions WHERE user_id = ? AND app_slug = ? AND kind IN ('mcp', 'mcp_refresh')").run(userId, clientId).changes > 0;
    },

    app(slug) { return q('SELECT * FROM apps WHERE slug = ?').get(slug); },
    createApp(slug, name, ownerId) {
      const t = now();
      q('INSERT INTO apps (slug, name, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(slug, name, ownerId, t, t);
      return store.app(slug);
    },
    appsFor(user, orgDomain) {
      const domain = user.email.split('@')[1];
      // Each way someone can have an app is looked up by its own index, then put together.
      const orgClause = orgDomain && domain === orgDomain ? " UNION SELECT slug FROM apps WHERE org_role != 'none'" : '';
      return q(`SELECT * FROM apps WHERE slug IN (
          SELECT a.slug FROM apps a WHERE a.owner_id = ? AND (a.team_slug IS NULL OR EXISTS (SELECT 1 FROM team_members t WHERE t.team_slug = a.team_slug AND t.email = ?))
          UNION SELECT app_slug FROM members WHERE email = ?
          UNION SELECT a.slug FROM team_members tm JOIN apps a ON a.team_slug = tm.team_slug WHERE tm.email = ? AND (a.team_role != 'none' OR tm.role = 'admin')${orgClause})
        ORDER BY updated_at DESC`).all(user.id, user.email, user.email, user.email);
    },
    // Personal apps only: a team's apps count against the team, not the person who made them.
    appsOwnedBy(userId) { return q('SELECT COUNT(*) AS n FROM apps WHERE owner_id = ? AND team_slug IS NULL').get(userId).n; },
    personalApps(userId) { return q('SELECT slug FROM apps WHERE owner_id = ? AND team_slug IS NULL ORDER BY created_at').all(userId).map((r) => r.slug); },
    addVersion(slug, userEmail, files, bytes) {
      const v = (q('SELECT MAX(version) AS v FROM versions WHERE app_slug = ?').get(slug).v || 0) + 1;
      q('INSERT INTO versions VALUES (?, ?, ?, ?, ?, ?)').run(slug, v, userEmail, now(), files, bytes);
      return v;
    },
    setCurrentVersion(slug, v) { q('UPDATE apps SET current_version = ?, updated_at = ? WHERE slug = ?').run(v, now(), slug); },
    deleteVersion(slug, v) { q('DELETE FROM versions WHERE app_slug = ? AND version = ?').run(slug, v); },
    versions(slug) { return q('SELECT * FROM versions WHERE app_slug = ? ORDER BY version DESC').all(slug); },
    sharedCount(userId) {
      return q(`SELECT COUNT(*) AS n FROM apps a WHERE a.owner_id = ? AND (a.org_role != 'none' OR a.public_role != 'none' OR a.signin_role != 'none'
        OR EXISTS (SELECT 1 FROM members m WHERE m.app_slug = a.slug))`).get(userId).n;
    },
    isMemberAnywhere(email) { return !!q('SELECT 1 FROM members WHERE email = ? LIMIT 1').get(email); },
    members(slug) { return q('SELECT email, role FROM members WHERE app_slug = ? ORDER BY email').all(slug); },
    setMember(slug, email, role) {
      if (role === 'none') q('DELETE FROM members WHERE app_slug = ? AND email = ?').run(slug, email);
      else q('INSERT INTO members VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET role = excluded.role').run(slug, email, role);
    },
    setRules(slug, rules) { q('UPDATE apps SET rules = ? WHERE slug = ?').run(rules ? JSON.stringify(rules) : null, slug); },
    setAccess(slug, { org_role, public_role, signin_role, signin_domain }) {
      if (signin_domain !== undefined) q('UPDATE apps SET signin_domain = ? WHERE slug = ?').run(signin_domain || null, slug);
      if (signin_role) q('UPDATE apps SET signin_role = ? WHERE slug = ?').run(signin_role, slug);
      if (org_role) q('UPDATE apps SET org_role = ? WHERE slug = ?').run(org_role, slug);
      if (public_role) q('UPDATE apps SET public_role = ? WHERE slug = ?').run(public_role, slug);
    },
    // Custom domains (beta).
    customDomain(host) { return q('SELECT * FROM custom_domains WHERE host = ?').get(host); },
    liveCustomDomain(host) { return q("SELECT * FROM custom_domains WHERE host = ? AND status = 'live'").get(host); },
    customDomainsFor(slug) { return q('SELECT * FROM custom_domains WHERE app_slug = ? ORDER BY created_at, host').all(slug); },
    customDomainsBy(userId) { return q('SELECT * FROM custom_domains WHERE owner_id = ?').all(userId); },
    allCustomDomains() { return q('SELECT * FROM custom_domains').all(); },
    newDomainToken() { return token(18); },
    addCustomDomain(r) {
      q('INSERT INTO custom_domains (host, app_slug, owner_id, token, status, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(r.host, r.app_slug, r.owner_id, r.token, r.status, r.created_at);
      return q('SELECT * FROM custom_domains WHERE host = ?').get(r.host);
    },
    setCustomDomain(host, patch) {
      for (const [k, v] of Object.entries(patch)) {
        if (!['status', 'reason', 'verified_at', 'last_check_at', 'lapsed_at'].includes(k)) continue;
        q(`UPDATE custom_domains SET ${k} = ? WHERE host = ?`).run(v ?? null, host);
      }
    },
    deleteCustomDomain(host) { q('DELETE FROM custom_domains WHERE host = ?').run(host); },
    deleteApp(slug) { data.close(slug); settle(); q('DELETE FROM apps WHERE slug = ?').run(slug); },
    setAppTeam(slug, team) { q('UPDATE apps SET team_slug = ?, updated_at = ? WHERE slug = ?').run(team, now(), slug); },
    setTeamRole(slug, role) { q('UPDATE apps SET team_role = ? WHERE slug = ?').run(role, slug); },
    // Who has asked for an email about new entries in this app (each owner decides for themselves). Whether they are still an owner is checked when the email goes out.
    notifyOn(slug, userId) { return !!q('SELECT 1 FROM app_notify WHERE app_slug = ? AND user_id = ? AND email_new_entries = 1').get(slug, userId); },
    notifyUserIds(slug) { return q('SELECT user_id FROM app_notify WHERE app_slug = ? AND email_new_entries = 1').all(slug).map((r) => r.user_id); },
    setNotify(slug, userId, on) { q('INSERT INTO app_notify (app_slug, user_id, email_new_entries) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET email_new_entries = excluded.email_new_entries').run(slug, userId, on ? 1 : 0); },
    setSettings(slug, settings) { q('UPDATE apps SET settings = ? WHERE slug = ?').run(settings && Object.keys(settings).length ? JSON.stringify(settings) : null, slug); },


    // ---- feature flags (flags.js)
    flag(name) { const r = q('SELECT audience FROM flags WHERE name = ?').get(name); try { return r ? JSON.parse(r.audience) : null; } catch { return null; } },
    flagChange(name) { const r = q('SELECT updated_at, updated_by FROM flags WHERE name = ?').get(name); return r ? { updated_at: r.updated_at, updated_by: r.updated_by } : null; },
    setFlag(name, audience, by) {
      const before = q('SELECT audience FROM flags WHERE name = ?').get(name)?.audience || '{}', after = JSON.stringify(audience), at = now();
      q('INSERT INTO flags (name, audience, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET audience = excluded.audience, updated_at = excluded.updated_at, updated_by = excluded.updated_by').run(name, after, at, by);
      q('INSERT INTO flag_log (flag, at, by, before, after) VALUES (?, ?, ?, ?, ?)').run(name, at, by, before, after);
    },
    flagLog(limit = 30) { return q('SELECT flag, at, by, before, after FROM flag_log ORDER BY id DESC LIMIT ?').all(limit); },
    // People and teams an admin can pick from, by what they've typed so far.
    findEmails(text, limit = 8) { return q("SELECT email FROM users WHERE email LIKE ? ESCAPE '\\' ORDER BY (email LIKE ? ESCAPE '\\') DESC, created_at DESC LIMIT ?").all('%' + like(text) + '%', like(text) + '%', limit).map((r) => r.email); },
    findTeams(text, limit = 8) { return q("SELECT slug, name FROM teams WHERE slug LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' ORDER BY slug LIMIT ?").all('%' + like(text) + '%', '%' + like(text) + '%', limit); },

    // ---- files people upload in an app (the bytes are on disk; this is what's known about them)
    addFile(f) {
      q('INSERT INTO files (app_slug, id, name, type, size, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(f.app_slug, f.id, f.name, f.type, f.size, f.created_by, f.created_at);
    },
    file(slug, id) { return q('SELECT * FROM files WHERE app_slug = ? AND id = ?').get(slug, id) || null; },
    files(slug, by = undefined, limit = 1000) {
      return by === undefined ? q('SELECT * FROM files WHERE app_slug = ? ORDER BY created_at DESC LIMIT ?').all(slug, limit)
        : q('SELECT * FROM files WHERE app_slug = ? AND created_by IS ? ORDER BY created_at DESC LIMIT ?').all(slug, by, limit);
    },
    deleteFile(slug, id) { return q('DELETE FROM files WHERE app_slug = ? AND id = ?').run(slug, id).changes === 1; },
    fileBytes(slug) { return q('SELECT COALESCE(SUM(size), 0) AS n, COUNT(*) AS c FROM files WHERE app_slug = ?').get(slug); },

    // ---- visits: who opened an app, per day. visitor is an email, or a daily pseudonym for someone not signed in.
    visit(slug, day, visitor, email) {
      const key = `${slug} ${day} ${visitor}`, v = visits.get(key);
      if (v) { v[4]++; v[5] = now(); } else visits.set(key, [slug, day, visitor, email, 1, now()]);
      if (visits.size >= 5000) settle(); else later();
    },
    visitStats(slug, sinceDay) {
      settle();
      const days = q('SELECT day, COUNT(*) AS visitors, SUM(views) AS views FROM visits WHERE app_slug = ? AND day >= ? GROUP BY day ORDER BY day').all(slug, sinceDay);
      const people = q(`SELECT email, SUM(views) AS views, MAX(last_at) AS last_at, MIN(day) AS first_day FROM visits
        WHERE app_slug = ? AND day >= ? AND email IS NOT NULL GROUP BY email ORDER BY last_at DESC LIMIT 200`).all(slug, sinceDay);
      const total = q('SELECT COUNT(DISTINCT visitor) AS visitors, COALESCE(SUM(views), 0) AS views FROM visits WHERE app_slug = ? AND day >= ?').get(slug, sinceDay);
      return { days, people, total };
    },
    purgeVisits(beforeDay) { q('DELETE FROM visits WHERE day < ?').run(beforeDay); },
    // Freeze each complete day's anonymous visitor count before the visits behind it are purged. Safe to repeat.
    rollupReach(fromDay, beforeDay) {
      settle();
      q(`INSERT INTO reach_days SELECT app_slug, day, COUNT(DISTINCT visitor) FROM visits WHERE email IS NULL AND day >= ? AND day < ? GROUP BY app_slug, day
        ON CONFLICT (app_slug, day) DO UPDATE SET visitors = excluded.visitors`).run(fromDay, beforeDay);
    },

    // ---- teams (Cloud Team): a name, an address, members and their apps
    team(slug) { return slug ? q('SELECT * FROM teams WHERE slug = ?').get(slug) : undefined; },
    // created_by is the Shed admin who switched the team on; adminEmail runs it.
    createTeam(slug, name, createdBy, adminEmail) {
      const t = now();
      store.tx(() => {
        q('INSERT INTO teams VALUES (?, ?, ?, ?)').run(slug, name, createdBy.id, t);
        q('INSERT INTO team_members VALUES (?, ?, ?, ?)').run(slug, adminEmail, 'admin', t);
      });
      return store.team(slug);
    },
    renameTeam(slug, name) { q('UPDATE teams SET name = ? WHERE slug = ?').run(name, slug); },
    deleteTeam(slug) { q('DELETE FROM teams WHERE slug = ?').run(slug); },
    allTeams() {
      return q(`SELECT t.*, (SELECT COUNT(*) FROM apps a WHERE a.team_slug = t.slug) AS apps,
        (SELECT COUNT(*) FROM team_members x WHERE x.team_slug = t.slug) AS members FROM teams t ORDER BY t.created_at DESC`).all();
    },
    teamsFor(email) {
      return q(`SELECT t.*, tm.role, (SELECT COUNT(*) FROM apps a WHERE a.team_slug = t.slug) AS apps,
        (SELECT COUNT(*) FROM team_members x WHERE x.team_slug = t.slug) AS members
        FROM teams t JOIN team_members tm ON tm.team_slug = t.slug WHERE tm.email = ? ORDER BY t.name`).all(email);
    },
    teamRole(slug, email) { return slug && email ? q('SELECT role FROM team_members WHERE team_slug = ? AND email = ?').get(slug, email)?.role || null : null; },
    billing(slug) { return q('SELECT b.*, p.renews_at, p.cancel_at FROM billing b LEFT JOIN billing_periods p USING (team_slug) WHERE b.team_slug = ?').get(slug) || null; },
    billingBySubscription(sub) { return sub ? q('SELECT * FROM billing WHERE subscription = ?').get(sub) || null : null; },
    // renews_at and cancel_at: leave both out to keep what's there; null clears them.
    setBilling(slug, { customer = null, subscription = null, status, email = null, renews_at, cancel_at }) {
      q(`INSERT INTO billing VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET customer = COALESCE(excluded.customer, customer),
         subscription = COALESCE(excluded.subscription, subscription), status = excluded.status, email = COALESCE(excluded.email, email), updated_at = excluded.updated_at`)
        .run(slug, customer, subscription, status, email, now());
      if (renews_at !== undefined || cancel_at !== undefined) {
        q('INSERT INTO billing_periods VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET renews_at = excluded.renews_at, cancel_at = excluded.cancel_at').run(slug, renews_at ?? null, cancel_at ?? null);
      }
    },
    allBilling() { return q('SELECT * FROM billing ORDER BY updated_at DESC').all(); },
    teamMembers(slug) { return q("SELECT email, role, added_at FROM team_members WHERE team_slug = ? ORDER BY role = 'admin' DESC, email").all(slug); },
    setTeamMember(slug, email, role) {
      if (role === 'none') q('DELETE FROM team_members WHERE team_slug = ? AND email = ?').run(slug, email);
      else q('INSERT INTO team_members VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET role = excluded.role').run(slug, email, role, now());
    },
    teamAdmins(slug) { return q("SELECT COUNT(*) AS n FROM team_members WHERE team_slug = ? AND role = 'admin'").get(slug).n; },
    teamApps(slug) { return q('SELECT * FROM apps WHERE team_slug = ? ORDER BY updated_at DESC').all(slug); },
    teamAppCount(slug) { return q('SELECT COUNT(*) AS n FROM apps WHERE team_slug = ?').get(slug).n; },
    isTeamMemberAnywhere(email) { return !!q('SELECT 1 FROM team_members WHERE email = ? LIMIT 1').get(email); },

    // The single access rule: the highest role any grant gives you.
    roleFor(app, user, orgDomain) {
      let best = app.public_role;
      if (!user) return best;
      const up = (r) => { if (rank(r) > rank(best)) best = r; };
      // A team app's creator owns it while they're on the team; someone who leaves the team leaves its apps.
      if (app.owner_id === user.id && (!app.team_slug || store.teamRole(app.team_slug, user.email))) return 'owner';
      const m = q('SELECT role FROM members WHERE app_slug = ? AND email = ?').get(app.slug, user.email);
      if (m) up(m.role);
      if (orgDomain && user.email.endsWith('@' + orgDomain)) up(app.org_role);
      if (signinAllows(app, user.email)) up(app.signin_role || 'none');
      // Cloud Team: team admins run every team app; members get the app's team role.
      const tr = store.teamRole(app.team_slug, user.email);
      if (tr === 'admin') return 'owner';
      if (tr) up(app.team_role || 'none');
      return best;
    },

    // ---- records: each app's own database (appdata.js). Nothing there can reach another app's rows.
    // The server goes through its cells (cells.js) for these; they're here for a server that runs without any.
    ...data, data, applyStats, settle,
    dataBytes(slug) { settle(); return q('SELECT COALESCE(SUM(bytes), 0) AS n FROM record_stats WHERE app_slug = ?').get(slug).n; },
    countRecords(slug) { settle(); return q('SELECT COALESCE(SUM(n), 0) AS n FROM record_stats WHERE app_slug = ?').get(slug).n; },

    // ---- feedback: feature requests, problems and notes people send from /feedback or `shed feedback`
    addFeedback({ kind, message, email = null, page = null, via = 'web' }) {
      const f = { id: randomUUID(), kind, message, email, page, via, created_at: now(), done_at: null };
      q('INSERT INTO feedback (id, kind, message, email, page, via, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(f.id, kind, message, email, page, via, f.created_at);
      return f;
    },
    recentFeedback(limit = 100) { return q('SELECT * FROM feedback ORDER BY done_at IS NOT NULL, created_at DESC LIMIT ?').all(limit); },
    feedbackCounts() { return q("SELECT kind, COUNT(*) AS n, SUM(done_at IS NULL) AS open FROM feedback GROUP BY kind").all(); },
    setFeedbackDone(id, done) { return q('UPDATE feedback SET done_at = ? WHERE id = ?').run(done ? now() : null, id).changes === 1; },
  };
  // Before 0.11 every app's records were in one table here. Move each app's into its own database, once.
  if (q('SELECT 1 FROM records LIMIT 1').get()) {
    for (const { app_slug: slug } of q('SELECT DISTINCT app_slug FROM records').all()) {
      const rows = q('SELECT * FROM records WHERE app_slug = ?').all(slug);
      const d = data.appDbs.get(slug);
      d.exec('BEGIN');
      try {
        const ins = d.prepare('INSERT OR REPLACE INTO records (collection, id, data, created_by, updated_by, created_at, updated_at, updated_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        for (const r of rows) ins.run(r.collection, r.id, r.data, r.created_by, r.updated_by, r.created_at, r.updated_at, r.updated_via ?? null);
        d.exec('COMMIT');
      } catch (e) { d.exec('ROLLBACK'); throw e; }
      q('DELETE FROM records WHERE app_slug = ?').run(slug);
      data.close(slug); data.appDb(slug, false);
    }
  }
  return store;
}

// Signed-in link access, optionally only for one email domain.
export const signinAllows = (app, email) => !!app && app.signin_role !== 'none' && (!app.signin_domain || String(email).endsWith('@' + app.signin_domain));
