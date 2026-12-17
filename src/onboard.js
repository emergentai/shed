// The getting-started page (/start) and pricing (/pricing). Most people arrive with a coding
// agent open, so the first thing /start offers is one sentence to say to it.
import { esc, layout, cmd, server, REPO } from './pages.js';
import { plans, planNames, FREE_DEFAULTS, TEAM_DEFAULTS } from './plans.js';

/** The one sentence people say to their agent. */
export const agentPrompt = (cfg) => `Put this on Shed so I can share it. Follow ${server(cfg)}/start.md`;

/** A block of text to copy, styled as a prompt rather than a terminal. */
export function promptBox(text, label = 'Say this to your agent') {
  return `<div class="prompt" data-text="${esc(text)}"><span class="sh-label">${esc(label)}</span><p>${esc(text)}</p><button class="sh-copy" data-copy>Copy</button></div>`;
}

export const PROMPT_CSS = `
.prompt { position: relative; border: 2px solid var(--ink); background: var(--paper); padding: 18px 96px 20px 20px; box-shadow: 6px 6px 0 var(--signal) }
.prompt p { font: 500 19px/1.4 var(--mono); margin: 10px 0 0; max-width: none; overflow-wrap: anywhere }
.prompt .sh-copy { top: 14px; right: 14px; background: var(--ink); color: var(--paper); border-color: var(--ink) }
.prompt .sh-copy:hover { background: var(--signal); color: #15140f; border-color: var(--signal) }
@media (max-width: 600px) { .prompt { padding-right: 20px; padding-top: 52px } .prompt p { font-size: 16px } }
`;

const CSS = `${PROMPT_CSS}
.start h1 { max-width: 14ch }
.start .lead { margin-top: 22px }
.paths { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 56px; margin-top: 52px; align-items: start }
@media (max-width: 920px) { .paths { grid-template-columns: minmax(0, 1fr); gap: 48px } }
.path > .sh-label { display: block; margin-bottom: 14px }
.path h2 { margin-bottom: 18px }
.agents { margin-top: 16px; color: var(--ink-2); font-size: 15px }
.flow { list-style: none; padding: 0; margin: 30px 0 0; border-top: 2px solid var(--ink); counter-reset: f }
.flow li { counter-increment: f; display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 13px 0; border-bottom: 1px solid var(--hair) }
.flow li::before { content: counter(f, decimal-leading-zero); font: 500 13px/1 var(--mono); color: var(--mute) }
.flow .who { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .08em; color: var(--mute); justify-content: flex-end }
.flow li.is-you .who { color: #15140f; background: var(--signal); padding: 4px 6px }
.alt p { color: var(--ink-2) }
.alt .sh-cmd { margin-top: 14px }
.alt + .alt { margin-top: 44px; padding-top: 28px; border-top: 1px solid var(--hair) }
.planstrip { margin-top: 88px; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 28px; align-items: center; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); padding: 22px 0 }
.planstrip ul { display: flex; flex-wrap: wrap; gap: 8px 22px; list-style: none; margin: 0; padding: 0; color: var(--ink-2) }
@media (max-width: 860px) { .planstrip { grid-template-columns: 1fr; gap: 14px } }
`;

export function start(cfg, user) {
  const f = cfg.freePlan || FREE_DEFAULTS;
  const s = server(cfg);
  const body = `<div class="start">
<span class="sh-label">Get started${cfg.freePlan ? ' · Free' : ''}</span>
<h1 style="margin-top:14px">Ship it in two minutes.</h1>
<p class="lead">Shed gives the thing you built a link, sign-in, a database and a share button. The free plan needs no card. The only step you do by hand is clicking one email.</p>

<div class="paths">
  <div class="path">
    <span class="sh-label">With your coding agent · recommended</span>
    <h2>Say one sentence.</h2>
    ${promptBox(agentPrompt(cfg))}
    <p class="agents">Works in Claude Code, Cursor, Codex, Windsurf, Copilot, Cline and any agent that can run a terminal command. Open it in the project you want to ship, or ask it to build something first.</p>
    <ol class="flow" aria-label="What happens next">
      <li><span>The agent reads <a href="/start.md">start.md</a> and asks for your email</span><span class="who">Agent</span></li>
      <li class="is-you"><span>You click <b>Approve terminal</b> in the email from Shed</span><span class="who">You</span></li>
      <li><span>It checks the app fits, builds it if needed, and deploys</span><span class="who">Agent</span></li>
      <li><span>You get a link, and it offers to share it with your people</span><span class="who">Agent</span></li>
    </ol>
  </div>

  <div>
    <div class="alt">
      <span class="sh-label">In Claude · no code</span>
      <h2 style="margin-top:10px">Say “put this on Shed”.</h2>
      <p style="margin-top:10px">Connect Shed to Claude once and anything it makes can go online with a link. Then keep asking it for changes. Works on every Claude plan, including Free.</p>
      <p style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap"><a class="sh-btn is-small" href="/connect">Connect Claude</a></p>
    </div>
    <div class="alt">
      <span class="sh-label">In your terminal</span>
      <h2 style="margin-top:10px">One command.</h2>
      <p style="margin-top:10px">Deploy any folder with an <code>index.html</code>. The first deploy signs you in.</p>
      ${cmd(['npx shedcloud deploy ./my-folder', '# no app yet? start from a working one:', 'npx shedcloud init my-app && npx shedcloud deploy my-app'])}
    </div>
    <div class="alt">
      <span class="sh-label">Make your agent remember Shed</span>
      <p style="margin-top:10px">A skill and an MCP server, so every future session can deploy and share without being told how. Claude Code:</p>
      ${cmd([`mkdir -p ~/.claude/skills/shed && curl -fsSL ${s}/skill.md -o ~/.claude/skills/shed/SKILL.md`, 'claude mcp add shed -- npx -y shedcloud@latest mcp'])}
      <p class="sh-mute" style="margin-top:12px;font-size:14px">Cursor and other MCP clients: command <code>npx</code>, arguments <code>-y shedcloud@latest mcp</code>. Details in <a href="/docs/agents">Use it from your agent</a>.</p>
    </div>
  </div>
</div>

${cfg.freePlan ? `<div class="planstrip">
  <span class="sh-tape is-signal">${esc(planNames(cfg).free)} · $0</span>
  <ul><li>${f.apps} apps</li><li>Unlimited viewers and editors</li><li>${f.deploy_mb} MB per deploy</li><li>${f.data_mb} MB data per app</li><li>Last ${f.versions} versions</li></ul>
  ${cfg.site ? '<a href="/pricing">All plans</a>' : ''}
</div>` : ''}
<p class="sh-mute" style="margin-top:18px;font-size:14px">${user ? `Signed in as ${esc(user.email)}. <a href="/">Your apps</a>.` : 'Already have an account? Your agent will find it; or <a href="/login">sign in</a> to see your apps.'} Rather run your own? <a href="/docs/self-host">Self-host Shed</a>, free and open source.</p>
</div>`;
  return layout('Get started', body, user, {
    head: `<style>${CSS}</style>`,
    description: 'Put what you built online in two minutes: say one sentence to your coding agent, click one email, get a link you can share. Free.',
    nav: nav(cfg),
  });
}

const nav = (cfg) => [['/start', 'Get started'], ['/connect', 'AI chats'], ['/migrate', 'Move to Shed'], ...(cfg?.site ? [['/pricing', 'Pricing']] : []), ['/docs', 'Docs'], [REPO, 'GitHub']];

const PRICING_CSS = `
.plans { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); max-width: 1120px; margin-top: 48px; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
.plan { padding: 26px 24px 30px; display: flex; flex-direction: column; gap: 14px }
.plan + .plan { border-left: 1px solid var(--hair) }
.plan.is-free { background: var(--paper-2); box-shadow: inset 0 6px 0 var(--signal) }
.plan .price { font: 800 44px/1 var(--sans); font-stretch: 120%; letter-spacing: -.02em }
.plan .per { font: 400 13px/1.3 var(--mono); color: var(--mute) }
.plan ul { list-style: none; padding: 0; margin: 6px 0 0; flex: 1 }
.plan li { padding: 7px 0; border-bottom: 1px solid var(--hair); font-size: 15px }
.plan .sh-btn { text-align: center; text-decoration: none }
@media (max-width: 900px) { .plans { grid-template-columns: 1fr } .plan + .plan { border-left: 0; border-top: 1px solid var(--hair) } }
.faq { margin-top: 72px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 56px }
.faq > div { padding: 22px 0; border-top: 1px solid var(--hair) }
.faq h3 { font-size: 18px; margin-bottom: 8px } .faq p { color: var(--ink-2); margin: 0 }
@media (max-width: 760px) { .faq { grid-template-columns: 1fr } }
`;

export function pricing(cfg, user) {
  const f = cfg.freePlan || FREE_DEFAULTS;
  const t = cfg.teamPlan || TEAM_DEFAULTS;
  // Cloud Team is switched on per organization, so its button is a conversation, not a checkout.
  const href = { free: '/start', team: cfg.billing ? '/upgrade' : cfg.contact || '/feedback' };
  const cards = plans(cfg).map((p) => `<div class="plan${p.id === 'free' ? ' is-free' : ''}">
    <span class="sh-label">${esc(p.name)}</span>
    <div><div class="price">${esc(p.price)}</div><div class="per">${esc(p.per)}</div></div>
    <div class="sh-mute" style="font-size:14px">${esc(p.for)}</div>
    <ul>${p.lines(f, t, cfg.baseHost).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <a class="sh-btn${p.id === 'free' ? '' : ' is-quiet'}" href="${esc(href[p.id])}">${esc(p.id === 'team' && cfg.billing ? 'Start a team' : p.cta)}</a>
  </div>`).join('');
  const oss = `<div class="plan"><span class="sh-label">Open source</span><div><div class="price">Free</div><div class="per">on your own server</div></div>
    <div class="sh-mute" style="font-size:14px">Self-hosters and tinkerers</div>
    <ul><li>Everything in ${esc(planNames(cfg).free)}, on your hardware</li><li>No app or data limits you didn't set</li><li>Invite-only publishing</li><li>AGPL-3.0, MIT-licensed SDK</li><li>One process, one SQLite file</li></ul>
    <a class="sh-btn is-quiet" href="/docs/self-host">Self-host guide</a></div>`;
  const body = `<span class="sh-label">Pricing</span>
<h1 style="margin-top:14px;max-width:16ch">Viewers are free. Always.</h1>
<p class="lead" style="margin-top:22px">${esc(planNames(cfg).free)} is open to everyone, with no card. ${esc(planNames(cfg).team)}${cfg.teamPrice ? ` is ${esc(cfg.teamPrice)},` : ' is'} ${cfg.billing ? 'yours in a minute, by card, and you can cancel any time' : 'set up with you'}. Or run the same open-source server yourself.</p>
<div class="plans">${cards}${oss}</div>
<div class="faq">
  <div><h3>Who counts against my limits?</h3><p>Only apps you create. People you share with, as viewers or editors, don't count and need no account of their own beyond an email.</p></div>
  <div><h3>What happens at a free limit?</h3><p>Nothing breaks. An app past the limit, or an oversized deploy, is refused with a message saying why; your live apps and their data keep working.</p></div>
  <div><h3>Do I need a card for ${esc(planNames(cfg).free)}?</h3><p>No. Sign in with your email and deploy. There's no trial clock.</p></div>
  <div><h3>Can my agent sign me up?</h3><p>Yes. Say <a href="/start">one sentence</a> to it. It asks for your email; you click one link.</p></div>
  <div><h3>Is my data private?</h3><p>An app opens only for the people you add until you choose otherwise. Each app has its own origin, so no app can read another's data. See <a href="/docs/security">Security</a>.</p></div>
  <div><h3>How do we get ${esc(planNames(cfg).team)}?</h3><p>${cfg.billing ? `<a href="/upgrade">Start a team</a>: name it, pay by card, and you're its admin. Add your people straight after.` : `<a href="${esc(cfg.contact || '/feedback')}">Reach out</a>. We switch it on for your organization and make you its admin; you add your people.`} ${cfg.teamPrice ? `It's ${esc(cfg.teamPrice)}, for` : 'It covers'} up to ${t.members} members. Need more members? Ask.</p></div>
  <div><h3>Do team apps use up my free apps?</h3><p>No. A team's ${t.apps} apps are its own; your own free apps stay yours. Move an app between them any time.</p></div>
  <div><h3>Need more than that?</h3><p><a href="${esc(cfg.contact || '/feedback')}">Talk to us</a>, or self-host: the open-source server has no limits you didn't set.</p></div>
  <div><h3>Can I leave?</h3><p>Any time. Shed is open source: run the same server yourself and deploy the same folders to it.</p></div>
</div>`;
  return layout('Pricing', body, user, { head: `<style>${PRICING_CSS}</style>`, nav: nav(cfg), description: `Shed pricing: ${planNames(cfg).free} and ${planNames(cfg).team}, with unlimited viewers, or self-host the open-source server.` });
}
