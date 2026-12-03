#!/usr/bin/env node
// A stand-in for Claude's (or ChatGPT's) side of a custom connector, so sims can test Shed's
// connector the way people in a chat app meet it. It does what the chat app does, and only that:
//   connect <mcp url>     "Add custom connector": discovery, client registration, PKCE; prints the sign-in
//                         window's address for the sim to open in its browser (the person's part)
//   status                connected or not
//   tools                 what the AI is told: the server's instructions and its tools
//   call <tool> '<json>'  the AI calling a tool, as the connected person
// The sign-in window's redirect lands on the callback server in sims.config.mjs, which swaps the code for tokens.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';

const run = process.env.SIM_RUN;
if (!run) { console.error('SIM_RUN is not set.'); process.exit(2); }
const [sim, cmd, ...rest] = process.argv.slice(2);
if (!sim || !cmd) { console.error('usage: assistant.mjs <Name> connect <mcp url> | status | tools | call <tool> \'<json>\''); process.exit(2); }
const dir = path.join(run, 'assistant');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, sim.toLowerCase() + '.json');
const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const save = (s) => fs.writeFileSync(file, JSON.stringify(s, null, 2));
const callback = JSON.parse(fs.readFileSync(path.join(dir, 'callback.json'), 'utf8')).url;

async function rpc(state, method, params) {
  const send = (tok) => fetch(state.mcp, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(tok ? { authorization: 'Bearer ' + tok } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }) });
  let r = await send(state.tokens?.access_token);
  if (r.status === 401 && state.tokens?.refresh_token) {
    const t = await fetch(state.as.token_endpoint, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: state.tokens.refresh_token, client_id: state.client_id }) });
    if (t.ok) { state.tokens = await t.json(); save(state); r = await send(state.tokens.access_token); }
  }
  if (r.status === 401) throw new Error('Shed is not connected (or was disconnected). Run: connect <mcp url>, then open the sign-in window.');
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

try {
  if (cmd === 'connect') {
    const mcp = rest[0];
    if (!mcp) throw new Error('connect needs the connector address, e.g. http://localhost:1234/mcp');
    const probe = await fetch(mcp, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) });
    const meta = probe.headers.get('www-authenticate')?.match(/resource_metadata="([^"]+)"/)?.[1];
    if (probe.status !== 401 || !meta) throw new Error(`Couldn't add the connector: ${mcp} didn't ask for sign-in (HTTP ${probe.status}). Check the address.`);
    const prm = await (await fetch(meta)).json();
    const issuer = prm.authorization_servers[0];
    const as = await (await fetch(issuer.replace(/\/$/, '') + '/.well-known/oauth-authorization-server')).json();
    const reg = await (await fetch(as.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [callback], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) })).json();
    const verifier = randomBytes(32).toString('base64url');
    const state = randomBytes(12).toString('base64url');
    const url = new URL(as.authorization_endpoint);
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: reg.client_id, redirect_uri: callback, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state, scope: (prm.scopes_supported || []).join(' '), resource: prm.resource })) url.searchParams.set(k, v);
    save({ mcp, as, client_id: reg.client_id, verifier, state, pending: true });
    console.log(`Connector "Shed" added. Claude opened a sign-in window. Open this in your browser to connect (this is the person's part):\n${url.href}\n\nWhen the window says it's connected, check with: status`);
  } else if (cmd === 'status') {
    const s = load();
    if (!s.tokens) { console.log(s.pending ? 'Not connected yet: the sign-in window is still open (finish it in the browser).' : 'Shed is not connected.'); process.exit(0); }
    const r = await rpc(s, 'tools/call', { name: 'my_account', arguments: {} });
    console.log('Connected.\n' + r.content[0].text);
  } else if (cmd === 'tools') {
    const s = load();
    const init = await rpc(s, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-ai', version: 'sim' } });
    const { tools } = await rpc(s, 'tools/list', {});
    console.log(`What Shed tells the assistant:\n${init.instructions}\n\nTools:\n` + tools.map((t) => `- ${t.name}${t.annotations?.readOnlyHint ? ' (read-only)' : t.annotations?.destructiveHint ? ' (destructive: ask the person first)' : ' (changes things: the chat app asks the person to confirm)'}: ${t.description}\n  arguments: ${JSON.stringify(t.inputSchema.properties)}`).join('\n'));
  } else if (cmd === 'call') {
    const [tool, json] = rest;
    let args = {};
    if (json) { try { args = JSON.parse(json.startsWith('@') ? fs.readFileSync(path.resolve(json.slice(1)), 'utf8') : json); } catch (e) { throw new Error('Arguments must be JSON (or @file.json): ' + e.message); } }
    const r = await rpc(load(), 'tools/call', { name: tool, arguments: args });
    console.log((r.isError ? '[tool error] ' : '') + r.content.map((c) => c.text).join('\n'));
  } else throw new Error(`Unknown command ${cmd}`);
} catch (e) { console.error(e.message); process.exit(1); }
