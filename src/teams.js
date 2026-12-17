// Cloud Team pages: a team's settings on the platform (/teams/<team>), and the team's
// own address (<team>.<server>), where members find every app the team has.
import { esc, layout, clientBase } from './pages.js';

const CSS = `
.back { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute); text-decoration: none }
.back:hover { color: var(--ink); background: none; text-decoration: underline }
.t-head { padding: 26px 0 34px; border-bottom: 2px solid var(--ink) }
.t-head h1 { margin-top: 12px; overflow-wrap: anywhere }
.t-meta { font: 400 14px/1.7 var(--mono); color: var(--mute); margin-top: 14px; display: flex; flex-wrap: wrap; gap: 0 18px }
.t-meta a { color: var(--ink) }
.set { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 7fr); gap: 56px; padding: 40px 0; border-bottom: 1px solid var(--hair) }
.set:last-child { border-bottom: 0 }
.set-h h2 { font-size: 21px } .set-h p { margin-top: 10px; color: var(--ink-2); font-size: 15px; line-height: 1.5; max-width: 36ch }
.rows > div { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--hair) }
.rows > div:first-child { border-top: 1px solid var(--hair) }
.rows .sh-mono { overflow-wrap: anywhere; min-width: 0 }
.rows select { width: 140px; flex: none; padding: 8px 28px 8px 10px; font-size: 15px }
.add { display: flex; gap: 10px; flex-wrap: wrap } .add input[type=email] { flex: 1 1 220px } .add select { width: 130px }
.inv { display: flex; gap: 8px; align-items: center; margin-top: 10px; font-size: 14px; color: var(--ink-2); text-transform: none; letter-spacing: 0; font-family: var(--sans) }
.meter { height: 8px; background: var(--paper-2); margin-top: 8px } .meter i { display: block; height: 100%; background: var(--ink) }
.limits td:first-child { color: var(--mute) }
.t-apps a.name { font-weight: 700; font-stretch: 110%; font-size: 18px; text-decoration: none } .t-apps a.name:hover { text-decoration: underline; background: none }
.t-apps .addr { display: block; font: 400 13px/1.5 var(--mono); color: var(--mute) }
@media (max-width: 860px) { .set { grid-template-columns: 1fr; gap: 20px; padding: 30px 0 } }
`;

// /teams/<team> on the platform: members, apps and limits. Team admins change members here.
export function teamPage(user, cfg, slug) {
  return layout(slug, `<style>${CSS}</style>
<a class="back" href="/">← Your apps</a>
<div id="team"><p class="sh-mute" style="margin-top:26px">Loading…</p></div>
<script>${clientBase(user, cfg)}
const SLUG = ${JSON.stringify(slug)};
let flash = '';
const roles = [['member', 'Member'], ['admin', 'Admin'], ['none', 'Remove']];
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const meter = (used, max) => max ? '<div class="meter" aria-hidden="true"><i style="width:' + Math.min(100, Math.round(used / max * 100)) + '%"></i></div>' : '';
function section(title, blurb, body) {
  return '<section class="set"><div class="set-h"><h2>' + title + '</h2><p>' + blurb + '</p></div><div class="set-b">' + body + '</div></section>';
}
async function load() {
  const el = document.getElementById('team');
  let t;
  try { t = await api('/api/teams/' + SLUG); }
  catch (err) { el.innerHTML = '<div class="t-head"><h1 class="h-msg">' + (err.status === 404 ? 'No team here.' : 'Something went wrong.') + '</h1><p class="lead" style="margin-top:14px">' + esc(err.message) + '</p></div>'; return; }
  document.title = t.name + ' — Shed';
  const admin = t.role === 'admin' || IS_ADMIN;
  const note = flash; flash = '';
  const L = t.limits, U = t.usage;
  const head = '<header class="t-head"><div class="row"><span class="sh-label">' + esc(t.plan) + '</span><span class="sh-tape' + (t.role === 'admin' ? '' : ' is-ghost') + '">' + esc(t.role || 'shed admin') + '</span></div>' +
    '<h1 class="h-msg">' + esc(t.name) + '</h1>' +
    '<div class="t-meta"><a href="' + esc(t.url) + '">' + esc(host(t.url)) + '</a><span>' + plural(U.apps, 'app') + (L.apps ? ' of ' + L.apps : '') + '</span><span>' + plural(U.members, 'member') + (L.members ? ' of ' + L.members : '') + '</span></div>' +
    (t.billing && t.billing !== 'active' && t.billing !== 'trialing' ? '<p role="status" style="margin-top:18px;padding:10px 14px;border-left:3px solid var(--ink);background:var(--paper-2)">Payment for this team is ' + esc(t.billing.replace('_', ' ')) + '. Its apps still work. ' + (admin ? 'Update the card under Billing to keep it that way.' : 'Ask a team admin to update the card.') + '</p>' : '') +
    (new URLSearchParams(location.search).has('welcome') ? '<p role="status" style="margin-top:18px;padding:10px 14px;border-left:3px solid var(--ink);background:var(--paper-2)">Your team is ready. Add your people below, then publish into it: say “make it for ' + esc(t.name) + '” in Claude or ChatGPT.</p>' : '') +
    '<div class="row" style="margin-top:24px"><a class="sh-btn" href="' + esc(t.url) + '">Open team page</a>' + (admin && t.billing ? '<button class="is-quiet" id="billing">Billing</button>' : '') + '</div></header>';
  const apps = t.apps.length ? '<div class="rows">' + t.apps.map((a) => '<div><span><a href="/apps/' + encodeURIComponent(a.slug) + '">' + esc(a.name) + '</a> <span class="sh-mute sh-mono">' + esc(host(a.url)) + '</span><br><small class="sh-mute">by ' + esc(a.owner) + ', v' + a.version + ', ' + ago(a.updated_at) + ' · team can ' + (a.team_role === 'editor' ? 'edit' : a.team_role === 'viewer' ? 'view' : 'not open it') + '</small></span><span class="sh-tape is-ghost">' + esc(a.role) + '</span></div>').join('') + '</div>'
    : '<p class="sh-mute">No apps yet. Deploy one into the team:</p>';
  const deployHint = '<pre class="sh-cmd" style="margin-top:14px"><span class="l"><span class="p">$ </span>npx shedcloud deploy ./my-tool --team ' + esc(SLUG) + '</span><span class="l"><span class="c"># or move one you have: npx shedcloud team move my-tool ' + esc(SLUG) + '</span></span></pre>';
  const people = '<div class="rows">' + t.members.map((m) => '<div><span class="sh-mono">' + esc(m.email) + '</span>' +
    (admin ? sel(m.role, roles, 'data-member="' + esc(m.email) + '" aria-label="Role for ' + esc(m.email) + '"') : '<span class="sh-tape is-ghost">' + esc(m.role) + '</span>') + '</div>').join('') + '</div>' +
    (admin ? '<form data-act="add" style="margin-top:18px"><div class="add"><input type="email" name="email" placeholder="name@company.com" required aria-label="Email to add">' + sel('member', roles.slice(0, 2), 'name="role" aria-label="Role"') + '<button>Add</button></div>' +
      '<label class="inv"><input type="checkbox" name="invite" checked> Email them a link that signs them in</label></form>' : '') +
    (note ? '<p class="sh-note" role="status" style="margin-top:14px">' + esc(note) + '</p>' : '');
  const limits = '<table class="sh-ledger limits"><tbody>' +
    '<tr><td>Apps</td><td>' + U.apps + (L.apps ? ' of ' + L.apps + meter(U.apps, L.apps) : '') + '</td></tr>' +
    '<tr><td>Members</td><td>' + U.members + (L.members ? ' of ' + L.members + meter(U.members, L.members) : '') + '</td></tr>' +
    '<tr><td>Per deploy</td><td>' + L.deploy_mb + ' MB</td></tr><tr><td>Data per app</td><td>' + L.data_mb_per_app + ' MB, ' + L.records_per_app.toLocaleString() + ' records</td></tr>' +
    '<tr><td>Versions kept</td><td>Last ' + L.versions + '</td></tr></tbody></table>' +
    '<p class="sh-mute" style="font-size:14px;margin-top:12px">Team apps don\\'t count against anyone\\'s own apps. ' + (CONTACT ? 'Need more? <a href="' + esc(CONTACT) + '">Reach out</a>.' : '') + '</p>';
  el.innerHTML = head +
    section('Apps', 'Everyone on the team can open these. Each app\\'s owner chooses whether the team can view or edit it.', apps + deployHint) +
    section('People', admin ? 'Members open and deploy team apps. Admins also manage people and every team app.' : 'Only a team admin can add or remove people.', people) +
    section('Plan', esc(t.plan) + (t.price ? ': ' + esc(t.price) + '.' : '.'), limits);
}
document.addEventListener('click', async (e) => {
  if (e.target.id !== 'billing') return;
  e.target.disabled = true;
  try { location.href = (await api('/api/teams/' + SLUG + '/billing', {})).url; } catch (err) { alert(err.message); e.target.disabled = false; }
});
const change = async (members, invite) => {
  try {
    const r = await api('/api/teams/' + SLUG + '/members', { members, invite });
    if (r.invited && r.invited.length) flash = 'Emailed ' + r.invited.join(', ') + ' a link that signs them in and opens the team page.';
    if (r.invite_failed && r.invite_failed.length) flash = "Couldn't email " + r.invite_failed.join(', ') + ': send them the team address yourself.';
  } catch (err) { alert(err.message); }
  await load();
};
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-act=add]'); if (!f) return; e.preventDefault();
  change([{ email: f.email.value, role: f.role.value }], f.invite.checked);
});
document.addEventListener('change', (e) => {
  const s = e.target; if (!s.dataset.member) return;
  if (s.value === 'none' && !confirm('Remove ' + s.dataset.member + ' from the team? They lose access to team apps unless those were shared with them directly.')) return load();
  change([{ email: s.dataset.member, role: s.value }]);
});
const IS_ADMIN = ${JSON.stringify(!!cfg.admins?.(user.email))};
const CONTACT = ${JSON.stringify(cfg.contact)};
load();
</script>`, user);
}

// <team>.<server>: the team's front door. Server-rendered, no scripts: it's a list of links.
export function teamHome(team, user, role, apps, members, home, cfg) {
  const host = (u) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const can = (r) => (r === 'owner' ? 'own' : r === 'editor' ? 'edit' : 'view');
  const list = apps.length
    ? `<table class="sh-ledger t-apps"><thead><tr><th>App</th><th>Updated</th><th>You can</th></tr></thead><tbody>${apps.map((a) => `<tr>
        <td><a class="name" href="${esc(a.url)}">${esc(a.name)}</a><span class="addr">${esc(host(a.url))}</span></td>
        <td class="sh-mono">${new Date(a.updated_at).toISOString().slice(0, 10)} · v${a.version}</td>
        <td><span class="sh-tape${a.role === 'owner' ? '' : ' is-ghost'}">${can(a.role)}</span></td></tr>`).join('')}</tbody></table>`
    : `<p class="lead" style="margin-top:20px">No apps yet. Deploy one into the team:</p><pre class="sh-cmd"><span class="l"><span class="p">$ </span>npx shedcloud deploy ./my-tool --team ${esc(team.slug)}</span></pre>`;
  return layout(team.name, `<style>${CSS}</style>
<header class="t-head" style="border-bottom:0;padding-bottom:0"><div class="row"><span class="sh-label">Team</span><span class="sh-tape is-ghost">${esc(role)}</span></div>
<h1 class="h-msg">${esc(team.name)}</h1>
<div class="t-meta"><span>${apps.length} app${apps.length === 1 ? '' : 's'}</span><span>${members.length} ${members.length === 1 ? 'person' : 'people'}</span><span>You're ${esc(user.email)}</span></div>
<div class="row" style="margin-top:24px"><a class="sh-btn is-quiet" href="${esc(home)}teams/${esc(team.slug)}">${role === 'admin' ? 'Manage team' : 'Team details'}</a><a class="sh-btn is-quiet" href="/_shed/logout">Sign out here</a></div></header>
<div style="margin-top:34px">${list}</div>`, null, { home });
}
