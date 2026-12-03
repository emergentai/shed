// Server-rendered pages for the platform host. No build step, no framework.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
:root{--bg:#faf8f4;--ink:#1d1b18;--mute:#6b665d;--line:#e4dfd5;--card:#fff;--acc:#2f6f4f;--acc2:#e9f2ec}
@media (prefers-color-scheme:dark){:root{--bg:#161513;--ink:#ece8e1;--mute:#9a948a;--line:#2e2b27;--card:#1f1d1a;--acc:#7cc39b;--acc2:#1f2b24}}
*{box-sizing:border-box}body{margin:0;font:15px/1.55 ui-sans-serif,system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink)}
main{max-width:860px;margin:0 auto;padding:40px 22px 80px}a{color:var(--acc)}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:36px}
.brand{font-weight:700;font-size:18px;letter-spacing:-.01em;text-decoration:none;color:var(--ink)}.brand span{color:var(--acc)}
h1{font-size:30px;letter-spacing:-.02em;line-height:1.2;margin:0 0 12px}h2{font-size:18px;margin:32px 0 10px}
p{color:var(--mute);margin:0 0 14px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px;margin:12px 0}
input,select,button{font:inherit;padding:9px 12px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink)}
button{background:var(--acc);color:#fff;border-color:var(--acc);cursor:pointer;font-weight:600}button.ghost{background:transparent;color:var(--ink);border-color:var(--line)}
code,pre{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--acc2);border-radius:6px}code{padding:2px 6px}pre{padding:14px 16px;overflow:auto}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.grow{flex:1}.badge{font-size:12px;padding:2px 8px;border-radius:99px;background:var(--acc2);color:var(--acc);font-weight:600}
.muted{color:var(--mute);font-size:13px}.app-title{font-weight:650;font-size:16px}.share{border-top:1px solid var(--line);margin-top:14px;padding-top:14px;display:none}
.share.open{display:block}.members div{display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--line)}
`;

function layout(title, body, user) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Shed</title><style>${CSS}</style></head><body><main>
<header><a class="brand" href="/">shed<span>.</span></a>${user ? `<form method="post" action="/logout" class="row"><span class="muted">${esc(user.email)}</span><button class="ghost">Sign out</button></form>` : '<a href="/login">Sign in</a>'}</header>
${body}</main></body></html>`;
}

export function home(cfg) {
  return layout('A cloud for small software', `
<h1>Share the tools you build<br>as easily as a Google Doc.</h1>
<p>Shed hosts small software: the tracker your agent wrote this morning, the team dashboard, the prototype you want feedback on. Deploy a folder, get a link, choose who can open it.</p>
<pre>npx shedcloud login --server ${esc(`${cfg.proto}//${cfg.baseHost}`)}
npx shedcloud deploy ./my-tool
npx shedcloud share my-tool --add teammate@company.com</pre>
<p>Every app gets sign-in, sharing, a database and live updates, with no backend to write.</p>
<p><a href="/login"><button>Sign in</button></a></p>`);
}

export function login(next) {
  return layout('Sign in', `<h1>Sign in</h1><p>We'll email you a link. No password.</p>
<form method="post" action="/login" class="row"><input type="hidden" name="next" value="${esc(next)}">
<input class="grow" type="email" name="email" placeholder="you@company.com" required autofocus><button>Email me a link</button></form>`);
}

export function sent(email, devLink) {
  return layout('Check your email', `<h1>Check your email</h1><p>We sent a sign-in link to <b>${esc(email)}</b>. It expires in 15 minutes.</p>
${devLink ? `<div class="card"><span class="badge">dev mode</span><p style="margin-top:8px">Email is not configured, so here is the link:</p><a href="${esc(devLink)}">${esc(devLink)}</a></div>` : ''}`);
}

export function confirm(token, next, row) {
  const device = !!row.device_code;
  return layout('Confirm sign-in', `<h1>${device ? 'Sign in your terminal?' : 'Sign in to Shed'}</h1>
<p>${device ? `A terminal asked to sign in as <b>${esc(row.email)}</b>. Approve only if you just ran <code>shed login</code> yourself.` : `Continue as <b>${esc(row.email)}</b>.`}</p>
<form method="post" action="/login/verify"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="next" value="${esc(next)}">
<button>${device ? 'Approve terminal' : 'Sign in'}</button></form>`);
}

export function message(text, link) {
  return layout('Shed', `<h1 style="font-size:22px">${esc(text)}</h1>${link ? `<p><a href="${esc(link)}">Continue</a></p>` : ''}`);
}

export function noAccess(email, app, ownerEmail) {
  return layout('No access', `<h1>You don't have access to ${esc(app.name)}</h1>
<p>You're signed in as <b>${esc(email)}</b>. Ask ${ownerEmail ? `<a href="mailto:${esc(ownerEmail)}?subject=${encodeURIComponent('Access to ' + app.name)}">${esc(ownerEmail)}</a>` : 'the owner'} to share it with you.</p>
<p><a href="/_shed/logout">Use a different account</a></p>`);
}

export function dashboard(user, cfg) {
  return layout('Your apps', `
<div class="row"><h1 class="grow" style="margin:0">Your apps</h1></div>
<div id="apps"><p>Loading…</p></div>
<h2>Deploy something</h2>
<pre>npx shedcloud login --server ${esc(`${cfg.proto}//${cfg.baseHost}`)}
npx shedcloud deploy ./folder-with-index-html</pre>
<p class="muted">Agents can deploy too: add <code>npx shedcloud mcp</code> as an MCP server in Claude Code, Cursor or any MCP client.</p>
<script>
const ORG = ${JSON.stringify(cfg.orgDomain)};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api = async (p, body) => {
  const r = await fetch(p, { method: body ? 'POST' : 'GET', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};
const opts = (sel, list) => list.map((v) => '<option' + (v === sel ? ' selected' : '') + '>' + v + '</option>').join('');
function access(a) {
  const bits = [];
  if (a.public_role !== 'none') bits.push('anyone with the link can ' + (a.public_role === 'editor' ? 'edit' : 'view'));
  if (a.org_role !== 'none') bits.push('everyone at ' + ORG + ' can ' + (a.org_role === 'editor' ? 'edit' : 'view'));
  return bits.length ? bits.join(' · ') : 'only people you add';
}
async function load() {
  const { apps } = await api('/api/apps');
  const el = document.getElementById('apps');
  if (!apps.length) { el.innerHTML = '<div class="card"><p>No apps yet. Deploy one with the command below.</p></div>'; return; }
  el.innerHTML = apps.map((a) => '<div class="card" data-slug="' + esc(a.slug) + '"><div class="row"><div class="grow"><div class="app-title"><a href="' + esc(a.url) + '">' + esc(a.name) + '</a></div>' +
    '<div class="muted">' + esc(a.url) + ' · v' + a.version + ' · ' + esc(access(a)) + '</div></div><span class="badge">' + esc(a.role) + '</span>' +
    (a.role === 'owner' ? '<button class="ghost" data-act="share">Share</button>' : '') + '</div><div class="share"></div></div>').join('');
}
async function openShare(card) {
  const slug = card.dataset.slug, box = card.querySelector('.share');
  if (box.classList.toggle('open') === false) return;
  const a = await api('/api/apps/' + slug);
  box.innerHTML = '<div class="members">' + (a.members.map((m) => '<div><span>' + esc(m.email) + '</span><span class="muted">' + esc(m.role) + '</span></div>').join('') || '<p class="muted">Only you so far.</p>') + '</div>' +
    '<form class="row" style="margin-top:12px" data-act="add"><input class="grow" type="email" name="email" placeholder="teammate@company.com" required><select name="role">' + opts('editor', ['viewer','editor','owner','none']) + '</select><button>Add</button></form>' +
    '<div class="row" style="margin-top:12px">' + (ORG ? '<label class="muted">Everyone at ' + esc(ORG) + ' <select data-k="org_role">' + opts(a.org_role, ['none','viewer','editor']) + '</select></label>' : '') +
    '<label class="muted">Anyone with the link <select data-k="public_role">' + opts(a.public_role, ['none','viewer','editor']) + '</select></label></div>';
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act=share]'); if (b) openShare(b.closest('.card')); });
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-act=add]'); if (!f) return; e.preventDefault();
  const card = f.closest('.card');
  try { await api('/api/apps/' + card.dataset.slug + '/share', { members: [{ email: f.email.value, role: f.role.value }] }); } catch (err) { alert(err.message); }
  card.querySelector('.share').classList.remove('open'); openShare(card);
});
document.addEventListener('change', async (e) => {
  const s = e.target.closest('select[data-k]'); if (!s) return;
  const card = s.closest('.card');
  try { await api('/api/apps/' + card.dataset.slug + '/share', { [s.dataset.k]: s.value }); await load(); } catch (err) { alert(err.message); }
});
load().catch((e) => { document.getElementById('apps').innerHTML = '<p>' + esc(e.message) + '</p>'; });
</script>`, user);
}
