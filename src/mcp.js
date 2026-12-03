// `shed mcp`: lets an agent (Claude Code, Cursor, any MCP client) deploy and
// share what it just built. Speaks MCP over stdio, newline-delimited JSON-RPC.
import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { request, deployDir, shareNote, shareWarnings, STARTER } from './client.js';
import { access } from './cli.js';

const INSTRUCTIONS = `Shed hosts small web apps and shares them like a Google Doc.
An app is a folder with an index.html (plus any static files). Inside the page, load <script src="/_shed/sdk.js"></script> to get:
  await shed.me()                         -> { user: { email } | null, role: 'viewer'|'editor'|'owner', app }
  const c = shed.db('collection')         -> c.list(), c.get(id), c.add(obj), c.put(id, obj), c.update(id, patch), c.remove(id)
  c.subscribe((records) => render(records)) live updates when anyone changes the collection
Records are JSON objects shared by everyone with access; each has id and _meta {created_by, updated_by, created_at, updated_at}.
Viewers can read; editors can write. No backend code is needed or supported.\nOptional look: <link rel="stylesheet" href="/_shed/kit.css"> gives paper/ink styling, square controls, and classes .sh-label, .sh-tape, .sh-cmd, .sh-note, table.sh-ledger.
Deploy with shed_deploy, then shed_share to give people access. Deploys of the same folder update the same app.`;

const TOOLS = [
  { name: 'shed_deploy', description: 'Deploy a local folder containing index.html to Shed. Returns the app URL.',
    inputSchema: { type: 'object', properties: { folder: { type: 'string', description: 'Absolute path to the folder' }, name: { type: 'string', description: 'Optional app name (becomes the subdomain)' } }, required: ['folder'] } },
  { name: 'shed_share', description: 'Change who can open an app: add or remove people, or open it to the org or to anyone with the link.',
    inputSchema: { type: 'object', properties: {
      app: { type: 'string' },
      add: { type: 'array', items: { type: 'object', properties: { email: { type: 'string' }, role: { type: 'string', enum: ['viewer', 'editor', 'owner'], description: 'Defaults to viewer. Use editor only for people who should change the data.' } }, required: ['email'] } },
      remove: { type: 'array', items: { type: 'string' } },
      org_role: { type: 'string', enum: ['none', 'viewer', 'editor'] },
      public_role: { type: 'string', enum: ['none', 'viewer', 'editor'] },
    }, required: ['app'] } },
  { name: 'shed_list', description: 'List the apps the signed-in user can open.', inputSchema: { type: 'object', properties: {} } },
  { name: 'shed_info', description: 'Show an app: URL, sharing, versions, record count.', inputSchema: { type: 'object', properties: { app: { type: 'string' } }, required: ['app'] } },
  { name: 'shed_init', description: 'Write a starter app (a shared notes list using the SDK) into a folder.', inputSchema: { type: 'object', properties: { folder: { type: 'string' } }, required: ['folder'] } },
];

async function callTool(name, a) {
  switch (name) {
    case 'shed_deploy': {
      const r = await deployDir(a.folder, { name: a.name });
      return `Deployed ${r.slug} v${r.version}: ${r.url}\nAccess: ${access(r)}. Use shed_share to add people.`;
    }
    case 'shed_share': {
      const members = [...(a.add || []).map((m) => ({ email: m.email, role: m.role || 'viewer' })), ...(a.remove || []).map((email) => ({ email, role: 'none' }))];
      const r = await request('POST', `/api/apps/${a.app}/share`, { members, org_role: a.org_role, public_role: a.public_role });
      const note = shareNote(r, (a.add || []).map((m) => String(m.email).trim().toLowerCase()));
      const owners = (a.add || []).filter((m) => m.role === 'owner').map((m) => String(m.email).trim().toLowerCase());
      const warn = shareWarnings(r, { publicRole: a.public_role, owners, orgDomain: owners.length ? (await request('GET', '/api/me')).org_domain : null });
      return `${r.url}\nAccess: ${access(r)}\n${r.members.map((m) => `${m.email} (${m.role})`).join('\n')}${note ? '\n\n' + note + '\nTell the user this, or pass the message on if you can.' : ''}${warn ? '\n\n' + warn + '\nTell the user about this.' : ''}`;
    }
    case 'shed_list': {
      const { apps } = await request('GET', '/api/apps');
      return apps.length ? apps.map((x) => `${x.slug} v${x.version} (${x.role}) ${x.url}`).join('\n') : 'No apps yet.';
    }
    case 'shed_info': return JSON.stringify(await request('GET', `/api/apps/${a.app}`), null, 2);
    case 'shed_init': {
      const file = path.join(path.resolve(a.folder), 'index.html');
      if (fs.existsSync(file)) throw new Error(`${file} already exists.`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, STARTER);
      return `Wrote ${file}.`;
    }
    default: throw new Error(`Unknown tool ${name}`);
  }
}

export async function handleMessage(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return null; // notification
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return ok({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'shed', version: '0.2.0' }, instructions: INSTRUCTIONS });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call':
      try { return ok({ content: [{ type: 'text', text: await callTool(params.name, params.arguments || {}) }] }); }
      catch (e) { return ok({ content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true }); }
    default: return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
}

export function runMcp() {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    const reply = await handleMessage(msg);
    if (reply) process.stdout.write(JSON.stringify(reply) + '\n');
  });
}
