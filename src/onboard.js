// The getting-started page (/start) and pricing (/pricing). Most people arrive with a coding
// agent open, so the first thing /start offers is one sentence to say to it.
import { esc, layout, server, siteNav } from './pages.js';
import { plans, planNames, FREE_DEFAULTS, TEAM_DEFAULTS } from './plans.js';
import { LANDING_CSS } from './home.js';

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

/** The yellow band that closes a marketing page. */
export const closing = (h, p, ctas) => `<div class="last sun"><div class="w"><h2>${h}</h2><p class="sub">${p}</p><div class="ctas">${ctas}</div><div class="wordmark" aria-hidden="true">shed</div></div></div>`;

const CSS = `${LANDING_CSS}${PROMPT_CSS}
.ways { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; margin-top: 52px; text-align: left }
.way { padding: 34px 34px 32px; display: flex; flex-direction: column; gap: 14px } .home .way h2 { font-size: clamp(28px, 2.9vw, 40px); line-height: 1; max-width: none }
.way p { margin: 0; color: var(--ink-2) } .way ol { margin: 0; padding-left: 20px; line-height: 1.75; color: var(--ink-2) }
.way .sh-btn { align-self: flex-start } .way .prompt { box-shadow: none } .way .prompt p { color: var(--ink); font-size: 16px } .way .go { margin-top: auto; padding-top: 10px }
.way.is-first { background: #15140f; color: #f4f2ea; --ink: #f4f2ea; --ink-2: #c3bfb2; --mute: #948f81; --paper: #15140f } .way.is-first .sh-btn { background: #f2c200; color: #15140f; border-color: #f2c200; padding: 20px 30px; font-size: 19px }
.home .cx .after { margin: 34px auto 0; font-size: 15.5px; color: var(--mute) }
@media (max-width: 860px) { .ways { grid-template-columns: 1fr; margin-top: 36px; gap: 16px } .way { padding: 26px 20px } }
`;

export function start(cfg, user) {
  const f = cfg.freePlan || FREE_DEFAULTS;
  const body = `<div class="home">
<div class="cx sun"><div class="w">
  <h1>Put it online in two minutes.</h1>
  <p class="sub">Pick the AI you already use. It does the publishing, and you get a link you can send to anyone.</p>
  <div class="ways">
    <div class="way add is-first"><span class="sh-label">In Claude or ChatGPT</span><h2>Say “put this on Shed”.</h2>
      <p>Best if you make things in a chat. There’s no code to look at and nothing to install.</p>
      <ol><li>Connect Shed to your AI. You only do this once.</li><li>Ask for an app, or open one you’ve already made.</li><li>Say “put this on Shed” and get your link.</li></ol>
      <div class="go"><a class="sh-btn" href="/connect">Connect your AI</a></div></div>
    <div class="way add"><span class="sh-label">In a coding agent</span><h2>Paste one line.</h2>
      <p>Best if you build in Claude Code, Cursor, Codex or another agent. Open your project and say:</p>
      ${promptBox(agentPrompt(cfg), 'Say this to your agent')}
      <p>It asks for your email, you click the link we send, and it gives you the address of your app. <a href="/docs/agents">More about agents</a>.</p></div>
  </div>
</div></div>
<div class="w" style="text-align:center"><p class="sh-mute" style="margin:34px auto 0;max-width:none">${cfg.freePlan ? `Free for ${f.apps} apps. No card. ` : ''}${user ? `<a href="/">Your apps</a>` : 'Been here before? <a href="/login">Sign in</a>'}</p></div>
<section class="band"><div class="w">
  <h2>What you get with every app.</h2>
  <div class="steps">
    <div><h3>A link of its own</h3><p>It opens on any phone or laptop. When you change the app, the link stays the same.</p></div>
    <div><h3>Sign-in and sharing</h3><p>Choose who can view and who can edit. People need an email address and nothing else.</p></div>
    <div><h3>A database</h3><p>Deals, bookings and answers are saved, and everyone sees changes as they happen.</p></div>
  </div>
  <p class="sub" style="margin-top:52px">Already have an app somewhere else? <a href="/migrate">Move it from Claude or ChatGPT</a>. New here? <a href="/docs/build-an-app">Build your first app step by step</a>.</p>
</div></section>
</div>`;
  return layout('Get started', body, user, {
    head: `<style>${CSS}</style>`,
    description: 'Put what you built with AI online in two minutes. Free.',
    nav: siteNav(cfg),
  });
}

const PRICING_CSS = `${LANDING_CSS}
.home .px { background: linear-gradient(#f2c200 calc(100% - 210px), var(--under) 0) }
.plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 28px; align-items: stretch; margin: 64px auto 0; max-width: 1120px; text-align: left }
.plan { padding: 32px 30px 30px; display: flex; flex-direction: column } .plan .sh-label { font: 800 23px/1 var(--sans); font-stretch: 114%; letter-spacing: -.015em; text-transform: none; color: var(--ink) }
.plan .price { font: 800 clamp(72px, 7.4vw, 104px)/.86 var(--sans); font-stretch: 122%; letter-spacing: -.06em; margin: 30px 0 0 -4px } .plan .per { color: var(--mute); font-size: 15.5px; margin-top: 14px } .home .plan .for { margin: 18px 0 0; font-weight: 650; font-size: 17px; color: var(--ink) }
.plan .price { display: flex; align-items: flex-start; white-space: nowrap } .plan .price s { font-size: .3em; line-height: 1; letter-spacing: -.02em; color: var(--mute); text-decoration-thickness: .09em; margin: .12em 0 0 .3em }
.plan .intro { margin: -14px 0 16px; font-size: 14.5px; font-weight: 600; color: var(--ink-2) }
.plan .bigger { margin-top: 14px; text-align: center; font-size: 14.5px; color: var(--ink-2) }
.plan ul { list-style: none; padding: 0; margin: 20px 0 30px; flex: 1 } .plan li { padding: 11px 0; border-top: 1px solid var(--hair); font-size: 16px }
.home .plan .sh-btn { justify-content: center; text-align: center; padding: 18px 22px; font-size: 17.5px }
.plan.is-pick { background: #15140f; color: #f4f2ea; --ink: #f4f2ea; --ink-2: #c3bfb2; --mute: #a29d8e; --hair: rgba(244, 242, 234, .2); --paper: #15140f; box-shadow: none } .plan.is-pick .price { color: #f2c200 } .plan.is-pick .sh-btn { background: #f2c200; color: #15140f; border-color: #f2c200 }
@media (min-width: 1000px) { .plan.is-pick { margin: -22px 0 -10px; padding-top: 54px } }
@media (max-width: 900px) { .plans { grid-template-columns: minmax(0, 1fr); max-width: 560px; gap: 18px; margin-top: 40px } .plan { padding: 26px 22px } }
/* Add people: the price doesn't move */
.more-people { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 44px } .more-people > div { background: var(--paper-2); padding: 34px } .home .more-people p { margin: 0; font-size: 17px; color: var(--ink-2) } .more-people .sum { font: 800 clamp(64px, 9vw, 132px)/.9 var(--sans); font-stretch: 122%; letter-spacing: -.06em; margin-top: 34px; font-variant-numeric: tabular-nums } .more-people .sun { --paper-2: #f2c200 }
.home .slide { display: block; margin-top: 52px; text-transform: none; letter-spacing: 0; color: var(--ink) } .slide b { font: 800 clamp(24px, 2.6vw, 36px)/1.1 var(--sans); font-stretch: 114%; letter-spacing: -.02em } .slide input { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 44px; margin: 14px 0 0; padding: 0; border: 0; background: linear-gradient(var(--ink), var(--ink)) center / 100% 6px no-repeat; cursor: grab }
.slide input::-webkit-slider-thumb { -webkit-appearance: none; width: 40px; height: 40px; background: #f2c200; border: 3px solid var(--ink); border-radius: 0 } .slide input::-moz-range-thumb { width: 36px; height: 36px; background: #f2c200; border: 3px solid var(--ink); border-radius: 0 }
@media (max-width: 700px) { .more-people { grid-template-columns: 1fr } .more-people > div { padding: 24px 22px } .more-people .sum { margin-top: 18px } }
.every { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 40px 32px; margin-top: 56px } .every > div { border-top: 4px solid var(--ink); padding-top: 18px } .home .every h3 { font-size: 20px } .home .every p { margin: 8px 0 0; font-size: 16px; color: var(--ink-2) }
@media (max-width: 1000px) { .every { grid-template-columns: 1fr 1fr } } @media (max-width: 520px) { .every { grid-template-columns: 1fr; gap: 26px } }
`;

// Every plan has all of these. Only claim what every app gets.
const EVERY = [
  ['A link of its own', 'Short, easy to send, and the same after every change.'],
  ['Sign-in', 'An emailed link, Google or a passkey. No passwords.'],
  ['A database', 'Live on every screen, with exact counts and totals.'],
  ['Files', 'Photos, PDFs and spreadsheets, kept with the app.'],
  ['Sharing', 'Viewers and editors, by email, company or link.'],
  ['Version history', 'Go back to an earlier version in one click.'],
  ['Undo for data', 'Put back what someone changed by mistake.'],
  ['Your code and data', 'Download both whenever you like.'],
];

// current: the plan the person reading is on, so their own card doesn't offer to start what they already have.
export function pricing(cfg, user, current = null) {
  const f = cfg.freePlan || FREE_DEFAULTS;
  const t = cfg.teamPlan || TEAM_DEFAULTS;
  const list = plans(cfg);
  const pick = list.some((p) => p.id === 'solo') ? 'solo' : 'free';
  const cards = list.map((p) => `<div class="plan add${p.id === pick ? ' is-pick' : ''}">
    <span class="sh-label">${esc(p.name)}</span>
    <div><div class="price">${esc(p.price)}${p.was ? `<s>${esc(p.was)}</s>` : ''}</div><div class="per">${esc(p.per)}</div></div>
    <p class="for">${esc(p.for)}</p>
    <ul>${p.lines(f, t, cfg.baseHost).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    ${p.note ? `<p class="intro">${esc(p.note)}</p>` : ''}
    ${p.id === current ? '<a class="sh-btn is-quiet" href="/account">Your plan now</a>' : current && p.id === 'free' ? '<a class="sh-btn is-quiet" href="/">Your apps</a>' : `<a class="sh-btn${p.id === pick ? '' : ' is-quiet'}" href="${esc(p.href)}">${esc(p.cta)}</a>`}
    ${p.bigger ? `<a class="bigger" href="${esc(p.bigger.href)}">${esc(p.bigger.text(t))}</a>` : ''}
  </div>`).join('');
  const names = planNames(cfg);
  const solo = list.some((p) => p.id === 'solo');
  const contact = esc(cfg.contact || '/feedback');
  const best = list.find((p) => p.id === pick);
  const qa = (q, a) => `<details><summary>${q}</summary><p>${a}</p></details>`;
  const body = `<div class="home">
<div class="cx px sun"><div class="w">
  <h1>Viewers are free. Always.</h1>
  <p class="sub">You pay for making more apps, never for the people who use them. Start on ${esc(names.free)}, and move up when you run out of room.</p>
  <div class="plans">${cards}</div>
</div></div>
<section class="band"><div class="w">
  <h2>Add everyone. The price stays put.</h2>
  <p class="sub">Most software charges for each person you let in. Drag the slider and see what that does.</p>
  <label class="slide"><b><span id="n">40</span> people using your apps</b><input id="people" type="range" min="1" max="250" value="40" aria-label="People using your apps"></label>
  <div class="more-people"><div><p>Software at $10 a person, each month</p><div class="sum" id="seats">$400</div></div><div class="sun"><p>Shed ${esc(best.name)}, ${esc(best.per)}</p><div class="sum">${esc(best.price)}</div></div></div>
</div></section>
<section class="band" style="padding-top:0"><div class="w">
  <h2>The whole product, on every plan.</h2>
  <p class="sub">Paying gets you more room, not a better version. Or <a href="/docs/self-host">run Shed on your own server</a> for free: it’s open source.</p>
  <div class="every">${EVERY.filter(([h]) => h !== 'Files' || cfg.uploads !== false).map(([h, p]) => `<div><h3>${h}</h3><p>${p}</p></div>`).join('')}</div>
</div></section>
<section class="band" style="padding-top:0"><div class="w qa">
  <h2>Questions about plans.</h2>
  <div>
    ${qa('Who counts towards my limit?', 'Nobody. Only the apps you make count. Share each one with as many people as you like. They never pay, whether they view or edit.')}
    ${qa('What happens if I reach a limit?', 'Your apps keep running and nothing is deleted. New apps and entries wait until you make room or upgrade.')}
    ${qa('Do I need a card to start?', `No. Sign in with your email and publish. ${esc(names.free)} has no time limit.`)}
    ${solo ? qa(`Should I pick ${esc(names.solo)} or ${esc(names.team)}?`, `${esc(names.solo)} is for one person with lots of apps. Choose ${esc(names.team)} for a business: everyone builds with their own AI, and everyone’s apps share one set of customers, jobs and stock.`) : qa('What does a team get?', `${t.apps} shared apps, an address of its own and one list of everything the group has made. Your own free apps stay yours.`)}
    ${qa('Can I cancel?', `${cfg.billing ? 'Yes, any time, from the Billing button. You keep the plan until the end of the month you’ve paid for.' : 'Yes, any time.'} Nothing gets deleted.`)}
    ${qa('Need something bigger?', `<a href="${contact}">Talk to us</a> about more members or more room. On your own server, you set the limits.`)}
  </div>
</div></section>
${closing('Start with one app.', 'It takes about two minutes, and it’s free.', '<a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/use-cases">See what people build</a>')}
</div>
<script>
(() => {
  const r = document.getElementById('people'), n = document.getElementById('n'), out = document.getElementById('seats');
  const show = () => { n.textContent = r.value; out.textContent = '$' + (r.value * 10).toLocaleString('en-US'); };
  r.addEventListener('input', show); show();
})();
</script>`;
  return layout('Pricing', body, user, { head: `<style>${PRICING_CSS}</style>`, nav: siteNav(cfg), description: `Free for ${f.apps} apps. Viewers are always free.` });
}
