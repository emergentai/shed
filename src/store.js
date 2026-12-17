// Metadata, sessions and app data live in one SQLite file. Small software
// does not need a database cluster: one file you can back up with `cp`.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { createAppDbs, whereSql, orderSql, fieldSql, fieldsOf, MAX_PAGE } from './appdb.js';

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
-- What each app's own database holds, per author ('' for no one), kept here so admin pages can add up across apps
-- without opening every app's file. Recounted from the app's file whenever the server first opens it.
CREATE TABLE IF NOT EXISTS record_stats (
  app_slug TEXT NOT NULL REFERENCES apps(slug) ON DELETE CASCADE, created_by TEXT NOT NULL, n INTEGER NOT NULL, bytes INTEGER NOT NULL,
  PRIMARY KEY (app_slug, created_by));
CREATE TABLE IF NOT EXISTS passkey_challenges (
  challenge_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT, expires_at INTEGER NOT NULL);
`;

export const TEAM_ROLES = ['member', 'admin'];

// appsDir: where each app's folder is; its data is in <appsDir>/<slug>/data.db (see appdb.js).
export function openStore(file, { appsDir = path.join(path.dirname(file), 'apps') } = {}) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const appDbs = createAppDbs(appsDir);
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
  // Before 0.6 the no-limits plan was stored as 'team'; that name now means Cloud Team, which comes from membership.
  db.exec("UPDATE users SET plan = 'unlimited' WHERE plan = 'team'");
  const q = (sql) => db.prepare(sql);
  const wrongCodes = new Map(); // email -> wrong sign-in codes since the last good one or the last reset
  const now = () => Date.now();

  // ---- each app's own database, and the counts kept here
  const reconciled = new Set(), inTx = new Set();
  function rdb(slug, create = true) {
    const d = appDbs.get(slug, { create });
    if (d && !reconciled.has(slug)) {
      reconciled.add(slug);
      const rows = P(d, "SELECT COALESCE(created_by, '') AS by, COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS bytes FROM records GROUP BY created_by").all();
      store.tx(() => {
        q('DELETE FROM record_stats WHERE app_slug = ?').run(slug);
        if (q('SELECT 1 FROM apps WHERE slug = ?').get(slug)) for (const r of rows) q('INSERT INTO record_stats VALUES (?, ?, ?, ?)').run(slug, r.by, r.n, r.bytes);
      });
    }
    return d;
  }
  function stat(slug, by, dn, dbytes) {
    q(`INSERT INTO record_stats VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n, bytes = bytes + excluded.bytes`).run(slug, by || '', dn, dbytes);
  }
  // A field for an aggregate: the same names a query uses.
  const fieldExpr = (f, params) => fieldSql(f, params);
  const HISTORY_DAYS = 30, HISTORY_MAX = 20000;
  const pruned = new WeakMap(); // app database -> last prune time
  function remember(d, op, collection, id, old, by, via) {
    const before = old ? JSON.stringify({ id: old.id, data: old.data, created_by: old.created_by, updated_by: old.updated_by, created_at: old.created_at, updated_at: old.updated_at, updated_via: old.updated_via }) : null;
    P(d, 'INSERT INTO history (at, op, collection, id, before, by, via) VALUES (?, ?, ?, ?, ?, ?, ?)').run(now(), op, collection, id, before, by ?? null, via ?? null);
    const key = d; const last = pruned.get(key) || 0;
    if (now() - last > 3600e3) {
      pruned.set(key, now());
      P(d, 'DELETE FROM history WHERE at < ?').run(now() - HISTORY_DAYS * 864e5);
      P(d, 'DELETE FROM history WHERE seq <= (SELECT MAX(seq) FROM history) - ?').run(HISTORY_MAX);
    }
  }
  // Indexes follow use: once a collection is big enough for a scan to cost something, each field its queries
  // filter, sort or group by gets an index on that collection. At most 16 per app, so writes stay fast.
  const INDEX_AT = 2000, MAX_INDEXES = 16;
  const indexed = new Map(); // slug -> Set of index names
  function autoIndex(slug, d, collection, qy) {
    let have = indexed.get(slug);
    if (!have) { have = new Set(P(d, "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'ix_%'").all().map((r) => r.name)); indexed.set(slug, have); }
    if (have.size >= MAX_INDEXES) return;
    let fields;
    try { fields = [...fieldsOf(qy)].filter((f) => f !== 'id' && !f.startsWith('_meta.')); } catch { return; }
    if (!fields.length) return;
    const todo = fields.map((f) => [f, 'ix_' + createHash('sha1').update(collection + '\0' + f).digest('hex').slice(0, 16)]).filter(([, n]) => !have.has(n));
    if (!todo.length) return;
    if (P(d, 'SELECT COUNT(*) AS n FROM records WHERE collection = ?').get(collection).n < INDEX_AT) return;
    for (const [f, name] of todo.slice(0, MAX_INDEXES - have.size)) {
      try { d.exec(`CREATE INDEX IF NOT EXISTS ${name} ON records(collection, ${fieldSql(f, [])})`); have.add(name); } catch { /* a bad field: the query reports it */ }
    }
  }
  // Prepared statements, per app database (dropped with it when it's closed).
  const stmts = new WeakMap();
  const P = (d, sql) => { let m = stmts.get(d); if (!m) stmts.set(d, (m = new Map())); let st = m.get(sql); if (!st) { st = d.prepare(sql); if (m.size < 200) m.set(sql, st); } return st; };

  const store = {
    db,
    tx(fn) {
      db.exec('BEGIN');
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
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
      const orgClause = orgDomain && domain === orgDomain ? " OR a.org_role != 'none'" : '';
      return q(`SELECT DISTINCT a.* FROM apps a LEFT JOIN members m ON m.app_slug = a.slug
        LEFT JOIN team_members tm ON tm.team_slug = a.team_slug AND tm.email = ?
        WHERE (a.owner_id = ? AND (a.team_slug IS NULL OR tm.email IS NOT NULL)) OR m.email = ? OR (tm.email IS NOT NULL AND (a.team_role != 'none' OR tm.role = 'admin'))${orgClause}
        ORDER BY a.updated_at DESC`).all(user.email, user.id, user.email);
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
    deleteApp(slug) { appDbs.close(slug); indexed.delete(slug); q('DELETE FROM apps WHERE slug = ?').run(slug); },
    setAppTeam(slug, team) { q('UPDATE apps SET team_slug = ?, updated_at = ? WHERE slug = ?').run(team, now(), slug); },
    setTeamRole(slug, role) { q('UPDATE apps SET team_role = ? WHERE slug = ?').run(role, slug); },
    setSettings(slug, settings) { q('UPDATE apps SET settings = ? WHERE slug = ?').run(settings && Object.keys(settings).length ? JSON.stringify(settings) : null, slug); },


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
      q(`INSERT INTO visits VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT DO UPDATE SET views = views + 1, last_at = excluded.last_at`).run(slug, day, visitor, email, now());
    },
    visitStats(slug, sinceDay) {
      const days = q('SELECT day, COUNT(*) AS visitors, SUM(views) AS views FROM visits WHERE app_slug = ? AND day >= ? GROUP BY day ORDER BY day').all(slug, sinceDay);
      const people = q(`SELECT email, SUM(views) AS views, MAX(last_at) AS last_at, MIN(day) AS first_day FROM visits
        WHERE app_slug = ? AND day >= ? AND email IS NOT NULL GROUP BY email ORDER BY last_at DESC LIMIT 200`).all(slug, sinceDay);
      const total = q('SELECT COUNT(DISTINCT visitor) AS visitors, COALESCE(SUM(views), 0) AS views FROM visits WHERE app_slug = ? AND day >= ?').get(slug, sinceDay);
      return { days, people, total };
    },
    purgeVisits(beforeDay) { q('DELETE FROM visits WHERE day < ?').run(beforeDay); },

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

    // ---- records: each app's own database (appdb.js). Nothing here can reach another app's rows.
    appDbs,
    appDb: (slug, create = true) => rdb(slug, create),
    // Runs fn in one transaction on an app's database: many writes, one disk sync, all or nothing.
    appTx(slug, fn) {
      const d = rdb(slug);
      if (inTx.has(slug)) return fn();
      inTx.add(slug); d.exec('BEGIN');
      try { const r = fn(); d.exec('COMMIT'); return r; }
      catch (e) { d.exec('ROLLBACK'); reconciled.delete(slug); rdb(slug); throw e; } // recount what the rollback undid
      finally { inTx.delete(slug); }
    },
    listRecords(slug, collection, limit = 1000) {
      const d = rdb(slug, false);
      return d ? P(d, 'SELECT * FROM records WHERE collection = ? ORDER BY created_at, id LIMIT ?').all(collection, limit).map(rowToRecord) : [];
    },
    listRecordsBy(slug, collection, email, limit = 1000) {
      const d = rdb(slug, false);
      return d ? P(d, 'SELECT * FROM records WHERE collection = ? AND created_by = ? ORDER BY created_at, id LIMIT ?').all(collection, email, limit).map(rowToRecord) : [];
    },
    // A query (see appdb.js): { where, orderBy, limit, offset }. by: only this person's records (private collections).
    queryRecords(slug, collection, qy = {}, by = undefined) {
      const d = rdb(slug, false);
      if (d) autoIndex(slug, d, collection, qy);
      const limit = Math.max(1, Math.min(Math.trunc(Number(qy.limit) || 100), MAX_PAGE)), offset = Math.max(0, Math.trunc(Number(qy.offset) || 0));
      const params = [collection];
      let sql = 'SELECT * FROM records WHERE collection = ?';
      if (by !== undefined) { sql += ' AND created_by IS ?'; params.push(by); }
      sql += ' AND (' + whereSql(qy.where, params) + ')';
      sql += ' ORDER BY ' + orderSql(qy.orderBy, params) + ' LIMIT ? OFFSET ?';
      params.push(limit + 1, offset);
      if (!d) return { records: [], next: null };
      const rows = P(d, sql).all(...params);
      return { records: rows.slice(0, limit).map(rowToRecord), next: rows.length > limit ? offset + limit : null };
    },
    // Counts, and sums or averages, optionally per value of one field: a poll's totals, a dashboard's numbers.
    aggregateRecords(slug, collection, qy = {}, by = undefined) {
      const d = rdb(slug, false);
      if (d) autoIndex(slug, d, collection, qy);
      const params = [], sel = [];
      let group = null;
      if (qy.groupBy !== undefined) { group = fieldExpr(qy.groupBy, params); sel.push(`${group} AS value`); }
      sel.push('COUNT(*) AS count');
      for (const k of ['sum', 'avg', 'min', 'max']) if (qy[k] !== undefined) sel.push(`${k.toUpperCase()}(${fieldExpr(qy[k], params)}) AS ${k}`);
      params.push(collection);
      let sql = `SELECT ${sel.join(', ')} FROM records WHERE collection = ?`;
      if (by !== undefined) { sql += ' AND created_by IS ?'; params.push(by); }
      sql += ' AND (' + whereSql(qy.where, params) + ')';
      if (group) sql += ` GROUP BY ${group.includes('?') ? 'value' : group} ORDER BY count DESC LIMIT 500`;
      if (!d) return group ? { groups: [] } : { count: 0 };
      const rows = P(d, sql).all(...params);
      return group ? { groups: rows } : rows[0];
    },
    getRecord(slug, collection, id) {
      const d = rdb(slug, false);
      const r = d && P(d, 'SELECT * FROM records WHERE collection = ? AND id = ?').get(collection, id);
      return r ? rowToRecord(r) : null;
    },
    putRecord(slug, collection, id, data, by, via = null) {
      const d = rdb(slug);
      const t = now(), body = JSON.stringify(data);
      const old = P(d, 'SELECT * FROM records WHERE collection = ? AND id = ?').get(collection, id);
      if (old) old.n = old.data.length;
      remember(d, old ? 'update' : 'add', collection, id, old, by, via);
      P(d, `INSERT INTO records (collection, id, data, created_by, updated_by, created_at, updated_at, updated_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at, updated_via = excluded.updated_via`)
        .run(collection, id, body, by, by, t, t, via);
      if (old) stat(slug, old.created_by, 0, body.length - old.n); else stat(slug, by, 1, body.length);
      return store.getRecord(slug, collection, id);
    },
    deleteRecord(slug, collection, id, by = null, via = null) {
      const d = rdb(slug, false);
      const old = d && P(d, 'SELECT * FROM records WHERE collection = ? AND id = ?').get(collection, id);
      if (!old) return false;
      old.n = old.data.length;
      remember(d, 'delete', collection, id, old, by, via);
      P(d, 'DELETE FROM records WHERE collection = ? AND id = ?').run(collection, id);
      stat(slug, old.created_by, -1, -old.n);
      return true;
    },
    // ---- problems: errors visitors' browsers reported, grouped per version and message.
    reportProblem(slug, p, visitor) {
      const d = rdb(slug);
      const key = createHash('sha1').update([p.version, p.kind, p.message, p.source, p.line].join('|')).digest('hex').slice(0, 20);
      const old = P(d, 'SELECT browsers, visitors FROM problems WHERE key = ?').get(key);
      const add = (json, v, max) => { const a = JSON.parse(json || '[]'); if (v && !a.includes(v) && a.length < max) a.push(v); return JSON.stringify(a); };
      if (old) P(d, 'UPDATE problems SET count = count + 1, last_at = ?, browsers = ?, visitors = ? WHERE key = ?').run(now(), add(old.browsers, p.browser, 8), add(old.visitors, visitor, 100), key);
      else {
        if (P(d, 'SELECT COUNT(*) AS n FROM problems').get().n >= 200) P(d, 'DELETE FROM problems WHERE key = (SELECT key FROM problems ORDER BY last_at LIMIT 1)').run();
        P(d, 'INSERT INTO problems VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)').run(key, p.version, p.kind, p.message, p.source || null, p.line || null, p.col || null,
          p.stack || null, p.page || null, add('[]', p.browser, 8), add('[]', visitor, 100), now(), now());
      }
    },
    problems(slug, { version, limit = 30 } = {}) {
      const d = rdb(slug, false);
      if (!d) return [];
      const rows = version === undefined ? P(d, 'SELECT * FROM problems ORDER BY last_at DESC LIMIT ?').all(limit)
        : P(d, 'SELECT * FROM problems WHERE version = ? ORDER BY count DESC, last_at DESC LIMIT ?').all(version, limit);
      return rows.map((r) => ({ ...r, browsers: JSON.parse(r.browsers), visitors: JSON.parse(r.visitors).length }));
    },
    problemCounts(slug) {
      const d = rdb(slug, false);
      return d ? P(d, 'SELECT version, COUNT(*) AS problems, SUM(count) AS times FROM problems GROUP BY version').all() : [];
    },
    // ---- history: the last 30 days of changes, newest first. Filters: collection, by, via, since (ms), ids (seq).
    history(slug, { collection, by, via, since, seqs, limit = 50 } = {}) {
      const d = rdb(slug, false);
      if (!d) return [];
      const w = ['1'], p = [];
      if (collection) { w.push('collection = ?'); p.push(collection); }
      if (by !== undefined) { w.push('by IS ?'); p.push(by); }
      if (via !== undefined) { w.push('via IS ?'); p.push(via); }
      if (since) { w.push('at >= ?'); p.push(since); }
      if (seqs) { w.push(`seq IN (${seqs.map(() => '?').join(', ') || 'NULL'})`); p.push(...seqs); }
      return P(d, `SELECT * FROM history WHERE ${w.join(' AND ')} ORDER BY seq DESC LIMIT ?`).all(...p, Math.max(1, Math.min(limit, 1000)))
        .map((h) => ({ ...h, before: h.before ? rowToRecord(JSON.parse(h.before)) : null, now: store.getRecord(slug, h.collection, h.id) }));
    },
    // Puts one record back the way it was before a change: recreates, restores or (for an add) removes it.
    // The undo is itself kept in the history, so it can be undone too.
    revert(slug, h, by, via) {
      const d = rdb(slug);
      const cur = P(d, 'SELECT * FROM records WHERE collection = ? AND id = ?').get(h.collection, h.id);
      if (!h.before) { if (cur) store.deleteRecord(slug, h.collection, h.id, by, via); return cur ? 'removed' : 'gone'; }
      const b = h.before;
      if (cur) { cur.n = cur.data.length; remember(d, 'update', h.collection, h.id, cur, by, via); }
      else remember(d, 'add', h.collection, h.id, null, by, via);
      const { id: _i, _meta, ...data } = b;
      const body = JSON.stringify(data);
      P(d, `INSERT INTO records (collection, id, data, created_by, updated_by, created_at, updated_at, updated_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET data = excluded.data, created_by = excluded.created_by, updated_by = excluded.updated_by, created_at = excluded.created_at, updated_at = excluded.updated_at, updated_via = excluded.updated_via`)
        .run(h.collection, h.id, body, _meta.created_by ?? null, _meta.updated_by ?? null, _meta.created_at, _meta.updated_at, _meta.via ?? null);
      if (cur) { if (cur.created_by !== (_meta.created_by ?? null)) { stat(slug, cur.created_by, -1, -cur.n); stat(slug, _meta.created_by, 1, body.length); } else stat(slug, cur.created_by, 0, body.length - cur.n); }
      else stat(slug, _meta.created_by, 1, body.length);
      return cur ? 'restored' : 'recreated';
    },
    dataBytes(slug) { return q('SELECT COALESCE(SUM(bytes), 0) AS n FROM record_stats WHERE app_slug = ?').get(slug).n; },
    collections(slug) {
      const d = rdb(slug, false);
      return d ? P(d, 'SELECT collection AS name, COUNT(*) AS count FROM records GROUP BY collection ORDER BY collection').all() : [];
    },
    countRecords(slug) { return q('SELECT COALESCE(SUM(n), 0) AS n FROM record_stats WHERE app_slug = ?').get(slug).n; },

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
      const d = appDbs.get(slug);
      d.exec('BEGIN');
      try {
        const ins = d.prepare('INSERT OR REPLACE INTO records (collection, id, data, created_by, updated_by, created_at, updated_at, updated_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        for (const r of rows) ins.run(r.collection, r.id, r.data, r.created_by, r.updated_by, r.created_at, r.updated_at, r.updated_via ?? null);
        d.exec('COMMIT');
      } catch (e) { d.exec('ROLLBACK'); throw e; }
      q('DELETE FROM records WHERE app_slug = ?').run(slug);
      reconciled.delete(slug); rdb(slug, false);
    }
  }
  return store;
}

// Signed-in link access, optionally only for one email domain.
export const signinAllows = (app, email) => !!app && app.signin_role !== 'none' && (!app.signin_domain || String(email).endsWith('@' + app.signin_domain));

function rowToRecord(r) {
  return { id: r.id, ...JSON.parse(r.data), _meta: { created_by: r.created_by, updated_by: r.updated_by, created_at: r.created_at, updated_at: r.updated_at, ...(r.updated_via ? { via: r.updated_via } : {}) } };
}
