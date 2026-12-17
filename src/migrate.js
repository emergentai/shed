// /migrate: move an app from ChatGPT Sites or from a Claude artifact to this Shed.
// The work happens in the chat the app came from: one click opens ChatGPT or Claude with the steps
// written out, and the AI does the moving through Shed's connector. Nothing here is Shed Cloud's own:
// the prompts name whichever server this is.
import { esc, layout } from './pages.js';
import { PROMPT_CSS } from './onboard.js';
import { planNames } from './plans.js';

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

// What each platform does, and what it becomes on Shed. Facts about ChatGPT Sites and Claude artifacts are
// from their own help pages (December 2026); keep them short and checkable.
const SITES_MAP = (cfg) => [
  ['Database', 'Each app gets its own database: <code>shed.db</code>, with filters, sorting, totals and live updates. Everyone with access sees changes as they happen.'],
  ...(cfg.uploads ? [['File storage', 'Uploads with <code>shed.files</code>: photos, receipts, PDFs, saved with the entry.']] : []),
  ['Invited viewers need a ChatGPT account and can only view', 'People sign in with just their email. Give anyone <b>view</b> or <b>edit</b>.'],
  ['Public, invite-only or workspace', 'The same: anyone with the link, people by email, or your company’s domain.'],
  ['Analytics (visitors and page views)', 'Visitors and page views, plus <b>which signed-in people opened it</b>.'],
  ['Version history', 'Every publish is a version. One click restores one; data stays.'],
];
// Only where this server has a free plan: a self-hosted Shed has no plans to talk about.
const priceRow = (cfg) => cfg.freePlan ? [['Hosting billed in credits from February 2027', `${esc(planNames(cfg).free)}: ${cfg.freePlan.apps} apps, no card.`]] : [];
const ARTIFACT_MAP = [
  ['Outside people need a Claude account', 'Email sign-in, Google or a passkey. No AI account needed.'],
  ['Outsiders can view shared data but not change it', 'Give anyone edit access. Polls, forms and trackers just work.'],
  ['Up to 50 outside people per artifact', 'No limit on viewers or editors.'],
  ['<code>window.storage</code>', 'Works unchanged. Shared data is shared live; personal data stays in each browser.'],
  ['shadcn/ui components', 'Work unchanged, along with Tailwind, lucide-react and recharts.'],
  ['Who saw it?', 'Visitors, and which signed-in people opened it.'],
];
const NEW = (cfg) => [
  ['Email me new entries', 'Get an email when someone submits your form, gathered every few minutes.'],
  ['Show it on your website', 'Embed the app on the sites you name.'],
  ['Download everything', cfg.uploads ? 'All entries and uploads in one file, whenever you like.' : 'All entries in one file, whenever you like.'],
  ['Who sees what', 'Shared, private to each person, or anonymous: set per list.'],
  ['Apps that share data', 'A client form and your team’s dashboard can use the same data, live.'],
  ['Open source', 'Your client can run the same app on their own server.'],
];

const CSS = `${PROMPT_CSS}
.mg h1 { max-width: 17ch; margin-top: 14px }
.mg .lead { margin-top: 22px; max-width: 62ch }
.mg-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; margin-top: 44px }
@media (max-width: 880px) { .mg-cards { grid-template-columns: minmax(0, 1fr) } }
.mg-card { border: 2px solid var(--ink); padding: 26px 26px 22px; background: var(--paper); box-shadow: 6px 6px 0 var(--ink); display: flex; flex-direction: column }
.mg-card h2 { font-size: 26px; margin: 6px 0 8px }
.mg-card .sub { color: var(--ink-2); margin: 0 0 18px }
.mg-card .acts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: auto; padding-top: 18px }
.mg-map { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 14.5px; margin-top: 6px }
.mg-map th { text-align: left; font: 600 11px/1.4 var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--mute); padding: 0 0 8px; border-bottom: 2px solid var(--ink) }
.mg-map td { padding: 9px 10px 9px 0; border-bottom: 1px solid var(--hair); vertical-align: top }
.mg-map th:first-child, .mg-map td:first-child { width: 42%; color: var(--ink-2); overflow-wrap: anywhere }
.mg-map td code { white-space: normal; overflow-wrap: anywhere }
.mg-map td:last-child::before { content: '→ '; color: var(--signal); font-weight: 700 }
.mg-steps { list-style: none; padding: 0; margin: 64px 0 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; border-top: 2px solid var(--ink); counter-reset: s }
@media (max-width: 760px) { .mg-steps { grid-template-columns: 1fr } }
.mg-steps li { counter-increment: s; padding: 22px 22px 0 0 }
.mg-steps li::before { content: counter(s, decimal-leading-zero); font: 500 13px/1 var(--mono); color: var(--mute); display: block; margin-bottom: 10px }
.mg-steps b { display: block; font-size: 18px; margin-bottom: 6px }
.mg-steps p { margin: 0; color: var(--ink-2) }
.mg-new { margin-top: 64px; border-top: 2px solid var(--ink); padding-top: 26px }
.mg-new ul { list-style: none; padding: 0; margin: 16px 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 18px 30px }
.mg-new li b { display: block; margin-bottom: 4px }
.mg-new li span { color: var(--ink-2); font-size: 15px }
details.mg-prompt { margin-top: 14px; font-size: 14px }
details.mg-prompt summary { cursor: pointer; color: var(--ink-2) }
details.mg-prompt pre { white-space: pre-wrap; font: 13px/1.5 var(--mono); background: var(--paper-2); padding: 14px; margin: 10px 0 0; max-height: 320px; overflow: auto }
.mg-tip { font-size: 14px; color: var(--ink-2); margin: 12px 0 0 }
`;

function card({ id, label, title, sub, map, url, prompt, open, tip }) {
  return `<section class="mg-card" id="${id}">
  <span class="sh-label">${esc(label)}</span>
  <h2>${esc(title)}</h2>
  <p class="sub">${sub}</p>
  <table class="mg-map"><thead><tr><th>There</th><th>On Shed</th></tr></thead><tbody>
    ${map.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}
  </tbody></table>
  <div class="acts">
    <a class="sh-btn" href="${esc(url)}" target="_blank" rel="noopener" data-migrate="${id}">${esc(open)}</a>
    <button class="is-quiet" data-copy-prompt="${id}">Copy the prompt</button>
  </div>
  <p class="mg-tip">${tip}</p>
  <details class="mg-prompt"><summary>What it asks ${id === 'chatgpt' ? 'ChatGPT' : 'Claude'} to do</summary><pre id="prompt-${id}">${esc(prompt)}</pre></details>
</section>`;
}

export function migrate(cfg, user) {
  const body = `<div class="mg">
<span class="sh-label">Move to Shed · keeps your app, your data and your people</span>
<h1>Bring your app over from ChatGPT or Claude.</h1>
<p class="lead">Built something in ChatGPT Sites or as a Claude artifact, and now the people who need it can’t get in, or can only look? One click opens your chat with the steps written out. Your AI moves the app, its data and who can use it to Shed, and gives you the link.</p>

<div class="mg-cards">
${card({ id: 'chatgpt', label: 'From ChatGPT Sites', title: 'Move a ChatGPT Site', sub: 'For sites with a form, a tracker, a dashboard or a request page that people outside your workspace need to use.',
    map: [...SITES_MAP(cfg), ...priceRow(cfg)], url: chatgptUrl(cfg), prompt: chatgptPrompt(cfg), open: 'Move it with ChatGPT',
    tip: '<b>Best:</b> copy the prompt and paste it into the chat where you built the site, so ChatGPT has the code. Needs the Shed app in ChatGPT: <a href="/connect#chatgpt">connect it</a> first.' })}
${card({ id: 'claude', label: 'From Claude artifacts', title: 'Move a Claude artifact', sub: 'For artifacts your team or your clients need to use, add to and change, without a Claude account.',
    map: ARTIFACT_MAP, url: claudeUrl(cfg), prompt: claudePrompt(cfg), open: 'Move it with Claude',
    tip: '<b>Best:</b> copy the prompt and paste it into the chat that made the artifact, so Claude has the code. Needs Shed connected to Claude: <a href="/connect#claude">connect it</a> first.' })}
</div>

<ol class="mg-steps">
  <li><b>Connect once</b><p>Add Shed to ChatGPT or Claude on <a href="/connect">Connect</a>. It takes a minute and works on Claude’s free plan.</p></li>
  <li><b>Click move</b><p>Your chat opens with the steps. It asks which app, publishes it, brings the data you paste and shares it with the same people.</p></li>
  <li><b>Check, then switch</b><p>Open the new link, check it, and send it round. Turn the old one off when you’re happy.</p></li>
</ol>

<div class="mg-new">
  <span class="sh-label">Also on Shed, for every app</span>
  <ul>${NEW(cfg).map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>
</div>
</div>
<script>
const PROMPTS = { chatgpt: document.getElementById('prompt-chatgpt').textContent, claude: document.getElementById('prompt-claude').textContent };
document.querySelectorAll('[data-copy-prompt]').forEach((b) => b.addEventListener('click', async () => {
  await navigator.clipboard.writeText(PROMPTS[b.dataset.copyPrompt]);
  b.textContent = 'Copied: paste it in your chat'; setTimeout(() => (b.textContent = 'Copy the prompt'), 2200);
}));
</script>`;
  return layout('Move your app to Shed', body, user, {
    head: `<style>${CSS}</style>`,
    description: 'Move an app from ChatGPT Sites or a Claude artifact to Shed in one click: your AI moves the code, the data and who can use it. People sign in with just their email and can edit.',
    nav: [['/connect', 'AI chats'], ['/migrate', 'Move to Shed'], ['/start', 'Get started'], ...(cfg.site ? [['/pricing', 'Pricing']] : []), ['/docs', 'Docs']],
  });
}
