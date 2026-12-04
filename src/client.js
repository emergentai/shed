// Shared by the CLI and the MCP server: saved credentials, API calls, deploys.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Shed Cloud. Self-hosters pass --server once; it's saved with the sign-in.
export const DEFAULT_SERVER = 'https://shedcloud.dev';
const configPath = () => process.env.SHED_CONFIG || path.join(os.homedir(), '.shed', 'config.json');
const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '__pycache__']);
const BUILD_DIRS = new Set(['dist', 'build', 'out', '_site', 'www']);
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

export class NotSignedIn extends Error {}

export const notSignedInHelp = (server = DEFAULT_SERVER) => `Not signed in to Shed yet. Sign in once per computer (free, no password):
  npx shedcloud login --email you@example.com${server === DEFAULT_SERVER ? '' : ' --server ' + server}
It emails a sign-in link; whoever owns that address clicks it and approves the terminal.
Coding agent? Ask the user for their email, run the command above with --no-wait, ask them to click the link, then carry on: the next shed command finishes the sign-in.`;

// The saved sign-in, finishing one that's waiting on its email if there is one.
export async function session() {
  const c = loadConfig();
  if (c.token) return c;
  const p = c.pending;
  if (!p) throw new NotSignedIn(notSignedInHelp(c.server));
  const r = await request('POST', '/api/cli/poll', { device_code: p.device_code }, { server: p.server });
  if (r.status === 'approved') {
    const next = { server: p.server, token: r.token, email: r.email };
    saveConfig(next);
    return next;
  }
  if (r.status === 'pending') throw new NotSignedIn(`Sign-in is waiting on ${p.email}: open the email "Sign in to Shed", click the link, and choose Approve terminal (the page shows ${p.user_code}). Then run this again.`);
  delete c.pending; saveConfig(c);
  throw new NotSignedIn('The sign-in link expired before it was approved.\n' + notSignedInHelp(p.server));
}

export async function request(method, p, body, conn) {
  const { server, token } = conn || await session();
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

// After a share: who got an invite email, and a message to send everyone else, one per person.
export function shareNote(app, addedEmails, { inviteHint = 'add --invite and it will' } = {}) {
  const invited = new Set(app.invited || []);
  const lines = [];
  if (invited.size) lines.push(`Emailed an invite to ${[...invited].join(', ')}. Its link signs them in and opens the app.`);
  for (const [e, l] of Object.entries(app.dev_invite_links || {})) lines.push(`  (dev server, no email: ${e}'s invite link is ${l})`);
  if (app.invite_failed?.length) lines.push(`Couldn't email ${app.invite_failed.join(', ')}: this server can't send email.`);
  const rest = addedEmails.filter((e) => !invited.has(e));
  if (rest.length) {
    lines.push(`${app.invited ? '' : `Shed hasn't emailed ${rest.length === 1 ? 'them' : 'anyone'} (${inviteHint}). `}Send ${rest.length === 1 ? 'them this' : 'each person their own message'}:`);
    for (const e of rest) lines.push(`  ${rest.length > 1 ? e + ': ' : ''}I've shared "${app.name}" with you: ${app.url}  (sign in with ${e})`);
  }
  return lines.join('\n');
}

// For link sharing ("anyone signed in with the link"): a message for the person to post to their team.
export function teamNote(app) {
  if (!app.signin_role || app.signin_role === 'none') return '';
  const can = app.signin_role === 'editor' ? 'view and edit' : 'view';
  return `Send your team this:\n  I've put "${app.name}" on Shed: ${app.url}\n  Open it and sign in with your ${app.signin_domain ? '@' + app.signin_domain + ' ' : ''}email address to ${can} it.`;
}

// The address git already knows for this person, offered as the default at the email prompt.
export function gitEmail() {
  try {
    const out = execFileSync('git', ['config', '--get', 'user.email'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 }).trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out) && !out.endsWith('users.noreply.github.com') ? out : '';
  } catch { return ''; }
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

// Deploy a folder. The app name (and its team, if any) sticks in shed.json so later deploys update it.
export async function deployDir(dir, { name, team } = {}, conn) {
  const root = path.resolve(dir || '.');
  if (!fs.statSync(root).isDirectory()) throw new Error(`${root} is not a folder.`);
  // A build's output folder (dist/, build/…) is wiped on every build, so its project root keeps
  // shed.json, and the app is named after the project, not "dist".
  const parent = path.dirname(root);
  const isBuildOutput = BUILD_DIRS.has(path.basename(root)) && fs.existsSync(path.join(parent, 'package.json'));
  const home = isBuildOutput ? parent : root;
  const manifestPath = path.join(home, 'shed.json');
  let manifest = {};
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch {}
  const slug = slugify(name || manifest.name || path.basename(home));
  const files = collectFiles(root);
  if (!files.some((f) => f.path === 'index.html')) throw new Error(`No index.html in ${root}. Shed serves a folder with an index.html at its top.`);
  const teamSlug = team ? String(team).trim().toLowerCase() : manifest.team || undefined;
  const result = await request('POST', `/api/apps/${slug}/deploy`, { name: manifest.title || slug, files, ...(teamSlug ? { team: teamSlug } : {}), ...(manifest.rules !== undefined ? { rules: manifest.rules } : {}) }, conn);
  const next = { ...manifest, name: result.slug || slug, ...(result.team ? { team: result.team } : {}) };
  if (!result.team) delete next.team;
  if (JSON.stringify(next) !== JSON.stringify(manifest)) fs.writeFileSync(manifestPath, JSON.stringify(next, null, 2) + '\n');
  return result;
}

// Terminal sign-in. The pending request is saved first, so if the process is stopped while
// waiting (an agent's command timeout, Ctrl+C), the next command can still finish it.
export async function login(server, email, { onLink = () => {}, pollMs = 2000, timeoutMs = 15 * 60e3, wait = true, resend = false } = {}) {
  const conn = { server };
  const cfg = loadConfig();
  let p = cfg.pending;
  const resumable = p && p.server === server && p.email === String(email).trim().toLowerCase() && p.expires_at > Date.now() + 30e3 && !resend;
  if (resumable) {
    onLink(null, p.user_code, true);
  } else {
    const { device_code, user_code, dev_link } = await request('POST', '/api/cli/login', { email }, conn);
    p = { server, email: String(email).trim().toLowerCase(), device_code, user_code, expires_at: Date.now() + 15 * 60e3 };
    saveConfig({ ...cfg, pending: p });
    onLink(dev_link, user_code, false);
  }
  if (!wait) return null;
  const until = Math.min(Date.now() + timeoutMs, p.expires_at);
  while (Date.now() < until) {
    const r = await request('POST', '/api/cli/poll', { device_code: p.device_code }, conn);
    if (r.status === 'approved') {
      saveConfig({ server, token: r.token, email: r.email });
      return r.email;
    }
    if (r.status === 'expired') { const c = loadConfig(); delete c.pending; saveConfig(c); throw new Error('The sign-in link expired. Run `npx shedcloud login` again.'); }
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
