// "Your apps": the page people land on once they're signed in. One screen at a time: a tab for each place
// an app can live (a team, your own, shared with you), and a grid instead of a list per place.
import { esc, layout, clientBase, KEY_ICON, PASSKEY_JS, BILLING_JS } from './pages.js';
import { agentPrompt, promptBox, PROMPT_CSS } from './onboard.js';
import { SUN_CSS } from './home.js';

/** The yellow header with tabs along its bottom edge, and the app cards. Shared with an app's page and a team's. */
export const BAND_CSS = `${SUN_CSS}
body { --page: var(--paper); --page-ink: var(--ink); --card: #fffdf3; --tint: color-mix(in srgb, #f2c200 26%, var(--paper)) }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) body { --card: var(--paper-2) } } :root[data-theme="dark"] body { --card: var(--paper-2) }
body > .sh-foot { margin-top: 72px; border-top: 1px solid var(--hair) }
.bar { padding: 20px 0 0 }
.bar-row { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px 32px; flex-wrap: wrap }
.bar-row > :first-child { min-width: 0 }
.bar h1 { font-size: clamp(29px, 3.3vw, 42px); line-height: 1.02; font-stretch: 118%; letter-spacing: -.025em; overflow-wrap: anywhere }
.bar .acts { display: flex; gap: 10px; flex-wrap: wrap; align-items: center }
.tabs { display: flex; gap: 4px; margin-top: 28px; overflow-x: auto; scrollbar-width: none } .tabs::-webkit-scrollbar { display: none }
.tabs a { display: inline-flex; align-items: center; gap: 9px; flex: none; padding: 12px 18px 13px; border-top: 4px solid transparent; font: 650 15.5px/1 var(--sans); font-stretch: 106%; text-decoration: none; color: #15140f; white-space: nowrap }
.tabs a:hover { background: rgba(255, 253, 243, .45); color: #15140f } .tabs a:focus-visible { outline-color: #15140f; outline-offset: -4px }
.tabs a[aria-current], .tabs a[aria-current]:hover { background: var(--page); color: var(--page-ink); border-top-color: #15140f }
:root[data-theme="dark"] .tabs a[aria-current] { border-top-color: #fffdf3 } @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .tabs a[aria-current] { border-top-color: #fffdf3 } }
.tabs b { font: 500 12.5px/1 var(--mono); opacity: .72 }
.under { padding-top: 24px }
.search { position: relative; display: block } .search input { width: 100%; padding: 9px 12px 9px 36px; font-size: 15px } .search svg { position: absolute; left: 11px; top: 11px; width: 17px; height: 17px; pointer-events: none }
@media (max-width: 720px) { .w, .sh-top .sh-frame, .sh-foot .sh-frame { padding-left: 18px; padding-right: 18px } .bar { padding-top: 20px } .tabs { margin-top: 20px; margin-right: -18px } .tabs a { padding: 11px 14px 12px; font-size: 15px } .under { padding-top: 18px } }
.grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(272px, 1fr)); gap: 14px }
.app { position: relative; display: flex; flex-direction: column; gap: 14px; min-width: 0; padding: 16px 16px 13px; background: var(--card); border: 1.5px solid var(--hair); transition: box-shadow .12s, border-color .12s }
.app:hover, .app:focus-within { border-color: var(--ink); box-shadow: inset 0 3px 0 #f2c200 }
.app-top { min-width: 0 }
.app .name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-weight: 700; font-stretch: 108%; font-size: 17px; line-height: 1.18; text-decoration: none; overflow-wrap: anywhere }
.app .name:hover { background: none; color: inherit } .app .name::after { content: ""; position: absolute; inset: 0 } .app .name:focus-visible { outline: 0 } .app:has(.name:focus-visible) { outline: 3px solid var(--signal); outline-offset: 2px }
.app .addr { display: block; margin-top: 3px; font: 400 12.5px/1.3 var(--mono); color: var(--mute) }
.cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0 }
.app-end { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; margin-top: auto; padding-top: 11px; border-top: 1px solid var(--hair); font-size: 14px; line-height: 1.35; color: var(--ink-2) }
.app-end small { display: block; font-size: 13px; margin-top: 1px }
.app-end .sh-btn { position: relative; z-index: 1; flex: none; padding: 7px 10px; font-size: 13.5px; border-color: var(--hair) }
.none { padding: 40px 24px; border: 1.5px dashed var(--hair); text-align: center; color: var(--ink-2) } .none p { margin: 0 auto 14px } .none p:last-child { margin-bottom: 0 }
/* On a phone each app is one short row */
@media (max-width: 600px) {
  .grid { gap: 8px } .app { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; align-items: center; padding: 10px 12px } .app-top, .app-end { display: contents }
  .app-top > div { align-self: end } .app .name { -webkit-line-clamp: 1; font-size: 16px } .app .addr, .app-end small { display: none }
  .app-end > .cut { grid-column: 1; grid-row: 2; align-self: start; font-size: 13.5px; line-height: 1.35; color: var(--ink-2) } .app-end .sh-btn { grid-column: 2; grid-row: 1 / 3 }
}
`;
export const SEARCH_ICON = '<svg viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="7.5" cy="7.5" r="5"/><path d="m11.5 11.5 5 5"/></svg>';

const CSS = `${PROMPT_CSS}${BAND_CSS}
.meter { margin-top: 14px; display: flex; align-items: center; gap: 12px; font: 500 13px/1.2 var(--mono); color: var(--ink-2) }
.meter { flex-wrap: wrap; min-height: 30px }
.meter i { display: block; width: 120px; height: 8px; border: 1.5px solid #15140f; background: linear-gradient(#15140f 0 0) left / var(--used) 100% no-repeat; transition: background-size 1.1s cubic-bezier(.3, .8, .3, 1) }
.meter a:not(.sh-btn) { color: #15140f; font-weight: 600 } .meter .sh-btn { margin-left: 4px }
/* Out of room: the next place in the grid is the way to get more */
.app.is-slot { display: flex; justify-content: space-between; gap: 12px; padding: 16px; background: #f2c200; border-color: #f2c200; color: #15140f; --ink: #15140f; --paper: #fffdf3; --signal: #fffdf3 } .app.is-slot:hover, .app.is-slot:focus-within { border-color: #15140f; box-shadow: none }
.is-slot b { display: block; font-size: 17px; line-height: 1.18; font-stretch: 108% } .is-slot p { margin: 5px 0 0; font-size: 14.5px; line-height: 1.4 } .is-slot .sh-btn { align-self: flex-start }
/* Just paid: what changed, and the next thing to do */
.paid { position: relative; display: flex; justify-content: space-between; align-items: center; gap: 18px 40px; flex-wrap: wrap; margin: 4px 0 28px; padding: 26px 28px; background: var(--card); border: 2px solid var(--ink); box-shadow: 8px 8px 0 #f2c200; animation: paid .45s cubic-bezier(.2, .7, .2, 1) both }
.paid h2 { font-size: clamp(26px, 3vw, 36px); font-stretch: 120%; letter-spacing: -.02em } .paid p { margin: 8px 0 0; color: var(--ink-2); max-width: 56ch }
.late { display: flex; justify-content: space-between; align-items: center; gap: 10px 20px; flex-wrap: wrap; margin: 0 0 20px; padding: 12px 14px; background: var(--card); border: 1.5px solid var(--ink); border-left: 8px solid var(--stop) } .late > span { flex: 1 1 300px } .late .late-err { flex-basis: 100%; color: var(--stop); font-weight: 600 } .late .late-err:empty { display: none }
@keyframes paid { from { opacity: 0; transform: translateY(12px) } } @media (prefers-reduced-motion: reduce) { .paid { animation: none } .meter i { transition: none } }
@media (max-width: 600px) { .paid { padding: 20px 18px } .meter i { width: 72px } .app.is-slot { flex-direction: row; align-items: center } .app.is-slot .sh-btn { align-self: center; flex: none } }
@media (min-width: 601px) { .app.is-slot { flex-direction: column } }
.tools { display: flex; justify-content: space-between; align-items: center; gap: 12px 24px; flex-wrap: wrap; min-height: 40px; margin-bottom: 18px }
.place { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 18px; margin: 0; max-width: none; font: 400 13.5px/1.4 var(--mono); color: var(--mute) } .place > a:not(.sh-btn) { color: var(--ink) }
.find { display: flex; gap: 10px; flex: 0 1 400px } .find .search { flex: 1 } .find select { flex: none; padding: 9px 30px 9px 12px; font-size: 15px }
.more { display: flex; justify-content: center; max-width: none; margin: 20px 0 0 } .more button { padding: 10px 16px; font-size: 14.5px }
.sh-note.pk-nudge { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 16px; margin: 0 0 20px; padding: 8px 9px 8px 14px; font: 400 15px/1.4 var(--sans); border-left: 5px solid #f2c200 }
.pk-nudge svg { vertical-align: -3px; margin-right: 8px } .pk-acts { display: flex; gap: 8px } .pk-nudge .pk-err { flex-basis: 100%; margin: 0; background: var(--paper) }

/* The first app: two steps, side by side */
#onboard { margin: 4px 0 32px } .ob-head { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; margin-bottom: 16px }
.ob { list-style: none; margin: 0; padding: 0; counter-reset: ob; display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 14px }
.ob > li { counter-increment: ob; display: flex; flex-direction: column; gap: 10px; padding: 24px; background: var(--card); border: 1.5px solid var(--hair) }
.ob > li::before { content: counter(ob); display: grid; place-items: center; width: 32px; height: 32px; background: var(--tint); font: 600 15px/1 var(--mono) }
.ob > li > b { font-size: 21px; font-stretch: 112% } .ob > li > span { color: var(--ink-2); max-width: 60ch } .ob .prompt { margin: 14px 6px 6px 0 } .ob .prompt p { font-size: 16px }
.ob-acts { display: flex; gap: 10px; align-items: center; flex-wrap: wrap }
.ob > li.is-done { justify-content: center; align-items: flex-start } .ob > li.is-done::before { content: "✓" } .ob > li.is-done > :not(b) { display: none }
.ob:has(> li:first-child.is-done) { grid-template-columns: minmax(0, 4fr) minmax(0, 8fr) }
@media (max-width: 860px) { .ob, .ob:has(> li:first-child.is-done) { grid-template-columns: minmax(0, 1fr) } .ob > li { padding: 18px } }

/* Things to say to your AI, as the chat bubbles on the landing page */
.tries { margin-top: 48px } .tries h2 { font-size: 22px }
.tries > div { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 28px; margin-top: 16px }
.bub { position: relative; display: inline-block; margin: 0 0 12px; padding: 10px 14px; background: var(--tint); font-weight: 600; line-height: 1.35 }
.bub::after { content: ""; position: absolute; left: 16px; top: 100%; width: 12px; height: 7px; background: var(--tint); clip-path: polygon(0 0, 100% 0, 0 100%) }
.tries p:last-child { margin: 0; color: var(--ink-2); font-size: 15px }
@media (max-width: 760px) { .tries > div { grid-template-columns: 1fr } .find { flex-basis: 100% } }
`;

/** One app as a card, for the dashboard and a team's page (after clientBase). inTeam: the team's name is on the page already. */
export const CARD_JS = `
function card(a, inTeam, tag) {
  const owner = a.role === 'owner', who = a.role ? access(a, inTeam) : 'You can\\'t open this one';
  // Open always opens the app. The rest of the card goes to the app's own page for its owners, who have things to manage there.
  const href = owner ? '/apps/' + encodeURIComponent(a.slug) : a.open_url || a.url;
  const name = 'class="name" title="' + esc(a.name) + '"';
  return '<li class="app"><div class="app-top"><div>' + (a.role ? '<a ' + name + ' href="' + esc(href) + '">' + esc(a.name) + '</a>' : '<span ' + name + '>' + esc(a.name) + '</span>') +
    '<span class="addr cut" title="' + esc(host(a.url)) + '">' + esc(host(a.url)) + '</span></div></div>' +
    '<div class="app-end"><div class="cut"><div class="cut" title="' + esc(who) + '">' + esc(who) + '</div><small class="cut" title="Version ' + a.version + '">' + (tag ? esc(tag) + ' · ' : '') + (owner || !a.role ? '' : 'You can ' + (a.role === 'editor' ? 'edit' : 'view') + ' · ') + ago(a.updated_at) + '</small></div>' +
    (a.role ? '<a class="sh-btn is-quiet" href="' + esc(a.open_url || a.url) + '" aria-label="Open ' + esc(a.name) + '">Open</a>' : '') + '</div></li>';
}
`;

// initial: { onboarding, apps } from the server, so the first paint is the finished page.
export function dashboard(user, cfg, initial = null) {
  return layout('Your apps', `
<header class="sun bar"><div class="w">
  <div class="bar-row"><div><h1>Your apps</h1><div class="meter" id="meter">&nbsp;</div></div>
    <div class="acts"><a class="sh-btn is-quiet is-small" href="/migrate">Migrate from Claude or ChatGPT</a><a class="sh-btn is-small" href="/connect">Connect your AI</a></div></div>
  <nav class="tabs" id="tabs" aria-label="Where your apps are"></nav>
</div></header>
<div class="w under">
${initial?.welcome ? `<section class="paid" id="paid" role="status"><div><h2>You’re on ${esc(cfg.planNames.solo)}. Thank you.</h2>
  <p>You have room for ${cfg.soloPlan.apps} apps now. Everything you’d already made is below, at the same links. ${initial.onboarding?.connected ? 'To add the next one, tell your AI <b>“Put this on Shed.”</b>' : 'Connect your AI to add the next one.'}</p></div>
  <div class="row">${initial.onboarding?.connected ? '' : '<a class="sh-btn" href="/connect">Connect your AI</a>'}<a class="sh-btn is-quiet" href="/account">See your plan</a></div></section>` : ''}
<div class="late" id="late" role="status" hidden><span><b>Your last payment didn’t go through.</b> Your apps still work. Update your card to keep your plan.</span><button class="is-small" id="late-go">Update card</button><span class="late-err" id="late-err" role="alert"></span></div>
<div id="onboard" hidden>
  <div class="ob-head"><h2>Your first app</h2><span class="sh-mute">About two minutes</span></div>
  <ol class="ob">
    <li data-step="deployed"><b>Put something online</b><span>Connect Claude or ChatGPT once, then say “put this on Shed” about anything you’ve made there.</span>
      <span class="ob-acts"><a class="sh-btn is-small" href="/connect">Connect your AI</a><span class="sh-mute" data-connected hidden>✓ Connected. Say “put this on Shed”.</span></span>
      ${promptBox(agentPrompt(cfg), 'Or tell your coding agent')}</li>
    <li data-step="shared"><b>Share it</b><span>Choose your app, then <b>Sharing</b>, and add people by email. Or ask your AI to share it. They get a link to sign in with, and you decide who can edit.</span></li>
  </ol>
</div>
<div class="sh-note pk-nudge" id="pk-nudge" hidden><span>${KEY_ICON}<b>Skip the email next time.</b></span>
  <span class="pk-acts"><button class="is-small" id="pk-nudge-add">Add a passkey</button><button class="is-quiet is-small" id="pk-nudge-no" aria-label="Don't show this again">Not now</button></span></div>
<div class="tools" id="tools" hidden><p class="place" id="place"></p>
  <div class="find" id="find"><label class="search">${SEARCH_ICON}<input type="search" id="q" placeholder="Find an app" aria-label="Find an app" autocomplete="off"></label>
    <select id="sort" aria-label="Sort by"><option value="new">Newest</option><option value="name">A to Z</option></select></div></div>
<div id="apps"><p class="sh-mute">Loading…</p></div>

<section class="tries"><h2>Try saying this to your AI</h2>
<div>
  <div><p class="bub">“Add a due date to my tracker.”</p><p>It updates the app, and the link stays the same.</p></div>
  <div><p class="bub">“Who signed up this week?”</p><p>It looks in your app’s entries, and can check for errors people hit too.</p></div>
  <div><p class="bub">“Make a lunch order and put it on Shed.”</p><p>${cfg.site ? '<a href="/use-cases">See some examples</a> or <a href="/docs/build-an-app">build one step by step</a>.' : 'Or <a href="/docs/build-an-app">build one step by step</a>.'}</p></div>
</div></section>
</div>

<script>${clientBase(user, cfg)}${CARD_JS}${PASSKEY_JS}${BILLING_JS}
let plan = null, all = [], open = false;
let grow = ${initial?.welcome && cfg.freePlan ? cfg.freePlan.apps : 0}; // just paid: the free plan's app limit, which the meter grows from
const $ = (id) => document.getElementById(id);
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
// Once someone is using Shed (an app in their list) and has no passkey, offer one, until they add it or say not now.
function passkeyNudge(o, apps) {
  const box = $('pk-nudge');
  let dismissed = false; try { dismissed = localStorage.getItem('shed-pk-nudge') === 'no'; } catch {}
  box.hidden = !(window.PublicKeyCredential && navigator.credentials) || dismissed || o.passkeys > 0 || !apps.length || !!$('paid');
}
$('pk-nudge-no').addEventListener('click', () => { try { localStorage.setItem('shed-pk-nudge', 'no'); } catch {} $('pk-nudge').hidden = true; });
$('pk-nudge-add').addEventListener('click', async (e) => {
  const box = $('pk-nudge'), btn = e.currentTarget;
  btn.disabled = true;
  try { await addPasskey(); box.innerHTML = '<span>✓ <b>Passkey added.</b></span>'; }
  catch (x) {
    if (x.name === 'AbortError' || x.name === 'NotAllowedError') return;
    box.querySelector('.pk-err')?.remove();
    box.insertAdjacentHTML('beforeend', '<span class="pk-err form-error">' + esc(x.name === 'InvalidStateError' ? 'This device already has a Shed passkey for you.' : x.message) + '</span>');
  } finally { btn.disabled = false; }
});
function onboarding(o) {
  plan = o.plan;
  $('late').hidden = !(plan && plan.billing && /^(past_due|unpaid)$/.test(plan.billing.status));
  const box = $('onboard');
  const done = { deployed: o.deployed, shared: o.shared };
  box.hidden = (o.deployed && o.shared) || !!$('paid'); // just paid: one thing at a time
  box.querySelectorAll('[data-step]').forEach((li) => li.classList.toggle('is-done', !!done[li.dataset.step]));
  box.querySelector('[data-connected]').hidden = !o.connected;
}
// Every app is in one place: a team's, your own, or shared with you. "All" shows the lot.
function places() {
  const teams = (plan && plan.teams) || [], slugs = new Set(teams.map((t) => t.slug));
  const rest = all.filter((a) => !slugs.has(a.team));
  const own = rest.filter((a) => a.role === 'owner'), shared = rest.filter((a) => a.role !== 'owner');
  const list = teams.map((t) => ({ id: 'team/' + t.slug, name: t.name, team: t, apps: all.filter((a) => a.team === t.slug) }));
  if (own.length) list.push({ id: 'personal', name: 'Personal', apps: own });
  if (shared.length) list.push({ id: 'shared', name: 'Shared with you', apps: shared });
  return list.length > 1 ? [{ id: 'all', name: 'All', apps: all }, ...list] : list;
}
const FIRST = 12; // three rows of four; the rest are one click, one tab or a search away
function render() {
  const list = places(), want = location.hash.slice(1);
  const at = list.find((p) => p.id === want) || list[0];
  const lim = plan && (plan.name === 'free' || plan.name === 'solo');
  const up = plan && plan.upgrade, full = lim && plan.usage.apps >= plan.limits.apps;
  const pct = (n) => Math.min(100, Math.round(plan.usage.apps / n * 100)) + '%';
  // Straight after paying, the bar starts where Free left it and makes room.
  const from = grow && lim ? pct(grow) : null; grow = 0;
  $('meter').innerHTML = lim ? '<i style="--used:' + (from || pct(plan.limits.apps)) + '"></i><span>' + esc(plan.label) + ' · ' + plan.usage.apps + ' of ' + plan.limits.apps + ' apps</span>' +
    (up ? '<a ' + (full ? 'class="sh-btn is-small" ' : '') + 'href="/upgrade?plan=solo&from=meter">Upgrade</a>' : '') : '';
  if (from) { const bar = $('meter').querySelector('i'); bar.getBoundingClientRect(); setTimeout(() => bar.style.setProperty('--used', pct(plan.limits.apps)), 350); }
  $('meter').hidden = !lim; // without a limit, the tabs already say how many
  $('tabs').innerHTML = list.length ? list.map((p) => '<a href="#' + esc(p.id) + '"' + (p === at ? ' aria-current="true"' : '') + '>' + esc(p.name) + '<b>' + p.apps.length + '</b></a>').join('') : '<a href="#all" aria-current="true">All<b>0</b></a>';
  $('tabs').querySelector('[aria-current]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('tools').hidden = !at;
  if (!at) { $('apps').innerHTML = ''; return; }
  const t = at.team;
  $('place').innerHTML = t ? '<a href="' + esc(t.open_url || t.url) + '">' + esc(host(t.url)) + '</a><span>' + (t.limits.apps ? t.usage.apps + ' of ' + t.limits.apps + ' apps' : plural(t.usage.apps, 'app')) + '</span><span>' + (t.usage.members === 1 ? '1 person' : t.usage.members + ' people') + '</span>' +
    '<a class="sh-btn is-quiet is-small" href="/teams/' + encodeURIComponent(t.slug) + '">' + (t.role === 'admin' ? 'Manage team' : 'Team details') + '</a>'
    : '<span>' + ({ personal: 'Apps you made for yourself', shared: 'Apps other people gave you access to' }[at.id] || 'Everything you can open') + '</span>';
  $('find').hidden = all.length < 5;
  const q = $('q').value.trim().toLowerCase(), hit = (a) => (a.name + ' ' + a.slug + ' ' + a.owner).toLowerCase().includes(q);
  const apps = at.apps.filter(hit).sort($('sort').value === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => b.updated_at - a.updated_at);
  const tag = (a) => at.id === 'all' && a.team ? (list.find((p) => p.id === 'team/' + a.team) || { name: '' }).name : '';
  const shown = open || q ? apps : apps.slice(0, FIRST);
  const slot = up && full && !q && (at.id === 'personal' || at.id === 'all') ? '<li class="app is-slot"><div><b>Make room for more.</b><p>' +
    (plan.usage.apps > plan.limits.apps ? 'You have ' + plan.usage.apps + ' apps, and ' + esc(plan.label) + ' includes ' + plan.limits.apps + '. They all keep working. ' : 'You’ve used all ' + plan.limits.apps + ' apps on ' + esc(plan.label) + '. ') +
    esc(up.name) + ' has room for ' + up.apps + (up.price ? ', for ' + esc(up.price) : '') + '.</p></div><a class="sh-btn is-small" href="/upgrade?plan=solo&from=slot">Go ' + esc(up.name) + '</a></li>' : '';
  const elsewhere = q && !apps.length ? all.filter(hit).length : 0;
  $('apps').innerHTML = apps.length ? '<ul class="grid">' + shown.map((a) => card(a, at.team || tag(a), tag(a))).join('') + slot + '</ul>' + (shown.length < apps.length ? '<p class="more"><button class="is-quiet" data-more>Show all ' + apps.length + '</button></p>' : '')
    : '<div class="none">' + (q ? '<p>No apps here match “' + esc($('q').value.trim()) + '”.</p>' + (elsewhere ? '<p><a class="sh-btn is-small" href="#all">See ' + plural(elsewhere, 'match').replace('matchs', 'matches') + ' in All</a></p>' : '') : '<p>No apps yet. Ask your AI to put one on Shed' + (t ? ' for ' + esc(t.name) : '') + '.</p>') + '</div>';
}
addEventListener('hashchange', () => { open = false; render(); });
$('late-go').addEventListener('click', (e) => { $('late-err').textContent = ''; goBilling(e.currentTarget, '/api/billing/portal', {}, (m) => { $('late-err').textContent = m; }); });
// The thank-you is for now, not for every reload.
if ($('paid')) history.replaceState(null, '', location.pathname + location.hash);
$('q').addEventListener('input', render);
$('sort').addEventListener('change', render);
document.addEventListener('click', (e) => { if (!e.target.closest('[data-more]')) return; open = true; render(); $('apps').querySelectorAll('.name')[FIRST]?.focus({ preventScroll: true }); });
// "/" jumps to the search box.
document.addEventListener('keydown', (e) => { if (e.key === '/' && !e.metaKey && !e.ctrlKey && !$('find').hidden && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('q').focus(); } });
const INITIAL = ${JSON.stringify(initial).replace(/</g, '\\u003c')};
const fail = (e) => { $('apps').innerHTML = '<div class="sh-note is-bad">' + esc(e.message) + '</div>'; };
const start = (o, apps) => { all = apps; if (o) onboarding(o); render(); if (o) passkeyNudge(o, apps); };
if (INITIAL) start(INITIAL.onboarding, INITIAL.apps);
else api('/api/onboarding').catch(() => null).then((o) => api('/api/apps').then((r) => start(o, r.apps))).catch(fail);
</script>`, user, { head: `<style>${CSS}</style>` });
}
