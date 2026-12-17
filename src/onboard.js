// The getting-started page (/start) and pricing (/pricing). Most people arrive with a coding
// agent open, so the first thing /start offers is one sentence to say to it.
import { esc, layout, cmd, server, siteNav } from './pages.js';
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
.ways { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; margin-top: 48px; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
.ways > div { padding: 26px 24px 30px; display: flex; flex-direction: column; gap: 14px }
.ways > div + div { border-left: 1px solid var(--hair) }
.ways h2 { font-size: 22px }
.ways .prompt { box-shadow: none; padding: 14px 80px 14px 14px } .ways .prompt p { font-size: 15px }
.ways .sh-cmd { margin: 0 }
@media (max-width: 920px) { .ways { grid-template-columns: 1fr } .ways > div + div { border-left: 0; border-top: 1px solid var(--hair) } }
`;

export function start(cfg, user) {
  const f = cfg.freePlan || FREE_DEFAULTS;
  const body = `<div class="start">
<h1>Put it online in two minutes.</h1>
<div class="ways">
  <div><span class="sh-label">In Claude or ChatGPT</span><h2>Say “put this on Shed”.</h2><p><a class="sh-btn" href="/connect">Connect your AI</a></p></div>
  <div><span class="sh-label">In a coding agent</span><h2>Paste one line.</h2>${promptBox(agentPrompt(cfg), 'Say')}</div>
  <div><span class="sh-label">In a terminal</span><h2>Run one command.</h2>${cmd(['npx shedcloud deploy ./my-app'])}</div>
</div>
<p class="sh-mute" style="margin-top:22px">${cfg.freePlan ? `Free for ${f.apps} apps. No card. ` : ''}${user ? `<a href="/">Your apps</a>` : '<a href="/login">Sign in</a>'}</p>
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
.faq { margin-top: 64px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 40px; max-width: 1120px }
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
  const body = `<h1 style="max-width:16ch">Viewers are free. Always.</h1>
<div class="plans">${cards}</div>
<p class="sh-mute" style="margin-top:16px">Or <a href="/docs/self-host">run it yourself</a>, free. It's open source.</p>
<div class="faq">
  <div><h3>Who pays?</h3><p>Only people who make apps. Everyone you share with is free.</p></div>
  <div><h3>What if I hit a limit?</h3><p>Nothing breaks. New apps wait until you upgrade.</p></div>
  <div><h3>Can I leave?</h3><p>Any time. Download everything, or self-host.</p></div>
</div>`;
  return layout('Pricing', body, user, { head: `<style>${PRICING_CSS}</style>`, nav: siteNav(cfg), description: 'Free for 3 apps. Viewers are always free.' });
}
