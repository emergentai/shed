// The AI builder's page: a chat on the left, the app it's making on the right, and Publish.
// One server-rendered document with its own script, like the rest of Shed's pages. No build step.
import { esc } from './pages.js';

const MARK = `<svg viewBox="0 0 28 26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="miter" stroke-linecap="square"><path d="M2 11.5 26 4"/><path d="M5 10.6V24h18V5.5"/><path d="M5 24h18"/><rect x="9" y="15.5" width="5" height="8.5" fill="currentColor" stroke="none"/><path d="M17 14.5h3" stroke-width="2"/></svg>`;

// Starting points for people who don't know what to ask for. Each is what someone would actually type.
export const IDEAS = [
  ['Volunteer sign-up sheet', 'A sign-up sheet for volunteer shifts at our food bank. Saturday and Sunday, morning and afternoon, 4 people per shift. People add their name and phone, see who else is on, and can remove only their own sign-up.'],
  ['Client intake form', 'A client intake form for a small accounting firm: name, email, phone, business type, the services they need, and a notes box. Each client sees only their own submission; I see all of them in a table I can sort.'],
  ['Team lunch poll', 'A poll for where the team goes for lunch on Friday. Anyone can add a place, everyone gets one vote, and the results update live as people vote.'],
  ['Anonymous feedback box', 'An anonymous feedback box for my team. People rate the week from 1 to 5 and leave an optional comment. Only I can see the answers, with no names, and a chart of the ratings over time.'],
  ['Trip expense splitter', 'An expense splitter for a group trip. Anyone in the group adds what they paid and for whom, and it shows who owes whom, live.'],
  ['Office inventory', 'An inventory list for our office supplies: item, where it is, how many we have, and a reorder level. Highlight items that need reordering, and let people check things in and out.'],
];

const CSS = `
html, body { height: 100% }
body { display: flex; flex-direction: column; overflow: hidden }
.bar { flex: none; height: 56px; display: flex; align-items: center; gap: 14px; padding: 0 16px; border-bottom: 2px solid var(--ink); background: var(--paper) }
.bar .sh-mark { display: inline-flex; align-items: center; gap: 8px; font: 800 19px/1 var(--sans); font-stretch: 125%; letter-spacing: -.02em; text-decoration: none; color: var(--ink) }
.bar .sh-mark svg { width: 26px; height: 24px }
.bar .sh-mark:hover { background: none; color: var(--ink) }
.bar .crumb { color: var(--hair); font: 400 22px/1 var(--sans) }
.title { font: 700 16px/1.2 var(--sans); font-stretch: 108%; border: 1.5px solid transparent; background: transparent; padding: 6px 8px; min-width: 0; width: 26ch; max-width: 40vw; color: var(--ink) }
.title:hover { border-color: var(--hair) } .title:focus { border-color: var(--ink); outline: none }
.bar .grow { flex: 1 }
.bar .acts { display: flex; gap: 8px; align-items: center }
.pill { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; padding: 5px 7px 4px; border: 1.5px solid var(--ink); white-space: nowrap }
.pill.is-live { background: var(--go); border-color: var(--go); color: #fff }
.seg { display: inline-flex; border: 1.5px solid var(--ink) }
.seg button { border: 0; background: transparent; color: var(--ink); padding: 7px 10px; font-size: 13px }
.seg button[aria-pressed="true"] { background: var(--ink); color: var(--paper) }
.seg button + button { border-left: 1.5px solid var(--ink) }
button.publish, a.publish { background: var(--signal); color: #15140f; border-color: #15140f }
button.publish:hover { background: var(--ink); color: var(--paper) }
@media (max-width: 860px) { .bar .hide-s { display: none } .title { width: 14ch } }

/* Start: one big box, like a search page */
.start { flex: 1; overflow: auto; display: flex; flex-direction: column; align-items: center; padding: 8vh 20px 60px }
.start h1 { font-size: clamp(34px, 5.2vw, 64px); text-align: center; max-width: 16ch }
.start .lead { margin: 18px auto 0; text-align: center; color: var(--ink-2); font-size: 18px; max-width: 52ch }
.ask { width: min(760px, 100%); margin-top: 34px; border: 2px solid var(--ink); background: var(--paper); box-shadow: 6px 6px 0 var(--ink) }
.ask textarea { display: block; width: 100%; border: 0; min-height: 120px; max-height: 40vh; resize: none; padding: 18px; font-size: 18px; line-height: 1.45; background: transparent }
.ask textarea:focus { outline: none }
.ask .row { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 12px; border-top: 1px solid var(--hair) }
.ideas { width: min(760px, 100%); margin-top: 22px; display: flex; flex-wrap: wrap; gap: 8px; justify-content: center }
.ideas button { background: transparent; color: var(--ink); border-color: var(--hair); font-weight: 500; font-size: 14px; padding: 8px 12px }
.ideas button:hover { border-color: #15140f }
.drafts { width: min(760px, 100%); margin-top: 56px }
.drafts ul { list-style: none; margin: 10px 0 0; padding: 0; border-top: 2px solid var(--ink) }
.drafts li { border-bottom: 1px solid var(--hair) }
.drafts a { display: flex; justify-content: space-between; gap: 12px; padding: 12px 6px; text-decoration: none }
.drafts a span:last-child { font: 400 13px/1.5 var(--mono); color: var(--mute) }

/* Work: chat and preview */
.work { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(320px, 420px) 1fr }
.chat { display: flex; flex-direction: column; min-height: 0; border-right: 2px solid var(--ink) }
.log { flex: 1; overflow-y: auto; padding: 18px 16px 8px; display: flex; flex-direction: column; gap: 14px }
.msg { max-width: 100%; font-size: 15px; line-height: 1.5; overflow-wrap: anywhere }
.msg p { margin: 0 0 8px } .msg p:last-child { margin: 0 }
.msg.is-user { align-self: flex-end; background: var(--ink); color: var(--paper); padding: 10px 13px; max-width: 88%; white-space: pre-wrap }
.msg.is-user .errs { display: block; margin-top: 6px; font: 400 12px/1.4 var(--mono); opacity: .75 }
.msg.is-ai { padding-left: 12px; border-left: 3px solid var(--hair) }
.msg.is-ai.is-changed { border-left-color: var(--signal) }
.msg.is-ai.is-error { border-left-color: var(--stop) }
.msg .who { display: block; font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute); margin-bottom: 6px }
.status { display: inline-flex; align-items: center; gap: 8px; font: 500 13px/1 var(--mono); color: var(--ink-2) }
.status i { width: 8px; height: 8px; background: var(--signal); animation: blink 1s steps(2) infinite }
@keyframes blink { 50% { opacity: .15 } }
@media (prefers-reduced-motion: reduce) { .status i { animation: none } }
.compose { flex: none; border-top: 2px solid var(--ink); padding: 10px }
.compose textarea { display: block; width: 100%; min-height: 64px; max-height: 30vh; resize: none; font-size: 15px; line-height: 1.4 }
.compose .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 8px }
.hint { font: 400 12px/1.3 var(--mono); color: var(--mute) }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px }
.chips:empty { display: none }
.chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; border: 1.5px solid var(--ink); background: var(--paper-2); padding: 3px 4px 3px 8px; font: 400 12.5px/1.3 var(--mono) }
.chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 30ch }
.chip img { width: 28px; height: 28px; object-fit: cover; display: block }
.chip button { all: unset; cursor: pointer; padding: 0 5px; font-size: 15px; line-height: 1 } .chip button:focus-visible { outline: 2px solid var(--signal) }
.msg.is-user .tag { display: block; margin-top: 6px; font: 400 12px/1.4 var(--mono); opacity: .75 }
.compose.is-drop { outline: 3px dashed var(--signal); outline-offset: -6px }
button.is-picking { background: var(--signal); color: #15140f; border-color: #15140f }
.stage { position: relative; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--paper-2) }
.tools { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--hair) }
.viewport { flex: 1; min-height: 0; display: flex; justify-content: center; padding: 14px; overflow: auto }
.viewport iframe { border: 1.5px solid var(--ink); background: #fff; width: 100%; height: 100%; display: block }
.viewport.is-phone iframe { width: 390px; max-width: 100%; height: min(844px, 100%); box-shadow: 6px 6px 0 var(--ink) }
.code { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 16px; font: 400 12.5px/1.55 var(--mono); background: var(--paper); white-space: pre; tab-size: 2 }
.empty-stage { position: absolute; inset: 49px 0 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--ink-2); text-align: center; padding: 20px; pointer-events: none }
.ticker { position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); width: min(560px, calc(100% - 40px)); background: #15140f; color: #ece9df; border: 2px solid #15140f; box-shadow: 6px 6px 0 var(--signal); pointer-events: none }
.ticker .head { display: flex; justify-content: space-between; padding: 8px 12px; font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: #f2c200 }
.ticker pre { margin: 0; padding: 0 12px 10px; height: 9.3em; overflow: hidden; font: 400 11.5px/1.55 var(--mono); white-space: pre; color: #bcb8ac; -webkit-mask-image: linear-gradient(transparent, #000 40%) ; mask-image: linear-gradient(transparent, #000 40%) }
.errbar { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; background: var(--paper); border-top: 2px solid var(--stop); font-size: 14px }
.errbar span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--mono); font-size: 12.5px }
dialog { border: 2px solid var(--ink); background: var(--paper); color: var(--ink); padding: 26px; width: min(520px, calc(100% - 32px)); box-shadow: 8px 8px 0 var(--ink) }
dialog::backdrop { background: rgba(21, 20, 15, .45) }
dialog h2 { margin-bottom: 12px }
dialog label { display: block; font: 500 11.5px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute); margin: 18px 0 8px }
dialog input { width: 100% }
dialog .row { display: flex; gap: 10px; justify-content: flex-end; margin-top: 22px; flex-wrap: wrap }
.link-box { display: flex; gap: 8px; margin-top: 14px } .link-box input { font-family: var(--mono); font-size: 14px }
.note { padding: 12px 14px; border-left: 3px solid var(--signal); background: var(--paper-2); margin-top: 14px; font-size: 14.5px }
.note.is-bad { border-left-color: var(--stop) }
.mobile-tabs { display: none }
@media (max-width: 820px) {
  .work { grid-template-columns: 1fr; grid-template-rows: 1fr }
  .chat { border-right: 0 }
  .work[data-view="chat"] .stage, .work[data-view="app"] .chat { display: none }
  .mobile-tabs { display: inline-flex }
}
`;

export function builderPage(user, cfg, { enabled, build, builds, editApp, quota, previewOrigin, idea }) {
  const boot = { me: user.email, build, builds, editApp, quota, previewOrigin, idea, enabled, ideas: IDEAS, appsHost: cfg.appsHost };
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(build?.title && build.html ? build.title + ' · Build' : 'Build an app')} — Shed</title>
<link rel="icon" href="/_shed/favicon.svg" type="image/svg+xml"><link rel="icon" href="/_shed/favicon.ico" sizes="48x48">
<script>try { const t = localStorage.getItem('shed-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch {}</script>
<link rel="preload" href="/_shed/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/_shed/kit.css"><style>${CSS}</style></head><body>
<header class="bar">
  <a class="sh-mark" href="/" title="Your apps">${MARK}<span class="hide-s">shed</span></a><span class="crumb" aria-hidden="true">/</span>
  <input class="title" id="title" aria-label="App name" value="" placeholder="New app" hidden>
  <span class="pill" id="pill" hidden></span>
  <span class="grow"></span>
  <div class="acts">
    <span class="seg mobile-tabs" id="mtabs" hidden><button type="button" data-view="chat" aria-pressed="true">Chat</button><button type="button" data-view="app" aria-pressed="false">App</button></span>
    <button type="button" class="is-quiet is-small hide-s" id="undo" hidden title="Go back to the version before the last change">Undo</button>
    <a class="sh-btn is-quiet is-small hide-s" id="open" hidden target="_blank" rel="noopener">Open live ↗</a>
    <button type="button" class="publish is-small" id="publish" hidden>Publish</button>
  </div>
</header>

<section class="start" id="start" hidden>
  <span class="sh-tape is-signal">New · AI builder</span>
  <h1 style="margin-top:18px">What do you want to make?</h1>
  <p class="lead">Describe it in your own words. Shed builds it, you try it, then publish it to a link you can share. Sign-in and shared data are built in.</p>
  <form class="ask" id="ask-form">
    <label for="ask" class="hp" style="position:absolute;left:-9999px">Describe your app</label>
    <textarea id="ask" placeholder="A sign-up sheet for our volunteer shifts, where people can see who else is coming…" rows="4"></textarea>
    <div class="row"><span class="hint" id="ask-hint">Enter to build · Shift+Enter for a new line</span><button id="ask-go">Build it →</button></div>
  </form>
  <div class="ideas" id="ideas"></div>
  <div class="drafts" id="drafts" hidden><div class="sh-label">Your drafts</div><ul></ul></div>
</section>

<section class="work" id="work" data-view="chat" hidden>
  <div class="chat">
    <div class="log" id="log" aria-live="polite"></div>
    <form class="compose" id="compose">
      <label for="say" style="position:absolute;left:-9999px">Ask for a change</label>
      <div class="chips" id="chips"></div>
      <textarea id="say" placeholder="Ask for a change: “make the header green”, “add a date field”, “only I should see the answers”…"></textarea>
      <div class="row"><span class="hint" id="quota"></span><span style="display:flex;gap:8px"><button type="button" class="is-quiet is-small" id="attach" title="Add a screenshot, sketch or example (you can also paste one)">Picture</button><input type="file" id="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden><button type="button" class="is-quiet is-small" id="stop" hidden>Stop</button><button class="is-small" id="send">Send</button></span></div>
    </form>
  </div>
  <div class="stage">
    <div class="tools">
      <span style="display:flex;gap:8px;align-items:center"><span class="seg" role="group" aria-label="Show"><button type="button" data-tab="preview" aria-pressed="true">Preview</button><button type="button" data-tab="code" aria-pressed="false">Code</button></span>
      <button type="button" class="is-quiet is-small" id="pick" aria-pressed="false" title="Point at part of your app, then say what to change">Select</button></span>
      <span style="display:flex;gap:8px;align-items:center">
        <span class="seg" role="group" aria-label="Screen size"><button type="button" data-size="wide" aria-pressed="true" title="Laptop">Laptop</button><button type="button" data-size="phone" aria-pressed="false" title="Phone">Phone</button></span>
        <button type="button" class="is-quiet is-small hide-s" id="reload" title="Reload the preview">Reload</button>
        <button type="button" class="is-quiet is-small hide-s" id="reset" title="Delete the test entries you made in the preview">Clear test data</button>
      </span>
    </div>
    <div class="viewport" id="viewport"><iframe id="frame" title="Preview of your app" src="${esc(previewOrigin)}/"></iframe></div>
    <pre class="code" id="code" hidden></pre>
    <div class="errbar" id="errbar" hidden><span id="errtext"></span><button type="button" class="is-small" id="fix">Fix it</button></div>
    <div class="empty-stage" id="empty-stage" hidden><span class="status" id="es-busy"><i></i>Building your app</span><span class="sh-mute" id="es-text">It shows up here as soon as it's ready, usually in under a minute.</span></div>
    <div class="ticker" id="ticker" hidden><div class="head"><span id="ticker-what">Writing the app</span><span id="ticker-size"></span></div><pre id="ticker-code"></pre></div>
  </div>
</section>

<section class="start" id="off" hidden>
  <h1>The AI builder is off here</h1>
  <p class="lead">This Shed server has no AI key set up. If you run it, set <code>SHED_AI_KEY</code> to an Anthropic API key and restart. Meanwhile, you can <a href="/connect">connect Shed to Claude</a> and build there.</p>
</section>

<dialog id="pub">
  <form method="dialog" id="pub-form">
    <h2 id="pub-title">Publish your app</h2>
    <div id="pub-body"></div>
    <div class="row" id="pub-acts"></div>
  </form>
</dialog>

<script>
const BOOT = ${JSON.stringify(boot).replace(/</g, '\\u003c')};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (p, body, method) => {
  const r = await fetch(p, { method: method || (body ? 'POST' : 'GET'), headers: { 'x-shed-csrf': '1', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Something went wrong. Try again.'); e.status = r.status; throw e; }
  return j;
};
// Plain text with a little emphasis: paragraphs, **bold** and \`code\`.
const prose = (t) => esc(t).split(/\\n{2,}/).map((p) => '<p>' + p.replace(/\\*\\*(.+?)\\*\\*/g, '<b>$1</b>').replace(/\`([^\`]+)\`/g, '<code>$1</code>').replace(/\\n/g, '<br>') + '</p>').join('');
const ago = (t) => { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : new Date(t).toLocaleDateString(); };

let build = BOOT.build, quota = BOOT.quota, busy = false, frameReady = false, errors = [], tab = 'preview';

// ---- screens
function show(which) {
  $('start').hidden = which !== 'start'; $('work').hidden = which !== 'work'; $('off').hidden = which !== 'off';
  $('mtabs').hidden = which !== 'work';
}
function chrome() {
  const has = !!(build && build.html);
  $('title').hidden = !build; if (build && document.activeElement !== $('title')) $('title').value = build.title;
  const app = build && build.app;
  $('pill').hidden = !build; $('pill').className = 'pill' + (app ? ' is-live' : '');
  $('pill').textContent = app ? 'Live · v' + app.version : 'Draft';
  $('open').hidden = !app; if (app) $('open').href = app.url;
  $('publish').hidden = !has; $('publish').disabled = busy;
  $('publish').textContent = app ? 'Publish changes' : 'Publish';
  $('undo').hidden = !build || !build.undo; $('undo').disabled = busy;
  $('send').disabled = busy; $('stop').hidden = !busy; $('say').disabled = false;
  $('empty-stage').hidden = has || tab !== 'preview';
  $('es-busy').hidden = !busy;
  $('es-text').textContent = busy ? "It shows up here as soon as it's ready, usually in under a minute." : 'Nothing here yet. Describe your app in the chat, and it appears here.';
  $('quota').textContent = quota ? quota.left + ' of ' + quota.limit + ' messages left today' : '';
  document.title = (has ? build.title + ' · Build' : 'Build an app') + ' — Shed';
}

// ---- the start screen
function startScreen() {
  show(BOOT.enabled ? 'start' : 'off');
  if (!BOOT.enabled) return;
  $('ideas').innerHTML = BOOT.ideas.map(([label], i) => '<button type="button" data-i="' + i + '">' + esc(label) + '</button>').join('');
  const d = (BOOT.builds || []).filter((b) => b.bytes > 0);
  $('drafts').hidden = !d.length;
  $('drafts').querySelector('ul').innerHTML = d.map((b) => '<li><a href="/build/' + b.id + '"><span>' + esc(b.title) + (b.app_slug ? ' <span class="sh-tape is-ghost" style="font-size:10px;padding:3px 5px">live</span>' : '') + '</span><span>' + ago(b.updated_at) + '</span></a></li>').join('');
  if (BOOT.idea) $('ask').value = BOOT.idea;
  $('ask').focus();
}
$('ideas').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-i]'); if (!b) return;
  $('ask').value = BOOT.ideas[b.dataset.i][1]; $('ask').focus();
});
const enterSends = (el, go) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
enterSends($('ask'), () => $('ask-form').requestSubmit());
$('ask-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('ask').value.trim(); if (!text) return $('ask').focus();
  $('ask-go').disabled = true;
  try { await ensureBuild(); workScreen(); say(text); }
  catch (x) { $('ask-hint').textContent = x.message; $('ask-go').disabled = false; }
});

async function ensureBuild(app) {
  if (build) return build;
  build = (await api('/api/builds', app ? { app } : {})).build;
  history.replaceState(null, '', '/build/' + build.id);
  return build;
}

// ---- the work screen
function workScreen() {
  show('work');
  renderLog();
  chrome();
  render();
  if (!busy) $('say').focus();
}
function bubble(m) {
  if (m.role === 'user') return '<div class="msg is-user">' + esc(m.text) + (m.errors && m.errors.length ? '<span class="errs">' + m.errors.map(esc).join('<br>') + '</span>' : '') +
    (m.selected ? '<span class="tag">◎ ' + esc(m.label || m.selected.replace(/\\s+/g, ' ').slice(0, 60)) + '</span>' : '') + (m.images ? '<span class="tag">▣ ' + m.images + (m.images === 1 ? ' picture' : ' pictures') + '</span>' : '') + '</div>';
  return '<div class="msg is-ai' + (m.changed ? ' is-changed' : '') + (m.error ? ' is-error' : '') + '"><span class="who">Shed</span>' + prose(m.text) + '</div>';
}
function renderLog() {
  $('log').innerHTML = (build ? build.messages : []).map(bubble).join('');
  $('log').scrollTop = $('log').scrollHeight;
}

// ---- preview
function render() {
  if (!frameReady || !build) return;
  errors = []; $('errbar').hidden = true;
  if ($('pick').getAttribute('aria-pressed') === 'true') setPicking(false);
  if (build.html) $('frame').contentWindow.postMessage({ shedPreview: 'render', html: build.html, key: build.id, user: { email: BOOT.me, name: build.title, rules: build.rules } }, BOOT.previewOrigin);
  $('code').textContent = build.html || '';
}
addEventListener('message', (e) => {
  if (e.origin !== BOOT.previewOrigin || e.source !== $('frame').contentWindow) return;
  const d = e.data || {};
  if (d.shedPreview === 'ready') { frameReady = true; render(); }
  if (d.shedPreview === 'error' && !busy) {
    if (!errors.includes(d.message) && errors.length < 5) errors.push(d.message);
    $('errtext').textContent = 'The app hit an error: ' + errors[0] + (errors.length > 1 ? ' (+' + (errors.length - 1) + ' more)' : '');
    $('errbar').hidden = false;
  }
});
$('fix').addEventListener('click', () => { const errs = errors.slice(); $('errbar').hidden = true; say('', errs); });
$('reload').addEventListener('click', render);
$('reset').addEventListener('click', () => { $('frame').contentWindow.postMessage({ shedPreview: 'reset' }, BOOT.previewOrigin); render(); });
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.tab;
  document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  $('viewport').hidden = tab !== 'preview'; $('code').hidden = tab !== 'code'; chrome();
}));
document.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-size]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  $('viewport').classList.toggle('is-phone', b.dataset.size === 'phone');
}));
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  $('work').dataset.view = b.dataset.view;
  document.querySelectorAll('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
}));

// ---- talking to the builder
async function say(text, errs) {
  if (busy || (!text && !(errs && errs.length))) return;
  setPicking(false);
  busy = true; chrome();
  const sel = picked, imgs = attached.slice();
  const mine = { role: 'user', text: text || 'Fix the errors in the preview.', errors: errs || [], selected: sel ? sel.html : '', label: sel ? sel.label : '', images: imgs.length };
  picked = null; attached = []; chips();
  build.messages.push(mine);
  $('log').insertAdjacentHTML('beforeend', bubble(mine) + '<div class="msg is-ai" id="live"><span class="who">Shed</span><div class="said"></div><span class="status"><i></i><span id="live-status">Thinking</span></span></div>');
  $('log').scrollTop = $('log').scrollHeight;
  $('say').value = '';
  let said = '';
  const live = $('live');
  const status = (t) => { const s = $('live-status'); if (s) s.textContent = t; };
  try {
    const r = await fetch('/api/builds/' + build.id + '/messages', { method: 'POST', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ text, errors: errs || [], selected: sel ? sel.html : '', label: sel ? sel.label : '', images: imgs.map((i) => ({ media_type: i.media_type, data: i.data })) }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Something went wrong. Try again.'); }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\\n\\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const line = chunk.split('\\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        const ev = JSON.parse(line.slice(6));
        if (ev.type === 'status') status(ev.text);
        else if (ev.type === 'text') { said += ev.text; live.querySelector('.said').innerHTML = prose(said); $('log').scrollTop = $('log').scrollHeight; }
        else if (ev.type === 'code') ticker(ev);
        else if (ev.type === 'app') { $('ticker').hidden = true; build.html = ev.html; build.rules = ev.rules; chrome(); render(); }
        else if (ev.type === 'done') { build = ev.build; quota = ev.quota || quota; }
      }
    }
  } catch (x) {
    build.messages.push({ role: 'assistant', text: x.message, error: true });
  } finally {
    busy = false; $('ticker').hidden = true;
    renderLog(); chrome(); render();
    $('say').focus();
  }
}
function ticker(ev) {
  if (tab !== 'preview') return;
  $('ticker').hidden = false;
  $('ticker-what').textContent = ev.tool === 'write_app' ? 'Writing the app' : 'Making changes';
  $('ticker-size').textContent = (ev.bytes / 1024).toFixed(1) + ' KB';
  $('ticker-code').textContent = String(ev.text || '').split('\\n').slice(-8).join('\\n');
}
enterSends($('say'), () => $('compose').requestSubmit());
$('compose').addEventListener('submit', (e) => { e.preventDefault(); const t = $('say').value.trim(); if (t) say(t); });
$('stop').addEventListener('click', () => api('/api/builds/' + build.id + '/stop', {}).catch(() => {}));
$('undo').addEventListener('click', async () => {
  try { build = (await api('/api/builds/' + build.id + '/undo', {})).build; renderLog(); chrome(); render(); }
  catch (x) { alert(x.message); }
});
$('title').addEventListener('change', async () => {
  const t = $('title').value.trim(); if (!t || !build) return;
  try { build = (await api('/api/builds/' + build.id + '/rename', { title: t })).build; chrome(); } catch (x) { alert(x.message); }
});
$('title').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

// ---- pointing at part of the app, and attaching pictures
let picked = null, attached = [];
function chips() {
  $('chips').innerHTML = (picked ? '<span class="chip"><span>◎ ' + esc(picked.label) + '</span><button type="button" data-unpick aria-label="Clear the selection">×</button></span>' : '') +
    attached.map((a, i) => '<span class="chip"><img alt="" src="data:' + a.media_type + ';base64,' + a.data + '"><span>' + esc(a.name) + '</span><button type="button" data-unattach="' + i + '" aria-label="Remove ' + esc(a.name) + '">×</button></span>').join('');
  const n = attached.length;
  $('ask-hint').textContent = n ? n + (n === 1 ? ' picture' : ' pictures') + ' attached · Enter to build' : 'Enter to build · Shift+Enter for a new line · paste a screenshot to start from it';
}
$('chips').addEventListener('click', (e) => {
  if (e.target.closest('[data-unpick]')) picked = null;
  const u = e.target.closest('[data-unattach]'); if (u) attached.splice(Number(u.dataset.unattach), 1);
  chips();
});
const setPicking = (on) => {
  $('pick').setAttribute('aria-pressed', String(on)); $('pick').classList.toggle('is-picking', on);
  $('pick').textContent = on ? 'Click part of your app…' : 'Select';
  if (frameReady) $('frame').contentWindow.postMessage({ shedPreview: 'select', on }, BOOT.previewOrigin);
};
$('pick').addEventListener('click', () => setPicking($('pick').getAttribute('aria-pressed') !== 'true'));
addEventListener('message', (e) => {
  if (e.origin !== BOOT.previewOrigin || e.source !== $('frame').contentWindow || (e.data || {}).shedPreview !== 'picked') return;
  const d = e.data;
  picked = { html: d.html, label: '<' + d.tag + '>' + (d.text ? ' “' + d.text + '”' : '') };
  setPicking(false); chips();
  $('work').dataset.view = 'chat';
  $('say').focus();
});
// Pictures are shrunk in the browser (longest side 1568 px, JPEG) before they're sent, and never stored.
async function addPictures(files) {
  for (const f of [...files].filter((f) => /^image\\/(png|jpeg|gif|webp)$/.test(f.type)).slice(0, 3 - attached.length)) {
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', 0.85);
      attached.push({ name: f.name && f.name !== 'image.png' ? f.name : 'Pasted picture', media_type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) });
    } catch { /* not a picture the browser can read */ }
  }
  chips();
}
$('attach').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { addPictures(e.target.files); e.target.value = ''; });
for (const el of [$('say'), $('ask')]) el.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); addPictures(files); }
});
for (const el of [$('compose'), $('ask-form')]) {
  el.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); el.classList.add('is-drop'); } });
  el.addEventListener('dragleave', () => el.classList.remove('is-drop'));
  el.addEventListener('drop', (e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); el.classList.remove('is-drop'); addPictures(e.dataTransfer.files); });
}

// ---- publish
function dialog(title, body, acts) {
  $('pub-title').textContent = title; $('pub-body').innerHTML = body; $('pub-acts').innerHTML = acts;
  if (!$('pub').open) $('pub').showModal();
}
$('publish').addEventListener('click', () => {
  const app = build.app;
  if (app) return dialog('Publish your changes', '<p>This makes your changes live at <b>' + esc(app.url.replace(/^https?:\\/\\//, '')) + '</b> for everyone who has the link. The data people entered is kept, and you can go back to the previous version from the app\\'s page.</p>' +
    (app.changed_elsewhere ? '<div class="note is-bad">This app was changed somewhere else after you started here. Publishing replaces that page with this one.</div>' : ''),
    '<button value="cancel" class="is-quiet">Cancel</button><button type="button" class="publish" id="pub-go">Publish version ' + (app.version + 1) + '</button>');
  dialog('Publish your app', '<p>Your app gets its own link. Only you can open it until you share it.</p><label for="pub-name">Name</label><input id="pub-name" maxlength="80" value="' + esc(build.title) + '"><p class="hint" style="margin-top:8px">The link is made from the name, like <span id="pub-host"></span></p>',
    '<button value="cancel" class="is-quiet">Cancel</button><button type="button" class="publish" id="pub-go">Publish</button>');
  const host = () => { $('pub-host').textContent = slug($('pub-name').value) + '-xxxx.' + BOOT.appsHost; };
  $('pub-name').addEventListener('input', host); host();
  $('pub-name').select();
});
const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') || 'app';
$('pub').addEventListener('click', async (e) => {
  if (e.target.id !== 'pub-go' && e.target.id !== 'pub-force') return;
  const btn = e.target; btn.disabled = true; btn.textContent = 'Publishing…';
  try {
    const r = await api('/api/builds/' + build.id + '/publish', { name: $('pub-name') ? $('pub-name').value : undefined, force: e.target.id === 'pub-force' || !!(build.app && build.app.changed_elsewhere) });
    build = r.build; chrome();
    const url = r.app.url;
    dialog('It\\'s live', '<p>Your app is at its own link. Only you can open it until you share it.</p><div class="link-box"><input readonly value="' + esc(url) + '" id="pub-url"><button type="button" class="is-quiet" id="pub-copy">Copy</button></div>' +
      '<div class="note"><b>Next: share it.</b> Add people by email, or let anyone with the link open it. You choose who can view and who can add things.</div>',
      '<a class="sh-btn is-quiet" href="' + esc(url) + '" target="_blank" rel="noopener">Open it ↗</a><a class="sh-btn publish" href="/apps/' + encodeURIComponent(r.app.slug) + '">Share it</a>');
    $('pub-copy').addEventListener('click', () => navigator.clipboard.writeText(url).then(() => { $('pub-copy').textContent = 'Copied'; }));
  } catch (x) {
    const force = x.status === 409 && /changed somewhere else/.test(x.message);
    $('pub-body').insertAdjacentHTML('beforeend', '<div class="note is-bad">' + esc(x.message) + (x.status === 402 ? ' <a href="/">See your apps</a>.' : '') + '</div>');
    btn.disabled = false; btn.textContent = 'Publish';
    if (force) { btn.id = 'pub-force'; btn.textContent = 'Publish anyway'; }
  }
});

// ---- start
(async () => {
  if (!BOOT.enabled) return show('off');
  if (BOOT.editApp && !build) {
    try { await ensureBuild(BOOT.editApp); } catch (x) { startScreen(); $('ask-hint').textContent = x.message; return; }
  }
  if (!build || (!build.html && !build.messages.length)) return startScreen();
  workScreen();
  // A change still being made (the page was reloaded meanwhile): check back until it's done.
  if (build.busy) {
    busy = true; chrome();
    $('log').insertAdjacentHTML('beforeend', '<div class="msg is-ai"><span class="who">Shed</span><span class="status"><i></i>Still working on your last message</span></div>');
    const poll = async () => {
      const r = await api('/api/builds/' + build.id).catch(() => null);
      if (r && !r.build.busy) { build = r.build; quota = r.quota; busy = false; renderLog(); chrome(); render(); } else setTimeout(poll, 2000);
    };
    setTimeout(poll, 2000);
  }
})();
</script>
</body></html>`;
}
