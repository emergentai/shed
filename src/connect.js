// For people who make things in a chat, not in a code editor.
//   /connect  add Shed to Claude once (or ChatGPT Business, Enterprise or Edu); then "put this on Shed" works in any chat
import { esc, layout, clientBase } from './pages.js';
import { PROMPT_CSS } from './onboard.js';
import { FREE_DEFAULTS, planNames } from './plans.js';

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
    <li><span>Click <b class="ui">+ Add</b>, then <b class="ui">Add custom connector</b>. Name it <b>Shed</b> and add this address:</span>${addressBox(cfg)}</li>
    <li><span>Click <b class="ui">Add</b>, then <b class="ui">Connect</b>. A Shed window opens: sign in with your email${google ? ' or Google' : ''}, and click <b class="ui">Allow</b>.</span></li>
    <li><span>That’s it. In any chat, say <b>“Put this on Shed.”</b> If Claude doesn’t reach for it, switch Shed on under <b class="ui">+</b> → <b class="ui">Connectors</b>.</span></li>
  </ol>
  <p class="plan-note">Works on every Claude plan, including Free (which allows one custom connector), on the web, desktop and phone apps. On a Team or Enterprise plan, an owner adds it once under <b>Organization settings → Connectors</b>, then everyone clicks <b>Connect</b>.</p>`;
  const chatgpt = `<div class="sh-note" style="margin:18px 0 8px"><b>ChatGPT Free, Plus or Pro?</b> These plans can’t add Shed yet. Use Claude instead: Shed works on every Claude plan, including Free.<div style="margin-top:12px"><a class="sh-btn is-small" href="#claude" data-goto="claude">Connect Claude</a></div></div>
  <p class="plan-note" style="margin:14px 0 4px"><b>ChatGPT Business, Enterprise or Edu:</b></p>
  <ol class="howto">
    <li><span>In ChatGPT on the web, open <b class="ui">Settings</b> → <b class="ui">Apps</b> (on some accounts it’s called <b>Plugins</b> or <b>Connectors</b>). If you don’t see a way to add one, turn on <b class="ui">Advanced settings</b> → <b class="ui">Developer mode</b>.</span></li>
    <li><span>Choose <b class="ui">Create</b> or <b class="ui">Add custom MCP server</b>. Name it <b>Shed</b>, use this address as the <b>Server URL</b>, and pick <b class="ui">OAuth</b> for authentication:</span>${addressBox(cfg)}</li>
    <li><span>Tick <b class="ui">I understand</b>, click <b class="ui">Create</b>, then sign in to Shed in the window that opens and click <b class="ui">Allow</b>.</span></li>
    <li><span>In a new chat, type <b>@Shed</b> (or pick it under <b class="ui">+</b>) and say <b>“Put this on Shed.”</b> ChatGPT asks you to confirm before it publishes or shares.</span></li>
  </ol>
  <p class="plan-note">In a Business, Enterprise or Edu workspace, an admin may need to allow custom apps first.</p>`;
  const other = `<ol class="howto">
    <li><span>Any AI app that can add a <b>remote MCP server</b> or <b>custom connector</b> works: Claude Desktop, Cursor, VS Code, Le Chat, Goose and others. Add this address:</span>${addressBox(cfg)}</li>
    <li><span>When it asks you to sign in, use your email${google ? ' or Google' : ''}, and click <b class="ui">Allow</b>.</span></li>
    <li><span>Coding in a terminal instead? <a href="/start">Get started</a> has the one-line setup for coding agents.</span></li>
  </ol>`;

  const conns = user ? `<div><span class="sh-label">Connected to your Shed</span>
    ${connections.length ? `<ul class="conns" id="conns">${connections.map((c) => `<li><span><b>${esc(c.name)}</b></span><button class="sh-btn is-quiet is-small" data-disconnect="${esc(c.id)}">Disconnect</button></li>`).join('')}</ul>
      <p class="sh-mute" style="font-size:14px;margin-top:10px">Disconnecting stops it at once. Apps it published stay online.</p>`
      : '<p class="sh-mute" style="margin-top:10px">Nothing connected. When you click <b>Allow</b> in Claude, it shows up here.</p>'}
  </div>` : '';

  const body = `<div class="cx">
<span class="sh-label">For Claude · Free</span>
<h1>Made something in a chat? Give it a link.</h1>
<p class="lead">Connect Shed to Claude once (a “connector” is the switch that lets your chat send things to Shed). After that, say <b>“put this on Shed”</b> and the page, calculator, poll or tracker you just made is online at its own address, with sign-in, saved data and a share button. No code, no terminal, nothing to install.</p>

<div class="cx-grid">
  <div>
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="true" data-tab="claude">Claude</button>
      <button role="tab" aria-selected="false" data-tab="chatgpt">ChatGPT Business</button>
      <button role="tab" aria-selected="false" data-tab="other">Other AI apps</button>
    </div>
    <div class="pane" data-pane="claude">${claude}</div>
    <div class="pane" data-pane="chatgpt" hidden>${chatgpt}</div>
    <div class="pane" data-pane="other" hidden>${other}</div>
  </div>
  <div class="side">
    ${conns}
    <div>
      <span class="sh-label">Then just ask</span>
      <ul class="say">${SAYINGS.map(([k, v]) => `<li><span class="sh-tape is-ghost">${esc(k)}</span><span>“${esc(v)}”</span></li>`).join('')}</ul>
    </div>
  </div>
</div>

<div class="faq">
  <div><h3>What can I make?</h3><p>Anything that fits in a web page: a sign-up sheet, a poll, a team tracker, a calculator, a quiz, a menu, an event page. If people enter things into it, Shed saves them and everyone sees them live.</p></div>
  <div><h3>Who can see it?</h3><p>Only you, until you say otherwise. Then add people by email (they get an invite), your whole company, or anyone with the link. You can change it any time.</p></div>
  <div><h3>What can Claude do with my Shed?</h3><p>Publish and update your apps, share them when you ask, and read what people entered so it can answer questions. When you ask, it can also add, change and remove entries (“add these 20 names”), and delete apps. It sees who entered what, unless an app collects answers anonymously. It can’t see your email or password. Disconnect it here any time.</p></div>
  <div><h3>Can people see each other’s answers?</h3><p>You choose. For a team list, everyone sees everything. For a form, each person sees only their own. For a survey, answers can be anonymous: only you see them, with no names. Tell Claude which when you ask, or it will ask you.</p></div>
${cfg.freePlan ? `  <div><h3>What does it cost?</h3><p>Nothing. ${esc(planNames(cfg).free)} includes ${free} apps and unlimited people opening them, with no card. Your Claude plan stays the same.</p></div>` : ''}
</div>
</div>
<script>
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.tab));
  history.replaceState(null, '', '#' + b.dataset.tab);
}));
document.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); document.querySelector('[data-tab="' + a.dataset.goto + '"]').click(); }));
const want = location.hash.slice(1);
if (want) document.querySelector('[data-tab="' + CSS.escape(want) + '"]')?.click();
document.querySelectorAll('[data-disconnect]').forEach((b) => b.addEventListener('click', async () => {
  b.disabled = true;
  const r = await fetch('/api/connections/' + encodeURIComponent(b.dataset.disconnect), { method: 'DELETE', headers: { 'x-shed-csrf': '1' } });
  if (r.ok) { const ul = b.closest('ul'); b.closest('li').remove(); if (!ul.children.length) ul.outerHTML = '<p class="sh-mute" style="margin-top:10px">Disconnected. Nothing is connected to your Shed now.</p>'; } else { b.disabled = false; b.textContent = 'Try again'; }
}));
</script>`;
  return layout('Use Shed from Claude', body, user, {
    head: `<style>${CSS}</style>`,
    description: 'Made something in Claude? Connect Shed once and say “put this on Shed”: it gets a link, sign-in, saved data and a share button. Free.',
    nav: [['/connect', 'Claude'], ['/start', 'Get started'], ...(cfg.site ? [['/pricing', 'Pricing']] : []), ['/docs', 'Docs']],
  });
}
