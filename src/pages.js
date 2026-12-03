// Server-rendered pages for the platform host. No build step, no framework.
// The look lives in sdk/kit.css (served at /_shed/kit.css); this file only adds page layout.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const REPO = 'https://github.com/emergentai/shed';

// A lean-to shed: one sloping roof, a plank wall, a door. Not a house icon.
const MARK = `<svg viewBox="0 0 28 26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="miter" stroke-linecap="square">
<path d="M2 11.5 26 4"/><path d="M5 10.6V24h18V5.5"/><path d="M5 24h18"/><rect x="9" y="15.5" width="5" height="8.5" fill="currentColor" stroke="none"/><path d="M17 14.5h3" stroke-width="2"/></svg>`;

const PAGE_CSS = `
body { min-height: 100vh; display: flex; flex-direction: column }
main { flex: 1 0 auto; width: 100% }
.page { padding-top: 56px }
@media (max-width: 720px) { .page { padding-top: 32px } }
.split { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 56px; align-items: start }
.split.is-even { grid-template-columns: 1fr 1fr }
.narrow { max-width: 600px }
.narrow h1 + p, .narrow .lead { margin-top: 18px }
.facts { margin-top: 28px } .facts td:first-child { width: 110px; font: 500 11.5px/1.9 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute) }
@media (max-width: 860px) { .split, .split.is-even { grid-template-columns: 1fr; gap: 28px } }
.row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center }
.stack > * + * { margin-top: 14px }
.lead { font-size: 19px; line-height: 1.45; color: var(--ink-2); max-width: 46ch }
.h-msg { font-size: clamp(34px, 4.6vw, 56px) }
.section { margin-top: 88px }
.section-head { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; margin-bottom: 18px }
.who { display: flex; align-items: center; gap: 14px }
.who form { margin: 0 }
@media (max-width: 560px) { .who .sh-mono { display: none } }

/* Home: the shelf of labelled small apps */
.shelf { border-top: 2px solid var(--ink) }
.shelf div { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 13px 0; border-bottom: 1px solid var(--hair) }
.shelf .sh-mono { color: var(--mute); font-size: 13px; white-space: nowrap }
.parts td:first-child { width: 64px; font-family: var(--mono); color: var(--mute); font-size: 13px; padding-top: 17px }
.parts td:nth-child(2) { width: 150px; font-weight: 700; font-stretch: 110% }
.parts td:last-child { width: 230px; font-family: var(--mono); font-size: 13px; color: var(--ink-2); padding-top: 17px }
@media (max-width: 720px) { .parts td:last-child, .parts th:last-child { display: none } }
@media (max-width: 600px) {
  .parts thead, .section-head .sh-label { display: none }
  .parts tr { display: grid; grid-template-columns: 34px 1fr; padding: 12px 0; border-bottom: 1px solid var(--hair) }
  .parts tr:last-child { border-bottom: 0 }
  .parts td { border: 0 !important; padding: 0 !important; width: auto !important }
  .parts td:first-child { padding-top: 3px !important }
  .parts td:nth-child(3) { grid-column: 2; margin-top: 4px; color: var(--ink-2) }
}

/* Dashboard */
.apps { table-layout: fixed }
.apps td { vertical-align: middle }
.apps col.c-app { width: 32% } .apps col.c-access { width: 34% } .apps col.c-ver { width: 14% } .apps col.c-you { width: 10% } .apps col.c-act { width: 10% }
.apps .ver { font: 400 14px/1.3 var(--mono) } .apps .ver span { color: var(--mute) }
.apps .name, .apps .addr { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.apps .name { font-weight: 700; font-stretch: 110%; font-size: 17px }
.apps .addr { font-family: var(--mono); font-size: 13px; color: var(--mute); text-decoration: none }
.apps .addr:hover { color: #15140f }
.apps .access { font-size: 14px; color: var(--ink-2) }
.apps tr.is-open td { background: var(--paper-2) }
.drawer td { background: var(--paper-2); padding: 4px 18px 22px !important }
.drawer .split { gap: 36px }
.people > div { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--hair) }
.people .sh-mono { overflow: hidden; text-overflow: ellipsis }
.people select { padding: 6px 28px 6px 8px; font-size: 14px }
.add { display: grid; grid-template-columns: 1fr auto auto; gap: 8px }
@media (max-width: 720px) { .add { grid-template-columns: 1fr } .apps col.c-access, .apps col.c-ver, .apps th:nth-child(2), .apps td:nth-child(2), .apps th:nth-child(3), .apps td:nth-child(3) { display: none } .apps col.c-app { width: 60% } .apps col.c-you { width: 20% } .apps col.c-act { width: 20% } }
.access-grid { display: grid; gap: 14px; margin-top: 18px }
.empty { padding: 34px 0; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
`;

function layout(title, body, user, opts = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — Shed</title>
<link rel="preload" href="/_shed/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/_shed/kit.css"><style>${PAGE_CSS}</style></head><body>
<header class="sh-top"><div class="sh-frame"><a class="sh-mark" href="${esc(opts.home || '/')}">${MARK}shed</a>
${opts.home ? '' : user ? `<div class="who"><span class="sh-mono sh-mute">${esc(user.email)}</span><form method="post" action="/logout"><button class="is-quiet is-small">Sign out</button></form></div>`
    : '<a class="sh-btn is-quiet is-small" href="/login" style="padding:8px 12px;font-size:14px">Sign in</a>'}
</div></header>
<main class="sh-frame page">${body}</main>
<footer class="sh-foot"><div class="sh-frame"><span class="sh-label">Shed 0.2 — a cloud for small software</span>
<span class="sh-label"><a href="${REPO}">Source</a> · AGPL-3.0</span></div></footer>
<script>
document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => {
  navigator.clipboard.writeText(b.parentElement.dataset.text).then(() => { b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1400); });
}));
</script>
</body></html>`;
}

// A terminal strip. Lines starting with "#" are comments.
function cmd(lines) {
  const text = lines.filter((l) => !l.startsWith('#')).join('\n');
  return `<pre class="sh-cmd" data-text="${esc(text)}"><button class="sh-copy" data-copy>Copy</button>${lines.map((l) => l.startsWith('#')
    ? `<span class="c">${esc(l)}</span>` : l.startsWith('  ') ? esc(l) : `<span class="p">$ </span>${esc(l)}`).join('\n')}</pre>`;
}

const server = (cfg) => `${cfg.proto}//${cfg.baseHost}`;

export function home(cfg) {
  return layout('A cloud for small software', `
<div class="split">
  <div class="stack">
    <h1>A cloud for small software.</h1>
    <p class="lead">Your agent built a tool this morning. Shed gives it an address, sign-in, a database and a share button, so the six people who need it can use it by lunch.</p>
    <div class="row" style="margin-top:26px"><a class="sh-btn" href="/login">Sign in</a><a class="sh-btn is-quiet" href="${REPO}">Read the source</a><span class="sh-mono sh-mute" style="font-size:13px">open source, AGPL-3.0, v0.2</span></div>
  </div>
  <div>
    <div class="shelf" aria-label="Examples of small software">
      <div><span class="sh-tape">Standup</span><span class="sh-mono">6 people · v14</span></div>
      <div><span class="sh-tape">On-call rota</span><span class="sh-mono">4 people · v3</span></div>
      <div><span class="sh-tape is-signal">Offsite vote</span><span class="sh-mono">31 people · v2</span></div>
      <div><span class="sh-tape">Pricing calc</span><span class="sh-mono">12 people · v9</span></div>
      <div><span class="sh-tape is-ghost">Retro board</span><span class="sh-mono">8 people · v1</span></div>
    </div>
    <p class="sh-mute" style="margin-top:12px;font-size:14px">Software with one to fifty users. Most of it never needed a cloud built for millions.</p>
  </div>
</div>

<section class="section split">
  <div><h2>From folder to link</h2><p class="sh-mute" style="margin-top:10px">A folder with an <code>index.html</code> is an app. Deploy it, then share it the way you share a document.</p></div>
  ${cmd(['npx shedcloud login \\', '    --server ' + server(cfg), 'npx shedcloud deploy ./standup', 'npx shedcloud share standup --add sam@company.com'])}
</section>

<section class="section">
  <div class="section-head"><h2>What every app gets</h2><span class="sh-label">No backend to write</span></div>
  <table class="sh-ledger parts">
    <thead><tr><th>No.</th><th>Part</th><th>What it does</th><th>In your code</th></tr></thead>
    <tbody>
      <tr><td>01</td><td>Address</td><td>Its own subdomain and origin, so one app can never read another's sessions or data.</td><td>standup.${esc(cfg.baseHost)}</td></tr>
      <tr><td>02</td><td>Sign-in</td><td>Email links, no passwords. The app is told who is using it.</td><td>shed.me()</td></tr>
      <tr><td>03</td><td>Sharing</td><td>Add people as viewer, editor or owner. Open it to your company, or to anyone with the link.</td><td>shed share</td></tr>
      <tr><td>04</td><td>Data</td><td>A shared store per app. Editors write, viewers read, every record knows who wrote it.</td><td>shed.db('notes').add()</td></tr>
      <tr><td>05</td><td>Live</td><td>Every open tab updates the moment anyone changes something.</td><td>.subscribe(render)</td></tr>
      <tr><td>06</td><td>Versions</td><td>Every deploy is kept. Rolling back takes a second and keeps the data.</td><td>shed rollback</td></tr>
      <tr><td>07</td><td>Agents</td><td>An MCP server, so the agent that wrote the app can ship and share it.</td><td>shed mcp</td></tr>
    </tbody>
  </table>
</section>`);
}

export function login(next) {
  return layout('Sign in', `
<div class="narrow">
  <h1 class="h-msg">Sign in.</h1>
  <p class="lead">No password. We email you a link that works once, for fifteen minutes.</p>
  <form method="post" action="/login" class="stack" style="margin-top:30px"><input type="hidden" name="next" value="${esc(next)}">
    <label>Work email<input type="email" name="email" placeholder="you@company.com" autocomplete="email" required autofocus></label>
    <div><button>Email me a link</button></div>
  </form>
</div>`);
}

export function sent(email, devLink) {
  return layout('Check your email', `
<div class="narrow">
  <h1 class="h-msg">Check your inbox.</h1>
  <p class="lead">A sign-in link is on its way to <b>${esc(email)}</b>. It expires in fifteen minutes.</p>
  <p class="sh-mute">Nothing after a minute? Look in spam, or <a href="/login">send another</a>.</p>
  ${devLink ? `<div class="sh-note" style="margin-top:24px"><span class="sh-tape is-signal">Dev mode</span><p style="margin:10px 0 6px">Email isn't configured on this server, so here is the link:</p><a href="${esc(devLink)}" style="word-break:break-all">${esc(devLink)}</a></div>` : ''}
</div>`);
}

export function confirm(token, next, row) {
  const device = !!row.device_code;
  return layout('Confirm sign-in', `
<div class="narrow">
  <h1 class="h-msg">${device ? 'Approve this terminal?' : 'One more click.'}</h1>
  <p class="lead">${device ? `A terminal asked to sign in as <b>${esc(row.email)}</b>. Approve it only if you just ran <code>shed login</code> yourself.` : `Continue as <b>${esc(row.email)}</b>.`}</p>
  <form method="post" action="/login/verify" style="margin-top:28px"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="next" value="${esc(next)}">
    <div class="row"><button>${device ? 'Approve terminal' : 'Sign in'}</button>${device ? '<a class="sh-btn is-quiet" href="/">Not me</a>' : ''}</div>
  </form>
  <p class="sh-mute" style="font-size:14px;margin-top:18px">This step stops mail scanners from using your link before you do.</p>
</div>`);
}

export function message(text, link, opts = {}) {
  return layout('Shed', `<div class="narrow"><h1 class="h-msg">${esc(text)}</h1>${link ? `<div style="margin-top:28px"><a class="sh-btn" href="${esc(link)}">Continue</a></div>` : ''}</div>`, null, opts);
}

export function noAccess(email, app, ownerEmail, home) {
  const mail = ownerEmail ? `mailto:${esc(ownerEmail)}?subject=${encodeURIComponent('Access to ' + app.name)}` : null;
  const when = app.updated_at ? new Date(app.updated_at).toISOString().slice(0, 10) : '';
  return layout('No access', `
<div class="narrow">
  <h1 class="h-msg">You can't open this yet.</h1>
  <p class="lead">You're signed in as <b>${esc(email)}</b>, and this app hasn't been shared with that address.</p>
  <table class="sh-ledger facts"><tbody>
    <tr><td>App</td><td><b>${esc(app.name)}</b></td></tr>
    <tr><td>Owner</td><td class="sh-mono">${esc(ownerEmail || 'unknown')}</td></tr>
    ${when ? `<tr><td>Updated</td><td class="sh-mono">${when} · v${app.current_version}</td></tr>` : ''}
  </tbody></table>
  <div class="row" style="margin-top:28px">${mail ? `<a class="sh-btn" href="${mail}">Ask for access</a>` : ''}<a class="sh-btn is-quiet" href="/_shed/logout">Use another account</a></div>
</div>`, null, { home });
}

export function dashboard(user, cfg) {
  return layout('Your apps', `
<div class="section-head"><div class="stack"><div class="sh-label" id="count">&nbsp;</div><h1 class="h-msg">Your apps</h1></div></div>
<div id="apps"><p class="sh-mute">Loading…</p></div>

<section class="section split">
  <div><h2>Deploy a folder</h2><p class="sh-mute" style="margin-top:10px">Any folder with an <code>index.html</code>. Run it again to publish a new version.</p></div>
  ${cmd(['npx shedcloud login \\', '    --server ' + server(cfg), 'npx shedcloud deploy ./my-tool', '# or let your agent do it:', 'claude mcp add shed -- npx shedcloud mcp'])}
</section>

<script>
const ORG = ${JSON.stringify(cfg.orgDomain)};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api = async (p, body) => {
  const r = await fetch(p, { method: body ? 'POST' : 'GET', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};
const sel = (cur, list, attrs) => '<select ' + attrs + '>' + list.map(([v, l]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
function access(a) {
  const n = a.members;
  const bits = [a.role === 'owner' ? (n ? 'You and ' + n + (n === 1 ? ' other' : ' others') : 'Only you') : 'Shared by ' + a.owner];
  if (a.org_role !== 'none') bits.push('everyone at ' + ORG + ' can ' + (a.org_role === 'editor' ? 'edit' : 'view'));
  if (a.public_role !== 'none') bits.push('anyone with the link can ' + (a.public_role === 'editor' ? 'edit' : 'view'));
  return bits.join(', ');
}
let open = null;
async function load() {
  const { apps } = await api('/api/apps');
  document.getElementById('count').textContent = apps.length + (apps.length === 1 ? ' app' : ' apps') + ' on ' + location.host;
  const el = document.getElementById('apps');
  if (!apps.length) { el.innerHTML = '<div class="empty"><h2>The shelf is empty.</h2><p class="sh-mute" style="margin-top:10px">Deploy a folder with the commands below and it shows up here.</p></div>'; return; }
  el.innerHTML = '<table class="sh-ledger apps"><colgroup><col class="c-app"><col class="c-access"><col class="c-ver"><col class="c-you"><col class="c-act"></colgroup><thead><tr><th>App</th><th>Who can open it</th><th>Version</th><th>You</th><th></th></tr></thead><tbody>' +
    apps.map((a) => '<tr data-slug="' + esc(a.slug) + '"' + (open === a.slug ? ' class="is-open"' : '') + '><td><span class="name">' + esc(a.name) + '</span><a class="addr" href="' + esc(a.url) + '">' + esc(a.url.replace(/^https?:\\/\\//, '').replace(/\\/$/, '')) + '</a></td>' +
      '<td class="access">' + esc(access(a)) + '</td>' +
      '<td class="ver">v' + a.version + '<br><span>' + ago(a.updated_at) + '</span></td><td><span class="sh-tape' + (a.role === 'owner' ? '' : ' is-ghost') + '">' + esc(a.role) + '</span></td>' +
      '<td style="text-align:right">' + (a.role === 'owner' ? '<button class="is-quiet is-small" data-act="share">' + (open === a.slug ? 'Close' : 'Share') + '</button>' : '<a class="sh-btn is-quiet is-small" href="' + esc(a.url) + '">Open</a>') + '</td></tr>' +
      (open === a.slug ? '<tr class="drawer" data-drawer="' + esc(a.slug) + '"><td colspan="5"><p class="sh-mute">Loading…</p></td></tr>' : '')).join('') + '</tbody></table>';
  if (open) fillDrawer(open);
}
async function fillDrawer(slug) {
  const a = await api('/api/apps/' + slug);
  const cell = document.querySelector('[data-drawer="' + slug + '"] td');
  const roles = [['viewer', 'Can view'], ['editor', 'Can edit'], ['owner', 'Owner'], ['none', 'Remove']];
  const grants = [['none', 'No access'], ['viewer', 'Can view'], ['editor', 'Can edit']];
  cell.innerHTML = '<div class="split is-even" style="padding-top:14px"><div><div class="sh-label" style="margin-bottom:6px">People</div><div class="people">' +
    '<div><span class="sh-mono">' + esc(a.owner) + '</span><span class="sh-label">Creator</span></div>' +
    a.members.map((m) => '<div><span class="sh-mono">' + esc(m.email) + '</span>' + sel(m.role, roles, 'data-member="' + esc(m.email) + '" aria-label="Role for ' + esc(m.email) + '"') + '</div>').join('') + '</div>' +
    '<form class="add" data-act="add" style="margin-top:14px"><input type="email" name="email" placeholder="name@company.com" required aria-label="Email to add">' + sel('editor', roles.slice(0, 3), 'name="role" aria-label="Role"') + '<button>Add</button></form></div>' +
    '<div><div class="sh-label" style="margin-bottom:6px">Wider access</div><div class="access-grid">' +
    (ORG ? '<label>Everyone at ' + esc(ORG) + sel(a.org_role, grants, 'data-k="org_role"') + '</label>' : '') +
    '<label>Anyone with the link' + sel(a.public_role, grants, 'data-k="public_role"') + '</label></div>' +
    '<p class="sh-mute" style="font-size:14px;margin-top:14px">' + a.records + ' records · ' + a.versions.length + (a.versions.length === 1 ? ' version' : ' versions') + ' kept · <a href="' + esc(a.url) + '">open app</a></p></div></div>';
}
const share = async (slug, body) => { try { await api('/api/apps/' + slug + '/share', body); } catch (err) { alert(err.message); } await load(); };
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act=share]'); if (!b) return;
  const slug = b.closest('tr').dataset.slug; open = open === slug ? null : slug; load();
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-act=add]'); if (!f) return; e.preventDefault();
  share(open, { members: [{ email: f.email.value, role: f.role.value }] });
});
document.addEventListener('change', (e) => {
  const s = e.target;
  if (s.dataset.k) share(open, { [s.dataset.k]: s.value });
  else if (s.dataset.member) share(open, { members: [{ email: s.dataset.member, role: s.value }] });
});
load().catch((e) => { document.getElementById('apps').innerHTML = '<div class="sh-note is-bad">' + esc(e.message) + '</div>'; });
</script>`, user);
}
