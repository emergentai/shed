// Metadata, sessions and app data live in one SQLite file. Small software
// does not need a database cluster: one file you can back up with `cp`.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const ROLES = ['none', 'viewer', 'editor', 'owner'];
export const rank = (role) => Math.max(0, ROLES.indexOf(role));
export const hash = (s) => createHash('sha256').update(s).digest('hex');
export const token = (bytes = 24) => randomBytes(bytes).toString('base64url');

const SCHEMA = `
PRAGMA journal_mode = WAL;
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
CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, public_key TEXT NOT NULL, alg INTEGER NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0, transports TEXT, name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER);
CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);
CREATE TABLE IF NOT EXISTS passkey_challenges (
  challenge_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS builds (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, app_slug TEXT, base_version INTEGER,
  title TEXT NOT NULL, html TEXT NOT NULL DEFAULT '', rules TEXT, messages TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS builds_user ON builds(user_id, updated_at);
CREATE TABLE IF NOT EXISTS build_checkpoints (
  build_id TEXT NOT NULL REFERENCES builds(id) ON DELETE CASCADE, n INTEGER NOT NULL, html TEXT NOT NULL, rules TEXT, created_at INTEGER NOT NULL,
  PRIMARY KEY (build_id, n));
CREATE TABLE IF NOT EXISTS build_turns (
  id INTEGER PRIMARY KEY, build_id TEXT, user_id TEXT NOT NULL, at INTEGER NOT NULL, model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, cache_read_tokens INTEGER NOT NULL DEFAULT 0, cache_write_tokens INTEGER NOT NULL DEFAULT 0, ok INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS build_turns_at ON build_turns(at);
CREATE INDEX IF NOT EXISTS build_turns_user ON build_turns(user_id, at);
`;

export const TEAM_ROLES = ['member', 'admin'];

export function openStore(file) {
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
  // Before 0.6 the no-limits plan was stored as 'team'; that name now means Cloud Team, which comes from membership.
  db.exec("UPDATE users SET plan = 'unlimited' WHERE plan = 'team'");
  const q = (sql) => db.prepare(sql);
  const wrongCodes = new Map(); // email -> wrong sign-in codes since the last good one or the last reset
  const now = () => Date.now();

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
    createSession(userId, kind, appSlug = null, ttlMs = 30 * 864e5) {
      const t = token();
      q('INSERT INTO sessions VALUES (?, ?, ?, ?, ?)').run(hash(t), userId, kind, appSlug, now() + ttlMs);
      return t;
    },
    sessionUser(t, kind, appSlug = null) {
      if (!t) return null;
      const s = q('SELECT * FROM sessions WHERE token_hash = ? AND kind = ?').get(hash(t), kind);
      if (!s || s.expires_at < now() || (appSlug !== null && s.app_slug !== appSlug)) return null;
      return store.userById(s.user_id) || null;
    },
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
    createAppCode(userId, slug) {
      const c = token();
      q('INSERT INTO app_codes VALUES (?, ?, ?, ?)').run(hash(c), userId, slug, now() + 60e3);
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
    deleteApp(slug) { q('DELETE FROM apps WHERE slug = ?').run(slug); },
    setAppTeam(slug, team) { q('UPDATE apps SET team_slug = ?, updated_at = ? WHERE slug = ?').run(team, now(), slug); },
    setTeamRole(slug, role) { q('UPDATE apps SET team_role = ? WHERE slug = ?').run(role, slug); },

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

    // ---- records: a tiny document store per app
    listRecords(slug, collection, limit = 1000) {
      return q('SELECT * FROM records WHERE app_slug = ? AND collection = ? ORDER BY created_at LIMIT ?')
        .all(slug, collection, limit).map(rowToRecord);
    },
    listRecordsBy(slug, collection, email, limit = 1000) {
      return q('SELECT * FROM records WHERE app_slug = ? AND collection = ? AND created_by = ? ORDER BY created_at LIMIT ?')
        .all(slug, collection, email, limit).map(rowToRecord);
    },
    getRecord(slug, collection, id) {
      const r = q('SELECT * FROM records WHERE app_slug = ? AND collection = ? AND id = ?').get(slug, collection, id);
      return r ? rowToRecord(r) : null;
    },
    putRecord(slug, collection, id, data, by, via = null) {
      const t = now();
      q(`INSERT INTO records (app_slug, collection, id, data, created_by, updated_by, created_at, updated_at, updated_via) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at, updated_via = excluded.updated_via`)
        .run(slug, collection, id, JSON.stringify(data), by, by, t, t, via);
      return store.getRecord(slug, collection, id);
    },
    deleteRecord(slug, collection, id) {
      return q('DELETE FROM records WHERE app_slug = ? AND collection = ? AND id = ?').run(slug, collection, id).changes === 1;
    },
    dataBytes(slug) { return q('SELECT COALESCE(SUM(LENGTH(data)), 0) AS n FROM records WHERE app_slug = ?').get(slug).n; },
    collections(slug) { return q('SELECT collection AS name, COUNT(*) AS count FROM records WHERE app_slug = ? GROUP BY collection ORDER BY collection').all(slug); },
    countRecords(slug) { return q('SELECT COUNT(*) AS n FROM records WHERE app_slug = ?').get(slug).n; },

    // ---- builds: apps being made in the AI builder (/build), with their chat and undo points
    createBuild(userId, { appSlug = null, baseVersion = null, title = 'Untitled app', html = '', rules = null } = {}) {
      const id = randomUUID(), t = now();
      q('INSERT INTO builds (id, user_id, app_slug, base_version, title, html, rules, messages, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, userId, appSlug, baseVersion, title, html, rules ? JSON.stringify(rules) : null, '[]', t, t);
      return store.build(id);
    },
    build(id) {
      const b = q('SELECT * FROM builds WHERE id = ?').get(String(id || ''));
      return b && { ...b, rules: b.rules ? JSON.parse(b.rules) : null, messages: JSON.parse(b.messages), undo: store.checkpointCount(b.id) };
    },
    buildsFor(userId, limit = 30) {
      return q('SELECT id, app_slug, title, created_at, updated_at, LENGTH(html) AS bytes FROM builds WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?').all(userId, limit);
    },
    updateBuild(id, fields) {
      const cols = { title: (v) => String(v).slice(0, 80), html: String, rules: (v) => v ? JSON.stringify(v) : null, messages: (v) => JSON.stringify(v), app_slug: (v) => v, base_version: (v) => v };
      const keys = Object.keys(fields).filter((k) => cols[k]);
      if (!keys.length) return;
      q(`UPDATE builds SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => cols[k](fields[k])), now(), id);
    },
    deleteBuild(id) { return q('DELETE FROM builds WHERE id = ?').run(id).changes === 1; },
    // Undo points: the app before each change, newest last, at most keep of them.
    pushCheckpoint(buildId, html, rules, keep = 25) {
      const n = (q('SELECT MAX(n) AS n FROM build_checkpoints WHERE build_id = ?').get(buildId).n || 0) + 1;
      q('INSERT INTO build_checkpoints VALUES (?, ?, ?, ?, ?)').run(buildId, n, html, rules ? JSON.stringify(rules) : null, now());
      q('DELETE FROM build_checkpoints WHERE build_id = ? AND n <= ?').run(buildId, n - keep);
    },
    popCheckpoint(buildId) {
      const c = q('SELECT * FROM build_checkpoints WHERE build_id = ? ORDER BY n DESC LIMIT 1').get(buildId);
      if (!c) return null;
      q('DELETE FROM build_checkpoints WHERE build_id = ? AND n = ?').run(buildId, c.n);
      return { html: c.html, rules: c.rules ? JSON.parse(c.rules) : null };
    },
    checkpointCount(buildId) { return q('SELECT COUNT(*) AS n FROM build_checkpoints WHERE build_id = ?').get(buildId).n; },
    addBuildTurn({ buildId, userId, model, usage = {}, ok = true }) {
      q('INSERT INTO build_turns (build_id, user_id, at, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, ok) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(buildId, userId, now(), model || null, usage.input_tokens || 0, usage.output_tokens || 0, usage.cache_read_input_tokens || 0, usage.cache_creation_input_tokens || 0, ok ? 1 : 0);
    },
    buildTurnsSince(since, userId = null) {
      return userId ? q('SELECT COUNT(*) AS n FROM build_turns WHERE at >= ? AND user_id = ?').get(since, userId).n
        : q('SELECT COUNT(*) AS n FROM build_turns WHERE at >= ?').get(since).n;
    },
    buildUsageSince(since) {
      return q('SELECT COUNT(*) AS turns, COUNT(DISTINCT user_id) AS people, COALESCE(SUM(input_tokens), 0) AS input_tokens, COALESCE(SUM(output_tokens), 0) AS output_tokens, COALESCE(SUM(cache_read_tokens), 0) AS cache_read_tokens, COALESCE(SUM(cache_write_tokens), 0) AS cache_write_tokens FROM build_turns WHERE at >= ?').get(since);
    },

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
  return store;
}

// Signed-in link access, optionally only for one email domain.
export const signinAllows = (app, email) => !!app && app.signin_role !== 'none' && (!app.signin_domain || String(email).endsWith('@' + app.signin_domain));

function rowToRecord(r) {
  return { id: r.id, ...JSON.parse(r.data), _meta: { created_by: r.created_by, updated_by: r.updated_by, created_at: r.created_at, updated_at: r.updated_at, ...(r.updated_via ? { via: r.updated_via } : {}) } };
}
