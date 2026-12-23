// Team pages: a team's settings on the platform (/teams/<team>), and the team's
// own address (<team>.<server>), where members find every app the team has.
import { esc, layout, clientBase, BILLING_JS } from './pages.js';
import { CARD_JS, SEARCH_ICON } from './dashboard.js';
import { BOX_CSS } from './app-page.js';

const CSS = `${BOX_CSS}
.say { margin: 0 0 18px; max-width: none; color: var(--ink-2); font-size: 15px } .say b { background: var(--tint); color: var(--ink); padding: 3px 8px; font-weight: 600 }
.head { display: flex; justify-content: space-between; align-items: center; gap: 12px 24px; flex-wrap: wrap; margin-bottom: 18px } .head .say { margin: 0; flex: 1 1 320px } .head .search { flex: 0 1 280px }
.scroll.is-team { max-height: 460px }
.status { margin: 0 0 18px; padding: 11px 14px; max-width: none; background: var(--card); border: 1.5px solid var(--hair); border-left: 5px solid #f2c200 }
@media (max-width: 600px) { .head .search { flex: 1 0 100% } }
.status { display: flex; justify-content: space-between; align-items: center; gap: 10px 20px; flex-wrap: wrap } .status > span { flex: 1 1 300px } .status.is-bad { border-left-color: var(--stop) } .status .bill-err { flex-basis: 100%; color: var(--stop); font-weight: 600 } .status .bill-err:empty { display: none }
.ready { margin: 0 0 24px; padding: 26px 28px; background: var(--card); border: 2px solid var(--ink); box-shadow: 8px 8px 0 #f2c200; animation: ready .45s cubic-bezier(.2, .7, .2, 1) both } .ready h2 { font-size: clamp(26px, 3vw, 36px); font-stretch: 120%; letter-spacing: -.02em } .ready p { margin: 8px 0 0; color: var(--ink-2); max-width: 64ch }
@keyframes ready { from { opacity: 0; transform: translateY(12px) } } @media (prefers-reduced-motion: reduce) { .ready { animation: none } }
`;
const askFor = (name) => `“Put this on Shed for ${esc(name)}.”`;

// /teams/<team> on the platform: its apps and its people, a tab each. Team admins change members here.
export function teamPage(user, cfg, slug) {
  return layout(slug, `
<div id="team"><header class="sun bar is-plain"><div class="w"><a class="back" href="/">← Your apps</a><h1>${esc(slug)}</h1></div></header><div class="w under"><p class="sh-mute">Loading…</p></div></div>
<script>${clientBase(user, cfg)}${CARD_JS}${BILLING_JS}
const SLUG = ${JSON.stringify(slug)};
let flash = '', team = null, q = '';
// Back from paying: say so once, not on every reload.
const CAME = new URLSearchParams(location.search), WELCOME = CAME.get('welcome'), ASKED = CAME.get('asked');
if (WELCOME) history.replaceState(null, '', location.pathname + location.hash);
const $ = (id) => document.getElementById(id);
const roles = [['member', 'Member'], ['admin', 'Admin'], ['none', 'Remove']];
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const people = (n) => n + (n === 1 ? ' person' : ' people');
// Someone who just started the team lands on People: adding them is the next thing to do.
function showTab() {
  if (!team) return;
  const welcome = WELCOME && WELCOME !== 'back';
  const id = ['apps', 'people'].includes(location.hash.slice(1)) ? location.hash.slice(1) : welcome ? 'people' : 'apps';
  document.querySelectorAll('.tabs a').forEach((t) => { if (t.hash === '#' + id) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
  document.querySelectorAll('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== id));
}
addEventListener('hashchange', showTab);
function drawApps() {
  const hit = team.apps.filter((a) => (a.name + ' ' + a.slug + ' ' + a.owner).toLowerCase().includes(q.trim().toLowerCase()));
  $('cards').innerHTML = hit.length ? '<ul class="grid">' + hit.map((a) => card(a, true, 'by ' + (a.owner === ME ? 'you' : a.owner))).join('') + '</ul>'
    : '<div class="none"><p>' + (team.apps.length ? 'No apps match “' + esc(q.trim()) + '”.' : 'No apps yet. The first one shows up here.') + '</p></div>';
}
async function load() {
  const el = $('team');
  let t;
  try { t = await api('/api/teams/' + SLUG); }
  catch (err) { el.innerHTML = '<header class="sun bar is-plain"><div class="w"><a class="back" href="/">← Your apps</a><h1>' + (err.status === 404 ? 'No team here.' : 'Something went wrong.') + '</h1></div></header><div class="w under"><p class="lead">' + esc(err.message) + '</p></div>'; return; }
  team = t;
  document.title = t.name + ' — Shed';
  const admin = t.role === 'admin' || IS_ADMIN;
  const note = flash; flash = '';
  const L = t.limits, U = t.usage;
  const over = t.billing === 'canceled' || t.billing === 'incomplete_expired', late = t.billing === 'past_due' || t.billing === 'unpaid';
  const head = '<header class="sun bar"><div class="w"><a class="back" href="/">← Your apps</a><div class="bar-row"><div class="who-app"><h1>' + esc(t.name) + '</h1>' +
    '<div class="app-meta"><a href="' + esc(t.open_url || t.url) + '">' + esc(host(t.url)) + '</a><span>' + plural(U.apps, 'app') + (L.apps ? ' of ' + L.apps : '') + '</span><span>' + people(U.members) + (L.members ? ' of ' + L.members : '') + '</span><span>' + (t.role ? 'You’re ' + (t.role === 'admin' ? 'an admin' : 'a member') : 'You run this Shed') + '</span></div></div>' +
    '<div class="acts">' + (admin && t.billing ? '<button class="is-quiet is-small" id="billing">Billing</button>' : '') + '<a class="sh-btn is-small" href="' + esc(t.open_url || t.url) + '">Open team page</a></div></div>' +
    '<nav class="tabs" aria-label="About this team"><a href="#apps">Apps<b>' + t.apps.length + '</b></a><a href="#people">People<b>' + t.members.length + '</b></a></nav></div></header>';
  const line = (bad, text, btn) => '<div role="status" class="status' + (bad ? ' is-bad' : '') + '"><span>' + text + '</span>' + (admin ? btn : '') + '<span class="bill-err" role="alert"></span></div>';
  const status = (late ? line(true, '<b>The last payment for this team didn’t go through.</b> Its apps still work. ' + (admin ? 'Update the card to keep the plan.' : 'Ask an admin to update the card.'), '<button class="is-small" data-bill="portal">Update card</button>')
    : over ? line(true, '<b>This team’s plan has ended.</b> Its apps still work, and nothing was deleted. ' + (admin ? 'Start it again to keep the team going.' : 'An admin can start it again.'), '<button class="is-small" data-bill="restart">Restart the plan</button>')
    : t.plan_ends_at ? line(false, 'This team’s plan ends on <b>' + new Date(t.plan_ends_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) + '</b>.', '<button class="is-quiet is-small" data-bill="portal">Keep the plan</button>') : '') +
    (WELCOME ? '<section class="ready" role="status"><h2>' + (WELCOME === 'back' ? 'Welcome back, ' + esc(t.name) + '.' : esc(t.name) + ' is ready.') + '</h2><p>' +
      (WELCOME === 'back' ? 'The team’s plan is on again, and everything is where you left it.' : (ASKED ? '<b>' + esc(ASKED) + '</b> was taken while you were paying, so your address is <b>' + esc(host(t.url)) + '</b>. ' : 'You’re its admin. ') +
      'Add the people you work with below. Then tell your AI <b>“Put this on Shed for ' + esc(t.name) + '.”</b>') + '</p></section>' : '');
  const apps = '<div class="head"><p class="say">To add an app, tell your AI <b>“Put this on Shed for ' + esc(t.name) + '.”</b></p>' +
    (t.apps.length > 8 ? '<label class="search">${SEARCH_ICON}<input type="search" id="q" placeholder="Find an app" aria-label="Find an app" autocomplete="off"></label>' : '') + '</div><div id="cards"></div>';
  const list = '<div class="people scroll is-team">' + t.members.map((m) => '<div><span class="sh-mono cut" title="' + esc(m.email) + '">' + esc(m.email) + '</span>' +
    (admin ? sel(m.role, roles, 'data-member="' + esc(m.email) + '" aria-label="Role for ' + esc(m.email) + '"') : '<span class="sh-label">' + esc(m.role) + '</span>') + '</div>').join('') + '</div>';
  const box = (cls, title, body) => '<section class="box ' + cls + '"><h2 style="margin-bottom:14px">' + title + '</h2>' + body + '</section>';
  const members = '<div class="cols">' + box('is-8', 'On the team', list) +
    box('is-4', admin ? 'Add someone' : 'Who does what', (admin ? '<form data-act="add"><div class="add is-two"><input type="email" name="email" placeholder="name@company.com" required aria-label="Email to add" style="grid-column:1/-1">' + sel('member', roles.slice(0, 2), 'name="role" aria-label="Role"') + '<button>Add</button></div>' +
      '<label class="inv"><input type="checkbox" name="invite" checked> Email an invite</label></form>' : '') +
      (note ? '<p class="sh-note" role="status" style="margin:0 0 12px">' + esc(note) + '</p>' : '') +
      '<p style="margin:0"><b>Members</b> open the team’s apps and add new ones. <b>Admins</b> also manage people and every app.</p>' +
      (CONTACT ? '<p style="margin:12px 0 0"><a href="' + esc(CONTACT) + '">Need room for more people?</a></p>' : '')) + '</div>';
  const was = el.querySelector('.people') ? el.querySelector('.people').scrollTop : 0;
  el.innerHTML = head + '<div class="w under">' + status + '<div class="panel" data-panel="apps" hidden>' + apps + '</div><div class="panel" data-panel="people" hidden>' + members + '</div></div>';
  showTab(); drawApps();
  el.querySelector('.people').scrollTop = was;
  if ($('q')) { $('q').value = q; $('q').addEventListener('input', (e) => { q = e.target.value; drawApps(); }); }
}
document.addEventListener('click', (e) => {
  const b = e.target, kind = b.id === 'billing' ? 'portal' : b.dataset.bill; if (!kind) return;
  const out = b.closest('.status') && b.closest('.status').querySelector('.bill-err'); if (out) out.textContent = '';
  goBilling(b, kind === 'restart' ? '/api/billing/checkout' : '/api/teams/' + SLUG + '/billing', kind === 'restart' ? { team: SLUG } : {}, (m) => { if (out) out.textContent = m; else alert(m); });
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
</script>`, user, { head: `<style>${CSS}</style>` });
}

// <team>.<server>: the team's front door. Server-rendered, no scripts: it's a grid of links.
export function teamHome(team, user, role, apps, members, home, cfg) {
  const host = (u) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const can = (r) => (r === 'viewer' ? 'view' : 'edit');
  const list = apps.length
    ? `<ul class="grid">${apps.map((a) => `<li class="app"><div class="app-top"><div><a class="name" href="${esc(a.open_url || a.url)}" title="${esc(a.name)}">${esc(a.name)}</a><span class="addr cut">${esc(host(a.url))}</span></div></div>
        <div class="app-end"><div class="cut"><div class="cut">You can ${can(a.role)}</div><small class="cut">Updated ${new Date(a.updated_at).toISOString().slice(0, 10)}</small></div><a class="sh-btn is-quiet" href="${esc(a.open_url || a.url)}" aria-label="Open ${esc(a.name)}">Open</a></div></li>`).join('')}</ul>`
    : `<div class="none"><p>No apps yet. To add the first, tell your AI ${askFor(team.name)}</p></div>`;
  return layout(team.name, `
<header class="sun bar is-plain"><div class="w"><div class="bar-row"><div class="who-app"><h1>${esc(team.name)}</h1>
<div class="app-meta"><span>${apps.length} app${apps.length === 1 ? '' : 's'}</span><span>${members.length} ${members.length === 1 ? 'person' : 'people'}</span><span>You’re ${esc(user.email)}</span></div></div>
<div class="acts"><a class="sh-btn is-quiet is-small" href="/_shed/logout">Sign out here</a><a class="sh-btn is-small" href="${esc(home)}teams/${esc(team.slug)}">${role === 'admin' ? 'Manage team' : 'Team details'}</a></div></div></div></header>
<div class="w under">${list}</div>`, null, { home, head: `<style>${CSS}</style>` });
}
