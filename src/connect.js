// For people who make things in a chat, not in a code editor.
//   /connect  add Shed to Claude, ChatGPT or any MCP app once; then "put this on Shed" works in any chat
import { esc, layout, siteNav } from './pages.js';
import { PROMPT_CSS } from './onboard.js';

const mcpAddress = (cfg) => `${cfg.proto}//${cfg.baseHost}/mcp`;

/** The connector address, in a box with a copy button. */
export const addressBox = (cfg, label = 'Connector address') => `<div class="prompt addr-box" data-text="${esc(mcpAddress(cfg))}"><span class="sh-label">${esc(label)}</span><p>${esc(mcpAddress(cfg))}</p><button class="sh-copy" data-copy>Copy</button></div>`;

const SAYINGS = [
  'Put this on Shed.',
  'Share it with sam@acme.com.',
  'Who signed up?',
  'Undo that.',
];

const CSS = `${PROMPT_CSS}
.cx h1 { max-width: none }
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
.say { list-style: none; padding: 0; margin: 14px 0 0 }
.say li { padding: 10px 0 10px 16px; border-left: 3px solid var(--signal); margin-bottom: 10px; font: 500 15px/1.45 var(--mono); background: var(--paper-2) }
.side > * + * { margin-top: 44px }
.conns { list-style: none; padding: 0; margin: 12px 0 0; border-top: 2px solid var(--ink) }
.conns li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--hair) }
`;

export function connect(cfg, user, connections = []) {
  const say = '<li><span>Say <b>“Put this on Shed.”</b></span></li>';
  const allow = '<li><span>Sign in and click <b class="ui">Allow</b>.</span></li>';
  const customSteps = `<ol class="howto">
    <li><span>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">Claude’s connectors</a>.</span></li>
    <li><span><b class="ui">+ Add</b> → <b class="ui">Add custom connector</b>. Paste:</span>${addressBox(cfg)}</li>
    <li><span><b class="ui">Connect</b>, sign in, <b class="ui">Allow</b>.</span></li>
    ${say}
  </ol>`;
  // With a plugin in Claude's directory (SHED_CLAUDE_PLUGIN_URL), adding Shed is one click. The custom
  // connector stays as the fallback, for an organization that hasn't made the plugin available yet.
  const plugin = cfg.claudePluginUrl && esc(cfg.claudePluginUrl);
  const claudeNote = '<p class="plan-note">Works on every Claude plan, including Free. On a phone, connect in the browser first, and then it works in the app too. On Claude Team or Enterprise, an owner has to add it before you can.</p>';
  const claude = plugin ? `<ol class="howto">
    <li><span><a class="sh-btn" href="${plugin}" target="_blank" rel="noopener">Add Shed to Claude</a></span></li>
    ${allow}
    ${say}
  </ol>
  ${claudeNote}
  <details class="plan-note"><summary>Add it by address instead</summary>${customSteps}</details>`
    : `${customSteps}
  ${claudeNote}`;
  const chatgptSteps = `<ol class="howto">
    <li><span><b class="ui">Settings</b> → <b class="ui">Apps</b>. Turn on <b class="ui">Developer mode</b> under <b class="ui">Advanced settings</b>.</span></li>
    <li><span><b class="ui">Create</b>. Pick <b class="ui">OAuth</b> and paste:</span>${addressBox(cfg, 'Server URL')}</li>
    ${allow}
    <li><span>Say <b>“@Shed, put this online.”</b></span></li>
  </ol>`;
  // With an app in ChatGPT's directory (SHED_CHATGPT_APP_URL), every ChatGPT plan can add Shed. Without one,
  // only Business, Enterprise and Edu workspaces can, by its address, so Free, Plus and Pro are sent to Claude.
  const gptApp = cfg.chatgptAppUrl && esc(cfg.chatgptAppUrl);
  const chatgpt = gptApp ? `<ol class="howto">
    <li><span><a class="sh-btn" href="${gptApp}" target="_blank" rel="noopener">Add Shed to ChatGPT</a></span></li>
    ${allow}
    <li><span>Say <b>“@Shed, put this online.”</b></span></li>
  </ol>
  <details class="plan-note"><summary>Add it by address instead</summary>${chatgptSteps}</details>`
    : `<p class="sh-note" style="margin:18px 0 8px">Needs ChatGPT Business, Enterprise or Edu. On Free, Plus or Pro, <a href="#claude" data-goto="claude">use Claude</a>.</p>
  ${chatgptSteps}`;
  const other = `<ol class="howto">
    <li><span>Add a remote MCP server:</span>${addressBox(cfg)}</li>
    ${allow}
    ${say}
  </ol>
  <p class="plan-note">This works in any app that can add a remote MCP server. Using Claude Code, Cursor or Codex? They have <a href="/docs/agents">a shorter setup</a>.</p>
`;

  const conns = user && connections.length ? `<div><span class="sh-label">Connected</span>
    <ul class="conns" id="conns">${connections.map((c) => `<li><span><b>${esc(c.name)}</b></span><button class="sh-btn is-quiet is-small" data-disconnect="${esc(c.id)}">Disconnect</button></li>`).join('')}</ul></div>` : '';

  const body = `<div class="cx">
<span class="sh-label">Connect</span>
<h1 style="margin-top:14px">Add Shed to your AI.</h1>
<p class="lead" style="margin-top:22px;max-width:56ch">Do this once, and anything you make in a chat can go online with a link. After that, ask for changes, share it or check on it without leaving the conversation.</p>
<div class="cx-grid">
  <div>
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="true" data-tab="claude">Claude</button>
      <button role="tab" aria-selected="false" data-tab="chatgpt">ChatGPT</button>
      <button role="tab" aria-selected="false" data-tab="other">Other</button>
    </div>
    <div class="pane" data-pane="claude">${claude}</div>
    <div class="pane" data-pane="chatgpt" hidden>${chatgpt}</div>
    <div class="pane" data-pane="other" hidden>${other}</div>
  </div>
  <div class="side">
    ${conns}
    <div>
      <span class="sh-label">Then ask</span>
      <ul class="say">${SAYINGS.map((v) => `<li>${esc(v)}</li>`).join('')}</ul>
      <p style="margin-top:14px">Already made one somewhere else? <a href="/migrate">Move it to Shed</a> with its data.</p>
    </div>
    <div>
      <span class="sh-label">What it can do</span>
      <p style="margin-top:10px">Your AI acts as you. It can publish, share and delete your apps, read the data in them, and add, change and remove entries. It never sees your inbox or a password, and you can disconnect it here whenever you like.</p>
    </div>
  </div>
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
  if (r.ok) { const ul = b.closest('ul'); b.closest('li').remove(); if (!ul.children.length) ul.outerHTML = '<p class="sh-mute" style="margin-top:10px">Disconnected.</p>'; } else { b.disabled = false; b.textContent = 'Try again'; }
}));
</script>`;
  return layout('Add Shed to your AI', body, user, {
    head: `<style>${CSS}</style>`,
    description: 'Connect Shed to Claude or ChatGPT once, then say “put this on Shed”.',
    nav: siteNav(cfg),
  });
}
