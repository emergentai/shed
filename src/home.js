// The landing page. Real apps do the selling: the hero and the gallery are screenshots of the live demos.
// Full-width bands (.band) hold a centred column (.w); .sun and .night re-scope the kit's colours inside a band.
import { esc, layout, siteNav } from './pages.js';
import { plans, FREE_DEFAULTS, TEAM_DEFAULTS } from './plans.js';
import { picture, srcset, SIZES } from './pictures.js';
import { USE_CASES } from './usecases-data.js';
import { worksWith } from './logos.js';

/** The yellow top bar and full-width bands: the landing page, /connect, the dashboard and an app's page. */
export const SUN_CSS = `main.page { max-width: none; padding: 0 } body > .sh-foot { margin-top: 0; border-top: 0 }
.sh-top .sh-frame, .sh-foot .sh-frame, .w { max-width: 1240px }
.w { margin: 0 auto; padding: 0 28px }
.sun { --ink: #15140f; --ink-2: #39331d; --paper: #f2c200; --paper-2: #e2b400; --mute: #5d4d0c; --hair: rgba(21, 20, 15, .22); --signal: #fffdf3; background: var(--paper); color: var(--ink) }
body > .sh-top { --ink: #15140f; --ink-2: #39331d; --paper: #f2c200; --mute: #5d4d0c; --hair: rgba(21, 20, 15, .35); --signal: #fffdf3; background: #f2c200; color: #15140f; border-bottom: 0 }
`;

/** The landing page's styles, shared with the use case pages. */
export const LANDING_CSS = `
${SUN_CSS}.night { --ink: #f4f2ea; --ink-2: #c3bfb2; --paper: #15140f; --paper-2: #24221b; --mute: #948f81; --hair: rgba(244, 242, 234, .17); background: var(--paper); color: var(--ink) }
.home h2 { font-size: clamp(34px, 4.7vw, 64px); line-height: .98; font-weight: 800; font-stretch: 122%; letter-spacing: -.03em; max-width: 18ch; text-wrap: balance }
.home .sub { font-size: 19px; line-height: 1.5; color: var(--ink-2); max-width: 52ch; margin: 20px 0 0 }
.home .band { padding: 128px 0 }
.home .ctas { display: flex; gap: 12px; flex-wrap: wrap }
.home .sh-btn { padding: 16px 24px; font-size: 16.5px }
@media (max-width: 760px) { .home .band { padding: 80px 0 } }

/* Hero: the promise, then a real app filling the window */
.home .hero { max-width: none; padding: 64px 0 0; text-align: center; background: linear-gradient(#f2c200 calc(100% - 190px), var(--under) 0) } .home { --under: #f4f4f0 }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .home { --under: #12110d } } :root[data-theme="dark"] .home { --under: #12110d }
.hero h1 { font-size: clamp(39px, 7.3vw, 108px); line-height: .92; text-wrap: balance; letter-spacing: -.045em; margin: 0 auto; max-width: none } .hero h1 span { display: block }
.hero .sub { margin: 26px auto 0; text-wrap: balance; font-size: clamp(18px, 1.7vw, 22px); max-width: 60ch }
.hero .ctas { justify-content: center; margin-top: 32px }
.hero .fine { margin: 16px auto 0; font-size: 14.5px; color: var(--ink-2) }
.picks { display: inline-flex; margin-top: 44px; border: 2px solid var(--ink); max-width: 100% }
.picks button { border: 0; background: transparent; color: var(--ink); padding: 12px 20px; font-size: 15px } .picks button + button { border-left: 2px solid var(--ink) } @media (max-width: 700px) { .hero .picks { display: flex; overflow-x: auto; scrollbar-width: none } .hero .picks button { flex: none } }
.picks button[aria-selected=true] { background: var(--ink); color: var(--paper) }
.stage { position: relative; max-width: 1060px; margin: 22px auto 0; text-align: left; padding-bottom: 72px }
.win { border: 2px solid #15140f; background: #15140f; box-shadow: 0 34px 70px -24px rgba(21, 20, 15, .55) }
.win .bar { display: flex; align-items: center; gap: 14px; height: 44px; padding: 0 14px; background: #15140f; color: #bcb8ac; font: 400 13px/1 var(--mono) }
.win .bar i { width: 10px; height: 10px; border-radius: 50%; background: #55513f; box-shadow: 16px 0 #55513f, 32px 0 #55513f; margin-right: 32px; flex: none }
.win .bar .url { overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .win .bar a { margin-left: auto; color: #f2c200; white-space: nowrap }
.win img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 10; object-fit: cover; object-position: top }
.say { position: absolute; left: -44px; bottom: 26px; width: 340px; background: #fffdf3; color: #15140f; border: 2px solid #15140f; padding: 18px 20px; box-shadow: 8px 8px 0 #15140f }
.say b { display: block; font: 500 11.5px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: #6b675c; margin-bottom: 9px }
.say p { margin: 0; font-size: 18px; line-height: 1.36; font-weight: 600 }
.who-card { position: absolute; right: -44px; top: 128px; width: 268px; background: #fffdf3; color: #15140f; border: 2px solid #15140f; padding: 16px 18px; box-shadow: 8px 8px 0 #15140f }
@media (max-width: 1200px) { .say { left: -10px } .who-card { right: -10px } }
@media (max-width: 860px) { .who-card { display: none } .say { position: static; width: auto; margin-top: -2px; box-shadow: none } .stage { padding-bottom: 0 } .home .hero { padding-top: 48px; background: linear-gradient(#f2c200 calc(100% - 120px), var(--under) 0) } .picks button { padding: 11px 10px; font-size: 13.5px } .win .bar i { display: none } }

/* A customer's story */
.home .story { margin-bottom: 128px } .story .by { display: flex; align-items: center; gap: 16px; margin-bottom: 34px } .story .by img { width: 64px; height: 64px; border-radius: 50% } .story .by b { display: block; font: 800 24px/1.1 var(--sans); font-stretch: 112%; letter-spacing: -.02em } .story .by span { display: block; margin-top: 5px; color: var(--ink-2); font-size: 15.5px }
.home .story h2 { font-size: clamp(38px, 6vw, 88px); line-height: .94; letter-spacing: -.04em; max-width: 17ch } .story .ctas { margin-top: 52px }
@media (max-width: 760px) { .home .story { margin-bottom: 80px } }

/* The yellow opening on /connect, /pricing, /start, /migrate: centred words, then a cream card with a hard shadow */
.home .cx { padding: 64px 0 0; text-align: center; background: linear-gradient(#f2c200 calc(100% - 150px), var(--under) 0) }
.cx h1 { font-size: clamp(42px, 7.3vw, 108px); line-height: .92; letter-spacing: -.045em; margin: 0 auto; max-width: none; text-wrap: balance } .cx .sub { margin: 24px auto 0; max-width: 46ch; font-size: clamp(18px, 1.7vw, 22px); text-wrap: balance }
.add { background: #fffdf3; color: #15140f; border: 2px solid #15140f; box-shadow: 10px 10px 0 #15140f; --ink: #15140f; --ink-2: #45413a; --mute: #6b675c; --paper: #fffdf3; --paper-2: #f0ecdc; --hair: rgba(21, 20, 15, .16) }
:root[data-theme="dark"] .add { box-shadow: none } @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .add { box-shadow: none } }
@media (max-width: 600px) { .home .cx { padding-top: 44px } .add { box-shadow: none } }

/* A list of people or things: used in the share card and the feature cards */
.mini { list-style: none; margin: 0; padding: 0; font-size: 15px }
.mini li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--hair) } .mini li:first-child { border-top: 0 }
.mini span + span { color: var(--mute); font: 400 13px/1.3 var(--mono); white-space: nowrap }
.who-card .mini { --hair: rgba(21, 20, 15, .16); --mute: #6b675c } .home .who-card h3 { font-size: 16px; margin-bottom: 6px }

.works { padding: 72px 0 0; text-align: center } .works p { font-size: 15px !important; color: var(--mute) !important; margin: 0 0 28px !important; max-width: none !important }
.works ul { list-style: none; margin: 0; padding: 0; display: flex; align-items: center; justify-content: space-between; gap: 24px 32px; flex-wrap: wrap } .works li { display: flex; align-items: center; gap: 12px; margin: 0; font: 700 20px/1 var(--sans); font-stretch: 108%; letter-spacing: -.01em; white-space: nowrap } .works svg { width: 34px; height: 34px; flex: none }
@media (max-width: 1100px) { .works ul { justify-content: center } } @media (max-width: 560px) { .works ul { display: grid; grid-template-columns: 1fr 1fr; gap: 24px 16px } .works li { font-size: 17px } .works svg { width: 28px; height: 28px } }

/* Three steps, big numerals */
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 44px; margin-top: 60px }
.steps > div { border-top: 4px solid var(--ink); padding-top: 22px }
.steps .n { font: 800 88px/.8 var(--sans); font-stretch: 125%; letter-spacing: -.06em; display: block; margin-bottom: 30px }
.home h3 { font-size: 24px; line-height: 1.12; font-stretch: 114%; letter-spacing: -.012em } .home h3 + p { margin: 10px 0 0; color: var(--ink-2); font-size: 16.5px }
@media (max-width: 860px) { .steps { grid-template-columns: 1fr } }

/* Features: cards of different sizes, each with a piece of the product in it */
.cards { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; margin-top: 60px }
.card { grid-column: span 4; background: var(--paper-2); color: var(--ink); padding: 30px 30px 0; display: flex; flex-direction: column; min-height: 400px; overflow: hidden }
.card.sun { --paper-2: #f2c200 } .card.short { min-height: 316px }
.card.big { grid-column: span 7 } .card.mid { grid-column: span 5 }
.card .shot { margin: auto 0 0; padding-top: 34px } .card .pane { background: #fffdf3; color: #15140f; --hair: rgba(21, 20, 15, .15); --mute: #6b675c; border: 2px solid #15140f; border-bottom: 0; padding: 14px 18px 18px }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 14px } .pane h4 { margin: 0 0 8px; font: 500 12.5px/1 var(--mono); color: #6b675c }
.hit { background: #f2c200; color: #15140f !important; padding: 1px 6px; margin-left: -6px }
.vote { margin: 10px 0 0; font-size: 14.5px } .vote div { display: flex; justify-content: space-between } .vote i { display: block; height: 12px; background: #15140f; margin-top: 5px } .vote.lead-v i { background: #f2c200; box-shadow: inset 0 0 0 1.5px #15140f }
.key { display: block; border: 2px solid #15140f; padding: 13px 16px; font-weight: 650; background: #fffdf3; color: #15140f } .key + .key { margin-top: 8px } .keys { padding-bottom: 30px } .key.on { background: #15140f; color: #fffdf3 }
@media (max-width: 960px) { .card, .card.big, .card.mid { grid-column: 1 / -1; min-height: 0 } }
@media (max-width: 560px) { .card { padding: 24px 20px 0 } }

/* After publishing: what you say and what your AI does */
.talks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 44px; margin-top: 60px } @media (max-width: 900px) { .talks { grid-template-columns: 1fr } }
.talk { display: flex; flex-direction: column } .talk .chat { margin-bottom: 28px; display: grid; gap: 12px; align-content: end; flex: 0 0 216px }
.bub { padding: 14px 16px; font-size: 16.5px; line-height: 1.4; max-width: 88% } .bub.you { background: #f2c200; color: #15140f; justify-self: end; font-weight: 600 } .bub.ai { background: var(--paper-2) }
@media (max-width: 900px) { .talk .chat { flex-basis: auto } }

/* Use cases: a wall of real apps on the landing page, and the cards on /use-cases */
.split-head { display: flex; justify-content: space-between; align-items: end; gap: 28px; flex-wrap: wrap }
.uc-card { text-decoration: none; display: block } .uc-card:hover { background: none; color: inherit } .uc-card:hover h3 { text-decoration: underline }
.uc-card .pic { overflow: hidden; border: 2px solid var(--ink); margin-bottom: 18px } .uc-card img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 10; object-fit: cover; object-position: top; transition: transform .35s } .uc-card:hover img { transform: scale(1.03) }
.was { display: block; margin-top: 10px; font: 400 13px/1.45 var(--mono); color: var(--mute) }
.wall { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 32px 20px; margin-top: 56px } .wall .uc-card .pic { margin-bottom: 12px } .home .wall h3 { font-size: 18px } .wall .uc-card p { display: none } .wall .was { margin-top: 4px }
.wall .all { background: #f2c200; color: #15140f; text-decoration: none; padding: 20px; display: flex; flex-direction: column; justify-content: space-between; font: 800 clamp(22px, 2vw, 28px)/1.02 var(--sans); font-stretch: 118%; letter-spacing: -.02em; aspect-ratio: 16 / 10 } .wall .all:hover { background: #15140f; color: #f2c200 } .wall .all span { font: 650 15px/1.2 var(--sans); letter-spacing: 0 }
@media (max-width: 960px) { .wall { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 14px } } @media (max-width: 560px) { .wall .uc-card:nth-child(n+12):not(:last-child) { display: none } .home .wall h3 { font-size: 16px } .was { font-size: 12px } .wall .all { padding: 14px; font-size: 19px } }
@media (prefers-reduced-motion: reduce) { .uc-card img { transition: none } }

.cmp-wrap { overflow-x: auto; margin-top: 52px }
.cmp { width: 100%; border-collapse: collapse; min-width: 760px }
.cmp th, .cmp td { text-align: left; vertical-align: top; padding: 18px 20px; border-bottom: 1px solid var(--hair); font-size: 16px; line-height: 1.4 }
.cmp thead th { font: 750 19px/1 var(--sans); font-stretch: 112%; border-bottom: 2px solid var(--ink) } .cmp tbody th { font-weight: 650; width: 21%; padding-left: 0 } .cmp td { color: var(--ink-2); width: 25% }
.cmp .us { background: #f2c200; color: #15140f; font-weight: 600; width: 29%; border-bottom-color: rgba(21, 20, 15, .2) }

.tiers { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 56px }
.tier { background: var(--paper-2); padding: 30px; display: flex; flex-direction: column } .tier .price { font: 800 68px/1 var(--sans); font-stretch: 122%; letter-spacing: -.045em; margin-top: 22px } .tier .per { color: var(--mute); font-size: 15px; margin-top: 6px } .tier .price { display: flex; align-items: flex-start; white-space: nowrap } .tier .price s { font-size: .3em; line-height: 1; color: var(--mute); text-decoration-thickness: .09em; margin: .14em 0 0 .3em } .tier .intro { margin: -16px 0 16px; font-size: 14px; font-weight: 600 } .tier .bigger { margin-top: 12px; text-align: center; font-size: 14px }
.tier ul { list-style: none; padding: 0; margin: 24px 0 30px; flex: 1 } .tier li { padding: 9px 0; border-top: 1px solid var(--hair) } .tier .sh-btn { justify-content: center }
.tier.sun { --paper-2: #f2c200 }

.qa { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 56px } @media (max-width: 860px) { .qa { grid-template-columns: 1fr; gap: 32px } }
.qa details { border-top: 2px solid var(--ink); padding: 20px 0 } .qa details:last-child { border-bottom: 2px solid var(--ink) }
.qa summary { cursor: pointer; list-style: none; display: flex; justify-content: space-between; gap: 20px; font: 700 20px/1.25 var(--sans); font-stretch: 110% } .qa summary::-webkit-details-marker { display: none } .qa summary::after { content: '+'; font: 400 26px/1 var(--sans) } .qa details[open] summary::after { content: '–' }
.qa details p { margin: 12px 0 2px; color: var(--ink-2); font-size: 17px }

.home .last { padding: 120px 0 0; text-align: center; overflow: hidden } .last h2 { font-size: clamp(42px, 7vw, 104px); line-height: .9; margin: 0 auto; max-width: 13ch } .last .sub { margin: 26px auto 0 } .last .ctas { justify-content: center; margin-top: 32px }
.last .wordmark { font: 800 min(27vw, 430px)/.72 var(--sans); font-stretch: 125%; letter-spacing: -.07em; margin: 96px 0 -.1em; user-select: none }
`;

// The live demos, with the kind of sentence that makes one. Screenshots are in site/demos.
const HERO = [
  { slug: 'crm', tab: 'A sales CRM', say: 'Build us a CRM with a pipeline, next steps and a forecast. Put it on Shed for the sales team.', alt: 'A sales pipeline with five columns of deals, their values and the next step on each' },
  { slug: 'dispatch', tab: 'A job board', say: 'Build a job board with crews on a timeline, a map and a phone view for the van. Put it on Shed.', alt: 'A job board with three crews on a timeline above a map with pins and vans' },
  { slug: 'canvas', tab: 'A whiteboard', say: 'Build a whiteboard with sticky notes, drawing and live cursors. Put it on Shed for my team.', alt: 'A whiteboard with colourful sticky notes and a flow chart' },
  { slug: 'metrics', tab: 'A dashboard', say: 'Build a dashboard from this spreadsheet that I can click to filter. Put it on Shed for the board.', alt: 'A dark dashboard with sign-ups and revenue above a trend line and bars by channel' },
  { slug: 'till', tab: 'A shop till', say: 'Build a till for my plant shop that counts stock as I sell. Put it on Shed for the shop tablet.', alt: 'A pastel shop till with products and a basket' },
];
// The wall shows these, in an order that mixes jobs and colours. Every use case is at /use-cases.
const WALL = ['projects', 'planner', 'proposal', 'clinic', 'issues', 'portal', 'till', 'canvas', 'crm', 'desk', 'dispatch', 'metrics', 'golive', 'quote', 'retro', 'leads', 'intake', 'lunch', 'drive'];

// Claims about Claude artifacts and ChatGPT Sites come from their own help pages (December 2026, see src/migrate.js):
// keep them short, checkable and fair, and recheck before changing.
const COMPARE = [
  ['Who can open it', 'Anyone you share it with, by email, Google or passkey', 'Most open without an account, but seeing saved data needs a Claude sign-in', 'Invited viewers need a ChatGPT account'],
  ['Can guests change data?', 'Yes. You choose who views and who edits', 'Outsiders can only view', 'Invited viewers can only view'],
  ['Database', 'One per app, with live updates and exact totals', 'Key-value storage', 'One per site'],
  ['Apps that share data', 'Yes, live', 'Not that we found', 'Not that we found'],
  ['Undo for data', 'Yes, for 30 days', 'Not that we found', 'Not that we found'],
  ['Build it with', 'Claude, ChatGPT, Cursor or any agent', 'Claude', 'ChatGPT'],
  ['Run it on your own server', 'Yes. It’s open source', 'No', 'No'],
];

// A customer story, told with the facts EmergentAI gave us. EmergentAI makes Shed, so the page says so.
// The client isn't named. It's a story, not a quote: put a quote here only when someone has said it.
const STORY = `<section class="band sun story"><div class="w">
  <div class="by"><img src="/_shed/emergentai.png" alt="" width="64" height="64" loading="lazy"><div><b>EmergentAI</b><span>AI consultancy, and the team behind Shed</span></div></div>
  <h2>They built a demo, sent a link and closed the deal.</h2>
  <div class="steps">
    <div><span class="n">1</span><h3>Built the real thing</h3><p>EmergentAI had a client to win over, so they built a demo on Shed that looked just like the finished product.</p></div>
    <div><span class="n">2</span><h3>Sent one link</h3><p>It went to the client like any other link. They opened it in a browser and used it, with nothing to install.</p></div>
    <div><span class="n">3</span><h3>Won the work</h3><p>The client had already tried what they’d be paying for. EmergentAI closed the deal.</p></div>
  </div>
  <div class="ctas"><a class="sh-btn" href="/use-cases#clients">See what agencies build</a></div>
</div></section>`;

export function home(cfg) {
  const apps = (cfg.appsHost || cfg.baseHost);
  const host = apps.replace(/:\d+$/, '');
  const demo = `demo.${apps}`;
  const f = cfg.freePlan || FREE_DEFAULTS;
  const t = cfg.teamPlan || TEAM_DEFAULTS;
  const list = plans(cfg);
  const pick = list.some((p) => p.id === 'solo') ? 'solo' : 'free';
  const row = (a, b, hit) => `<li><span${hit ? ' class="hit"' : ''}>${a}</span><span>${b}</span></li>`;
  const poll = (who) => `<div class="pane"><h4>${who}</h4><div class="vote lead-v"><div><span>Lisbon</span><span>5</span></div><i style="width:100%"></i></div><div class="vote"><div><span>Cabin</span><span>3</span></div><i style="width:60%"></i></div><div class="vote"><div><span>Montréal</span><span>1</span></div><i style="width:20%"></i></div></div>`;
  const talk = (you, ai, h, p) => `<div class="talk"><div class="chat"><div class="bub you">${you}</div><div class="bub ai">${ai}</div></div><h3>${h}</h3><p>${p}</p></div>`;
  const qa = (q, a) => `<details><summary>${q}</summary><p>${a}</p></details>`;
  const first = HERO[0];

  const body = `<div class="home">
<div class="hero sun"><div class="w">
  <h1><span>Your AI built it.</span> <span>Shed puts it online.</span></h1>
  <p class="sub">Turn what you made in Claude, ChatGPT or Cursor into a real app, with its own link, <span style="white-space:nowrap">sign-in</span> and database. Then share it like a Google Doc.</p>
  <div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/connect">Connect Claude or ChatGPT</a></div>
  ${cfg.freePlan ? `<p class="fine">${f.apps} apps free. No card needed.</p>` : ''}
  <div class="picks" role="tablist" aria-label="Pick an app to see">${HERO.map((d, i) => `<button type="button" role="tab" id="pick-${d.slug}" aria-controls="stage" aria-selected="${!i}" tabindex="${i ? -1 : 0}" data-slug="${d.slug}" data-srcset="${srcset(d.slug)}" data-say="${esc(d.say)}" data-alt="${esc(d.alt)}">${d.tab}</button>`).join('')}</div>
  <div class="stage" id="stage" role="tabpanel" aria-labelledby="pick-${first.slug}">
    <div class="win"><div class="bar"><i></i><span class="url">${esc(demo)}/${first.slug}</span><a href="https://${esc(demo)}/${first.slug}/" target="_blank" rel="noopener">Open it live ↗</a></div>
      ${picture(first.slug, first.alt, SIZES.stage, false)}</div>
    <div class="say"><b>You, in any chat</b><p>${first.say}</p></div>
    <div class="who-card" aria-hidden="true"><h3>Who can open it</h3><ul class="mini">${row('You', 'owner')}${row('sam@acme.com', 'can edit')}${row('ana@acme.com', 'can edit')}${row('Everyone else', 'no access')}</ul></div>
  </div>
</div></div>

<div class="w"><div class="works"><p>Works with the AI you already use</p><ul>${worksWith()}</ul></div></div>

<section class="band"><div class="w">
  <h2>From chat to live app in one sentence.</h2>
  <p class="sub">There’s no server to rent, no code to copy and nothing to set up. If your AI can make it, you can send it to someone today.</p>
  <div class="steps">
    <div><span class="n">1</span><h3>Build it where you like</h3><p>A CRM, a client portal, a dashboard, a booking diary. Make it in the AI you already use, the way you already do.</p></div>
    <div><span class="n">2</span><h3>Say “put this on Shed”</h3><p>Your AI publishes it and hands you a link. Ask for a change later and the link stays the same.</p></div>
    <div><span class="n">3</span><h3>Share it with your people</h3><p>Add them by email, open it to your company, or let anyone with the link in. They sign in and start using it.</p></div>
  </div>
</div></section>

<section class="band" id="use-cases" style="padding-top:0"><div class="w">
  <div class="split-head"><div><h2>Build the software you’d normally rent.</h2><p class="sub">A CRM, a help desk, a clinic diary, a shop till. Each of these is a working app, made with an AI and running on Shed right now. Open one, use it, then make it yours in a sentence.</p></div></div>
  <div class="wall">${WALL.map((d) => USE_CASES.find((x) => x.demo === d)).map((x) => `<a class="uc-card" href="/use-cases/${x.slug}"><div class="pic">${picture(x.demo, x.alt, SIZES.card)}</div><h3>${esc(x.name)}</h3><span class="was">Instead of ${esc(x.was)}</span></a>`).join('')}<a class="all" href="/use-cases">See all ${USE_CASES.length} use cases<span>Browse by kind of work →</span></a></div>
</div></section>

${cfg.site ? STORY : ''}

<section class="band" style="padding-top:0"><div class="w">
  <h2>Everything a real app needs. Already in.</h2>
  <p class="sub">A page in a chat is a demo. These are the parts that make it something people can rely on, and every Shed app has them from the first minute.</p>
  <div class="cards">
    <div class="card big"><h3>A database that updates every screen</h3><p>Deals, bookings, orders and votes are saved, and everyone with the app open sees them arrive. Each app has its own database, kept apart from the rest.</p><div class="shot pair">${poll('Ana’s laptop')}${poll('Sam’s phone')}</div></div>
    <div class="card mid sun"><h3>Share it like a Google Doc</h3><p>Choose who can view, who can edit and who owns it. Change your mind any time.</p><div class="shot"><div class="pane"><ul class="mini">${row('sam@acme.com', 'can edit')}${row('client@studio.com', 'can view')}${row('Anyone at acme.com', 'can view')}${row('Anyone with the link', 'off')}</ul></div></div></div>
    <div class="card night"><h3>Sign-in that just works</h3><p>No passwords to remember and no AI account needed. Your app knows who’s using it.</p><div class="shot keys"><span class="key on">Email me a link</span><span class="key">Continue with Google</span><span class="key">Use a passkey</span></div></div>
    <div class="card"><h3>Photos, PDFs and receipts</h3><p>People can upload files, and each one stays with the entry it belongs to.</p><div class="shot"><div class="pane"><ul class="mini">${row('taxi.jpg', 'sam · 1.2 MB')}${row('hotel.pdf', 'ana · 340 KB')}${row('lunch.png', 'you · now', true)}</ul></div></div></div>
    <div class="card"><h3>Undo for everything</h3><p>Go back to an earlier version of the app in one click. The data people entered stays put.</p><div class="shot"><div class="pane"><ul class="mini">${row('Version 4', 'live', true)}${row('Version 3', 'Restore')}${row('Version 2', 'Restore')}</ul></div></div></div>
    <div class="card mid short"><h3>Its own address</h3><p>A short link that looks like a real product, because it is one. It works on any phone or laptop, with nothing to install.</p><div class="shot"><div class="pane" style="font:600 clamp(17px,2vw,23px)/1.2 var(--mono);padding:24px 18px 28px">standup.${esc(host)}</div></div></div>
    <div class="card big short"><h3>Apps that work together</h3><p>Clients fill in one app, your team works from another, and both use the same data. Each person still sees only what you let them.</p><div class="shot pair"><div class="pane"><h4>Client request form</h4><ul class="mini">${row('Logo refresh', 'sent', true)}${row('New brochure', 'sent')}</ul></div><div class="pane"><h4>Your team’s board</h4><ul class="mini">${row('Logo refresh', 'new', true)}${row('New brochure', 'sam')}</ul></div></div></div>
  </div>
</div></section>

<section class="band night"><div class="w">
  <h2>Your AI keeps looking after it.</h2>
  <p class="sub">Most hosts stop at the link. Shed lets the AI that built your app see how it’s doing, so you can run it from the same chat.</p>
  <div class="talks">
    ${talk('Sam says the booking page is broken.', 'Two people on Safari hit an error on line 142. It’s fixed, and the link hasn’t changed.', 'It sees what broke', 'Shed notices errors and blank pages in visitors’ browsers. Your AI reads the report and fixes the cause.')}
    ${talk('How many signed up for Saturday?', '47 in all: Design 18, Sales 16, Ops 13.', 'It knows the numbers', 'The database does the counting, so the answer is exact with ten entries or ten thousand.')}
    ${talk('Undo that import. It was the wrong list.', 'Done. I took out the 120 entries I’d added and put back the 3 I’d changed.', 'It can undo mistakes', 'Changes to your data are kept for 30 days, with who made each one, so a bad edit is easy to reverse.')}
  </div>
</div></section>

<section class="band"><div class="w">
  <h2>Built in a chat. Not stuck in one.</h2>
  <p class="sub">Claude and ChatGPT are great places to make an app. Shed is where it lives once other people need it. Already made one? <a href="/migrate">Move it to Shed</a>.</p>
  <div class="cmp-wrap"><table class="cmp">
    <thead><tr><th></th><th class="us">Shed</th><th>Claude artifacts</th><th>ChatGPT Sites</th></tr></thead>
    <tbody>${COMPARE.map(([k, a, b, c]) => `<tr><th scope="row">${k}</th><td class="us">${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody>
  </table></div>
  <p class="sh-mute" style="margin-top:16px;font-size:14px">From each product’s own help pages, December 2026. Tell us if something has changed.${cfg.site ? ' Side by side: <a href="/compare/claude-artifacts">Claude artifacts</a> · <a href="/compare/chatgpt-sites">ChatGPT Sites</a>.' : ''}</p>
</div></section>

${cfg.site ? `<section class="band" style="padding-top:0"><div class="w">
  <h2>Only makers pay. Viewers never do.</h2>
  <p class="sub">Start free and stay free for as long as you like. Upgrade when you run out of room.</p>
  <div class="tiers">${list.map((p) => `<div class="tier${p.id === pick ? ' sun' : ''}"><h3>${esc(p.name)}</h3><div class="price">${esc(p.price)}${p.was ? `<s>${esc(p.was)}</s>` : ''}</div><div class="per">${esc(p.per)}</div><ul>${p.lines(f, t, cfg.baseHost).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${p.note ? `<p class="intro">${esc(p.note)}</p>` : ''}<a class="sh-btn${p.id === pick ? '' : ' is-quiet'}" href="${esc(p.href)}">${esc(p.cta)}</a>${p.bigger ? `<a class="bigger" href="${esc(p.bigger.href)}">${esc(p.bigger.text(t))}</a>` : ''}</div>`).join('')}</div>
</div></section>` : ''}

<section class="band" style="padding-top:0"><div class="w qa">
  <h2>Good questions.</h2>
  <div>
    ${qa('Do I need to know how to code?', 'No. If you can ask Claude or ChatGPT for an app, you can put it on Shed. <a href="/connect">Connect it once</a>, then ask in plain words.')}
    ${qa('Do the people I share with need an account?', 'They need an email address. Shed sends them a link to sign in, or they can use Google or a passkey. They never pay, and they don’t need Claude or ChatGPT.')}
    ${qa('Is my data private?', 'A new app opens only for you until you share it. Every app has its own address and its own database, so one app can’t read another’s data unless you connect them. <a href="/docs/security">How Shed is secured</a>.')}
    ${qa('What kinds of apps work?', 'Anything that runs in a browser: CRMs, project trackers, client portals, dashboards, whiteboards, tills, forms, games. Apps that need their own server code don’t fit yet. <a href="/docs/limits">See the limits</a>.')}
    ${qa('Can I take my apps with me?', 'Yes. Download the code and the data whenever you like. Shed is open source, so you can also <a href="/docs/self-host">run it on your own server</a>.')}
  </div>
</div></section>

<div class="last sun"><div class="w">
  <h2>You made it. Now let people use it.</h2>
  <p class="sub">Your first app can be online in about two minutes.</p>
  <div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/docs">Read the docs</a></div>
  <div class="wordmark" aria-hidden="true">shed</div>
</div></div>
</div>
<script>
(() => {
  const tabs = [...document.querySelectorAll('.picks [role=tab]')], stage = document.getElementById('stage');
  const img = stage.querySelector('img'), url = stage.querySelector('.url'), open = stage.querySelector('.bar a'), say = stage.querySelector('.say p');
  const base = ${JSON.stringify(demo)};
  const load = (el, d) => { el.sizes = img.sizes; el.srcset = d.srcset; el.src = '/_shed/demos/' + d.slug + '.jpg'; };
  function show(t, focus) {
    tabs.forEach((x) => { x.setAttribute('aria-selected', x === t); x.tabIndex = x === t ? 0 : -1; });
    const d = t.dataset; load(img, d); img.alt = d.alt; url.textContent = base + '/' + d.slug; open.href = 'https://' + base + '/' + d.slug + '/'; say.textContent = d.say;
    stage.setAttribute('aria-labelledby', t.id); if (focus) t.focus();
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(t));
    t.addEventListener('keydown', (e) => { const n = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (n) { e.preventDefault(); show(tabs[(i + n + tabs.length) % tabs.length], true); } });
  });
  // Fetch the other pictures once the page is quiet, so switching is instant.
  addEventListener('load', () => tabs.slice(1).forEach((t) => load(new Image(), t.dataset)));
})();
</script>`;
  return layout('The open alternative to Claude artifacts and ChatGPT Sites', body, null, {
    head: `<style>${LANDING_CSS}</style>`, nav: siteNav(cfg),
    description: 'The open alternative to Claude artifacts and ChatGPT Sites. Turn what your AI made into a real app with its own link, sign-in and database, and share it like a Google Doc.',
  });
}
