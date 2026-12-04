// For people who make things in Claude or ChatGPT, not in a code editor.
//   /connect  add Shed to Claude or ChatGPT once; then "put this on Shed" works in any chat
//   /new      no connector: paste what the chat made (or drop the file it gave you) and get a link
import { esc, layout, clientBase } from './pages.js';
import { PROMPT_CSS } from './onboard.js';
import { FREE_DEFAULTS } from './plans.js';

const mcpAddress = (cfg) => `${cfg.proto}//${cfg.baseHost}/mcp`;

/** The connector address, in a box with a copy button. */
export const addressBox = (cfg, label = 'Connector address') => `<div class="prompt addr-box" data-text="${esc(mcpAddress(cfg))}"><span class="sh-label">${esc(label)}</span><p>${esc(mcpAddress(cfg))}</p><button class="sh-copy" data-copy>Copy</button></div>`;

const SAYINGS = [
  ['Publish', 'Put this on Shed.'],
  ['Make + share', 'Make a sign-up sheet for Saturday’s beach clean-up and put it on Shed. Anyone with the link can add their name.'],
  ['Share', 'Share my lunch poll with sam@acme.com and priya@acme.com. They can vote.'],
  ['Ask', 'Who has signed up so far? Summarise it by day.'],
  ['Change', 'Make the lunch poll green and add a “no preference” option.'],
  ['Undo', 'Put the lunch poll back the way it was yesterday.'],
];

const CSS = `${PROMPT_CSS}
.cx h1 { max-width: 15ch; margin-top: 14px }
.cx .lead { margin-top: 22px; max-width: 60ch }
.cx-grid { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 56px; margin-top: 48px; align-items: start }
@media (max-width: 920px) { .cx-grid { grid-template-columns: minmax(0, 1fr); gap: 44px } }
.tabs { display: flex; border-bottom: 2px solid var(--ink); gap: 0; flex-wrap: wrap }
.tabs button { border: 2px solid var(--ink); border-bottom: 0; margin-right: -2px; background: var(--paper); padding: 10px 16px; font: 600 15px/1 var(--sans); font-stretch: 110%; cursor: pointer; color: var(--ink) }
.tabs button[aria-selected=true] { background: var(--ink); color: var(--paper) }
.tabs button .sh-tape { margin-left: 8px; vertical-align: 1px }
.pane { padding-top: 6px } .pane[hidden] { display: none }
.howto { list-style: none; padding: 0; margin: 0; counter-reset: h }
.howto > li { counter-increment: h; display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 4px 12px; padding: 16px 0; border-bottom: 1px solid var(--hair) }
.howto > li::before { content: counter(h, decimal-leading-zero); font: 500 13px/1.6 var(--mono); color: var(--mute); grid-row: span 3 }
.howto > li > * { grid-column: 2 }
.howto b.ui { font-weight: 600; background: var(--paper-2); padding: 1px 6px; white-space: nowrap }
.howto .addr-box { margin-top: 10px }
.plan-note { margin-top: 18px; font-size: 15px; color: var(--ink-2) }
.addr-box { box-shadow: 4px 4px 0 var(--signal); padding-top: 14px; padding-bottom: 14px }
.addr-box p { font-size: 17px }
.say { list-style: none; padding: 0; margin: 14px 0 0; border-top: 2px solid var(--ink) }
.say li { display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--hair); align-items: baseline }
.say li span:last-child { font: 500 15px/1.45 var(--mono) }
.side > * + * { margin-top: 44px }
.paste { border: 2px solid var(--ink); padding: 22px; background: var(--paper) }
.paste h3 { margin: 10px 0 8px }
.conns { list-style: none; padding: 0; margin: 12px 0 0; border-top: 2px solid var(--ink) }
.conns li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--hair) }
.faq { margin-top: 80px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 30px 56px; border-top: 2px solid var(--ink); padding-top: 30px }
@media (max-width: 760px) { .faq { grid-template-columns: 1fr } }
.faq h3 { font-size: 18px; margin-bottom: 6px } .faq p { color: var(--ink-2); margin: 0 }
`;

export function connect(cfg, user, connections = []) {
  const free = (cfg.freePlan || FREE_DEFAULTS).apps;
  const google = !!cfg.google;
  const claude = `<p class="plan-note" style="margin:18px 0 4px"><b>On a phone?</b> Do this part once on a computer, or at claude.ai in your phone’s browser. After that, Shed works in the Claude phone app too.</p>
  <ol class="howto">
    <li><span>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">Claude’s connector settings</a>: <b class="ui">Customize</b> → <b class="ui">Connectors</b>.</span></li>
    <li><span>Click <b class="ui">+ Add</b>, then <b class="ui">Add custom connector</b>. Name it <b>Shed</b> and paste this address:</span>${addressBox(cfg)}</li>
    <li><span>Click <b class="ui">Add</b>, then <b class="ui">Connect</b>. A Shed window opens: sign in with your email${google ? ' or Google' : ''}, and click <b class="ui">Allow</b>.</span></li>
    <li><span>That’s it. In any chat, say <b>“Put this on Shed.”</b> If Claude doesn’t reach for it, switch Shed on under <b class="ui">+</b> → <b class="ui">Connectors</b>.</span></li>
  </ol>
  <p class="plan-note">Works on every Claude plan, including Free (which allows one custom connector), on the web, desktop and phone apps. On a Team or Enterprise plan, an owner adds it once under <b>Organization settings → Connectors</b>, then everyone clicks <b>Connect</b>.</p>`;
  const chatgpt = `<div class="sh-note" style="margin:18px 0 8px"><b>ChatGPT Free, Plus or Pro?</b> ChatGPT doesn’t let these plans add apps that publish. Use <b>Paste it in</b> instead: copy what ChatGPT made, paste it into Shed, get a link. About thirty seconds.<div style="margin-top:12px"><a class="sh-btn is-small" href="/new">Paste it in</a></div></div>
  <p class="plan-note" style="margin:14px 0 4px"><b>ChatGPT Business, Enterprise or Edu:</b></p>
  <ol class="howto">
    <li><span>In ChatGPT on the web, open <b class="ui">Settings</b> → <b class="ui">Apps</b> (on some accounts it’s called <b>Plugins</b> or <b>Connectors</b>). If you don’t see a way to add one, turn on <b class="ui">Advanced settings</b> → <b class="ui">Developer mode</b>.</span></li>
    <li><span>Choose <b class="ui">Create</b> or <b class="ui">Add custom MCP server</b>. Name it <b>Shed</b>, paste this address as the <b>Server URL</b>, and pick <b class="ui">OAuth</b> for authentication:</span>${addressBox(cfg)}</li>
    <li><span>Tick <b class="ui">I understand</b>, click <b class="ui">Create</b>, then sign in to Shed in the window that opens and click <b class="ui">Allow</b>.</span></li>
    <li><span>In a new chat, type <b>@Shed</b> (or pick it under <b class="ui">+</b>) and say <b>“Put this on Shed.”</b> ChatGPT asks you to confirm before it publishes or shares.</span></li>
  </ol>
  <p class="plan-note">In a Business, Enterprise or Edu workspace, an admin may need to allow custom apps first.</p>`;
  const other = `<ol class="howto">
    <li><span>Any AI app that can add a <b>remote MCP server</b> or <b>custom connector</b> works: Claude Desktop, Cursor, VS Code, Le Chat, Goose and others. Paste this address:</span>${addressBox(cfg)}</li>
    <li><span>When it asks you to sign in, use your email${google ? ' or Google' : ''}, and click <b class="ui">Allow</b>.</span></li>
    <li><span>Coding in a terminal instead? <a href="/start">Get started</a> has the one-line setup for coding agents.</span></li>
  </ol>`;

  const conns = user ? `<div><span class="sh-label">Connected to your Shed</span>
    ${connections.length ? `<ul class="conns" id="conns">${connections.map((c) => `<li><span><b>${esc(c.name)}</b></span><button class="sh-btn is-quiet is-small" data-disconnect="${esc(c.id)}">Disconnect</button></li>`).join('')}</ul>
      <p class="sh-mute" style="font-size:14px;margin-top:10px">Disconnecting stops it at once. Apps it published stay online.</p>`
      : '<p class="sh-mute" style="margin-top:10px">Nothing connected. When you click <b>Allow</b> in Claude or ChatGPT, it shows up here.</p>'}
  </div>` : '';

  const body = `<div class="cx">
<span class="sh-label">For Claude and ChatGPT · Free</span>
<h1>Made something in a chat? Give it a link.</h1>
<p class="lead">Connect Shed to Claude or ChatGPT once (a “connector” is the switch that lets your chat send things to Shed). After that, say <b>“put this on Shed”</b> and the page, calculator, poll or tracker you just made is online at its own address, with sign-in, saved data and a share button. No code, no terminal, nothing to install.</p>

<div class="cx-grid">
  <div>
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="true" data-tab="claude">Claude</button>
      <button role="tab" aria-selected="false" data-tab="chatgpt">ChatGPT</button>
      <button role="tab" aria-selected="false" data-tab="other">Other AI apps</button>
    </div>
    <div class="pane" data-pane="claude">${claude}</div>
    <div class="pane" data-pane="chatgpt" hidden>${chatgpt}</div>
    <div class="pane" data-pane="other" hidden>${other}</div>
  </div>
  <div class="side">
    ${conns}
    <div class="paste">
      <span class="sh-label">No connector? No problem.</span>
      <h3>Paste it in.</h3>
      <p class="sh-mute">Copy the code from the chat (or download the file it made) and paste it into Shed. You get the same link and sharing.</p>
      <a class="sh-btn" href="/new" style="margin-top:12px">Paste it in</a>
    </div>
    <div>
      <span class="sh-label">Then just ask</span>
      <ul class="say">${SAYINGS.map(([k, v]) => `<li><span class="sh-tape is-ghost">${esc(k)}</span><span>“${esc(v)}”</span></li>`).join('')}</ul>
    </div>
  </div>
</div>

<div class="faq">
  <div><h3>What can I make?</h3><p>Anything that fits in a web page: a sign-up sheet, a poll, a team tracker, a calculator, a quiz, a menu, an event page. If people enter things into it, Shed saves them and everyone sees them live.</p></div>
  <div><h3>Who can see it?</h3><p>Only you, until you say otherwise. Then add people by email (they get an invite), your whole company, or anyone with the link. You can change it any time.</p></div>
  <div><h3>What can Claude or ChatGPT do with my Shed?</h3><p>Publish and update your apps, share them when you ask, and read what people entered so it can answer questions. When you ask, it can also add, change and remove entries (“add these 20 names”), and delete apps. It sees who entered what, unless an app collects answers anonymously. It can’t see your email or password. Disconnect it here any time.</p></div>
  <div><h3>Can people see each other’s answers?</h3><p>You choose. For a team list, everyone sees everything. For a form, each person sees only their own. For a survey, answers can be anonymous: only you see them, with no names. Tell Claude which when you ask, or it will ask you.</p></div>
  <div><h3>What does it cost?</h3><p>Nothing. Cloud Free includes ${free} apps and unlimited people opening them, with no card. Your Claude or ChatGPT plan stays the same.</p></div>
</div>
</div>
<script>
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.tab));
  history.replaceState(null, '', '#' + b.dataset.tab);
}));
const want = location.hash.slice(1);
if (want) document.querySelector('[data-tab="' + CSS.escape(want) + '"]')?.click();
document.querySelectorAll('[data-disconnect]').forEach((b) => b.addEventListener('click', async () => {
  b.disabled = true;
  const r = await fetch('/api/connections/' + encodeURIComponent(b.dataset.disconnect), { method: 'DELETE', headers: { 'x-shed-csrf': '1' } });
  if (r.ok) { const ul = b.closest('ul'); b.closest('li').remove(); if (!ul.children.length) ul.outerHTML = '<p class="sh-mute" style="margin-top:10px">Disconnected. Nothing is connected to your Shed now.</p>'; } else { b.disabled = false; b.textContent = 'Try again'; }
}));
</script>`;
  return layout('Use Shed from Claude or ChatGPT', body, user, {
    head: `<style>${CSS}</style>`,
    description: 'Made something in Claude or ChatGPT? Connect Shed once and say “put this on Shed”: it gets a link, sign-in, saved data and a share button. Free.',
    nav: [['/connect', 'Claude & ChatGPT'], ['/start', 'Get started'], ['/pricing', 'Pricing'], ['/docs', 'Docs']],
  });
}

const NEW_CSS = `
.nw h1 { margin-top: 14px; max-width: 16ch }
.nw .lead { margin-top: 18px; max-width: 62ch }
.nw-grid { display: grid; grid-template-columns: minmax(0, 8fr) minmax(0, 4fr); gap: 48px; margin-top: 40px; align-items: start }
@media (max-width: 900px) { .nw-grid { grid-template-columns: 1fr } }
.drop { position: relative; border: 2px solid var(--ink); background: var(--paper); box-shadow: 6px 6px 0 var(--signal) }
.drop.is-over { background: #fff8d6 }
.drop textarea { display: block; width: 100%; min-height: 340px; border: 0; padding: 18px; font: 14px/1.5 var(--mono); background: transparent; resize: vertical; color: var(--ink); box-sizing: border-box }
.drop textarea:focus { outline: none }
.drop .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; border-top: 1px solid var(--hair); padding: 10px 14px; font-size: 14px; color: var(--ink-2); flex-wrap: wrap }
.drop .bar label { cursor: pointer; text-decoration: underline }
.drop .bar input[type=file] { display: none }
.shareopt { display: flex; gap: 10px; align-items: baseline; margin-top: 18px; max-width: 640px; font: 15px/1.45 var(--sans); text-transform: none; letter-spacing: 0; color: var(--ink) }
.shareopt[hidden] { display: none }
.shareopt input { flex: none; width: 20px; height: 20px; margin: 2px 0 0; padding: 0; accent-color: var(--ink) }
.field { margin-top: 22px; display: grid; gap: 8px; max-width: 520px }
.field input, .share select, .share input { font: 16px/1.3 var(--sans); padding: 11px 12px; border: 2px solid var(--ink); background: var(--paper); color: var(--ink) }
.go { margin-top: 22px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap }
.where { list-style: none; padding: 0; margin: 10px 0 0; border-top: 2px solid var(--ink) }
.where li { padding: 12px 0; border-bottom: 1px solid var(--hair); color: var(--ink-2); font-size: 15px }
.where b { color: var(--ink) }
.done { border: 2px solid var(--ink); padding: 26px; margin-top: 8px; background: var(--paper); box-shadow: 6px 6px 0 var(--go) }
.done .link { font: 600 clamp(18px, 3vw, 26px)/1.3 var(--mono); overflow-wrap: anywhere; display: block; margin: 10px 0 16px }
.share { margin-top: 28px; padding-top: 22px; border-top: 1px solid var(--hair) }
.share .opts { display: grid; gap: 10px; margin-top: 12px }
.share .opts label { display: flex; gap: 10px; align-items: baseline; cursor: pointer }
.share .people { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; margin-top: 12px }
.share label { font: 16px/1.4 var(--sans); text-transform: none; letter-spacing: 0; color: var(--ink) }
.share .people[hidden], .share .linkrole[hidden] { display: none }
`;

export function newApp(user, cfg) {
  const body = `<div class="nw">
<span class="sh-label">Paste it in · no setup</span>
<h1>Put what the chat made online.</h1>
<p class="lead">Copy the code Claude or ChatGPT wrote, paste it below, and give it a name. You’ll get a link straight away, and choose who can open it. Rather not copy and paste each time? <a href="/connect">Connect Shed to your chat</a> once.</p>

<div class="nw-grid">
<div id="form">
  <div class="drop" id="drop">
    <textarea id="code" spellcheck="false" placeholder="In Claude or ChatGPT, tap Copy on the thing it made. Then tap here and Paste.&#10;&#10;On a computer you can also drop the file it gave you onto this box."></textarea>
    <div class="bar"><span id="kind">Waiting for code</span><span><label>Choose a file<input type="file" id="file" multiple accept=".html,.htm,.jsx,.tsx,.js,.css,.json,.svg,.png,.jpg,.jpeg,.gif,.webp,.txt,.csv"></label></span></div>
  </div>
  <label class="shareopt" id="shareopt" hidden><input type="checkbox" id="sharesaved" checked> <span><b>Share what people save in it.</b> This page saves in each person’s own browser, so nobody else would see their entries. Leave this ticked and everyone you share it with sees the same list, live.</span></label>
  <div class="field"><label class="sh-label" for="title">Name</label><input id="title" maxlength="80" placeholder="e.g. Team lunch poll" autocomplete="off"></div>
  <div class="go"><button class="sh-btn" id="publish">Put it online</button><span class="sh-mute" id="status"></span></div>
</div>
<div>
  <span class="sh-label">Where’s the code?</span>
  <ul class="where">
    <li><b>Claude:</b> open the artifact, then use <b>Copy</b> (or <b>Download</b>) at the top of it.</li>
    <li><b>ChatGPT:</b> in a canvas, use <b>Copy</b> or <b>Download</b> at the top right. In a reply, use <b>Copy code</b> on the code block.</li>
    <li><b>Gemini and others:</b> copy the code block, or export the file.</li>
    <li>Pasting a new version of an app you already have? Open it from <a href="/">your apps</a> and choose <b>Paste a new version</b>, so its link stays the same.</li>
  </ul>
</div>
</div>

<div id="result" hidden></div>
</div>
<script>${clientBase(user, cfg)}
const $ = (id) => document.getElementById(id);
let extra = []; // files dropped alongside the page
let guess = ''; // a name found in the code, used when the name box is left empty
const UPDATE = new URLSearchParams(location.search).get('app'); // pasting a new version of this app
if (UPDATE) {
  document.querySelector('.nw h1').textContent = 'Paste a new version.';
  document.querySelector('.nw .lead').textContent = 'Paste the new code for ' + UPDATE + '. It keeps its link, the people it’s shared with and the data in it, and the current version is kept so you can go back.';
  $('title').closest('.field').hidden = true;
  $('publish').textContent = 'Publish the new version';
}
const looksReact = (s) => !/<html|<body|<!doctype/i.test(s) && (/export\\s+default/.test(s) || /from\\s+['"]react['"]/.test(s) || /\\buse(State|Effect)\\(/.test(s));
function update() {
  const s = $('code').value.trim();
  $('kind').textContent = !s ? 'Waiting for code' : looksReact(s) ? 'React component · ' + s.split('\\n').length + ' lines' : 'Web page · ' + s.split('\\n').length + ' lines';
  $('shareopt').hidden = !(/\\blocalStorage\\b/.test(s) && !/shed\\.db\\(|window\\.storage/.test(s));
  if (extra.length) $('kind').textContent += ' · plus ' + extra.length + ' file' + (extra.length === 1 ? '' : 's');
  if (!$('title').value) {
    const t = s.match(/<title>([^<]{1,80})<\\/title>/i) || s.match(/<h1[^>]*>([^<]{1,80})<\\/h1>/i) || s.match(/function\\s+([A-Z][A-Za-z0-9]+)/);
    guess = t ? t[1].replace(/([a-z])([A-Z])/g, '$1 $2').trim() : '';
    if (guess) $('title').placeholder = guess;
  }
}
$('code').addEventListener('input', update);
const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); };
async function takeFiles(list) {
  const fs = [...list];
  const page = fs.find((f) => /^index\\.html?$/i.test(f.name)) || fs.find((f) => /\\.(html?|jsx|tsx)$/i.test(f.name)) || (fs.length === 1 ? fs[0] : null);
  if (!page) { $('status').textContent = 'Drop the page itself too: an .html file, or a .jsx component.'; return; }
  $('code').value = await page.text();
  extra = await Promise.all(fs.filter((f) => f !== page).map(async (f) => ({ path: f.name, base64: b64(await f.arrayBuffer()) })));
  if (!$('title').value) $('title').value = page.name.replace(/\\.[a-z]+$/i, '').replace(/[-_]+/g, ' ').replace(/^index$/i, '');
  update();
}
$('file').addEventListener('change', (e) => takeFiles(e.target.files));
const drop = $('drop');
['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('is-over')));
drop.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files.length) takeFiles(e.dataTransfer.files); });

$('publish').addEventListener('click', async () => {
  const code = $('code').value.trim();
  if (!code) { $('status').textContent = 'Paste the code first.'; $('code').focus(); return; }
  const title = $('title').value.trim() || guess || 'My app';
  $('publish').disabled = true; $('status').textContent = 'Putting it online…';
  try {
    const r = await api('/api/publish', { title, ...(UPDATE ? { app: UPDATE } : {}), ...(looksReact(code) ? { react: code } : { html: code }), files: extra, share_saved_data: !$('shareopt').hidden && $('sharesaved').checked });
    if (UPDATE) { $('form').closest('.nw-grid').hidden = true; const el = $('result'); el.hidden = false;
      el.innerHTML = '<div class="done"><span class="sh-label">Version ' + r.version + ' is live</span><a class="link" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(host(r.url)) + '</a><div class="go" style="margin-top:0"><a class="sh-btn" href="' + esc(r.url) + '" target="_blank" rel="noopener">Open it</a><a href="/apps/' + encodeURIComponent(r.slug) + '">Settings</a></div></div>'; return; }
    showDone(r);
  } catch (e) { $('status').textContent = e.message; $('publish').disabled = false; }
});

function showDone(r) {
  $('form').closest('.nw-grid').hidden = true;
  document.querySelector('.nw .lead').hidden = true;
  const el = $('result'); el.hidden = false;
  el.innerHTML = '<div class="done"><span class="sh-label">It’s online</span><a class="link" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(host(r.url)) + '</a>' +
    '<div class="go" style="margin-top:0"><a class="sh-btn" href="' + esc(r.url) + '" target="_blank" rel="noopener">Open it</a><button class="sh-btn is-quiet" id="copy">Copy link</button><a href="/apps/' + encodeURIComponent(r.slug) + '">Settings</a></div>' +
    '<div class="share"><h3 style="font-size:20px">Who should have it?</h3><p class="sh-mute" style="margin-top:6px">Right now only you can open it.</p><div class="opts">' +
    '<label><input type="radio" name="who" value="me" checked> Just me, for now</label>' +
    '<label><input type="radio" name="who" value="people"> Specific people, by email. They get an invite.</label>' +
    '<label><input type="radio" name="who" value="link"> Anyone with the link, no sign-in</label></div>' +
    '<div class="people" hidden><input id="emails" placeholder="sam@example.com, priya@example.com"><span></span></div>' +
    '<div class="linkrole" hidden></div>' +
    '<label style="display:flex;gap:10px;margin-top:14px;align-items:baseline"><input type="checkbox" id="canedit"> They can add and change things (for polls, forms and sign-up sheets)</label>' +
    '<div class="go"><button class="sh-btn" id="share">Save</button><span class="sh-mute" id="sstatus"></span></div></div></div>';
  $('copy').onclick = () => navigator.clipboard.writeText(r.url).then(() => ($('copy').textContent = 'Copied'));
  el.querySelectorAll('[name=who]').forEach((x) => x.addEventListener('change', () => { el.querySelector('.people').hidden = x.value !== 'people' || !x.checked; }));
  $('share').onclick = async () => {
    const who = el.querySelector('[name=who]:checked').value, role = $('canedit').checked ? 'editor' : 'viewer';
    if (who === 'me') { location.href = '/'; return; }
    const body = who === 'link' ? { public_role: role } : { invite: true, members: $('emails').value.split(/[\\s,;]+/).filter(Boolean).map((email) => ({ email, role })) };
    if (who === 'people' && !body.members.length) { $('sstatus').textContent = 'Add at least one email.'; return; }
    $('share').disabled = true; $('sstatus').textContent = 'Saving…';
    try {
      const s = await api('/api/apps/' + encodeURIComponent(r.slug) + '/share', body);
      $('sstatus').textContent = who === 'link' ? 'Done. Anyone with the link can ' + (role === 'editor' ? 'use and change it.' : 'open it.') : 'Done. ' + ((s.invited || []).length ? 'Invites sent to ' + s.invited.join(', ') + '.' : 'Send them the link.');
      $('share').textContent = 'Saved';
    } catch (e) { $('sstatus').textContent = e.message; $('share').disabled = false; }
  };
}
</script>`;
  return layout('Paste it in', body, user, { head: `<style>${PROMPT_CSS}${NEW_CSS}</style>` });
}
