// For people who make things in a chat, not in a code editor.
//   /connect  add Shed to Claude, ChatGPT or any MCP app once; then "put this on Shed" works in any chat
import { esc, layout, siteNav } from './pages.js';
import { PROMPT_CSS } from './onboard.js';
import { LANDING_CSS } from './home.js';
import { logo } from './logos.js';

const mcpAddress = (cfg) => `${cfg.proto}//${cfg.baseHost}/mcp`;

/** The connector address, in a box with a copy button. */
export const addressBox = (cfg, label = 'Connector address') => `<div class="prompt addr-box" data-text="${esc(mcpAddress(cfg))}"><span class="sh-label">${esc(label)}</span><p>${esc(mcpAddress(cfg))}</p><button class="sh-copy" data-copy>Copy</button></div>`;

// What to say once it's connected, with the kind of answer you get.
const ASKS = [
  ['Put this on Shed.', 'It’s online. Only you can open it so far. Who should have it?'],
  ['Share it with sam@acme.com.', 'Done. Sam has an invite by email and can open it now.'],
  ['Who signed up?', '14 people so far. Two are bringing their own gloves.'],
];

const CSS = `${LANDING_CSS}${PROMPT_CSS}
.home .cx { padding: 64px 0 0; text-align: center; background: linear-gradient(#f2c200 calc(100% - 150px), var(--under) 0) }
.cx h1 { font-size: clamp(42px, 7.3vw, 108px); line-height: .92; letter-spacing: -.045em; margin: 0 auto; max-width: none; text-wrap: balance } .cx .sub { margin: 24px auto 0; max-width: 46ch; font-size: clamp(18px, 1.7vw, 22px); text-wrap: balance }
.cx .picks { margin-top: 40px } .cx .picks button { display: inline-flex; align-items: center; gap: 10px; padding: 13px 22px; font: 650 16px/1 var(--sans); cursor: pointer } .cx .picks svg { width: 20px; height: 20px } .cx .picks button[aria-selected=true] path[fill] { fill: currentColor } .cx .picks button:not([aria-selected=true]) path[fill] { fill: currentColor }
.add { max-width: 680px; margin: 22px auto 0; background: #fffdf3; color: #15140f; border: 2px solid #15140f; box-shadow: 10px 10px 0 #15140f; padding: 48px 44px 34px; --ink: #15140f; --ink-2: #45413a; --mute: #6b675c; --paper: #fffdf3; --paper-2: #f0ecdc; --hair: rgba(21, 20, 15, .16) }
:root[data-theme="dark"] .add { box-shadow: none } @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .add { box-shadow: none } }
.pane[hidden] { display: none } .pane > svg { width: 60px; height: 60px; display: block; margin: 0 auto 26px } .home .pane .go { padding: 20px 34px; font-size: 20px } .home .pane p { margin: 20px auto 0; color: var(--ink-2); font-size: 17px; max-width: 44ch }
.home .pane details { margin-top: 28px; padding-top: 20px; border-top: 1px solid var(--hair); text-align: left; font-size: 15.5px } .pane summary { cursor: pointer; text-align: center; color: var(--mute); list-style: none; text-decoration: underline; text-underline-offset: 4px } .pane summary::-webkit-details-marker { display: none } .home .pane details p { margin: 18px 0 0; max-width: none; font-size: 15.5px }
.howto { text-align: left; margin: 18px 0 0; padding-left: 22px; line-height: 1.5 } .howto li { padding: 7px 0 } .howto li::marker { font-weight: 700 } .howto .ui { font-weight: 650 } .addr-box { margin: 12px 0 4px; box-shadow: none; padding: 14px 90px 14px 16px } .home .addr-box p { margin: 6px 0 0; font-size: 15.5px; color: var(--ink); max-width: none }
@media (max-width: 600px) { .home .cx { padding-top: 44px } .add { padding: 34px 20px 24px; box-shadow: none } .cx .picks button { padding: 12px 13px; font-size: 14.5px; gap: 7px } .addr-box { padding-right: 16px } }
.cx-end { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 44px } .cx-end > div { border-top: 4px solid var(--ink); padding-top: 22px }
.conns { list-style: none; padding: 0; margin: 12px 0 0 } .conns li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--hair) }
`;

export function connect(cfg, user, connections = []) {
  const claudeSteps = `<ol class="howto">
    <li>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">Claude’s connectors</a>.</li>
    <li>Click <b class="ui">+ Add</b>, then <b class="ui">Add custom connector</b>, and paste this:${addressBox(cfg)}</li>
    <li>Click <b class="ui">Connect</b>, sign in, and click <b class="ui">Allow</b>.</li>
  </ol>`;
  const claudeNotes = '<p>On a phone, connect in the browser first, and then it works in the app too. On Claude Team or Enterprise, an owner has to add it before you can.</p>';
  // With a plugin in Claude's directory (SHED_CLAUDE_PLUGIN_URL), adding Shed is one click. The custom
  // connector stays as the fallback, for an organization that hasn't made the plugin available yet.
  const plugin = cfg.claudePluginUrl && esc(cfg.claudePluginUrl);
  const claude = logo('Claude') + (plugin ? `<a class="sh-btn go" href="${plugin}" target="_blank" rel="noopener">Add Shed to Claude</a>
    <p>Sign in, click <b>Allow</b>, and you’re done. It works on every Claude plan, including Free.</p>
    <details><summary>On a phone, on a team, or stuck?</summary>${claudeNotes}<p>You can also add Shed by its address:</p>${claudeSteps}</details>`
    : `${claudeSteps}<p>It works on every Claude plan, including Free.</p><details><summary>On a phone or on a team?</summary>${claudeNotes}</details>`);
  const chatgptSteps = `<ol class="howto">
    <li>Open <b class="ui">Settings</b>, then <b class="ui">Apps</b>. Under <b class="ui">Advanced settings</b>, turn on <b class="ui">Developer mode</b>.</li>
    <li>Click <b class="ui">Create</b>, pick <b class="ui">OAuth</b>, and paste this:${addressBox(cfg, 'Server URL')}</li>
    <li>Sign in and click <b class="ui">Allow</b>.</li>
  </ol>`;
  // With an app in ChatGPT's directory (SHED_CHATGPT_APP_URL), every ChatGPT plan can add Shed. Without one,
  // only Business, Enterprise and Edu workspaces can, by its address, so Free, Plus and Pro are sent to Claude.
  const gptApp = cfg.chatgptAppUrl && esc(cfg.chatgptAppUrl);
  const chatgpt = logo('ChatGPT') + (gptApp ? `<a class="sh-btn go" href="${gptApp}" target="_blank" rel="noopener">Add Shed to ChatGPT</a>
    <p>Sign in, click <b>Allow</b>, and you’re done. In a chat, start with <b>@Shed</b>.</p>
    <details><summary>Stuck? Add it by address</summary>${chatgptSteps}</details>`
    : `<p>Needs ChatGPT Business, Enterprise or Edu. On Free, Plus or Pro, <a href="#claude" data-goto="claude">use Claude</a>.</p>${chatgptSteps}`);
  const other = `${logo('Any MCP agent')}<p>Add this address as a remote MCP server, sign in, and click <b>Allow</b>.</p>
    <div style="text-align:left;margin-top:22px">${addressBox(cfg)}</div>
    <p>Using Claude Code, Cursor or Codex? They have <a href="/docs/agents">a shorter setup</a>.</p>`;

  const conns = user && connections.length ? `<div><h3>Connected</h3>
    <ul class="conns" id="conns">${connections.map((c) => `<li><span><b>${esc(c.name)}</b></span><button class="sh-btn is-quiet is-small" data-disconnect="${esc(c.id)}">Disconnect</button></li>`).join('')}</ul></div>` : '';

  const tab = (id, mark, name, on) => `<button role="tab" aria-selected="${on}" data-tab="${id}">${logo(mark)}${name}</button>`;
  const body = `<div class="home">
<div class="cx sun"><div class="w">
  <h1>Add Shed to your AI.</h1>
  <p class="sub">Do it once. Then say “put this on Shed” in any chat.</p>
  <div class="picks" role="tablist">${tab('claude', 'Claude', 'Claude', true)}${tab('chatgpt', 'ChatGPT', 'ChatGPT', false)}${tab('other', 'Any MCP agent', 'Other', false)}</div>
  <div class="add">
    <div class="pane" data-pane="claude">${claude}</div>
    <div class="pane" data-pane="chatgpt" hidden>${chatgpt}</div>
    <div class="pane" data-pane="other" hidden>${other}</div>
  </div>
</div></div>
<section class="band"><div class="w">
  <h2>Then just ask.</h2>
  <div class="talks">${ASKS.map(([you, ai]) => `<div class="chat" style="display:grid;gap:12px"><div class="bub you">${esc(you)}</div><div class="bub ai">${esc(ai)}</div></div>`).join('')}</div>
</div></section>
<section class="band" style="padding-top:0"><div class="w"><div class="cx-end">
  ${conns}
  <div><h3>You stay in control</h3><p>Your AI acts as you. It can publish, share and delete your apps, read the data in them, and add, change and remove entries. It never sees your inbox or a password, and you can disconnect it here any time.</p></div>
  <div><h3>Already made something?</h3><p><a href="/migrate">Move it to Shed</a> from Claude, ChatGPT or anywhere else, and bring its data with it.</p></div>
</div></div></section>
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
