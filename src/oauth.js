// OAuth 2.1 for AI apps: how Claude, ChatGPT and other MCP clients get permission to use
// someone's Shed. Shed is its own authorization server, and the hosted MCP endpoint (/mcp)
// is the protected resource. Supports what both apps use: discovery (RFC 9728, RFC 8414),
// dynamic client registration (RFC 7591), client ID metadata documents (CIMD), PKCE S256,
// issuer in the redirect (RFC 9207), and rotating refresh tokens.
import https from 'node:https';
import dns from 'node:dns/promises';
import net from 'node:net';
import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from './errors.js';
import { token } from './store.js';
import { esc, layout } from './pages.js';

const ACCESS_TTL = 60 * 60e3; // an hour; clients refresh
const REFRESH_TTL = 60 * 864e5; // sixty days of not being used, then sign in again
const SCOPES = ['shed', 'offline_access'];

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sha256 = (s) => createHash('sha256').update(s).digest();

/** Loopback redirects (Claude Code, desktop clients) match whatever port they pick. */
function redirectMatches(registered, given) {
  if (registered === given) return true;
  try {
    const a = new URL(registered), b = new URL(given);
    const loop = (u) => u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    return loop(a) && loop(b) && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
  } catch { return false; }
}

function checkRedirectUri(u) {
  let url;
  try { url = new URL(String(u)); } catch { throw new HttpError(400, `Not a URL: ${u}`); }
  const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !loopback) throw new HttpError(400, 'Redirect URIs must be https, or http on localhost.');
  if (url.hash) throw new HttpError(400, 'Redirect URIs cannot have a #fragment.');
  return url.href === String(u) ? url.href : String(u);
}

// Private, loopback and link-local addresses, which a metadata-document fetch must never reach.
function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const s = ip.toLowerCase();
  if (s.startsWith('::ffff:')) return isPrivate(s.slice(7));
  return s === '::' || s === '::1' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe8') || s.startsWith('fe9') || s.startsWith('fea') || s.startsWith('feb') || s.startsWith('ff');
}

/** Fetch a client ID metadata document: https only, public addresses only, small, quick. */
export async function fetchClientMetadata(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.port || net.isIP(u.hostname.replace(/^\[|\]$/g, ''))) throw new HttpError(400, 'A client ID URL must be https on a domain name.');
  const addrs = await dns.lookup(u.hostname, { all: true }).catch(() => []);
  const ok = addrs.find((a) => !isPrivate(a.address));
  if (!ok || addrs.some((a) => isPrivate(a.address))) throw new HttpError(400, 'That client ID URL does not resolve to a public address.');
  return new Promise((resolve, reject) => {
    // The connection goes to the address we checked, not a second lookup.
    const req = https.get(u, { timeout: 5000, headers: { accept: 'application/json' }, lookup: (h, o, cb) => o?.all ? cb(null, [ok]) : cb(null, ok.address, ok.family) }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new HttpError(400, `The client ID URL answered ${res.statusCode}.`)); }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; if (body.length > 20000) { req.destroy(); reject(new HttpError(400, 'The client metadata document is too large.')); } });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch { reject(new HttpError(400, 'The client metadata document is not JSON.')); } });
    });
    req.on('timeout', () => req.destroy(new HttpError(400, 'The client ID URL did not answer in time.')));
    req.on('error', (e) => reject(e instanceof HttpError ? e : new HttpError(400, `Could not fetch the client ID URL: ${e.message}`)));
  });
}

const CSS = `
.consent { max-width: 620px }
.consent h1 { font-size: clamp(30px, 5vw, 44px); margin: 14px 0 0 }
.consent .as { margin-top: 18px; color: var(--ink-2) }
.consent ul { list-style: none; padding: 0; margin: 28px 0 0; border-top: 2px solid var(--ink) }
.consent li { padding: 14px 0 14px 34px; border-bottom: 1px solid var(--hair); position: relative }
.consent li::before { content: "✓"; position: absolute; left: 4px; top: 13px; font-weight: 700 }
.consent li.no::before { content: "✕"; color: var(--mute) }
.consent .acts { display: flex; gap: 12px; margin-top: 30px; flex-wrap: wrap }
.consent .fine { margin-top: 22px; font-size: 14px }
`;

// A friendly name for the app asking, from its registration or its redirect address.
export function clientLabel(client, redirectUri = '') {
  const n = String(client?.name || '').trim().slice(0, 60);
  const uri = redirectUri || client?.redirect_uris?.[0] || '';
  const host = (() => { try { return new URL(uri).hostname; } catch { return ''; } })();
  if (/(^|\.)claude\.(ai|com)$/.test(host)) return 'Claude';
  if (/(^|\.)(chatgpt\.com|openai\.com)$/.test(host)) return 'ChatGPT';
  if (['localhost', '127.0.0.1', '[::1]'].includes(host)) return `${n || 'An app'} on this computer`;
  // Anyone can register a client and call it "Claude": the name is only trusted next to its real address.
  if (!host) return n || 'An AI app';
  return n && !/claude|chatgpt|openai|anthropic/i.test(n) ? `${n} (${host})` : host;
}

function consentPage(user, client, params, cfg) {
  const name = clientLabel(client, params.redirect_uri);
  const hidden = Object.entries(params).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
  const host = (() => { try { return new URL(params.redirect_uri).host; } catch { return ''; } })();
  return layout(`Connect ${name}`, `<div class="consent">
<span class="sh-label">Connect an AI app</span>
<h1>Let ${esc(name)} use your Shed?</h1>
<p class="as">You're signed in as <strong>${esc(user.email)}</strong>. ${esc(name)} will act as you.</p>
<ul>
  <li>Put pages and apps online for you, and update them when you ask</li>
  <li>Share them with the people you name, and change who can open them</li>
  <li>See your apps, and what people have entered in them (with who entered it, unless an app collects answers anonymously), so it can answer questions</li>
  <li>Add, change and remove entries in your apps, and delete apps, but only when you ask it to</li>
  <li class="no">It can't see your email inbox, your password, or apps nobody shared with you</li>
</ul>
<form method="post" action="/oauth/authorize" class="acts">${hidden}
  <button class="sh-btn" name="decision" value="allow">Allow</button>
  <button class="sh-btn is-quiet" name="decision" value="deny">Cancel</button>
</form>
<p class="fine sh-mute">After this you'll go back to ${esc(host || name)}. Disconnect any time on <a href="/connect">Connect AI apps</a>. Not you? <a href="/login?next=${encodeURIComponent('/oauth/authorize?' + new URLSearchParams(params))}">Use another email</a>.</p>
</div>`, user, { head: `<style>${CSS}</style>` });
}

/**
 * Routes for the authorization server. Returns a handler: (req, res, url, webUser) => true if it answered.
 * ctx: { store, cfg, origin, mcpUrl, html, json, send, redirect, readBody, limit, clientIp, tel, pages }
 */
export function createOAuth(ctx) {
  const { store, origin, mcpUrl, json, send, redirect, readBody, limit, clientIp, tel } = ctx;
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  const sendJson = (res, status, obj, extra = {}) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors, ...extra });
  const oauthError = (res, status, error, description) => sendJson(res, status, { error, error_description: description });

  const resourceMeta = () => ({
    resource: mcpUrl, authorization_servers: [origin], scopes_supported: SCOPES, bearer_methods_supported: ['header'],
    resource_name: 'Shed', resource_documentation: `${origin}/docs/ai-apps`,
  });
  const serverMeta = () => ({
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    scopes_supported: SCOPES,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${origin}/docs/ai-apps`,
  });

  // A client: registered here (DCR), or an https URL whose metadata document names it (CIMD).
  async function resolveClient(clientId, redirectUri) {
    let client = store.oauthClient(clientId);
    const isUrl = /^https:\/\//.test(clientId || '');
    if (isUrl && (!client || (redirectUri && !client.redirect_uris.some((r) => redirectMatches(r, redirectUri))) || Date.now() - client.created_at > 864e5)) {
      const doc = await fetchClientMetadata(clientId);
      if (doc.client_id !== clientId) throw new HttpError(400, 'The client metadata document names a different client_id.');
      const uris = (Array.isArray(doc.redirect_uris) ? doc.redirect_uris : []).map(checkRedirectUri);
      if (!uris.length) throw new HttpError(400, 'The client metadata document has no redirect_uris.');
      store.saveOAuthClient(clientId, String(doc.client_name || new URL(clientId).hostname).slice(0, 100), uris);
      client = store.oauthClient(clientId);
    }
    if (!client) throw new HttpError(400, 'Unknown client. Remove the connector and add it again.');
    if (redirectUri !== undefined && !client.redirect_uris.some((r) => redirectMatches(r, redirectUri))) throw new HttpError(400, 'That redirect address is not registered for this client.');
    return client;
  }

  const AUTH_PARAMS = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'];
  const pick = (src) => Object.fromEntries(AUTH_PARAMS.map((k) => [k, src.get(k)]).filter(([, v]) => v !== null && v !== undefined));
  const sameResource = (r) => !r || r.replace(/\/$/, '') === mcpUrl.replace(/\/$/, '') || r.replace(/\/$/, '') === origin;

  function finish(res, params, query) {
    const to = new URL(params.redirect_uri);
    for (const [k, v] of Object.entries({ ...query, ...(params.state ? { state: params.state } : {}), iss: origin })) to.searchParams.set(k, v);
    return redirect(res, to.href);
  }

  async function issueTokens(userId, clientId, scope) {
    const access = store.createSession(userId, 'mcp', clientId, ACCESS_TTL);
    const refresh = store.createSession(userId, 'mcp_refresh', clientId, REFRESH_TTL);
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: scope || 'shed' };
  }

  async function readForm(req) {
    const raw = (await readBody(req, 16 * 1024)).toString();
    if (String(req.headers['content-type'] || '').includes('application/json')) {
      try { return new URLSearchParams(Object.entries(JSON.parse(raw || '{}')).map(([k, v]) => [k, String(v)])); } catch { throw new HttpError(400, 'Body is not valid JSON.'); }
    }
    return new URLSearchParams(raw);
  }

  return async function handle(req, res, url, webUser) {
    const p = url.pathname, m = req.method;
    if (m === 'OPTIONS' && (p.startsWith('/.well-known/oauth') || p.startsWith('/oauth/'))) { send(res, 204, '', cors); return true; }

    if (m === 'GET' && (p === '/.well-known/oauth-protected-resource' || p === '/.well-known/oauth-protected-resource/mcp')) { sendJson(res, 200, resourceMeta(), { 'Cache-Control': 'public, max-age=3600' }); return true; }
    if (m === 'GET' && (p === '/.well-known/oauth-authorization-server' || p === '/.well-known/openid-configuration' || p === '/.well-known/oauth-authorization-server/mcp')) { sendJson(res, 200, serverMeta(), { 'Cache-Control': 'public, max-age=3600' }); return true; }

    if (p === '/oauth/register' && m === 'POST') {
      limit('oauth-register:' + clientIp(req), 30, 60 * 60e3, 'Too many registrations. Try again later.');
      let body;
      try { body = JSON.parse((await readBody(req, 16 * 1024)).toString() || '{}'); } catch { oauthError(res, 400, 'invalid_client_metadata', 'Body is not JSON.'); return true; }
      try {
        const uris = (Array.isArray(body.redirect_uris) ? body.redirect_uris : []).slice(0, 10).map(checkRedirectUri);
        if (!uris.length) throw new HttpError(400, 'redirect_uris is required.');
        const id = 'shed_' + token(18);
        const name = String(body.client_name || '').slice(0, 100) || clientLabel(null, uris[0]);
        store.saveOAuthClient(id, name, uris);
        sendJson(res, 201, { client_id: id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris,
          grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' });
      } catch (e) { if (!(e instanceof HttpError)) throw e; oauthError(res, 400, 'invalid_redirect_uri', e.message); }
      return true;
    }

    if (p === '/oauth/authorize' && (m === 'GET' || m === 'POST')) {
      const form = m === 'POST' ? new URLSearchParams((await readBody(req, 16 * 1024)).toString()) : url.searchParams;
      const params = pick(form);
      // Until the client and its redirect check out, errors are shown here, never sent to an unchecked address.
      let client;
      if (/^https:/.test(params.client_id || '') && !store.oauthClient(params.client_id)) limit('oauth-cimd:' + clientIp(req), 30, 10 * 60e3, 'Too many new connections. Try again in a few minutes.');
      try { client = await resolveClient(params.client_id, params.redirect_uri || ''); }
      catch (e) { if (!(e instanceof HttpError)) throw e; ctx.html(res, 400, ctx.pages.message(`This connection link isn't valid: ${e.message}`, '/connect', { linkText: 'How to connect an AI app' })); return true; }
      if (params.response_type !== 'code') { finish(res, params, { error: 'unsupported_response_type' }); return true; }
      if (!params.code_challenge || params.code_challenge_method !== 'S256') { finish(res, params, { error: 'invalid_request', error_description: 'PKCE with S256 is required.' }); return true; }
      if (!sameResource(params.resource)) { finish(res, params, { error: 'invalid_target', error_description: `This server only grants access to ${mcpUrl}` }); return true; }
      if (!webUser) { redirect(res, '/login?next=' + encodeURIComponent('/oauth/authorize?' + new URLSearchParams(params))); return true; }
      if (m === 'GET') { ctx.html(res, 200, consentPage(webUser, client, params, ctx.cfg)); return true; }
      // The decision. The session cookie is SameSite=Lax, so another site can't post this for someone.
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Approve the connection on Shed itself.');
      if (form.get('decision') !== 'allow') { finish(res, params, { error: 'access_denied' }); return true; }
      const code = store.createOAuthCode(client.client_id, webUser.id, params.redirect_uri, params.code_challenge, params.scope || 'shed');
      tel?.track('ai_connect', { user: webUser, meta: { client: clientLabel(client, params.redirect_uri) } });
      finish(res, params, { code });
      return true;
    }

    if (p === '/oauth/token' && m === 'POST') {
      limit('oauth-token:' + clientIp(req), 120, 60e3, 'Too many token requests.');
      const f = await readForm(req);
      const grant = f.get('grant_type');
      if (f.get('resource') && !sameResource(f.get('resource'))) { oauthError(res, 400, 'invalid_target', `This server only grants access to ${mcpUrl}`); return true; }
      if (grant === 'authorization_code') {
        const row = store.consumeOAuthCode(f.get('code'));
        if (!row) { oauthError(res, 400, 'invalid_grant', 'The code is unknown, used or expired.'); return true; }
        if ((f.get('client_id') && f.get('client_id') !== row.client_id) || !redirectMatches(row.redirect_uri, f.get('redirect_uri') || row.redirect_uri)) { oauthError(res, 400, 'invalid_grant', 'The code was issued to another client or redirect.'); return true; }
        const verifier = f.get('code_verifier') || '';
        const want = Buffer.from(row.challenge), got = Buffer.from(b64url(sha256(verifier)));
        if (verifier.length < 43 || want.length !== got.length || !timingSafeEqual(want, got)) { oauthError(res, 400, 'invalid_grant', 'PKCE verification failed.'); return true; }
        sendJson(res, 200, await issueTokens(row.user_id, row.client_id, row.scope));
        return true;
      }
      if (grant === 'refresh_token') {
        const r = store.consumeRefreshToken(f.get('refresh_token'));
        if (!r || (f.get('client_id') && f.get('client_id') !== r.client_id)) { oauthError(res, 400, 'invalid_grant', 'The refresh token is unknown, used or expired. Connect again.'); return true; }
        sendJson(res, 200, await issueTokens(r.user.id, r.client_id, 'shed'));
        return true;
      }
      oauthError(res, 400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
      return true;
    }

    if (p === '/oauth/revoke' && m === 'POST') {
      const f = await readForm(req);
      store.deleteSession(f.get('token'));
      send(res, 200, '', cors);
      return true;
    }
    return false;
  };
}
