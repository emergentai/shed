// One app's own page: who uses it, what people entered, who can open it, its versions and its settings.
// One tab at a time, so nothing is more than a click away and no tab is much taller than the window.
// Owners change things here; anyone else with access sees a read-only summary.
import { esc, layout, clientBase } from './pages.js';
import { BAND_CSS, SEARCH_ICON } from './dashboard.js';

/** Boxes, people lists and the header of an app's page. Shared with a team's page. */
export const BOX_CSS = `${BAND_CSS}
.back { display: inline-block; margin-bottom: 18px; font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--ink-2); text-decoration: none } .back:hover { background: none; color: var(--ink); text-decoration: underline }
.app-meta { display: flex; flex-wrap: wrap; gap: 2px 18px; margin-top: 8px; font: 400 14px/1.5 var(--mono); color: var(--ink-2) } .app-meta a { color: var(--ink); overflow-wrap: anywhere }
.bar.is-plain { padding-bottom: 30px }
.panel { min-height: 420px }
.cols { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; align-items: stretch }
.box { grid-column: span 6; min-width: 0; display: flex; flex-direction: column; padding: 20px 22px 22px; background: var(--card); border: 1.5px solid var(--hair) } .box.is-8 { grid-column: span 8 } .box.is-4 { grid-column: span 4 } .box.is-12 { grid-column: 1 / -1 }
.box > h2, .box-h h2 { font-size: 19px } .box-h { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; margin-bottom: 14px } .box-h a { font-size: 14px; white-space: nowrap }
.box > p { color: var(--ink-2); font-size: 15px; margin: 8px 0 14px } .box > p b { color: var(--ink) }
@media (max-width: 900px) { .box, .box.is-8, .box.is-4 { grid-column: 1 / -1; padding: 16px 16px 18px } .cols { gap: 12px } .panel { min-height: 0 } }
.cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0 }

/* Long lists scroll inside their box, so the page doesn't. */
.scroll { overflow-y: auto; max-height: 196px; scrollbar-width: thin; margin-right: -10px; padding-right: 10px } .scroll.is-tall { max-height: 326px }
.people > div { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 46px; padding: 5px 0; border-top: 1px solid var(--hair) } .people > div:first-child { border-top: 0 } .people select { padding: 7px 28px 7px 9px; font-size: 14px; flex: none }
.add { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 8px } .add.is-two { grid-template-columns: minmax(0, 1fr) auto } @media (max-width: 560px) { .add { grid-template-columns: minmax(0, 1fr) auto } .add input[type=email] { grid-column: 1 / -1 } }
.inv { display: flex; gap: 8px; align-items: center; margin: 10px 0 12px; font: 400 14px/1.3 var(--sans); color: var(--ink-2); text-transform: none; letter-spacing: 0 } .inv input { width: auto; margin: 0; accent-color: var(--ink) }
`;

const CSS = `${BOX_CSS}
.who-app { flex: 1 1 420px; min-width: 0 }
/* Overview */
.stats { display: flex; gap: 12px 40px; flex-wrap: wrap } .stat { display: flex; align-items: baseline; gap: 9px } .stat b { font: 800 44px/1 var(--sans); font-stretch: 114%; letter-spacing: -.02em } .stat span { font-size: 15px; color: var(--ink-2) }
.bars { display: flex; align-items: flex-end; gap: 3px; flex: 1; min-height: 112px; margin-top: 18px; border-bottom: 2px solid var(--ink) }
.bars i { flex: 1; align-self: stretch; display: flex; align-items: flex-end } .bars i::after { content: ""; width: 100%; height: var(--h); background: #f2c200; border: 1.5px solid #15140f; border-bottom: 0 } .bars i.is-zero::after { height: 0; border: 0 } .bars i:hover::after { background: var(--ink) }
.bars-axis { display: flex; justify-content: space-between; margin-top: 6px; font: 400 12px/1.4 var(--mono); color: var(--mute) }
.list { list-style: none; margin: 0; padding: 0 } .list li { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 39px; padding: 5px 0; border-top: 1px solid var(--hair); font-size: 14.5px } .list li:first-child { border-top: 0 }
.list li > span:last-child:not(.sh-tape):not(.cut) { flex: none; color: var(--mute); font-size: 13.5px }
.ways li { justify-content: flex-start } .ways li::before { content: ""; flex: none; width: 9px; height: 9px; background: #f2c200; box-shadow: 0 0 0 1.5px var(--ink) }
.newest button { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 130px minmax(0, 1fr) auto; gap: 14px; align-items: center; width: 100%; min-height: 39px; cursor: pointer; font-size: 14.5px } .newest li { padding: 0 } .newest button:hover { background: var(--tint); box-shadow: -8px 0 var(--tint), 8px 0 var(--tint) } .newest button:focus-visible { outline: 3px solid #f2c200 } .newest .sh-mono { color: var(--mute) } .newest small { font-size: 13.5px }
@media (max-width: 560px) { .newest button { grid-template-columns: minmax(0, 1fr) auto } .newest .sh-mono { display: none } }

/* Entries: one collection at a time, one line an entry, a page at a time */
.data { display: grid; grid-template-columns: 208px minmax(0, 1fr); gap: 24px; align-items: start }
.sets { display: flex; flex-direction: column; gap: 2px } .sets button { display: flex; justify-content: space-between; gap: 12px; padding: 11px 12px; background: transparent; border: 0; border-left: 5px solid transparent; color: var(--ink); font-size: 15px; text-align: left } .sets button b { font: 500 12.5px/1 var(--mono); color: var(--mute) }
.sets button:hover { background: var(--paper-2); color: var(--ink) } .sets button[aria-pressed=true] { background: var(--card); border-left-color: #f2c200; box-shadow: inset 0 0 0 1.5px var(--hair) }
.data-h { display: flex; justify-content: space-between; align-items: center; gap: 10px 16px; flex-wrap: wrap; margin-bottom: 12px } .data-h p:empty { display: none } .data-h p { margin: 0; font-size: 14px; color: var(--mute) } .data-h .row { flex: 1 1 300px; justify-content: flex-end; flex-wrap: nowrap } .data-h .search { flex: 0 1 260px }
.rows { width: 100%; table-layout: fixed; border-collapse: collapse; background: var(--card); border: 1.5px solid var(--hair); font-size: 14.5px }
.rows th { padding: 11px 12px 10px; text-align: left; font: 500 11.5px/1 var(--mono); text-transform: uppercase; letter-spacing: .07em; color: var(--mute); border-bottom: 2px solid var(--ink) } .rows th, .rows td { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.rows td { height: 41px; padding: 0 12px; border-top: 1px solid var(--hair) } .rows tr:first-child td { border-top: 0 } .rows .by { width: 21% } .rows .when { width: 122px } .rows td.by, .rows td.when { color: var(--ink-2) } .rows td.by { font: 400 13px/1 var(--mono) }
.rows tbody tr { cursor: pointer } .rows tbody tr:hover td { background: var(--tint) } .rows .linkish { text-decoration: none; font-weight: 600 } .rows .linkish:hover { background: none; color: inherit; border: 0 }
.pager { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 12px; font-size: 14px; color: var(--mute) } .pager > div { display: flex; gap: 8px }
@media (max-width: 900px) { .data { grid-template-columns: minmax(0, 1fr); gap: 14px } .sets { flex-direction: row; overflow-x: auto; scrollbar-width: none } .sets button { flex: none; border-left: 0; border-bottom: 4px solid transparent } .sets button[aria-pressed=true] { border-bottom-color: #f2c200 } .sets .all { display: none } }
@media (max-width: 640px) { .data-h .row { flex-wrap: wrap; justify-content: flex-start } .data-h .search { flex: 1 0 100% } .rows .k2, .rows .k3, .rows .k4, .rows .by { display: none } .rows .when { width: 104px } }
/* One entry in full, beside the table */
.entry { margin: 0 0 0 auto; width: min(480px, 100vw); height: 100dvh; max-height: none; max-width: none; padding: 0; border: 0; border-left: 2px solid var(--ink); background: var(--paper); color: var(--ink); overscroll-behavior: contain } .entry::backdrop { background: rgba(21, 20, 15, .45) }
.entry[open] { display: flex; flex-direction: column } .entry-h { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 14px 20px; border-top: 5px solid #f2c200; border-bottom: 1px solid var(--hair) } .entry-h b { font-size: 17px; font-stretch: 108% } .entry-h .row { gap: 6px; flex-wrap: nowrap } .entry-h button { padding: 8px 11px }
.entry dl { flex: 1; overflow-y: auto; margin: 0; padding: 6px 20px 20px } .entry dt { margin-top: 16px; font: 500 11.5px/1.2 var(--mono); text-transform: uppercase; letter-spacing: .07em; color: var(--mute); overflow-wrap: anywhere } .entry dd { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere } .entry dd.is-data { font: 400 13px/1.5 var(--mono) }
.entry-f { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 12px 20px; border-top: 1px solid var(--hair); font-size: 13.5px; color: var(--mute) } .entry-f span { overflow-wrap: anywhere; min-width: 0 }

/* Sharing and settings */
.grant { display: flex; justify-content: space-between; align-items: center; gap: 18px; padding: 11px 0; border-top: 1px solid var(--hair); font: 400 15.5px/1.35 var(--sans); text-transform: none; letter-spacing: 0; color: var(--ink) }
.grant select { width: 140px; flex: none; padding: 8px 28px 8px 10px; font-size: 15px } .grant input { width: 220px; padding: 8px 10px; font-size: 15px }
.grant.is-sub { padding-left: 22px; position: relative } .grant.is-sub::before { content: ""; position: absolute; left: 6px; top: 0; height: 50%; width: 10px; border-left: 1.5px solid var(--hair); border-bottom: 1.5px solid var(--hair) }
@media (max-width: 560px) { .grant { flex-wrap: wrap; gap: 8px } .grant select, .grant input { width: 100% } }
.vers { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr)); gap: 10px }
.vers li { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 64px; padding: 10px 14px; background: var(--card); border: 1.5px solid var(--hair) } .vers li.is-live { border-color: var(--ink); box-shadow: inset 0 3px 0 #f2c200 } .vers b { font: 600 15px/1.2 var(--mono) } .vers small { display: block; margin-top: 2px; font-size: 13px }
.uploads { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(360px, 100%), 1fr)); gap: 10px } .uploads li { display: flex; align-items: center; gap: 12px; padding: 12px; background: var(--card); border: 1.5px solid var(--hair) } .uploads li > div { flex: 1; min-width: 0 } .uploads a, .uploads small { display: block } .uploads a { font-weight: 650 } .uploads small { font-size: 13px }
.ext { flex: none; display: grid; place-items: center; width: 46px; height: 46px; background: var(--tint); font: 600 12px/1 var(--mono); text-transform: uppercase }
.opt { display: flex; gap: 12px; align-items: flex-start; text-transform: none; letter-spacing: 0; font: 600 16px/1.45 var(--sans); color: var(--ink) } .opt input { width: 18px; height: 18px; margin: 2px 0 0; flex: none; accent-color: var(--ink) }
.llms-ta { width: 100%; min-height: 220px; font: 400 13px/1.5 var(--mono); resize: vertical }
.llms-row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-top: 10px } .llms-row small { font: 400 12.5px/1.3 var(--mono); color: var(--mute) }
.snippet { font: 400 13px/1.5 var(--mono); background: var(--paper-2); padding: 10px 12px; margin: 0 0 10px; overflow-wrap: anywhere }
.is-danger h2 { color: var(--stop) } .box.is-danger { flex-direction: row; justify-content: space-between; align-items: center; gap: 12px 24px; flex-wrap: wrap } .box.is-danger p { margin: 4px 0 0 }
button.is-danger.is-quiet { color: var(--stop); border-color: var(--stop) } button.is-danger.is-quiet:not(:disabled):hover { background: var(--stop); color: #fff; border-color: var(--stop) }
.dom { padding: 14px 0; border-top: 1.5px solid var(--hair) } .dom:first-of-type { border-top: 0; padding-top: 0 }
.dom-h { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 6px } .dom-h b { font: 600 16px/1.3 var(--mono); overflow-wrap: anywhere } .dom-h .acts { margin-left: auto; display: flex; gap: 8px }
.dns { width: 100%; border-collapse: collapse; margin: 10px 0 0; font-size: 13.5px } .dns td { padding: 8px 10px 8px 0; vertical-align: top; border-top: 1px solid var(--hair) } .dns code { font: 400 13px/1.45 var(--mono); overflow-wrap: anywhere; word-break: break-all }
.dns td:first-child { width: 64px; font: 600 12px/1.6 var(--mono) }
@media (max-width: 560px) { .dns, .dns tbody, .dns tr, .dns td { display: block; width: auto } .dns td:first-child { width: auto; padding-bottom: 0; border-top: 1px solid var(--hair) } .dns td + td { border-top: 0; padding-top: 2px } .dom-h .acts { margin-left: 0 } }
.tab-lead { margin: 0 0 16px; color: var(--ink-2); max-width: none }
`;

export function appPage(user, cfg, slug) {
  return layout(slug, `
<div id="app"><header class="sun bar is-plain"><div class="w"><a class="back" href="/">← Your apps</a><div class="who-app"><h1>${esc(slug)}</h1></div></div></header><div class="w under"><p class="sh-mute">Loading…</p></div></div>
<dialog class="entry" id="entry" aria-label="Entry"></dialog>
<script>${clientBase(user, cfg)}
const SLUG = ${JSON.stringify(slug)};
let flash = '', app = null;
const $ = (id) => document.getElementById(id);
const roles = [['viewer', 'Can view'], ['editor', 'Can edit'], ['owner', 'Owner'], ['none', 'Remove']];
const grants = [['none', 'No access'], ['viewer', 'Can view'], ['editor', 'Can edit']];
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const entriesN = (n) => n.toLocaleString() + (n === 1 ? ' entry' : ' entries');
const size = (b) => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
const box = (title, body, { cls = '', link = '', blurb = '' } = {}) => '<section class="box ' + cls + '">' + (link ? '<div class="box-h"><h2>' + title + '</h2>' + link + '</div>' : '<h2' + (blurb ? '' : ' style="margin-bottom:14px"') + '>' + title + '</h2>') + (blurb ? '<p>' + blurb + '</p>' : '') + body + '</section>';

// ---- tabs: the address keeps the one you're on, so a reload or the back button brings it back
function tabsFor(a) {
  return [['overview', 'Overview'], ['entries', 'Entries', a.records], ['sharing', 'Sharing'], ...(a.files && a.files.count ? [['files', 'Files', a.files.count]] : []), ['versions', 'Versions', a.versions.length], ['settings', 'Settings']];
}
function showTab() {
  if (!app || app.role !== 'owner') return;
  const list = tabsFor(app), id = (list.find(([x]) => x === location.hash.slice(1)) || list[0])[0];
  document.querySelectorAll('.tabs a').forEach((t) => { const on = t.hash === '#' + id; t.toggleAttribute('aria-current', on); if (on) { t.setAttribute('aria-current', 'true'); t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } });
  document.querySelectorAll('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== id));
}
addEventListener('hashchange', showTab);

async function load() {
  const el = $('app');
  let a;
  try { a = await api('/api/apps/' + SLUG); }
  catch (err) {
    el.innerHTML = '<header class="sun bar is-plain"><div class="w"><a class="back" href="/">← Your apps</a><h1>' + (err.status === 404 ? 'No app here.' : 'Something went wrong.') + '</h1></div></header><div class="w under"><p class="lead">' + esc(err.message) + '</p></div>';
    return;
  }
  app = a;
  document.title = a.name + ' — Shed';
  const owner = a.role === 'owner';
  const note = flash; flash = '';
  const head = '<header class="sun bar' + (owner ? '' : ' is-plain') + '"><div class="w"><a class="back" href="/">← Your apps</a><div class="bar-row"><div class="who-app"><div>' +
    '<h1>' + esc(a.name) + '</h1>' +
    '<div class="app-meta"><a href="' + esc(a.open_url || a.url) + '">' + esc(host(a.url)) + '</a><span>v' + a.version + ', ' + ago(a.updated_at) + '</span>' + (owner ? '' : '<span>You can ' + (a.role === 'editor' ? 'edit' : 'view') + '</span>') + '</div></div></div>' +
    '<div class="acts"><button class="is-quiet is-small" data-copy-link="' + esc(a.url) + '">Copy link</button><a class="sh-btn is-small" href="' + esc(a.open_url || a.url) + '">Open app</a></div></div>' +
    (owner ? '<nav class="tabs" aria-label="About this app">' + tabsFor(a).map(([id, label, n]) => '<a href="#' + id + '">' + label + (n === undefined ? '' : '<b>' + n.toLocaleString() + '</b>') + '</a>').join('') + '</nav>' : '') + '</div></header>';
  if (!owner) {
    el.innerHTML = head + '<div class="w under"><div class="cols">' + box('Who can open it', '<p class="sh-mute">To change this, ask ' + esc(a.owner) + '.</p>', { blurb: esc(access(a)) + '.' }) + '</div></div>';
    return;
  }

  // Overview
  const v = a.visits, st = a.settings;
  const peak = Math.max(1, ...v.daily.map((d) => d.visitors));
  const visits = '<div class="stats"><div class="stat"><b>' + v.visitors.toLocaleString() + '</b><span>' + (v.visitors === 1 ? 'visitor' : 'visitors') + '</span></div><div class="stat"><b>' + v.views.toLocaleString() + '</b><span>' + (v.views === 1 ? 'view' : 'views') + '</span></div></div>' +
    '<div class="bars" role="img" aria-label="Visitors per day over the last 30 days">' + v.daily.map((d) => '<i class="' + (d.visitors ? '' : 'is-zero') + '" style="--h:' + Math.round(d.visitors / peak * 100) + '%" title="' + d.date + ': ' + plural(d.visitors, 'visitor') + ', ' + plural(d.views, 'view') + '"></i>').join('') + '</div>' +
    '<div class="bars-axis"><span>' + v.daily[0].date + '</span><span>today</span></div>';
  const seen = v.people.length ? '<ul class="list scroll" tabindex="0" aria-label="Who opened it">' + v.people.map((x) => '<li><span class="cut" title="' + esc(x.email) + ', ' + plural(x.views, 'view') + '">' + esc(x.email) + '</span><span>' + ago(x.last_at) + '</span></li>').join('') + '</ul>'
    : '<p class="sh-mute">' + (v.visitors ? 'Nobody signed in yet.' : 'Nobody yet. Copy the link and send it to someone.') + '</p>';
  const ways = '<ul class="list ways">' + access(a).split(', ').map((x) => '<li>' + esc(x.charAt(0).toUpperCase() + x.slice(1)) + '</li>').join('') + '</ul>';
  const overview = '<div class="cols">' + box('Last 30 days', visits, { cls: 'is-8' }) + box('Who opened it', seen, { cls: 'is-4' }) +
    box('Newest entries', '<div id="newest"><p class="sh-mute">Loading…</p></div>', { cls: 'is-8', link: '<a href="#entries">All entries</a>' }) +
    box('Who can open it', ways, { cls: 'is-4', link: '<a href="#sharing">Change</a>' }) + '</div>';

  // Sharing
  const people = '<form data-act="add"><div class="add"><input type="email" name="email" placeholder="name@example.com" required aria-label="Email to add">' + sel('viewer', roles.slice(0, 3), 'name="role" aria-label="Role"') + '<button>Add</button></div>' +
    '<label class="inv"><input type="checkbox" name="invite" checked> Email an invite</label></form>' +
    (note ? '<p class="sh-note" role="status" style="margin-bottom:12px">' + esc(note) + '</p>' : '') +
    '<div class="people scroll is-tall"><div><span class="sh-mono cut">' + esc(a.owner) + '</span><span class="sh-label">Creator</span></div>' +
    a.members.map((m) => '<div><span class="sh-mono cut" title="' + esc(m.email) + '">' + esc(m.email) + '</span>' + sel(m.role, roles, 'data-member="' + esc(m.email) + '" aria-label="Role for ' + esc(m.email) + '"') + '</div>').join('') + '</div>';
  const signedIn = a.signin_role && a.signin_role !== 'none';
  const general = '<div class="grants">' +
    (ORG ? '<label class="grant"><span>Everyone at ' + esc(ORG) + '</span>' + sel(a.org_role, grants, 'data-k="org_role"') + '</label>' : '') +
    '<label class="grant"><span>Anyone with the link, signed in</span>' + sel(a.signin_role || 'none', grants, 'data-k="signin_role"') + '</label>' +
    '<label class="grant is-sub"' + (signedIn || a.signin_domain ? '' : ' hidden') + '><span>…only emails at</span><input data-domain value="' + esc(a.signin_domain || '') + '" placeholder="yourcompany.com" aria-label="Only emails at this domain"></label>' +
    '<label class="grant"><span>Anyone with the link</span>' + sel(a.public_role, grants, 'data-k="public_role"') + '</label></div>';
  const sharing = '<div class="cols">' + box('People', people) + box('General access', general, { blurb: 'Now: <b>' + esc(access(a)) + '</b>.' }) + '</div>';

  // Files, versions, settings
  const ext = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1, i + 5) : 'file'; };
  const files = !a.files || !a.files.count ? '' : '<p class="tab-lead">' + plural(a.files.count, 'file') + ', ' + size(a.files.bytes) + '.' + (a.files.count > a.files.recent.length ? ' The newest ' + a.files.recent.length + ' are here.' : '') + '</p><ul class="uploads">' +
    a.files.recent.map((f) => '<li><span class="ext" aria-hidden="true">' + esc(ext(f.name)) + '</span><div><a class="cut" href="' + esc(f.url) + '" target="_blank" rel="noopener" title="' + esc(f.name) + '">' + esc(f.name) + '</a><small class="cut" title="' + esc(f.created_by || 'anonymous') + '">' + size(f.size) + ' · ' + ago(f.created_at) + ' · ' + esc(f.created_by || 'anonymous') + '</small></div><button class="is-quiet is-small" data-file="' + esc(f.id) + '" aria-label="Remove ' + esc(f.name) + '">Remove</button></li>').join('') + '</ul>';
  const versions = '<p class="tab-lead">Bring back any earlier version. The entries people added stay as they are.</p><ul class="vers">' +
    a.versions.map((x, i) => '<li' + (x.version === a.version ? ' class="is-live"' : i >= 12 ? ' data-old' + (allVersions ? '' : ' hidden') : '') + '><div class="cut"><b>v' + x.version + '</b><small class="cut" title="' + esc(x.created_by) + '">' + ago(x.created_at) + ' · ' + esc(x.created_by) + '</small></div>' +
      (x.version === a.version ? '<span class="sh-tape is-signal">Live</span>' : '<button class="is-quiet is-small" data-restore="' + x.version + '" aria-label="Restore version ' + x.version + '">Restore</button>') + '</li>').join('') + '</ul>' +
    (a.versions.length > 12 && !allVersions ? '<p style="margin-top:16px"><button class="is-quiet is-small" data-all-versions>Show all ' + a.versions.length + '</button></p>' : '');
  const notify = '<ul class="owners" style="list-style:none;margin:0;padding:0;display:grid;gap:14px">' + (st.notify_owners || []).map((o) => '<li><label class="opt"><input type="checkbox" data-notify="' + esc(o.email) + '"' + (o.on ? ' checked' : '') + '><span class="cut">' + esc(o.email) + '</span></label></li>').join('') + '</ul>';
  const iframe = '<iframe src="' + a.url + '" style="width:100%;height:700px;border:0"></iframe>';
  const embed = '<form data-act="embed"><div class="add is-two"><input name="sites" value="' + esc(st.embed.join(', ')) + '" placeholder="acme.com, www.acme.com" aria-label="Websites that may show this app"><button>Save</button></div></form>' +
    (st.embed.length ? '<p class="sh-mute" style="font-size:14px;margin:14px 0 8px">Paste this into a page on ' + esc(st.embed.join(' or ')) + ':</p><div class="snippet">' + esc(iframe) + '</div><div><button class="is-quiet is-small" data-copy-link="' + esc(iframe) + '">Copy code</button></div>' +
      (a.public_role === 'none' ? '<p class="sh-note" style="margin:12px 0 0">Sign-in is often blocked inside a frame. For a public form, turn on <b>Anyone with the link</b> under Sharing.</p>' : '') : '');
  const cd = a.custom_domains;
  const dstate = { live: 'Live', issuing: 'Setting up HTTPS', waiting_dns: 'Waiting for DNS', failed: 'Failed' };
  const domRow = (d) => '<div class="dom"><div class="dom-h"><b>' + (d.status === 'live' ? '<a href="' + esc(d.url) + '">' + esc(d.host) + '</a>' : esc(d.host)) + '</b><span class="sh-tape' + (d.status === 'live' ? ' is-signal' : '') + '">' + (dstate[d.status] || esc(d.status)) + '</span>' +
    '<span class="acts">' + (d.status === 'live' || !cd.available ? '' : '<button class="is-quiet is-small" data-domain-check="' + esc(d.host) + '">Check now</button>') + '<button class="is-quiet is-small" data-domain-rm="' + esc(d.host) + '">Remove</button></span></div>' +
    (d.reason ? '<p class="sh-mute" style="margin:0">' + esc(d.reason) + '</p>' : '') +
    (d.records ? '<p class="sh-mute" style="margin:10px 0 0">Add these at the company that manages your domain’s DNS (where you bought it):</p><table class="dns"><tbody>' + d.records.map((r) => '<tr><td>' + esc(r.type) + '</td><td><code>' + esc(r.name) + '</code> → <code>' + esc(r.value) + '</code><br><small class="sh-mute">' + esc(r.why) + '</small></td></tr>').join('') + '</tbody></table>' : '') + '</div>';
  // Only owners are sent this. Hidden unless the flag is on for this app's owner, or the app already has domains (so they can be seen and removed).
  const domBody = !cd || !cd.enabled ? '' : (cd.unavailable || cd.paused ? '<p class="sh-note" style="margin:0 0 12px">' + esc(cd.unavailable || cd.paused) + '</p>' : '') + cd.domains.map(domRow).join('') +
    (cd.available && cd.domains.length < 2 ? '<form data-act="domain"><div class="add is-two"><input name="host" placeholder="example.com or www.example.com" aria-label="Your domain" autocapitalize="off" autocomplete="off" required><button>Add domain</button></div></form>' : '');
  const domains = !cd || !cd.enabled ? '' : box('Custom domain <span class="sh-tape is-ghost">Beta</span>', domBody, { blurb: 'Open this app at your own address. Once it is live, ' + esc(host(cd.original_url || a.url)) + ' sends people there, and search engines see your address as the real one.' });
  // llms.txt: for anyone with the link only; Google Tag Manager only while it is switched on for this app's owner (the server decides, st.gtm_available).
  const llmsBox = box('llms.txt', '<form data-act="llms"><textarea class="llms-ta" name="llms" maxlength="20480" spellcheck="false" aria-label="llms.txt" placeholder="# My app\\n\\n> One line on what it is.\\n\\nWho it is for and what it does.">' + esc(st.llms_txt || '') + '</textarea>' +
    '<div class="llms-row"><button>Save</button><small>' + (st.llms_txt ? 'Saved. Clear it and save to remove it.' : 'Not set.') + '</small></div></form>' +
    (a.public_role === 'none' ? '<p class="sh-note" style="margin:12px 0 0">It is shown at <b>' + esc(host(a.url)) + '/llms.txt</b> only while <b>Anyone with the link</b> is on under Sharing.</p>' : '<p class="sh-mute" style="font-size:14px;margin:12px 0 0">Shown at <a href="' + esc(a.url) + 'llms.txt">' + esc(host(a.url)) + '/llms.txt</a>.</p>'),
    { blurb: 'A short text that tells AI assistants and search what this app is. Edit it here, or ask Claude or ChatGPT to set it for you. It replaces an llms.txt file in your app\\'s folder.' });
  const gtmBox = !st.gtm_available ? '' : box('Google Tag Manager ID', '<form data-act="gtm"><div class="add is-two"><input name="gtm" value="' + esc(st.gtm_id || '') + '" placeholder="GTM-XXXXXXX" pattern="GTM-[A-Za-z0-9]{4,12}" autocomplete="off" spellcheck="false" aria-label="Google Tag Manager ID"><button>Save</button></div></form>' +
    '<p class="sh-mute" style="font-size:14px;margin:12px 0 0">You are responsible for asking visitors for consent. Google Tag Manager\\'s Consent Mode, in your own container, can do that. Leave it empty to turn this off.</p>',
    { blurb: 'Adds your Google Tag Manager container to this app\\'s pages, to measure visits and ads.' });
  const settings = '<div class="cols">' + domains + box('Emails', notify, { blurb: 'Tick the owners who hear about it when someone fills in this app.' }) + box('On your website', embed, { blurb: 'Sites that may show this app inside a page.' }) + llmsBox + gtmBox +
    (a.owner === ME ? '<section class="box is-12 is-danger"><div><h2>Delete app</h2><p>Deletes ' + entriesN(a.records) + ' too. No undo.</p></div><button class="is-quiet is-danger" data-delete>Delete ' + esc(a.name) + '…</button></section>' : '') + '</div>';

  // Changing something redraws the page: the box you were in keeps its focus and scroll.
  const f = document.activeElement, key = f && el.contains(f) ? (f.dataset.k ? '[data-k="' + f.dataset.k + '"]' : f.dataset.member ? '[data-member="' + CSS.escape(f.dataset.member) + '"]' : f.dataset.set ? '[data-set]' : f.closest('[data-act=add]') ? '[data-act=add] input' : '') : '';
  const was = el.querySelector('.people') ? el.querySelector('.people').scrollTop : 0;
  const panels = { overview, entries: '<div id="entries"><p class="sh-mute">Loading…</p></div>', sharing, files, versions, settings };
  el.innerHTML = head + '<div class="w under">' + tabsFor(a).map(([id]) => '<div class="panel" data-panel="' + id + '" hidden>' + panels[id] + '</div>').join('') + '</div>';
  showTab();
  el.querySelector('.people').scrollTop = was;
  if (key) el.querySelector(key)?.focus({ preventScroll: true });
  loadEntries();
}
let allVersions = false;

// ---- entries
const RULE = { private: 'Private: each person sees only their own', anonymous: 'Anonymous: only you see these, without names', author: 'Shared: people change only their own' };
const VIA = { ai: 'via a chat app', agent: 'via an agent', cli: 'via the command line' };
const PAGE = 10; // a page of entries fits a laptop screen
let entryData = [];
const at = { name: '', page: 0, q: '', shown: [], i: 0 };
const text = (v) => v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
const by = (r, c) => r._meta.created_by || (c.rule === 'anonymous' ? 'anonymous' : 'visitor');
// The fields most entries have come first, so the columns that show are the useful ones.
function keysOf(c) {
  const n = new Map();
  for (const r of c.records) for (const k of Object.keys(r)) if (k !== 'id' && k !== '_meta') n.set(k, (n.get(k) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}
const collection = () => entryData.find((c) => c.name === at.name);
async function loadEntries() {
  if (!$('entries')) return;
  try { entryData = (await api('/api/apps/' + SLUG + '/entries')).collections; }
  catch (err) { $('entries').innerHTML = $('newest').innerHTML = '<p class="sh-mute">' + esc(err.message) + '</p>'; return; }
  const empty = 'Nothing yet. What people add in the app shows up here.';
  const newest = entryData.flatMap((c) => c.records.slice(-5).map((r) => ({ c, r }))).sort((x, y) => y.r._meta.created_at - x.r._meta.created_at).slice(0, 5);
  $('newest').innerHTML = newest.length ? '<ul class="list newest">' + newest.map(({ c, r }) => '<li><button data-newest="' + esc(r.id) + '" data-col="' + esc(c.name) + '"><span class="sh-mono cut">' + esc(c.name) + '</span><span class="cut">' + esc(keysOf({ records: [r] }).map((k) => text(r[k])).filter(Boolean).slice(0, 4).join(' · ').slice(0, 200) || 'Empty entry') + '</span><small>' + ago(r._meta.created_at) + '</small></button></li>').join('') + '</ul>' : '<p class="sh-mute">' + empty + '</p>';
  if (!entryData.length) { $('entries').innerHTML = '<div class="none"><p>' + empty + '</p></div>'; return; }
  if (!collection()) { at.name = entryData[0].name; at.page = 0; at.q = ''; }
  $('entries').innerHTML = '<div class="data"><div><div class="sets" role="group" aria-label="Collections">' + entryData.map((c) => '<button data-set-name="' + esc(c.name) + '"><span class="cut">' + esc(c.name) + '</span><b>' + c.count.toLocaleString() + '</b></button>').join('') + '</div></div>' +
    '<div><div class="data-h"><p id="rule"></p><div class="row"><label class="search">${SEARCH_ICON}<input type="search" id="eq" placeholder="Search" aria-label="Search entries" autocomplete="off"></label><button class="is-quiet is-small" data-csv>Download CSV</button><button class="is-quiet is-small" data-export title="Every collection, as one file">All data</button></div></div><div id="rows"></div></div></div>';
  $('eq').value = at.q;
  $('eq').addEventListener('input', (e) => { at.q = e.target.value; at.page = 0; drawRows(); });
  drawRows();
}
function drawRows() {
  const c = collection(), q = at.q.trim().toLowerCase(), cols = keysOf(c).slice(0, 5);
  document.querySelectorAll('[data-set-name]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setName === c.name)));
  $('rule').textContent = RULE[c.rule] || '';
  at.shown = c.records.slice().reverse().filter((r) => !q || (keysOf({ records: [r] }).map((k) => text(r[k])).join(' ') + ' ' + by(r, c)).toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(at.shown.length / PAGE)); at.page = Math.min(at.page, pages - 1);
  const from = at.page * PAGE, rows = at.shown.slice(from, from + PAGE);
  const first = (r, i) => '<button class="linkish" data-i="' + i + '">' + (esc(text(r[cols[0]]).slice(0, 120)) || '—') + '</button>';
  $('rows').innerHTML = !rows.length ? '<div class="none"><p>No entries match “' + esc(at.q.trim()) + '”.</p></div>' : '<table class="rows"><thead><tr>' + (cols.length ? cols : ['entry']).map((k, i) => '<th class="k' + i + '" title="' + esc(k) + '">' + esc(k) + '</th>').join('') + '<th class="by">By</th><th class="when">When</th></tr></thead><tbody>' +
    rows.map((r, i) => '<tr>' + (cols.length ? cols : ['']).map((k, j) => '<td class="k' + j + '">' + (j ? esc(text(r[k]).slice(0, 120)) : first(r, from + i)) + '</td>').join('') + '<td class="by" title="' + esc(by(r, c)) + '">' + esc(by(r, c)) + '</td><td class="when">' + ago(r._meta.created_at) + '</td></tr>').join('') + '</tbody></table>' +
    '<div class="pager"><span>' + (from + 1) + ' to ' + (from + rows.length) + ' of ' + (q ? entriesN(at.shown.length) : entriesN(c.count)) + (!q && pages - 1 === at.page && c.count > c.records.length ? '. Download the CSV for older ones' : '') + '</span>' + (pages > 1 ? '<div><button class="is-quiet is-small" data-page="-1"' + (at.page ? '' : ' disabled') + '>Newer</button><button class="is-quiet is-small" data-page="1"' + (at.page < pages - 1 ? '' : ' disabled') + '>Older</button></div>' : '') + '</div>';
}
// One entry, every field in full.
function openEntry(i) {
  const c = collection(), r = at.shown[i], d = $('entry'); if (!r) return d.close();
  at.i = i;
  const when = (k, v) => typeof v === 'number' && /(^|_)at$/i.test(k) && v > 1e9 ? new Date(v < 1e11 ? v * 1000 : v).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : v;
  const value = (v) => { const t = typeof v === 'string' ? v : JSON.stringify(v, null, 2); return /^https?:[/][/][^ ]+$/.test(t) ? '<dd><a href="' + esc(t) + '" target="_blank" rel="noopener noreferrer">' + esc(t) + '</a></dd>' : '<dd' + (v && typeof v === 'object' ? ' class="is-data"' : '') + '>' + (esc(t) || '<span class="sh-mute">empty</span>') + '</dd>'; };
  d.innerHTML = '<div class="entry-h"><b class="cut">' + esc(c.name) + '</b><div class="row"><button class="is-quiet" data-go="-1" aria-label="Newer entry"' + (i ? '' : ' disabled') + '>↑</button><button class="is-quiet" data-go="1" aria-label="Older entry"' + (i < at.shown.length - 1 ? '' : ' disabled') + '>↓</button><button class="is-quiet" data-go="0">Close</button></div></div>' +
    '<dl>' + Object.keys(r).filter((k) => k !== 'id' && k !== '_meta' && r[k] !== '' && r[k] != null && !(typeof r[k] === 'string' && !r[k].trim())).map((k) => '<dt>' + esc(k) + '</dt>' + value(when(k, r[k]))).join('') + '</dl>' +
    '<div class="entry-f"><span>' + esc(by(r, c)) + ' · ' + ago(r._meta.created_at) + (VIA[r._meta.via] ? ' · ' + VIA[r._meta.via] : '') + '</span><button class="is-quiet is-danger is-small" data-entry="' + esc(r.id) + '" data-col="' + esc(c.name) + '">Remove</button></div>';
  if (!d.open) d.showModal();
}
$('entry').addEventListener('click', async (e) => {
  const d = $('entry');
  if (e.target === d) return d.close(); // the dimmed page behind it
  const go = e.target.closest('[data-go]');
  if (go) { const n = Number(go.dataset.go); if (!n) return d.close(); openEntry(at.i + n); (d.querySelector('[data-go="' + n + '"]:not(:disabled)') || d.querySelector('[data-go="0"]')).focus(); return; }
  const rm = e.target.closest('[data-entry]');
  if (!rm || !confirm('Remove this entry for good? Everyone with the app open sees it go.')) return;
  rm.disabled = true;
  try { await api('/api/apps/' + SLUG + '/entries/' + encodeURIComponent(rm.dataset.col) + '/' + encodeURIComponent(rm.dataset.entry), null, 'DELETE'); } catch (err) { alert(err.message); rm.disabled = false; return; }
  d.close(); load();
});
document.addEventListener('click', async (e) => {
  const set = e.target.closest('[data-set-name]');
  if (set) { at.name = set.dataset.setName; at.page = 0; at.q = $('eq').value = ''; return drawRows(); }
  const pg = e.target.closest('[data-page]');
  if (pg) { const n = pg.dataset.page; at.page += Number(n); drawRows(); (document.querySelector('[data-page="' + n + '"]:not(:disabled)') || document.querySelector('[data-page]:not(:disabled)'))?.focus({ preventScroll: true }); return; }
  const row = e.target.closest('.rows tbody tr');
  if (row) { if (!getSelection().toString()) openEntry(Number(row.querySelector('[data-i]').dataset.i)); return; }
  const nw = e.target.closest('[data-newest]');
  if (nw) { at.name = nw.dataset.col; at.page = 0; at.q = $('eq').value = ''; drawRows(); return openEntry(at.shown.findIndex((r) => r.id === nw.dataset.newest)); }
  if (e.target.closest('[data-all-versions]')) { allVersions = true; document.querySelectorAll('[data-old]').forEach((x) => (x.hidden = false)); e.target.remove(); return; }
  const dl = e.target.closest('[data-csv]');
  if (dl) {
    let c = collection(); dl.disabled = true;
    // The page holds the newest entries of a big collection; the file gets more of them.
    try { if (c.count > c.records.length) c = (await api('/api/apps/' + SLUG + '/entries/' + encodeURIComponent(c.name))).collections[0]; } catch (err) { alert(err.message); return; } finally { dl.disabled = false; }
    const keys = [...new Set(c.records.flatMap((r) => Object.keys(r).filter((k) => k !== 'id' && k !== '_meta')))];
    const cell = (v) => { const t = text(v); return /[",\\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const csv = [[...keys, 'by', 'when'].join(','), ...c.records.map((r) => [...keys.map((k) => cell(r[k])), cell(r._meta.created_by || ''), new Date(r._meta.created_at).toISOString()].join(','))].join('\\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = SLUG + '-' + c.name + '.csv'; a.click();
  }
});

// ---- sharing, settings and the rest
const share = async (body) => {
  try {
    const r = await api('/api/apps/' + SLUG + '/share', body);
    const can = (e) => { const m = (r.members || []).find((x) => x.email === e); return m ? e + (m.role === 'viewer' ? ' (can view)' : m.role === 'editor' ? ' (can edit)' : ' (owner)') : e; };
    if (r.invited && r.invited.length) flash = 'Invite emailed to ' + r.invited.map(can).join(', ') + '. Its link signs them in and opens the app.';
    else if (body.members && body.members.length) flash = 'Added ' + body.members.map((m) => can(String(m.email).trim().toLowerCase())).join(', ') + '.';
    if (r.invite_failed && r.invite_failed.length) flash = "Couldn't email " + r.invite_failed.join(', ') + ': send them the link yourself (Copy link).';
  } catch (err) { alert(err.message); }
  await load();
};
const saveSettings = async (body) => { try { await api('/api/apps/' + SLUG + '/settings', body); } catch (err) { alert(err.message); } await load(); };
document.addEventListener('click', async (e) => {
  const fx = e.target.closest('[data-file]');
  if (fx) {
    if (!confirm('Remove this file for good? Entries that link to it will show a broken link.')) return;
    fx.disabled = true;
    try { await api('/api/apps/' + SLUG + '/files/' + encodeURIComponent(fx.dataset.file), null, 'DELETE'); } catch (err) { alert(err.message); }
    return load();
  }
  const ex = e.target.closest('[data-export]');
  if (ex) {
    ex.disabled = true;
    try {
      const r = await fetch('/api/apps/' + SLUG + '/export', { headers: { 'x-shed-csrf': '1' } });
      if (!r.ok) throw new Error((await r.json()).error);
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = SLUG + '-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    } catch (err) { alert(err.message); }
    ex.disabled = false;
    return;
  }
  const dc = e.target.closest('[data-domain-check]');
  if (dc) { dc.disabled = true; dc.textContent = 'Checking…'; try { await api('/api/apps/' + SLUG + '/domains/' + encodeURIComponent(dc.dataset.domainCheck) + '/check', {}); } catch (err) { alert(err.message); } return load(); }
  const dr = e.target.closest('[data-domain-rm]');
  if (dr) { if (!confirm('Remove ' + dr.dataset.domainRm + '? It stops opening this app straight away. You can delete its DNS records too.')) return; dr.disabled = true; try { await api('/api/apps/' + SLUG + '/domains/' + encodeURIComponent(dr.dataset.domainRm), null, 'DELETE'); } catch (err) { alert(err.message); } return load(); }
  const c = e.target.closest('[data-copy-link]');
  if (c) { const was = c.textContent; await navigator.clipboard.writeText(c.dataset.copyLink); c.textContent = 'Copied'; setTimeout(() => (c.textContent = was), 1400); return; }
  const del = e.target.closest('[data-delete]');
  if (del) {
    const typed = prompt('This deletes ' + SLUG + ', every version and all its data. There is no undo.\\n\\nType the app name to confirm:');
    if (typed === null) return;
    if (typed.trim() !== SLUG) { alert('That isn\\'t "' + SLUG + '", so nothing was deleted.'); return; }
    del.disabled = true; del.textContent = 'Deleting…';
    try { await api('/api/apps/' + SLUG, null, 'DELETE'); location.href = '/'; } catch (err) { alert(err.message); load(); }
    return;
  }
  const r = e.target.closest('[data-restore]');
  if (r) {
    r.disabled = true; r.textContent = 'Restoring…';
    try { await api('/api/apps/' + SLUG + '/rollback', { version: Number(r.dataset.restore) }); } catch (err) { alert(err.message); }
    return load();
  }
});
const outsideOwner = (email, role) => role === 'owner' && ORG && !email.trim().toLowerCase().endsWith('@' + ORG)
  && !confirm(email + ' is outside ' + ORG + '. As an owner they can deploy, share and delete data. Make them an owner?');
document.addEventListener('submit', async (e) => {
  const dm = e.target.closest('[data-act=domain]');
  if (dm) { e.preventDefault(); const b = dm.querySelector('button'); b.disabled = true; try { await api('/api/apps/' + SLUG + '/domains', { host: dm.host.value }); } catch (err) { alert(err.message); } return load(); }
  const em = e.target.closest('[data-act=embed]');
  if (em) { e.preventDefault(); return saveSettings({ embed: em.sites.value }); }
  const ll = e.target.closest('[data-act=llms]');
  if (ll) { e.preventDefault(); return saveSettings({ llms_txt: ll.llms.value }); }
  const gt = e.target.closest('[data-act=gtm]');
  if (gt) { e.preventDefault(); return saveSettings({ gtm_id: gt.gtm.value }); }
  const f = e.target.closest('[data-act=add]'); if (!f) return; e.preventDefault();
  if (outsideOwner(f.email.value, f.role.value)) return;
  share({ members: [{ email: f.email.value, role: f.role.value }], invite: f.invite.checked });
});
document.addEventListener('change', (e) => {
  const s = e.target;
  if (s.dataset.notify) return saveSettings({ notify: s.checked, notify_for: s.dataset.notify });
  if (s.dataset.k === 'public_role' && s.value === 'editor' && !confirm("Anyone with the link will be able to change this app's data, without signing in. Continue?")) return load();
  if (s.dataset.member && outsideOwner(s.dataset.member, s.value)) return load();
  if ('domain' in s.dataset) share({ signin_domain: s.value });
  else if (s.dataset.k) share({ [s.dataset.k]: s.value });
  else if (s.dataset.member) share({ members: [{ email: s.dataset.member, role: s.value }] });
});
load();
</script>`, user, { head: `<style>${CSS}</style>` });
}
