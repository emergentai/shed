import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { createShed } from '../src/server.js';
import { filesFromChat, withSdk, slugFromTitle, reactPage } from '../src/wrap.js';
import { TOOLS } from '../src/remote.js';

// Shed as a connector in Claude and ChatGPT: OAuth, the hosted MCP endpoint, and paste-to-publish.
let shed, port, dataDir;
const HOST = 'shed.test', ORIGIN = `http://${HOST}`;
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  port = await freePort();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shed-ai-'));
  shed = createShed({ port, dataDir, baseUrl: ORIGIN, sendEmail: () => {}, log: () => {}, requestLog: false, site: true, freePlan: { apps: 3, deploy_mb: 5, records: 10000, data_mb: 10, versions: 5 } });
  await shed.listen(port, '127.0.0.1');
});
after(async () => { await shed.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

function req(method, p, { body, headers = {}, host = HOST, form } = {}) {
  return new Promise((resolve, reject) => {
    const data = form ? new URLSearchParams(form).toString() : body === undefined ? undefined : JSON.stringify(body);
    const type = form ? 'application/x-www-form-urlencoded' : 'application/json';
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { host, ...(data ? { 'content-type': type, 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => { let j = null; try { j = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, json: j }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const webCookie = (email) => `shed_session=${shed.store.createSession(shed.store.ensureUser(email).id, 'web')}`;
const pkce = () => { const verifier = randomBytes(32).toString('base64url'); return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }; };

async function register(redirect = CLAUDE, name = 'Claude') {
  const r = await req('POST', '/oauth/register', { body: { client_name: name, redirect_uris: [redirect], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'] } });
  assert.equal(r.status, 201, r.text);
  return r.json.client_id;
}

/** The whole dance: register, approve as email, swap the code. Returns the token response. */
async function connect(email, { redirect = CLAUDE } = {}) {
  const clientId = await register(redirect);
  const { verifier, challenge } = pkce();
  const params = { response_type: 'code', client_id: clientId, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', scope: 'shed offline_access', resource: `${ORIGIN}/mcp` };
  const cookie = webCookie(email);
  const page = await req('GET', '/oauth/authorize?' + new URLSearchParams(params), { headers: { cookie } });
  assert.equal(page.status, 200);
  const ok = await req('POST', '/oauth/authorize', { form: { ...params, decision: 'allow' }, headers: { cookie, 'sec-fetch-site': 'same-origin' } });
  assert.equal(ok.status, 302);
  const to = new URL(ok.headers.location);
  assert.equal(to.origin + to.pathname, redirect);
  const tok = await req('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: to.searchParams.get('code'), redirect_uri: redirect, client_id: clientId, code_verifier: verifier, resource: `${ORIGIN}/mcp` } });
  assert.equal(tok.status, 200, tok.text);
  return { ...tok.json, clientId, cookie };
}

let rpcId = 0;
async function rpc(tokenValue, method, params) {
  const r = await req('POST', '/mcp', { body: { jsonrpc: '2.0', id: ++rpcId, method, params }, headers: { authorization: `Bearer ${tokenValue}`, accept: 'application/json, text/event-stream' } });
  assert.equal(r.status, 200, r.text);
  return r.json.result;
}
const tool = async (t, name, args) => {
  const r = await rpc(t, 'tools/call', { name, arguments: args });
  return { text: r.content[0].text, isError: !!r.isError };
};

test('the MCP endpoint asks for sign-in the way Claude and ChatGPT discover OAuth', async () => {
  const r = await req('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} } });
  assert.equal(r.status, 401);
  assert.match(r.headers['www-authenticate'], new RegExp(`^Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`));
  const prm = (await req('GET', '/.well-known/oauth-protected-resource')).json;
  assert.equal(prm.resource, `${ORIGIN}/mcp`);
  assert.deepEqual(prm.authorization_servers, [ORIGIN]);
  assert.deepEqual((await req('GET', '/.well-known/oauth-protected-resource/mcp')).json, prm);
  const as = (await req('GET', '/.well-known/oauth-authorization-server')).json;
  assert.equal(as.issuer, ORIGIN);
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.ok(as.registration_endpoint && as.client_id_metadata_document_supported && as.authorization_response_iss_parameter_supported);
  assert.ok(as.token_endpoint_auth_methods_supported.includes('none'));
  assert.ok(as.scopes_supported.includes('offline_access'));
  // GET has no stream to offer.
  assert.equal((await req('GET', '/mcp')).status, 405);
});

test('approving a connection: sign-in first, a consent page that names the app, then a code with state and iss', async () => {
  const clientId = await register();
  const { challenge } = pkce();
  const params = { response_type: 'code', client_id: clientId, redirect_uri: CLAUDE, code_challenge: challenge, code_challenge_method: 'S256', state: 's1' };
  const anon = await req('GET', '/oauth/authorize?' + new URLSearchParams(params));
  assert.equal(anon.status, 302);
  assert.match(anon.headers.location, /^\/login\?next=%2Foauth%2Fauthorize%3F/);
  const cookie = webCookie('ana@acme.com');
  const page = await req('GET', '/oauth/authorize?' + new URLSearchParams(params), { headers: { cookie } });
  assert.match(page.text, /Let Claude use your Shed\?/);
  assert.match(page.text, /ana@acme\.com/);
  const no = await req('POST', '/oauth/authorize', { form: { ...params, decision: 'deny' }, headers: { cookie } });
  const to = new URL(no.headers.location);
  assert.equal(to.searchParams.get('error'), 'access_denied');
  assert.equal(to.searchParams.get('state'), 's1');
  assert.equal(to.searchParams.get('iss'), ORIGIN);
  // Another site can't post the approval.
  assert.equal((await req('POST', '/oauth/authorize', { form: { ...params, decision: 'allow' }, headers: { cookie, 'sec-fetch-site': 'cross-site' } })).status, 403);
});

test('a bad client or redirect is shown on Shed, never redirected to', async () => {
  const clientId = await register();
  const { challenge } = pkce();
  const base = { response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256' };
  const wrongRedirect = await req('GET', '/oauth/authorize?' + new URLSearchParams({ ...base, client_id: clientId, redirect_uri: 'https://evil.example/cb' }));
  assert.equal(wrongRedirect.status, 400);
  assert.equal(wrongRedirect.headers.location, undefined);
  const unknown = await req('GET', '/oauth/authorize?' + new URLSearchParams({ ...base, client_id: 'nope', redirect_uri: CLAUDE }));
  assert.equal(unknown.status, 400);
  // Client ID metadata documents are only fetched from public https hosts.
  const cimd = await req('GET', '/oauth/authorize?' + new URLSearchParams({ ...base, client_id: 'https://127.0.0.1/client.json', redirect_uri: CLAUDE }));
  assert.equal(cimd.status, 400);
  assert.match(cimd.text, /https on a domain name/);
  // Registration refuses non-https redirects, except loopback.
  assert.equal((await req('POST', '/oauth/register', { body: { redirect_uris: ['http://evil.example/cb'] } })).status, 400);
  assert.equal((await req('POST', '/oauth/register', { body: { redirect_uris: ['http://localhost:3000/callback'] } })).status, 201);
});

test('the code needs the right PKCE verifier, works once, and refresh tokens rotate', async () => {
  const clientId = await register();
  const { verifier, challenge } = pkce();
  const params = { response_type: 'code', client_id: clientId, redirect_uri: CLAUDE, code_challenge: challenge, code_challenge_method: 'S256' };
  const cookie = webCookie('pk@acme.com');
  const ok = await req('POST', '/oauth/authorize', { form: { ...params, decision: 'allow' }, headers: { cookie } });
  const code = new URL(ok.headers.location).searchParams.get('code');
  const bad = await req('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, redirect_uri: CLAUDE, client_id: clientId, code_verifier: pkce().verifier } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error, 'invalid_grant');
  // The failed try used the code up.
  const again = await req('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, redirect_uri: CLAUDE, client_id: clientId, code_verifier: verifier } });
  assert.equal(again.json.error, 'invalid_grant');

  const t = await connect('pk@acme.com');
  assert.equal(t.token_type, 'Bearer');
  assert.equal(t.expires_in, 3600);
  const r1 = await req('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.clientId } });
  assert.equal(r1.status, 200);
  assert.notEqual(r1.json.refresh_token, t.refresh_token);
  const reused = await req('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.refresh_token } });
  assert.equal(reused.json.error, 'invalid_grant');
  assert.match((await rpc(r1.json.access_token, 'tools/call', { name: 'my_account', arguments: {} })).content[0].text, /pk@acme\.com/);
});

test('every tool has a title and read/write hints, and read-only tools say so', async () => {
  for (const t of TOOLS) {
    assert.ok(t.name.length <= 64 && t.title && t.annotations, t.name);
    assert.equal(typeof t.annotations.readOnlyHint, 'boolean', t.name);
    assert.equal(typeof t.annotations.destructiveHint, 'boolean', t.name);
  }
  // App directories (Claude's, ChatGPT's) want every hint explicit, and destructive for anything that
  // deletes, overwrites or takes access away, even when it can be undone.
  for (const t of TOOLS) assert.equal(typeof t.annotations.openWorldHint, 'boolean', t.name);
  for (const n of ['delete_app', 'remove_entries', 'update_app', 'share_app', 'restore_version', 'update_entry']) assert.ok(TOOLS.find((t) => t.name === n).annotations.destructiveHint, n);
  for (const n of ['publish_app', 'add_entries', 'copy_app']) assert.equal(TOOLS.find((t) => t.name === n).annotations.destructiveHint, false, n);
  assert.ok(!TOOLS.find((t) => t.name === 'publish_app').inputSchema.properties.app, 'publish_app never takes an existing app');
  // Anything that changes what other people see in a shared app reaches beyond the user's own account,
  // so it's open-world (OpenAI's scan flags it otherwise). Reads and private copies aren't.
  for (const n of ['publish_app', 'update_app', 'share_app', 'add_entries', 'update_entry', 'remove_entries', 'restore_version', 'delete_app']) assert.equal(TOOLS.find((t) => t.name === n).annotations.openWorldHint, true, n);
  for (const n of ['copy_app', 'list_apps', 'find_data', 'get_app', 'get_app_code', 'get_app_data', 'my_account']) assert.equal(TOOLS.find((t) => t.name === n).annotations.openWorldHint, false, n);
  for (const n of ['list_apps', 'find_data', 'get_app', 'get_app_code', 'get_app_data', 'my_account']) assert.ok(TOOLS.find((t) => t.name === n).annotations.readOnlyHint, n);
});

test('from a chat: publish a page, share it, read its data, change it, undo, delete', async () => {
  const { access_token: t } = await connect('maya@acme.com');
  const init = await rpc(t, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-ai', version: '1' } });
  assert.equal(init.protocolVersion, '2025-06-18');
  assert.match(init.instructions, /never mention terminals/);
  assert.equal((await rpc(t, 'tools/list')).tools.length, TOOLS.length);

  const pub = await tool(t, 'publish_app', { title: 'Beach clean-up sign-up', html: '<!DOCTYPE html><html><head><title>x</title></head><body><h1>Sign up</h1><script>shed.db("names")</script></body></html>' });
  assert.ok(!pub.isError, pub.text);
  assert.match(pub.text, /Published "Beach clean-up sign-up": http:\/\/beach-clean-up-sign-up\.shed\.test\//);
  assert.match(pub.text, /only the user can open it/);
  // The SDK was added, since the page uses it.
  const idx = fs.readFileSync(path.join(dataDir, 'apps', 'beach-clean-up-sign-up', 'v1', 'index.html'), 'utf8');
  assert.match(idx, /<head><script src="\/_shed\/sdk.js"><\/script>/);

  // Same title again makes a second app; it never overwrites the first.
  const dup = await tool(t, 'publish_app', { title: 'Beach clean-up sign-up', html: '<p>two</p>' });
  assert.match(dup.text, /beach-clean-up-sign-up-2\.shed\.test/);

  const share = await tool(t, 'share_app', { app: 'beach-clean-up-sign-up', add: [{ email: 'sam@acme.com', can: 'edit' }], anyone_with_link: 'view' });
  assert.ok(!share.isError, share.text);
  assert.match(share.text, /sam@acme\.com \(can edit\)/);
  assert.match(share.text, /anyone with the link can view/);
  assert.match(share.text, /Invite emails sent to sam@acme\.com|Couldn't email sam@acme\.com/);
  const app = shed.store.app('beach-clean-up-sign-up');
  assert.equal(app.public_role, 'viewer');

  shed.store.putRecord('beach-clean-up-sign-up', 'names', 'a1', { name: 'Sam', day: 'Saturday' }, 'sam@acme.com');
  const data = await tool(t, 'get_app_data', { app: 'beach-clean-up-sign-up' });
  assert.match(data.text, /Collection "names": 1 entry/);
  assert.match(data.text, /"name":"Sam".*"by":"sam@acme\.com"/);

  const code = await tool(t, 'get_app_code', { app: 'beach-clean-up-sign-up' });
  assert.match(code.text, /--- index\.html ---[\s\S]*<h1>Sign up<\/h1>/);
  // publish_app only ever makes a new app; changing one is update_app, which the AI app treats as destructive.
  const wrongTool = await tool(t, 'publish_app', { app: 'beach-clean-up-sign-up', title: 'Beach clean-up sign-up', html: '<h1>Sign up v2</h1>' });
  assert.ok(wrongTool.isError);
  assert.match(wrongTool.text, /use update_app/);
  assert.equal(shed.store.app('beach-clean-up-sign-up').current_version, 1);
  const noName = await tool(t, 'update_app', { title: 'Beach clean-up sign-up', html: '<h1>Sign up v2</h1>' });
  assert.ok(noName.isError);
  const upd = await tool(t, 'update_app', { app: 'beach-clean-up-sign-up', title: 'Beach clean-up sign-up', html: '<h1>Sign up v2</h1>' });
  assert.match(upd.text, /Updated [\s\S]* version 2/);
  const back = await tool(t, 'restore_version', { app: 'beach-clean-up-sign-up', version: 1 });
  assert.match(back.text, /back to version 1/);
  assert.equal(shed.store.app('beach-clean-up-sign-up').current_version, 1);

  const info = await tool(t, 'get_app', { app: 'beach-clean-up-sign-up' });
  assert.match(info.text, /v2 .*v1 .*\(live\)/);
  assert.match((await tool(t, 'list_apps', {})).text, /beach-clean-up-sign-up-2/);

  const noConfirm = await tool(t, 'delete_app', { app: 'beach-clean-up-sign-up-2', confirm: 'yes' });
  assert.ok(noConfirm.isError);
  const del = await tool(t, 'delete_app', { app: 'beach-clean-up-sign-up-2', confirm: 'beach-clean-up-sign-up-2' });
  assert.match(del.text, /Deleted beach-clean-up-sign-up-2/);
  assert.equal(shed.store.app('beach-clean-up-sign-up-2'), undefined);
});

test('a React component (a Claude artifact) publishes as a page, and comes back as the component', async () => {
  const { access_token: t } = await connect('rex@acme.com');
  const jsx = "import { useState } from 'react';\nimport { Heart } from 'lucide-react';\nexport default function Counter() { const [n, setN] = useState(0); return <button className=\"p-4\" onClick={() => setN(n + 1)}><Heart /> {n} </button>; }\n// </script> stays inside";
  const pub = await tool(t, 'publish_app', { title: 'Kudos counter', react: jsx });
  assert.ok(!pub.isError, pub.text);
  const idx = fs.readFileSync(path.join(dataDir, 'apps', 'kudos-counter', 'v1', 'index.html'), 'utf8');
  assert.match(idx, /<script type="importmap">/);
  assert.match(idx, /cdn\.tailwindcss\.com/);
  assert.ok(!idx.includes('// </script> stays'), 'the component cannot close the script tag');
  const code = await tool(t, 'get_app_code', { app: 'kudos-counter' });
  assert.match(code.text, /published from a React component/);
  assert.ok(code.text.includes(jsx));
  // shadcn/ui works as it is; a file from someone's own project doesn't.
  const shadcn = await tool(t, 'publish_app', { title: 'Card', react: "import { Card } from '@/components/ui/card';\nexport default () => <Card/>;" });
  assert.ok(!shadcn.isError, shadcn.text);
  const own = await tool(t, 'publish_app', { title: 'Mine', react: "import { Thing } from '@/components/thing';\nexport default () => <Thing/>;" });
  assert.ok(own.isError);
  assert.match(own.text, /@\/components\/thing/);
});

test('a connector can only reach apps its person can, and owners-only actions stay with owners', async () => {
  const { access_token: owner } = await connect('olga@acme.com');
  await tool(owner, 'publish_app', { title: 'Olga budget', html: '<p>secret</p>' });
  const { access_token: other } = await connect('ivan@acme.com');
  const peek = await tool(other, 'get_app_code', { app: 'olga-budget' });
  assert.ok(peek.isError);
  assert.match(peek.text, /no app called "olga-budget"/);
  const take = await tool(other, 'update_app', { app: 'olga-budget', title: 'mine', html: '<p>x</p>' });
  assert.ok(take.isError);
  await tool(owner, 'share_app', { app: 'olga-budget', add: [{ email: 'ivan@acme.com', can: 'view' }], invite: false });
  assert.ok(!(await tool(other, 'get_app', { app: 'olga-budget' })).isError);
  const edit = await tool(other, 'update_app', { app: 'olga-budget', title: 'x', html: '<p>x</p>' });
  assert.match(edit.text, /Only an owner/);
});

test('disconnecting from /connect stops the connector at once', async () => {
  const c = await connect('dee@acme.com');
  const list = await req('GET', '/api/connections', { headers: { cookie: c.cookie, 'x-shed-csrf': '1' } });
  assert.equal(list.json.connections.length, 1);
  assert.equal(list.json.connections[0].name, 'Claude');
  const page = await req('GET', '/connect', { headers: { cookie: c.cookie } });
  assert.match(page.text, /data-disconnect=/);
  const del = await req('DELETE', '/api/connections/' + encodeURIComponent(c.clientId), { headers: { cookie: c.cookie, 'x-shed-csrf': '1' } });
  assert.equal(del.status, 200);
  const r = await req('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: { authorization: `Bearer ${c.access_token}` } });
  assert.equal(r.status, 401);
  assert.match(r.headers['www-authenticate'], /error="invalid_token"/);
  const refresh = await req('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: c.refresh_token } });
  assert.equal(refresh.json.error, 'invalid_grant');
});

test('paste it in is gone: old links go to the connector page, and its API is closed', async () => {
  const cookie = webCookie('pat@gmail.com');
  const r = await req('GET', '/new', { headers: { cookie } });
  assert.equal(r.status, 302);
  assert.equal(r.headers.location, '/connect');
  assert.equal((await req('POST', '/api/publish', { body: { title: 'x', html: '<p>x</p>' }, headers: { cookie, 'x-shed-csrf': '1' } })).status, 404);
  for (const page of ['/', '/connect', '/start']) assert.doesNotMatch((await req('GET', page, { headers: { cookie } })).text, /href="\/new/, page);
});

test('copy_app: anyone who can open an app gets their own copy, with its rules and none of its data', async () => {
  const { access_token: owner } = await connect('maker@studio.test');
  const take = '<!DOCTYPE html><html><head><title>Client intake</title></head><body><h1>Intake</h1></body></html>';
  const pub = await tool(owner, 'publish_app', { title: 'Demo shelf', html: '<h1>All demos</h1>', files: [{ path: 'intake/index.html', content: '<script src="../rail.js"></script><h1>Intake with the demo bar</h1>' }, { path: 'intake/app.html', content: take }, { path: 'notes/index.html', content: '<h1>Notes</h1>' }, { path: 'notes/style.css', content: 'h1{color:red}' }], privacy: { intake: 'private' } });
  assert.equal(pub.isError, false, pub.text);
  const slug = pub.text.match(/https?:\/\/([a-z0-9-]+)\./)[1];
  const { access_token: other } = await connect('kim@elsewhere.test');
  // Private until shared: a stranger can't copy it.
  assert.equal((await tool(other, 'copy_app', { link: `http://${slug}.${HOST}/intake/` })).isError, true);
  await tool(owner, 'share_app', { app: slug, anyone_with_link: 'view' });
  // A folder with app.html gives exactly that page, named from its title, with the source app's rules.
  const c = await tool(other, 'copy_app', { link: `${slug}.${HOST}/intake/` });
  assert.equal(c.isError, false, c.text);
  assert.match(c.text, /Made "Client intake"/);
  const mine = c.text.match(/https?:\/\/([a-z0-9-]+)\./)[1];
  const app = shed.store.app(mine);
  assert.equal(shed.store.roleFor(app, shed.store.ensureUser('kim@elsewhere.test')), 'owner');
  assert.deepEqual(JSON.parse(app.rules), { intake: 'private' });
  assert.equal(shed.store.countRecords(mine), 0);
  const code = await tool(other, 'get_app_code', { app: mine });
  assert.match(code.text, /<h1>Intake<\/h1>/);
  assert.doesNotMatch(code.text, /rail\.js|All demos/);
  // A folder without app.html: its files, all of them.
  const n = await tool(other, 'copy_app', { link: `http://${slug}.${HOST}/notes/index.html`, title: 'My notes' });
  assert.equal(n.isError, false, n.text);
  const notes = await tool(other, 'get_app_code', { app: n.text.match(/https?:\/\/([a-z0-9-]+)\./)[1] });
  assert.match(notes.text, /style\.css/);
  // Not a Shed app, or a path that climbs out: refused.
  assert.equal((await tool(other, 'copy_app', { link: 'https://example.com/' })).isError, true);
  assert.equal((await tool(other, 'copy_app', { link: `http://${slug}.${HOST}/nothing-here/` })).isError, true);
});

test('a chat app with a reserved title gets another address', async () => {
  const { access_token: t } = await connect('quiz@gmail.com');
  const pub = await tool(t, 'publish_app', { title: 'Status', html: '<p>ok</p>' });
  assert.equal(pub.isError, false, pub.text);
  assert.match(pub.text, /status-app/);
});

test('onboarding pages point people in chats at the connector', async () => {
  assert.match((await req('GET', '/connect')).text, /http:\/\/shed\.test\/mcp/);
  assert.match((await req('GET', '/')).text, /href="\/connect">Connect Claude or ChatGPT</);
  assert.match((await req('GET', '/start')).text, /href="\/connect">Connect your AI</);
  const dash = await req('GET', '/', { headers: { cookie: webCookie('new@acme.com') } });
  assert.match(dash.text, /Connect your AI</);
  assert.match((await req('GET', '/docs/ai-apps')).text, /Add custom connector/);
  assert.equal((await req('GET', '/_shed/storage.js', { host: 'any.shed.test' })).status, 200);
});

test('chat content becomes files: pages get the SDK when they need it, fragments get a page', () => {
  assert.equal(withSdk('<html><head></head><body>hi</body></html>'), '<html><head></head><body>hi</body></html>');
  assert.match(withSdk('<html><head></head><body><script>window.storage.get("k", true)</script></body></html>'), /<head><script src="\/_shed\/sdk.js"><\/script><script src="\/_shed\/storage.js"><\/script>/);
  const [f] = filesFromChat({ html: '<h1>Hello</h1>', title: 'Hi <there>' });
  const page = Buffer.from(f.data, 'base64').toString();
  assert.match(page, /^<!DOCTYPE html>/);
  assert.match(page, /<title>Hi &lt;there&gt;<\/title>/);
  assert.throws(() => filesFromChat({ html: '<p>', react: 'x' }), /not both/);
  assert.throws(() => filesFromChat({}), /Nothing to publish/);
  assert.equal(slugFromTitle('Team Lunch Poll!'), 'team-lunch-poll');
  assert.equal(slugFromTitle('Café crème'), 'cafe-creme');
  assert.equal(slugFromTitle('!!!'), 'my-app');
  assert.match(reactPage('export default () => null', 'T'), /id="shed-source">"export default/);
});

test('signing in from the connect window: it waits while the email link is opened in another tab', async () => {
  const next = '/oauth/authorize?client_id=x&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback';
  const page = await req('GET', '/login?next=' + encodeURIComponent(next));
  assert.match(page.text, /Sign in to connect your AI app\./);
  let link;
  shed.cfg.sendEmail = ({ link: l }) => { link = l; };
  const sent = await req('POST', '/login', { form: { email: 'wait@acme.com', next } });
  assert.match(sent.text, /Keep this window open/);
  assert.match(sent.text, /\/login\/status/);
  assert.deepEqual((await req('GET', '/login/status')).json, { signed_in: false });
  const t = new URL(link).searchParams.get('token');
  const v = await req('POST', '/login/verify', { form: { token: t, next } });
  assert.equal(v.status, 200);
  assert.match(v.text, /Go back to your chat app/);
  const cookie = v.headers['set-cookie'][0].split(';')[0];
  assert.deepEqual((await req('GET', '/login/status', { headers: { cookie } })).json, { signed_in: true });
});

test('a client can call itself Claude, but only Claude\'s own address is shown as Claude', async () => {
  const { clientLabel } = await import('../src/oauth.js');
  assert.equal(clientLabel({ name: 'Claude' }, CLAUDE), 'Claude');
  assert.equal(clientLabel({ name: 'whatever' }, 'https://chatgpt.com/connector_platform_oauth_redirect'), 'ChatGPT');
  assert.equal(clientLabel({ name: 'Claude' }, 'https://evil.example/cb'), 'evil.example');
  assert.equal(clientLabel({ name: 'Notes bot' }, 'https://notes.example/cb'), 'Notes bot (notes.example)');
  assert.equal(clientLabel({ name: 'Claude Code' }, 'http://localhost:4545/callback'), 'Claude Code on this computer');
  const id = await register('https://evil.example/cb', 'Claude');
  const page = await req('GET', '/oauth/authorize?' + new URLSearchParams({ response_type: 'code', client_id: id, redirect_uri: 'https://evil.example/cb', code_challenge: pkce().challenge, code_challenge_method: 'S256' }), { headers: { cookie: webCookie('phish@acme.com') } });
  assert.match(page.text, /Let evil\.example use your Shed\?/);
});

test('privacy: private entries are each person\'s own, anonymous ones only the owner\'s and without names', async () => {
  const { access_token: t } = await connect('hr@bramble.test');
  const pub = await tool(t, 'publish_app', { title: 'Pulse', html: '<script>shed.db("answers")</script>', privacy: { answers: 'anonymous', signups: 'private' } });
  assert.match(pub.text, /"answers" is anonymous/);
  await tool(t, 'share_app', { app: 'pulse', add: [{ email: 'kim@bramble.test', can: 'edit' }, { email: 'raj@bramble.test', can: 'edit' }], invite: false });
  const appCookie = (email) => `shed_app=${shed.store.createSession(shed.store.ensureUser(email).id, 'app', 'pulse')}`;
  const as = (email, method, p, body) => req(method, '/_shed/db/' + p, { host: 'pulse.shed.test', body, headers: { cookie: appCookie(email), 'x-shed': '1' } });
  assert.equal((await as('kim@bramble.test', 'POST', 'answers', { score: 4 })).status, 201);
  assert.equal((await as('raj@bramble.test', 'POST', 'answers', { score: 2, text: 'deadlines' })).status, 201);
  assert.equal((await as('kim@bramble.test', 'POST', 'signups', { slot: 'am' })).status, 201);
  assert.equal((await as('raj@bramble.test', 'POST', 'signups', { slot: 'pm' })).status, 201);
  // Colleagues: no anonymous answers at all, and only their own sign-up.
  assert.deepEqual((await as('kim@bramble.test', 'GET', 'answers')).json.records, []);
  const kimSignups = (await as('kim@bramble.test', 'GET', 'signups')).json.records;
  assert.deepEqual(kimSignups.map((r) => r.slot), ['am']);
  const rajId = (await as('raj@bramble.test', 'GET', 'signups')).json.records[0].id;
  assert.equal((await as('kim@bramble.test', 'GET', 'signups/' + rajId)).status, 404);
  assert.equal((await as('kim@bramble.test', 'PUT', 'signups/' + rajId, { slot: 'hijack' })).status, 403);
  // The owner sees everything; anonymous answers carry no email anywhere.
  const owner = await tool(t, 'get_app_data', { app: 'pulse' });
  assert.match(owner.text, /"score":2/);
  assert.doesNotMatch(owner.text, /"by":"(kim|raj)@bramble\.test".*"score"/);
  assert.equal(shed.store.appDb('pulse').prepare("SELECT COUNT(*) AS n FROM records WHERE collection = 'answers' AND created_by IS NOT NULL").get().n, 0);
  // And a colleague's own connector can't read past the rules either.
  const { access_token: kim } = await connect('kim@bramble.test');
  const kd = await tool(kim, 'get_app_data', { app: 'pulse' });
  assert.doesNotMatch(kd.text, /deadlines|"pm"/);
  assert.match(kd.text, /visible only to the app's owner/);
});

test('owners remove one entry, from the settings page or from a chat', async () => {
  const c = await connect('rosa@maple.test');
  await tool(c.access_token, 'publish_app', { title: 'Bake sale', html: '<p>x</p>' });
  shed.store.putRecord('bake-sale', 'slots', 's1', { name: 'Dan' }, null);
  shed.store.putRecord('bake-sale', 'slots', 's2', { name: 'Dan' }, null);
  const list = await req('GET', '/api/apps/bake-sale/entries', { headers: { cookie: c.cookie, 'x-shed-csrf': '1' } });
  assert.equal(list.json.collections[0].count, 2);
  assert.equal((await req('DELETE', '/api/apps/bake-sale/entries/slots/s1', { headers: { cookie: c.cookie, 'x-shed-csrf': '1' } })).status, 200);
  const r = await tool(c.access_token, 'remove_entries', { app: 'bake-sale', collection: 'slots', ids: ['s2', 'nope'] });
  assert.match(r.text, /Removed 1 entry .*Not found: nope/);
  assert.equal(shed.store.countRecords('bake-sale'), 0);
  // Someone else can't.
  const other = webCookie('dan@maple.test');
  assert.equal((await req('DELETE', '/api/apps/bake-sale/entries/slots/s1', { headers: { cookie: other, 'x-shed-csrf': '1' } })).status, 404);
});

test('the sign-in email has a code to type into the waiting window', async () => {
  let mail;
  shed.cfg.sendEmail = (m) => { mail = m; };
  const next = '/oauth/authorize?client_id=x';
  const sent = await req('POST', '/login', { form: { email: 'theo@walkers.test', next } });
  assert.match(sent.text, /Code from the email/);
  assert.match(mail.subject, /^Sign in to Shed: \d{3} \d{3}$/);
  assert.match(mail.text, /Or type this code/);
  const bad = await req('POST', '/login/code', { form: { email: 'theo@walkers.test', code: '000000' === mail.code ? '111111' : '000000', next } });
  assert.equal(bad.status, 400);
  assert.match(bad.text, /didn&#39;t work/);
  const ok = await req('POST', '/login/code', { form: { email: 'theo@walkers.test', code: mail.code.slice(0, 3) + ' ' + mail.code.slice(3), next } });
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.location, next);
  assert.match(ok.headers['set-cookie'][0], /^shed_session=/);
  // Used once.
  assert.equal((await req('POST', '/login/code', { form: { email: 'theo@walkers.test', code: mail.code, next } })).status, 400);
});

test('a page that saves in the browser can share what it saves', () => {
  const [f] = filesFromChat({ html: '<html><head></head><body><script>localStorage.setItem("a","b")</script></body></html>', shareSaved: true });
  assert.match(Buffer.from(f.data, 'base64').toString(), /<head><script src="\/_shed\/sdk.js"><\/script><script src="\/_shed\/shared-storage.js"><\/script>/);
});

test('teams from a chat: publish or copy into a team the user is on, and the whole team can use it', async () => {
  const store = shed.store;
  store.createTeam('crew', 'Crew', store.ensureUser('tia@crew.io'), 'tia@crew.io');
  store.setTeamMember('crew', 'max@crew.io', 'member');
  const { access_token: tia } = await connect('tia@crew.io');
  const { access_token: max } = await connect('max@crew.io');
  const { access_token: out } = await connect('oz@else.io');

  const acct = await tool(tia, 'my_account', {});
  assert.match(acct.text, /Team Crew \("crew", admin\).*team "crew"/);

  // Their own plan is full: a personal app is refused, with the team named, and the team takes it.
  for (const t of ['Tia one', 'Tia two', 'Tia three']) assert.ok(!(await tool(tia, 'publish_app', { title: t, html: '<p>x</p>' })).isError);
  const full = await tool(tia, 'publish_app', { title: 'Crew rota', html: '<p>x</p>' });
  assert.ok(full.isError);
  assert.match(full.text, /team "crew"/);
  const pub = await tool(tia, 'publish_app', { title: 'Crew rota', html: '<script src="/_shed/sdk.js"></script><p>rota</p>', team: 'Crew' });
  assert.ok(!pub.isError, pub.text);
  assert.match(pub.text, /in the team Crew: http:\/\/crew-rota\./);
  assert.match(pub.text, /Everyone on Crew can open and edit it/);
  assert.equal(store.app('crew-rota').team_slug, 'crew');

  // A teammate can open it and add to it; someone outside the team can't see it.
  assert.ok(!(await tool(max, 'get_app', { app: 'crew-rota' })).isError);
  assert.ok(!(await tool(max, 'add_entries', { app: 'crew-rota', collection: 'shifts', records: [{ who: 'Max' }] })).isError);
  assert.ok((await tool(out, 'get_app', { app: 'crew-rota' })).isError);

  // The team's access can be narrowed from the chat.
  const narrow = await tool(tia, 'share_app', { app: 'crew-rota', team: 'view' });
  assert.match(narrow.text, /team crew can view/i);
  assert.ok((await tool(max, 'add_entries', { app: 'crew-rota', collection: 'shifts', records: [{ who: 'Max' }] })).isError);

  // Not a team of theirs, not on update, not for a personal app.
  assert.match((await tool(out, 'publish_app', { title: 'Sneak', html: '<p>x</p>', team: 'crew' })).text, /isn't on any team/);
  assert.match((await tool(max, 'publish_app', { title: 'Typo', html: '<p>x</p>', team: 'crw' })).text, /Their teams: Crew \("crew"\)/);
  assert.match((await tool(tia, 'update_app', { app: 'crew-rota', title: 'x', html: '<p>x</p>', team: 'crew' })).text, /keeps the app where it is/);
  assert.match((await tool(max, 'share_app', { app: (await tool(max, 'publish_app', { title: 'Max own', html: '<p>x</p>' })).text.match(/\/\/([a-z0-9-]+)\./)[1], team: 'edit' })).text, /isn't in a team/);

  // copy_app into the team.
  const copy = await tool(max, 'copy_app', { link: pub.text.match(/http:\/\/\S+/)[0], title: 'Crew rota two', team: 'crew' });
  assert.ok(!copy.isError, copy.text);
  assert.match(copy.text, /a copy in the team Crew/);
  assert.equal(store.app('crew-rota-two').team_slug, 'crew');
});

test('out of room in a chat: the AI hears which apps are there and what to offer, with no commands and no pricing', async () => {
  const t = shed.store.createSession(shed.store.ensureUser('full@acme.com').id, 'mcp');
  for (const title of ['One', 'Two', 'Three']) assert.ok(!(await tool(t, 'publish_app', { title, html: '<!doctype html><h1>hi</h1>' })).isError);
  const r = await tool(t, 'publish_app', { title: 'Four', html: '<!doctype html><h1>hi</h1>' });
  assert.ok(r.isError);
  assert.match(r.text, /plan includes 3 apps, and they have 3: .*one/);
  assert.doesNotMatch(r.text, /npx|https?:|upgrade|pricing|--/i);
});

test('what the user already has: a chat sees the data other apps hold, and only what a new app could really use', async () => {
  const store = shed.store;
  store.createTeam('yard', 'Yard', store.ensureUser('ida@yard.io'), 'ida@yard.io');
  store.setTeamMember('yard', 'bo@yard.io', 'member');
  const { access_token: ida } = await connect('ida@yard.io');
  const { access_token: bo } = await connect('bo@yard.io');
  const { access_token: out } = await connect('zed@else.io');
  const page = '<script src="/_shed/sdk.js"></script><p>x</p>';

  assert.match((await tool(ida, 'find_data', {})).text, /no data yet/i);

  await tool(ida, 'publish_app', { title: 'Yard jobs', html: page, team: 'yard', privacy: { complaints: 'anonymous', timesheets: 'private' } });
  await tool(ida, 'add_entries', { app: 'yard-jobs', collection: 'clients', records: [{ name: 'Acme', email: 'secret@acme.com' }, { name: 'Birch' }] });
  await tool(ida, 'add_entries', { app: 'yard-jobs', collection: 'timesheets', records: [{ hours: 4 }] });
  store.putRecord('yard-jobs', 'complaints', 'c1', { text: 'x' }, null);
  const mine = await tool(ida, 'publish_app', { title: 'Ida private list', html: page });
  const own = mine.text.match(/\/\/([a-z0-9-]+)\./)[1];
  await tool(ida, 'add_entries', { app: own, collection: 'wishes', records: [{ item: 'boat' }] });

  // Names, counts and fields, with the line of code that uses them. Never what people entered.
  const f = await tool(ida, 'find_data', { team: 'yard' });
  assert.ok(!f.isError, f.text);
  assert.match(f.text, /"clients": 2 entries/);
  assert.match(f.text, /name \(text, 2\/2\)/);
  assert.match(f.text, /shed\.db\('clients', \{ app: 'yard-jobs' \}\)/);
  assert.doesNotMatch(f.text, /Acme|Birch|secret@/);
  // Her own app is usable from a team app she makes, but the team can't open it, and the chat is told.
  assert.match(f.text, new RegExp(`${own}[^\\n]*not in Yard`));

  // A teammate sees the team's data, not her personal app, and not how many private entries others have.
  const b = await tool(bo, 'find_data', { team: 'yard' });
  assert.match(b.text, /"clients": 2 entries/);
  assert.doesNotMatch(b.text, /wishes|boat/);
  assert.match(b.text, /"timesheets": private/);
  assert.doesNotMatch(b.text, /hours/);
  // For an app of his own, the team's apps aren't connected (he made none of them), so they aren't offered.
  assert.doesNotMatch((await tool(bo, 'find_data', {})).text, /clients/);
  assert.match((await tool(out, 'find_data', { team: 'yard' })).text, /isn't on any team/);
  assert.doesNotMatch((await tool(out, 'find_data', {})).text, /clients/);
});

test('a new app that starts a second customer list is told about the first', async () => {
  const store = shed.store;
  store.createTeam('mill', 'Mill', store.ensureUser('una@mill.io'), 'una@mill.io');
  const { access_token: t } = await connect('una@mill.io');
  const app = (code) => `<script src="/_shed/sdk.js"></script><script>${code}</script>`;
  const first = await tool(t, 'publish_app', { title: 'Mill jobs', team: 'mill', html: app('shed.db("clients").list()') });
  assert.doesNotMatch(first.text, /already/i);
  await tool(t, 'add_entries', { app: 'mill-jobs', collection: 'clients', records: [{ name: 'Acme' }, { name: 'Birch' }] });
  await tool(t, 'add_entries', { app: 'mill-jobs', collection: 'notes', records: [{ text: 'hi' }] });

  const second = await tool(t, 'publish_app', { title: 'Mill CRM', team: 'mill', html: app("const c = shed.db('customers'); shed.db('notes')") });
  assert.ok(!second.isError, second.text);
  assert.match(second.text, /"customers" starts empty/);
  assert.match(second.text, /shed\.db\('clients', \{ app: 'mill-jobs' \}\)/);
  assert.match(second.text, /ask the user/i);
  assert.doesNotMatch(second.text, /"notes"/); // only lists a business shares; everyone has notes

  // Already connected: nothing to say. Someone else's clients never come up.
  const third = await tool(t, 'publish_app', { title: 'Mill quotes', team: 'mill', html: app("shed.db('clients', { app: 'mill-jobs' }).list()") });
  assert.doesNotMatch(third.text, /starts empty/);
  const { access_token: o } = await connect('rex@other.io');
  assert.doesNotMatch((await tool(o, 'publish_app', { title: 'Rex CRM', html: app("shed.db('customers')") })).text, /starts empty|mill/);
});
