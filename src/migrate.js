// /migrate: move an app from ChatGPT Sites or from a Claude artifact to this Shed.
// The work happens in the chat the app came from: one click opens ChatGPT or Claude with the steps
// written out, and the AI does the moving through Shed's connector. Nothing here is Shed Cloud's own:
// the prompts name whichever server this is.
import { esc, layout, siteNav } from './pages.js';
import { PROMPT_CSS } from './onboard.js';

const host = (cfg) => `${cfg.proto}//${cfg.baseHost}`;

/** What ChatGPT is asked to do, to move a ChatGPT Site here. */
export function chatgptPrompt(cfg) {
  const s = host(cfg);
  return `Move one of my ChatGPT Sites to Shed (${s}), using the Shed app (@Shed). If Shed isn't connected, stop and tell me to connect it first at ${s}/connect.

1. Ask me which site, unless this chat already built it. Get its complete source code: read it from Sites if you can; otherwise ask me to paste it (in the site's own chat, "export the source code" gives it).
2. Make it one page that runs in the browser, keeping its look and wording. Replace only what needs a server: each database table becomes a shed.db collection (its filters, sorting and totals become query, count and group), ${cfg.uploads ? 'uploads become shed.files.upload' : 'uploaded files can\'t come yet (list them for me)'}, the signed-in visitor becomes shed.me(). Code that calls outside services with a secret key, and scheduled jobs, can't come: list them for me.
3. Publish it with Shed's publish_app. For a form, decide who sees the entries (private or anonymous, if people shouldn't see each other's).
4. Ask if I want the existing data. If so, have me paste or upload an export of each table, and add it with add_entries using the new page's collection and field names.
5. Ask who had access, and share it the same way with share_app. On Shed, people I add only need an email address, no ChatGPT account, and can be given edit access.
6. If people submit things in it, offer to email me new entries (change_app_settings).
7. Give me the link and a short list of what changed, and suggest I check it before unpublishing the old site.`;
}

/** What Claude is asked to do, to move a Claude artifact here. */
export function claudePrompt(cfg) {
  const s = host(cfg);
  return `Move my Claude artifact to Shed (${s}), so anyone I choose can use it with just their email: no Claude account, and they can edit its data. Use the Shed connector; if it isn't connected, stop and tell me to add it at ${s}/connect.

1. If this chat has the artifact, use it. Otherwise ask me for its link or its code, and get the complete code.
2. Publish it unchanged with Shed's publish_app: a React artifact as react, an HTML one as html. window.storage, shadcn/ui ("@/components/ui/..."), Tailwind and lucide-react all work on Shed. If it saves data people shouldn't see each other's, set privacy.
3. If it calls window.claude.complete, tell me that part can't run on Shed, and ask whether to drop it.
4. If it had shared data worth keeping, ask me to paste it (JSON or a list) and add it with add_entries. For window.storage data, add { key, value } records to the collection "storage".
5. Ask who had access, and share it the same way with share_app: people by email (they get an invite), my company, or anyone with the link. Viewers can only look; give "edit" to anyone who adds things.
6. If people submit things in it, offer to email me new entries (change_app_settings).
7. Give me the link and a short list of what's different, and suggest I check it before unsharing the artifact.`;
}

export const chatgptUrl = (cfg) => `https://chatgpt.com/?q=${encodeURIComponent(chatgptPrompt(cfg))}`;
export const claudeUrl = (cfg) => `https://claude.ai/new?q=${encodeURIComponent(claudePrompt(cfg))}`;

// What changes on Shed. Facts about ChatGPT Sites and Claude artifacts are from their own help pages
// (December 2026); keep them short and checkable.
const SITES_MAP = [
  ['Guests need a ChatGPT account', 'Guests need an email'],
  ['Guests can only view', 'View or edit'],
  ['Site database', 'A database per app, with live updates'],
  ['Stays inside ChatGPT', 'Works with any AI, or your own server'],
];
const ARTIFACT_MAP = [
  ['Guests need a Claude account', 'Guests need an email'],
  ['Guests can only view data', 'View or edit'],
  ['<code>window.storage</code>', 'Works unchanged, with a full database when you want one'],
  ['Stays inside Claude', 'Works with any AI, or your own server'],
];

const CSS = `${PROMPT_CSS}
.mg h1 { max-width: 17ch; margin-top: 14px }
.mg .lead { margin-top: 22px; max-width: 62ch }
.mg-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; margin-top: 44px }
@media (max-width: 880px) { .mg-cards { grid-template-columns: minmax(0, 1fr) } }
.mg-card { border: 2px solid var(--ink); padding: 26px 26px 22px; background: var(--paper); box-shadow: 6px 6px 0 var(--ink); display: flex; flex-direction: column }
.mg-card h2 { font-size: 26px; margin: 6px 0 8px }
.mg-card .acts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: auto; padding-top: 18px }
.mg-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 40px; margin-top: 24px } .mg-steps > div { border-top: 2px solid var(--ink); padding: 18px 0 24px } .mg-steps h3 { font-size: 19px } .mg-steps p { color: var(--ink-2); margin: 8px 0 0 } @media (max-width: 760px) { .mg-steps { grid-template-columns: 1fr } }
.mg-map { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 14.5px; margin-top: 6px }
.mg-map th { text-align: left; font: 600 11px/1.4 var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--mute); padding: 0 0 8px; border-bottom: 2px solid var(--ink) }
.mg-map td { padding: 9px 10px 9px 0; border-bottom: 1px solid var(--hair); vertical-align: top }
.mg-map th:first-child, .mg-map td:first-child { width: 42%; color: var(--ink-2); overflow-wrap: anywhere }
.mg-map td code { white-space: normal; overflow-wrap: anywhere }
.mg-map td:last-child::before { content: '→ '; color: var(--signal); font-weight: 700 }
details.mg-prompt { margin-top: 14px; font-size: 14px }
details.mg-prompt summary { cursor: pointer; color: var(--ink-2) }
details.mg-prompt pre { white-space: pre-wrap; font: 13px/1.5 var(--mono); background: var(--paper-2); padding: 14px; margin: 10px 0 0; max-height: 320px; overflow: auto }
`;

function card({ id, title, map, url, prompt, open }) {
  return `<section class="mg-card" id="${id}">
  <h2>${esc(title)}</h2>
  <table class="mg-map"><thead><tr><th>There</th><th>Here</th></tr></thead><tbody>
    ${map.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}
  </tbody></table>
  <div class="acts">
    <a class="sh-btn" href="${esc(url)}" target="_blank" rel="noopener" data-migrate="${id}">${esc(open)}</a>
    <button class="is-quiet" data-copy-prompt="${id}">Copy prompt</button>
  </div>
  <details class="mg-prompt"><summary>Read the prompt</summary><pre id="prompt-${id}">${esc(prompt)}</pre></details>
</section>`;
}

export function migrate(cfg, user) {
  const body = `<div class="mg">
<span class="sh-label">Move to Shed</span>
<h1>Move your app to Shed.</h1>
<p class="lead">The AI that built your app can also move it. It brings the code, helps you carry over the data, and shares the new app with the same people. <a href="/connect">Connect Shed</a> first, then pick where your app lives today.</p>

<div class="mg-cards">
${card({ id: 'chatgpt', title: 'From ChatGPT Sites', map: SITES_MAP, url: chatgptUrl(cfg), prompt: chatgptPrompt(cfg), open: 'Open ChatGPT' })}
${card({ id: 'claude', title: 'From Claude artifacts', map: ARTIFACT_MAP, url: claudeUrl(cfg), prompt: claudePrompt(cfg), open: 'Open Claude' })}
</div>
<section class="section"><h2>How the move works</h2>
<div class="mg-steps">
  <div><h3>Your AI reads the app</h3><p>It works best in the chat that built it, where the code already is. Otherwise it asks you for the link or the code.</p></div>
  <div><h3>It publishes a copy</h3><p>The look and the wording stay the same. If something can’t come across, like a secret key or a scheduled job, it tells you.</p></div>
  <div><h3>You check, then switch</h3><p>Your old app isn’t touched. Try the new link, send it to your people, and take the old one down when you’re happy.</p></div>
</div></section>
</div>
<script>
const PROMPTS = { chatgpt: document.getElementById('prompt-chatgpt').textContent, claude: document.getElementById('prompt-claude').textContent };
document.querySelectorAll('[data-copy-prompt]').forEach((b) => b.addEventListener('click', async () => {
  await navigator.clipboard.writeText(PROMPTS[b.dataset.copyPrompt]);
  b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy prompt'), 2200);
}));
</script>`;
  return layout('Move your app to Shed', body, user, {
    head: `<style>${CSS}</style>`,
    description: 'Move a ChatGPT Site or Claude artifact to Shed. Your AI brings the app, its data and its people.',
    nav: siteNav(cfg),
  });
}
