// Shared by the CLI and the MCP server: saved credentials, API calls, deploys.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const configPath = () => process.env.SHED_CONFIG || path.join(os.homedir(), '.shed', 'config.json');
const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '__pycache__']);
const SKIP_FILES = new Set(['shed.json', '.DS_Store', 'Thumbs.db']);

export function loadConfig() {
  let c = {};
  try { c = JSON.parse(fs.readFileSync(configPath(), 'utf8')); } catch {}
  if (process.env.SHED_SERVER) c.server = process.env.SHED_SERVER;
  if (process.env.SHED_TOKEN) c.token = process.env.SHED_TOKEN;
  return c;
}

export function saveConfig(c) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(c, null, 2), { mode: 0o600 });
}

export async function request(method, p, body, { server, token } = loadConfig()) {
  if (!server) throw new Error('Not signed in to a Shed yet. Run: npx shedcloud login --server <your Shed\'s address>\n(The exact command is on your Shed\'s home page, under "How it works".)');
  const r = await fetch(new URL(p, server), {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

// Sharing choices that are easy to make by accident and hard to notice afterwards.
export function shareWarnings(app, { publicRole, owners = [], orgDomain } = {}) {
  const w = [];
  if (publicRole === 'editor') w.push(`Anyone with the link can now change ${app.name}'s data, without signing in. Undo: npx shedcloud share ${app.slug} --public viewer`);
  const outside = orgDomain ? owners.filter((e) => !e.endsWith('@' + orgDomain)) : [];
  for (const e of outside) w.push(`${e} is outside ${orgDomain} and is now an owner: they can deploy, share and delete data. Undo: npx shedcloud share ${app.slug} --add ${e}:viewer`);
  return w.map((x) => 'Warning: ' + x).join('\n');
}

// Shed never emails people it shares with, so say so and hand over a message to send.
export function shareNote(app, addedEmails) {
  if (!addedEmails.length) return '';
  return `Shed doesn't email anyone. Send ${addedEmails.length === 1 ? 'them' : 'each of them'} this:\n` +
    `  I've shared "${app.name}" with you: ${app.url}  (sign in with the email address I used: ${addedEmails.join(', ')})`;
}

export function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'app';
}

export function collectFiles(dir) {
  const out = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') && e.name !== '.well-known') continue;
      const relPath = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(d, e.name), relPath); }
      else if (e.isFile() && !(rel === '' && SKIP_FILES.has(e.name))) {
        out.push({ path: relPath, data: fs.readFileSync(path.join(d, e.name)).toString('base64') });
      }
    }
  };
  walk(dir, '');
  return out;
}

// Deploy a folder. The app name sticks in shed.json so later deploys update it.
export async function deployDir(dir, { name } = {}, conn) {
  const root = path.resolve(dir || '.');
  if (!fs.statSync(root).isDirectory()) throw new Error(`${root} is not a folder.`);
  const manifestPath = path.join(root, 'shed.json');
  let manifest = {};
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch {}
  const slug = slugify(name || manifest.name || path.basename(root));
  const files = collectFiles(root);
  if (!files.some((f) => f.path === 'index.html')) throw new Error(`No index.html in ${root}. Shed serves a folder with an index.html at its top.`);
  const result = await request('POST', `/api/apps/${slug}/deploy`, { name: manifest.title || slug, files }, conn);
  if (manifest.name !== slug) fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, name: slug }, null, 2) + '\n');
  return result;
}

export async function login(server, email, { onLink = () => {}, pollMs = 2000, timeoutMs = 15 * 60e3 } = {}) {
  const conn = { server };
  const { device_code, user_code, dev_link } = await request('POST', '/api/cli/login', { email }, conn);
  onLink(dev_link, user_code);
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const r = await request('POST', '/api/cli/poll', { device_code }, conn);
    if (r.status === 'approved') {
      saveConfig({ server, token: r.token, email: r.email });
      return r.email;
    }
    if (r.status === 'expired') throw new Error('The sign-in link expired. Run `npx shedcloud login` again.');
    await new Promise((res) => setTimeout(res, pollMs));
  }
  throw new Error('Timed out waiting for sign-in.');
}

export const STARTER = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Notes</title>
  <!-- Shed SDK: sign-in, shared data, live updates. Reference: https://github.com/emergentai/shed/blob/main/docs/sdk.md -->
  <script src="/_shed/sdk.js"></script>
  <!-- Optional: Shed's own look. Delete this line to start from a blank page. -->
  <link rel="stylesheet" href="/_shed/kit.css">
  <style>
    main { max-width: 720px; margin: 0 auto; padding: 40px 24px 80px }
    form { display: flex; gap: 8px; margin: 24px 0 } form input { flex: 1 }
    li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--hair) }
    ul { list-style: none; padding: 0; margin: 0; border-top: 2px solid var(--ink) }
  </style>
</head>
<body>
<main>
  <div class="sh-label" id="who">&nbsp;</div>
  <h1 style="margin-top:10px">Notes.</h1>
  <form id="f" hidden><input id="t" placeholder="Write a note" aria-label="Note" autofocus><button>Add</button></form>
  <p id="readonly" class="sh-note" style="margin:24px 0" hidden></p>
  <ul id="list"></ul>
</main>
<script>
  const notes = shed.db('notes');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let me = { user: null, role: 'viewer', app: {} };

  // Show people only what their role lets them do: viewers read, editors and owners write.
  shed.me().then(async (m) => {
    me = m;
    document.getElementById('who').textContent = m.user ? m.user.email + ' · ' + m.role : 'Viewing as a guest';
    const canEdit = await shed.can('edit');
    document.getElementById('f').hidden = !canEdit;
    const note = document.getElementById('readonly');
    note.hidden = canEdit;
    note.textContent = 'You can read these notes. To add your own, ask ' + (m.app.owner || 'the owner') + ' for edit access.';
  });

  notes.subscribe((records) => {
    document.getElementById('list').innerHTML = records.map((r) => '<li><span>' + esc(r.text) + '</span><span>' +
      '<small class="sh-mono">' + esc(r._meta.created_by || 'guest') + '</small>' +
      (me.user && (r._meta.created_by === me.user.email || me.role === 'owner') ? ' <button class="is-quiet is-small" data-del="' + esc(r.id) + '">Delete</button>' : '') +
      '</span></li>').join('');
  });
  document.getElementById('list').onclick = (e) => { const b = e.target.closest('[data-del]'); if (b) notes.remove(b.dataset.del); };
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const t = document.getElementById('t');
    if (t.value.trim()) await notes.add({ text: t.value.trim() });
    t.value = '';
  };
</script>
</body>
</html>
`;
