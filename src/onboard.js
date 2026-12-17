// The getting-started page (/start) and pricing (/pricing). Most people arrive with a coding
// agent open, so the first thing /start offers is one sentence to say to it.
import { esc, layout, server, siteNav } from './pages.js';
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
.start h1 { max-width: 16ch }
.start .lead { margin-top: 22px; max-width: 54ch }
.ways { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 48px }
.way { background: var(--paper-2); padding: 32px; display: flex; flex-direction: column; gap: 14px }
.way.is-first { background: var(--signal); --ink-2: #39331d; --mute: #5d4d0c; --ink: #15140f; --paper: #f4f4f0; color: #15140f; --signal: #fffdf3; background: #f2c200 }
.way h2 { font-size: 30px } .way p { margin: 0; color: var(--ink-2) } .way ol { margin: 0; padding-left: 20px; line-height: 1.75; color: var(--ink-2) }
.way .sh-btn { align-self: flex-start } .way .prompt { box-shadow: none } .way .prompt p { color: var(--ink); font-size: 16px } .way .go { margin-top: auto; padding-top: 10px }
@media (max-width: 860px) { .ways { grid-template-columns: 1fr } .way { padding: 24px 20px } }
.get { margin-top: 88px } .trio { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 40px; margin-top: 28px } .trio > div { border-top: 2px solid var(--ink); padding: 18px 0 26px }
.trio h3 { font-size: 19px } .trio p { color: var(--ink-2); margin: 8px 0 0 } @media (max-width: 760px) { .trio { grid-template-columns: 1fr } }
`;

export function start(cfg, user) {
  const f = cfg.freePlan || FREE_DEFAULTS;
  const body = `<div class="start">
<span class="sh-label">Get started</span>
<h1 style="margin-top:14px">Put it online in two minutes.</h1>
<p class="lead">Pick the AI you already use. It does the publishing, and you get a link you can send to anyone.</p>
<div class="ways">
  <div class="way is-first"><span class="sh-label">In Claude or ChatGPT</span><h2>Say “put this on Shed”.</h2>
    <p>Best if you make things in a chat. There’s no code to look at and nothing to install.</p>
    <ol><li>Connect Shed to your AI. You only do this once.</li><li>Ask for an app, or open one you’ve already made.</li><li>Say “put this on Shed” and get your link.</li></ol>
    <div class="go"><a class="sh-btn" href="/connect">Connect your AI</a></div></div>
  <div class="way"><span class="sh-label">In a coding agent</span><h2>Paste one line.</h2>
    <p>Best if you build in Claude Code, Cursor, Codex or another agent. Open your project and say:</p>
    ${promptBox(agentPrompt(cfg), 'Say this to your agent')}
    <p>It asks for your email, you click the link we send, and it gives you the address of your app. <a href="/docs/agents">More about agents</a>.</p></div>
</div>
<p class="sh-mute" style="margin-top:22px">${cfg.freePlan ? `Free for ${f.apps} apps. No card. ` : ''}${user ? `<a href="/">Your apps</a>` : 'Been here before? <a href="/login">Sign in</a>'}</p>
<section class="get"><h2>What you get with every app</h2>
  <div class="trio">
    <div><h3>A link of its own</h3><p>It opens on any phone or laptop. When you change the app, the link stays the same.</p></div>
    <div><h3>Sign-in and sharing</h3><p>Choose who can view and who can edit. People need an email address and nothing else.</p></div>
    <div><h3>A database</h3><p>Answers, orders and votes are saved, and everyone sees changes as they happen.</p></div>
  </div>
  <p>Already have an app somewhere else? <a href="/migrate">Move it from Claude or ChatGPT</a>. New here? <a href="/docs/build-an-app">Build your first app step by step</a>.</p>
</section>
</div>`;
  return layout('Get started', body, user, {
    head: `<style>${CSS}</style>`,
    description: 'Put what you built with AI online in two minutes. Free.',
    nav: siteNav(cfg),
  });
}

const PRICING_CSS = `
.plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); max-width: 1120px; margin-top: 48px; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
.plan { padding: 26px 24px 30px; display: flex; flex-direction: column; gap: 14px }
.plan + .plan { border-left: 1px solid var(--hair) }
.plan.is-pick { background: var(--paper-2); box-shadow: inset 0 6px 0 var(--signal) }
.plan .price { font: 800 44px/1 var(--sans); font-stretch: 120%; letter-spacing: -.02em }
.plan .per { font: 400 13px/1.3 var(--mono); color: var(--mute) }
.plan ul { list-style: none; padding: 0; margin: 6px 0 0; flex: 1 }
.plan li { padding: 7px 0; border-bottom: 1px solid var(--hair); font-size: 15px }
.plan .sh-btn { justify-content: center; text-align: center; text-decoration: none }
@media (max-width: 900px) { .plans { grid-template-columns: 1fr } .plan + .plan { border-left: 0; border-top: 1px solid var(--hair) } }
.faq { margin-top: 24px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 40px; max-width: 1120px }
.faq > div { padding: 20px 0; border-top: 1px solid var(--hair) }
.faq h3 { font-size: 17px; margin-bottom: 6px } .faq p { color: var(--ink-2); margin: 0 }
@media (max-width: 760px) { .faq { grid-template-columns: 1fr } }
`;

export function pricing(cfg, user) {
  const f = cfg.freePlan || FREE_DEFAULTS;
  const t = cfg.teamPlan || TEAM_DEFAULTS;
  const list = plans(cfg);
  const pick = list.some((p) => p.id === 'solo') ? 'solo' : 'free';
  const cards = list.map((p) => `<div class="plan${p.id === pick ? ' is-pick' : ''}">
    <span class="sh-label">${esc(p.name)}</span>
    <div><div class="price">${esc(p.price)}</div><div class="per">${esc(p.per)}</div></div>
    <div class="sh-mute" style="font-size:14px">${esc(p.for)}</div>
    <ul>${p.lines(f, t, cfg.baseHost).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <a class="sh-btn${p.id === pick ? '' : ' is-quiet'}" href="${esc(p.href)}">${esc(p.cta)}</a>
  </div>`).join('');
  const names = planNames(cfg);
  const solo = list.some((p) => p.id === 'solo');
  const contact = esc(cfg.contact || '/feedback');
  const body = `<span class="sh-label">Pricing</span>
<h1 style="margin-top:14px;max-width:16ch">Viewers are free. Always.</h1>
<p class="lead" style="margin-top:22px">You only pay for making more apps, never for the people who use them. Start on ${esc(names.free)}, and move up when you run out of room.</p>
<div class="plans">${cards}</div>
<p class="sh-mute" style="margin-top:16px">Every plan has sign-in, a database, file uploads, live updates and version history. Or <a href="/docs/self-host">run Shed on your own server</a>, free: it’s open source.</p>
<h2 style="margin-top:88px;font-size:34px">Questions about plans</h2>
<div class="faq">
  <div><h3>Who counts towards my limit?</h3><p>Only the apps you make. Share each one with as many people as you like. They never pay, whether they view or edit.</p></div>
  <div><h3>What happens if I reach a limit?</h3><p>Your apps keep running and nothing is deleted. New apps and entries wait until you make room or upgrade.</p></div>
  <div><h3>Do I need a card to start?</h3><p>No. Sign in with your email and publish. ${esc(names.free)} has no time limit.</p></div>
  ${solo ? `<div><h3>Should I pick ${esc(names.solo)} or ${esc(names.team)}?</h3><p>${esc(names.solo)} is for one person with lots of apps. Choose ${esc(names.team)} when a group makes and looks after apps together, at an address of its own.</p></div>` : `<div><h3>What does a team get?</h3><p>${t.apps} shared apps, an address of its own and one list of everything the group has made. Your own free apps stay yours.</p></div>`}
  <div><h3>Can I cancel?</h3><p>${cfg.billing ? 'Yes, any time, from the Billing button. You keep the plan until the end of the month you’ve paid for.' : 'Yes, any time.'} Nothing gets deleted.</p></div>
  <div><h3>Need something bigger?</h3><p><a href="${contact}">Talk to us</a> about more members or more room. On your own server, you set the limits.</p></div>
</div>`;
  return layout('Pricing', body, user, { head: `<style>${PRICING_CSS}</style>`, nav: siteNav(cfg), description: 'Free for 3 apps. Viewers are always free.' });
}
