// The landing page. Same kit as the rest of Shed; this file adds the page's own sections.
import { esc, layout, cmd, server, REPO } from './pages.js';
import { agentPrompt, promptBox, PROMPT_CSS } from './onboard.js';
import { FREE_DEFAULTS, planNames } from './plans.js';

const CSS = `
.home section { margin-top: 128px; scroll-margin-top: 56px }
html { scroll-behavior: smooth } @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto } }
.home h2.big { font-size: clamp(30px, 3.6vw, 46px); line-height: 1.02; font-stretch: 120%; letter-spacing: -.02em; max-width: 18ch }
.home .kicker { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute); margin-bottom: 18px; display: block }
.home .body { font-size: 18px; line-height: 1.5; color: var(--ink-2); max-width: 44ch }

/* Hero */
.hero { padding-top: 34px }
.hero h1 { font-size: clamp(46px, 7.6vw, 108px); line-height: .9; max-width: none }
.hero-grid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 56px; margin-top: 44px; align-items: start }
.hero .lead { font-size: 20px; line-height: 1.45; color: var(--ink-2); max-width: 34ch; margin: 0 }
.hero .ctas { display: flex; gap: 18px; align-items: center; flex-wrap: wrap; margin-top: 30px }
.hero .note { margin-top: 26px; font: 400 13px/1.6 var(--mono); color: var(--mute) }
@media (max-width: 920px) { .hero-grid { grid-template-columns: minmax(0, 1fr); gap: 40px; margin-top: 28px } .hero .lead { font-size: 18px } }

/* The deploy demo: a terminal that prints a label */
.demo { position: relative; padding-bottom: 72px; width: 100% }
.term { background: #15140f; color: #e9e6dc; font: 400 14px/1.9 var(--mono); padding: 18px 22px 104px; box-shadow: 0 0 0 1px var(--hair) }
.term .bar { display: flex; justify-content: space-between; color: #8b877b; font-size: 11.5px; letter-spacing: .1em; text-transform: uppercase; border-bottom: 1px solid #2e2c25; padding-bottom: 10px; margin-bottom: 14px }
.term .p { color: #f2c200 } .term .dim { color: #8b877b } .term .ok { color: #9fd3a8 }
.term .ln { display: block; white-space: nowrap; overflow: hidden; animation: show .2s var(--d) both }
.type { display: inline-block; vertical-align: bottom; overflow: hidden; white-space: nowrap; width: calc(var(--n) * 1ch); animation: type calc(var(--n) * 28ms) steps(var(--n)) var(--d) both }
.tape-out { display: inline-block; margin: 8px 0 6px; clip-path: inset(0 0 0 0); animation: print 1.2s steps(24) var(--d) both }
.tape { display: inline-block; background: #f2c200; color: #15140f; font: 600 15px/1 var(--mono); letter-spacing: .14em; text-transform: uppercase; padding: 9px 14px 8px;
  box-shadow: inset 0 -2px 0 rgba(0,0,0,.12), inset 0 1px 0 rgba(255,255,255,.35); clip-path: polygon(0 0, 100% 0, calc(100% - 6px) 50%, 100% 100%, 0 100%, 6px 50%) }
.cursor { display: inline-block; width: .6ch; height: 1.1em; background: #e9e6dc; vertical-align: -3px; animation: show .1s var(--d) both, blink 1s steps(1) calc(var(--d) + .1s) infinite }
.card { position: absolute; right: -18px; bottom: 0; width: min(340px, 78%); background: var(--paper); border: 1.5px solid var(--ink); padding: 14px 16px 6px; animation: rise .5s var(--d) both }
.card .t { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 8px; border-bottom: 2px solid var(--ink) }
.card .t b { font-stretch: 110% }
.card .r { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--hair); font: 400 13px/1.3 var(--mono); animation: show .3s var(--d) both }
.card .r:last-child { border: 0 } .card .r span:last-child { color: var(--mute); white-space: nowrap }
.replay { position: absolute; left: 0; bottom: 14px; font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; padding: 6px 0; border: 0; background: none; color: var(--mute) }
.replay:hover { background: none; color: var(--ink); text-decoration: underline }
@keyframes type { from { width: 0 } }
@keyframes print { from { clip-path: inset(0 100% 0 0) } }
@keyframes show { from { opacity: 0 } }
@keyframes rise { from { opacity: 0; transform: translateY(10px) } }
@keyframes blink { 50% { opacity: 0 } }
@media (prefers-reduced-motion: reduce) { .demo *, .demo *::before { animation: none !important } .replay { display: none } }
@media (max-width: 560px) { .term { font-size: 12.5px; padding: 14px 14px 22px } .card { position: relative; right: 0; width: 100%; margin-top: -24px } .demo { padding-bottom: 40px } }

/* Why, and who it's for */
.why .big { max-width: 20ch }
.why .body { margin-top: 18px; max-width: 58ch }
.segs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); margin-top: 40px }
.segs > div { padding: 26px 28px 28px 0; border-right: 1px solid var(--hair) } .segs > div + div { padding-left: 28px } .segs > div:last-child { border-right: 0 }
.segs .sh-tape { white-space: normal } .segs h3 { font-size: 21px; font-stretch: 112%; margin: 14px 0 8px } .segs p { color: var(--ink-2); margin: 0; max-width: 34ch }
@media (max-width: 860px) { .segs { grid-template-columns: minmax(0, 1fr) } .segs > div, .segs > div + div { padding: 22px 0; border-right: 0; border-bottom: 1px solid var(--hair) } .segs > div:last-child { border-bottom: 0 } }

/* Steps */
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 2px solid var(--ink); margin-top: 40px }
.steps > div { padding: 26px 28px 30px 0; border-right: 1px solid var(--hair) } .steps > div + div { padding-left: 28px } .steps > div:last-child { border-right: 0 }
.steps .n { font: 800 64px/1 var(--sans); font-stretch: 125%; letter-spacing: -.03em }
.steps h3 { font-size: 22px; font-stretch: 115%; margin: 22px 0 10px }
.steps p { color: var(--ink-2); max-width: 32ch }
.steps .art { margin-top: 18px; min-height: 34px }
@media (max-width: 860px) { .steps { grid-template-columns: 1fr } .steps > div, .steps > div + div { padding: 24px 0; border-right: 0; border-bottom: 1px solid var(--hair) } }
@media (max-width: 600px) { .home section { margin-top: 88px } .steps .n { font-size: 44px } .band { margin-top: 96px; padding: 64px 0 72px } }

/* What every app gets: a slideshow */
.feats { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 8fr); border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); margin-top: 40px }
.feat-tabs { display: flex; flex-direction: column; border-right: 1px solid var(--hair); padding: 10px 0 }
.feat-tab { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 34px 1fr; align-items: baseline; gap: 6px; padding: 12px 18px 12px 0; cursor: pointer; border-left: 3px solid transparent; padding-left: 14px; font: 650 17px/1.2 var(--sans); font-stretch: 110%; color: var(--mute) }
.feat-tab .no { font: 500 12px/1 var(--mono); color: var(--mute) }
.feat-tab:hover { color: var(--ink) }
.feat-tab[aria-selected=true] { color: var(--ink); border-left-color: var(--signal); background: var(--paper-2) }
.feat-tab:focus-visible { outline: 2px solid var(--signal); outline-offset: -2px }
.feat-tab .prog { grid-column: 2; height: 2px; background: var(--hair); margin-top: 8px; overflow: hidden; display: none }
.feat-tab[aria-selected=true] .prog { display: block }
.feat-tab .prog i { display: block; height: 100%; width: 100%; background: var(--ink); transform-origin: left; transform: scaleX(0) }
.feats.is-playing .feat-tab[aria-selected=true] .prog i { animation: prog var(--dur, 6s) linear forwards }
@keyframes prog { to { transform: scaleX(1) } }
.feat-panes { position: relative; min-height: 380px }
.feat { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 36px; padding: 34px 0 34px 36px; align-items: center }
.js-feats .feat[hidden] { display: none }
.js-feats .feat:not([hidden]) { animation: fade .35s ease both }
@keyframes fade { from { opacity: 0; transform: translateY(6px) } }
.feat .kick { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute) }
.feat h3 { font-size: clamp(26px, 2.6vw, 34px); font-stretch: 118%; letter-spacing: -.015em; line-height: 1.05; margin: 12px 0 12px }
.feat p { color: var(--ink-2); margin: 0; max-width: 40ch }
.feat .code-line { display: inline-block; margin-top: 18px; font: 400 13.5px/1.4 var(--mono); background: var(--paper-2); padding: 6px 10px }
.feat-nav { display: flex; gap: 8px; position: absolute; right: 0; bottom: 14px }
.feat-nav button { padding: 7px 11px; font-size: 13px }
/* Small mock-ups, one per slide */
.mock { border: 1.5px solid var(--ink); background: var(--paper); font: 400 13.5px/1.5 var(--mono); box-shadow: 6px 6px 0 var(--ink) }
.mock .top { display: flex; gap: 10px; align-items: center; padding: 8px 10px; background: var(--ink); color: var(--paper); font-size: 12px }
.mock .top .url { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: rgba(255,255,255,.12); padding: 3px 8px }
.mock .in { padding: 14px 16px }
.mock .row { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--hair) } .mock .row:last-child { border: 0 }
.mock .row span:last-child { color: var(--mute) }
.mock .lock { color: var(--signal) }
.mock .big-url { font: 600 16px/1.3 var(--mono); padding: 18px 16px; display: flex; gap: 10px; align-items: center }
.mock .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px }
.mock .pair > div { border: 1px solid var(--hair); padding: 8px 10px }
.mock .pair .h { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: var(--mute); margin-bottom: 4px }
.mock .new { background: var(--signal); color: #15140f; padding: 0 4px }
.mock .ver { display: grid; grid-template-columns: 40px 1fr auto; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--hair) }
.mock .ver:last-child { border: 0 } .mock .ver.is-live b { background: var(--signal); color: #15140f; padding: 0 4px }
.mock .tool { padding: 6px 0; border-bottom: 1px solid var(--hair) } .mock .tool:last-child { border: 0 } .mock .tool b { font-weight: 600 }
.mock .say { font-family: var(--sans); font-size: 15px }
@media (max-width: 920px) { .feats { grid-template-columns: minmax(0, 1fr) } .feat-tabs { flex-direction: row; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--hair); padding: 0 } .feat-tab { grid-template-columns: auto; padding: 12px 14px; border-left: 0; border-bottom: 3px solid transparent; white-space: nowrap; font-size: 15px } .feat-tab .no, .feat-tab .prog { display: none !important } .feat-tab[aria-selected=true] { border-bottom-color: var(--signal) } .feat { grid-template-columns: 1fr; padding: 26px 0 64px; gap: 26px } .feat-panes { min-height: 0 } }
@media (prefers-reduced-motion: reduce) { .js-feats .feat:not([hidden]) { animation: none } .feats.is-playing .feat-tab[aria-selected=true] .prog i { animation: none } }

/* A one-line pointer, such as to the security page */
.pointer { display: flex; justify-content: space-between; align-items: center; gap: 20px; flex-wrap: wrap; margin-top: 40px; padding: 18px 0; border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink) }
.pointer p { margin: 0; color: var(--ink-2); max-width: 70ch }

/* Run it */
.run { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 40px; margin-top: 40px }
.run > div { border-top: 2px solid var(--ink); padding-top: 20px }
.run h3 { font-size: 24px; font-stretch: 115% } .run p { color: var(--ink-2); margin: 10px 0 18px }
@media (max-width: 860px) { .run { grid-template-columns: minmax(0, 1fr) } }

/* Demo shelf */
.shelf-head { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 56px; align-items: end }
.shelf-head .body { margin: 0 }
.shelf-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 56px 32px; margin-top: 44px; padding-top: 32px; border-top: 2px solid var(--ink) }
.exhibit { grid-column: span 6; display: flex; flex-direction: column; color: inherit; text-decoration: none }
.exhibit.is-7 { grid-column: span 7 } .exhibit.is-5 { grid-column: span 5 }
.exhibit:hover { background: none; color: inherit }
.exhibit .frame { border: 1.5px solid var(--ink); background: var(--paper); transition: transform .18s ease, box-shadow .18s ease }
.exhibit .bar { display: flex; align-items: center; gap: 12px; padding: 9px 12px; background: var(--ink); color: var(--paper); font: 500 12px/1 var(--mono) }
.exhibit .bar .no { color: var(--signal); font-weight: 600 }
.exhibit .bar .url { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: .85 }
.exhibit .bar .go { text-transform: uppercase; letter-spacing: .1em; font-size: 11px }
.exhibit .shot { position: relative; height: clamp(250px, 29vw, 400px); overflow: hidden; background: var(--paper-2) }
.exhibit .shot img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: var(--pos, 50% 0); transition: transform .5s cubic-bezier(.2,.8,.2,1) }
.exhibit .cap { padding-top: 18px }
.exhibit .cap-top { display: flex; align-items: center; gap: 14px; flex-wrap: wrap }
.exhibit h3 { font-size: 26px; font-stretch: 118%; letter-spacing: -.01em; margin: 0 }
.exhibit .cap p { color: var(--ink-2); margin: 8px 0 0; max-width: 52ch }
.exhibit .style { font: 400 12.5px/1.4 var(--mono); color: var(--mute) }
.exhibit:hover .frame, .exhibit:focus-visible .frame { transform: translate(-5px, -5px); box-shadow: 5px 5px 0 var(--ink) }
.exhibit:hover .bar .go, .exhibit:focus-visible .bar .go { color: var(--signal) }
.exhibit:hover .shot img { transform: scale(1.025) }
.exhibit:focus-visible { outline: none } .exhibit:focus-visible .frame { outline: 2px solid var(--signal); outline-offset: 3px }
.shelf-foot { display: flex; justify-content: space-between; align-items: center; gap: 24px; flex-wrap: wrap; margin-top: 56px; padding: 20px 0; border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink) }
.shelf-foot p { margin: 0; color: var(--ink-2); max-width: 62ch }
@media (prefers-reduced-motion: reduce) { .exhibit .frame, .exhibit .shot img { transition: none } .exhibit:hover .shot img { transform: none } }
@media (max-width: 920px) { .shelf-head { grid-template-columns: minmax(0, 1fr); gap: 18px } .shelf-grid { grid-template-columns: minmax(0, 1fr) } .exhibit, .exhibit.is-7, .exhibit.is-5 { grid-column: auto } .exhibit .shot { height: auto; aspect-ratio: 16 / 10 } .shelf-grid { gap: 48px } }
@media (max-width: 600px) { .exhibit h3 { font-size: 22px } .exhibit .bar .go { display: none } }

/* Closing band */
.band { background: var(--ink); color: var(--paper); margin-top: 140px; padding: 92px 0 100px }
.band h2 { color: var(--paper); font-size: clamp(40px, 6.4vw, 92px); line-height: .92; font-stretch: 125%; letter-spacing: -.025em; max-width: 12ch }
.band .ctas { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 36px }
.band .sh-btn { background: var(--signal); color: #15140f; border-color: var(--signal) }
.band .sh-btn.is-quiet { background: transparent; color: var(--paper); border-color: var(--paper) }
.band .sh-btn:hover { background: var(--paper); color: var(--ink); border-color: var(--paper) }
.band + .sh-foot { margin-top: 0 }
`;

const typed = (text, d) => `<span class="type" style="--n:${text.length};--d:${d}s">${esc(text)}</span>`;
const line = (html, d) => `<span class="ln" style="--d:${d}s">${html}</span>`;

function demo(cfg) {
  const host = (cfg.appsHost || cfg.baseHost).replace(/:\d+$/, '');
  const cmd1 = 'npx shedcloud deploy ./standup';
  const cmd2 = 'npx shedcloud share standup --add sam@example.com';
  return `<div class="demo" id="demo" aria-label="A deploy: one command gives the folder a web address, a second shares it">
  <div class="term">
    <div class="bar"><span>~/tools</span><span>zsh</span></div>
    ${line(`<span class="p">$ </span>${typed(cmd1, .4)}`, .3)}
    ${line(`<span class="ok">✓</span> Deployed standup <span class="dim">v1 · 3 files</span>`, 1.5)}
    ${line(`<span class="tape-out" style="--d:1.9s"><span class="tape">standup.${esc(host)}</span></span>`, 1.85)}
    ${line(`<span class="p">$ </span>${typed(cmd2, 3.4)}`, 3.3)}
    ${line(`<span class="ok">✓</span> Shared with sam@example.com <span class="dim">· can edit</span>`, 4.9)}
    ${line(`<span class="p">$ </span><span class="cursor" style="--d:5.2s"></span>`, 5.2)}
  </div>
  <div class="card" style="--d:5.3s">
    <div class="t"><b>standup</b><span class="sh-label">Who can open it</span></div>
    <div class="r" style="--d:5.5s"><span>you</span><span>owner</span></div>
    <div class="r" style="--d:5.65s"><span>sam@example.com</span><span>can edit</span></div>
    <div class="r" style="--d:5.8s"><span>everyone at example.com</span><span>can view</span></div>
  </div>
  <button class="replay" type="button" onclick="const d=document.getElementById('demo');d.replaceWith(d.cloneNode(true))">↻ Replay</button>
</div>`;
}

// The demo shelf: live apps on this server, each one index.html showing off one part of Shed.
// Every demo is a folder in one app called demo: demo.<apps domain>/<slug>/, with the full catalog at its root.
const DEMOS = [
  { slug: 'pulse', name: 'Pulse', shows: 'Live updates', style: 'Glass & aurora', size: 7,
    pitch: 'A poll the whole team answers from their phones. Results move on every screen as votes land, one vote per person.',
    alt: 'Pulse: a live poll asking where the Q1 offsite should be, with vote bars for each answer' },
  { slug: 'lunch', name: 'Friday lunch run', shows: 'Sign-in', style: 'Neo-brutalism', size: 5, pos: '0 0',
    pitch: 'Replaces the "reply with your order" thread. No name field: Shed already knows who ordered what.',
    alt: 'Lunch run: a menu of dishes and a live table of who ordered what' },
  { slug: 'golive', name: 'Go / No-go', shows: 'Roles', style: 'Mission control', size: 5, pos: '0 0',
    pitch: 'Six teams call GO or NO-GO on a launch. Viewers watch, editors vote, and only the owner can press LAUNCH.',
    alt: 'Go / No-go: six team tiles, four at GO, one NO-GO, one waiting' },
  { slug: 'gear', name: 'The gear shelf', shows: 'Audit trail', style: 'Soft bento', size: 7,
    pitch: 'Borrow and return the team camera, mic or test phone. Every hand-off is signed, so "who had it last?" has an answer.',
    alt: 'Gear shelf: counts of items out and overdue above a grid of equipment cards' },
  { slug: 'retro', name: 'Sprint retro', shows: 'Built by an agent', style: 'Tactile paper', size: 6, pos: '0 0',
    pitch: 'Blind writing, a shared timer and dot voting. Claude Code wrote it from one sentence, then deployed and shared it through MCP.',
    alt: 'Sprint retro: sticky notes in three columns under the prompt that created the board' },
  { slug: 'styles', name: 'Style lab', shows: 'Your design', style: 'Eight styles, one app', size: 6,
    pitch: 'One working kudos app in eight looks. Switch live, or present and have every viewer follow your style changes.',
    alt: 'Style lab: a kudos wall in a soft claymorphism style with a style switcher dock' },
];

function shelf(DEMO_HOST) {
  const card = (d, i) => `<a class="exhibit is-${d.size}" href="https://${DEMO_HOST}/${d.slug}/" target="_blank" rel="noopener" aria-label="${esc(d.name)}: open the live demo in a new tab">
      <div class="frame">
        <div class="bar" aria-hidden="true"><span class="no">${String(i + 1).padStart(2, '0')}</span><span class="url">${DEMO_HOST}/${d.slug}</span><span class="go">Open ↗</span></div>
        <div class="shot"><img src="/_shed/demos/${d.slug}.jpg" alt="${esc(d.alt)}" width="1280" height="800" loading="lazy" decoding="async"${d.pos ? ` style="--pos:${d.pos}"` : ''}></div>
      </div>
      <div class="cap">
        <div class="cap-top"><h3>${esc(d.name)}</h3><span class="sh-tape is-signal">${esc(d.shows)}</span></div>
        <p>${esc(d.pitch)}</p>
        <p class="style">Style: ${esc(d.style)}</p>
      </div>
    </a>`;
  return `<section class="shelf" id="demos">
  <div class="shelf-head">
    <div><span class="kicker">Demos</span><h2 class="big">Six apps on the shelf. Each one is a single file.</h2></div>
    <p class="body">Real apps running on Shed right now. Each is one <code>index.html</code> deployed with one command, and each shows off one thing Shed does, in a look of its own.</p>
  </div>
  <div class="shelf-grid">
    ${DEMOS.map(card).join('\n    ')}
  </div>
  <div class="shelf-foot">
    <p>Every demo has a <b>How this works</b> panel: the few lines of code behind it, your role, and a live feed of every change. Open one in two windows and watch them talk.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><a class="sh-btn" href="https://${DEMO_HOST}/">All demos</a><a class="sh-btn is-quiet" href="#start">Make your own</a></div>
  </div>
</section>`;
}

// What every app gets: one slide per part, each with a small picture of it working.
function features(cfg) {
  const host = (cfg.appsHost || cfg.baseHost).replace(/:\d+$/, '');
  const org = cfg.orgDomain || 'example.com';
  const slides = [
    { name: 'Address', title: 'Its own link, ready to send.', text: 'Every app gets its own address and its own origin, so no app can read another\'s sign-ins or data. Every deploy is HTTPS.', code: 'npx shedcloud deploy ./standup',
      mock: `<div class="mock"><div class="top"><span>●●●</span><span class="url">https://standup.${esc(host)}</span></div><div class="big-url"><span class="lock">■</span>standup.${esc(host)}</div></div>` },
    { name: 'Sign-in', title: 'People sign in with their email.', text: 'A link in their inbox, or a passkey. No passwords, no accounts to make. The app is told who is using it.', code: "const me = await shed.me()",
      mock: `<div class="mock"><div class="top"><span>Inbox</span><span class="url">Sign in to standup</span></div><div class="in"><div class="row"><span>From</span><span>Shed</span></div><div class="row"><span>To</span><span>sam@${esc(org)}</span></div><div class="row"><b>Sign in →</b><span>works once</span></div></div></div>` },
    { name: 'Sharing', title: 'Share it like a Google Doc.', text: 'Add people by email as viewers, editors or owners, open it to your whole company, or to anyone with the link. Change it any time.', code: 'npx shedcloud share standup --add sam@' + esc(org),
      mock: `<div class="mock"><div class="top"><span>standup</span><span class="url">Who can open it</span></div><div class="in"><div class="row"><span>you</span><span>owner</span></div><div class="row"><span>sam@${esc(org)}</span><span>can edit</span></div><div class="row"><span>client@acme.com</span><span>can view</span></div><div class="row"><span>anyone with the link</span><span>no access</span></div></div></div>` },
    { name: 'Data', title: 'A database with no backend.', text: 'Each app has its own shared store. Editors write, viewers read, and the server checks every call. Rules can keep entries private or anonymous.', code: "shed.db('updates').add({ text })",
      mock: `<div class="mock"><div class="top"><span>updates</span><span class="url">3 entries</span></div><div class="in"><div class="row"><span>Shipped the login fix</span><span>ana</span></div><div class="row"><span>Demo for Acme at 3pm</span><span>sam</span></div><div class="row"><span>Reviewing the PR</span><span>you</span></div></div></div>` },
    { name: 'Live', title: 'Every screen updates at once.', text: 'When anyone changes something, every open tab re-renders. Polls, boards and trackers just work in a meeting.', code: '.subscribe(render)',
      mock: `<div class="mock"><div class="top"><span>Two windows</span><span class="url">standup</span></div><div class="in pair"><div><div class="h">Ana</div>Ship it ✓<br><span class="new">Demo at 3pm</span></div><div><div class="h">Sam</div>Ship it ✓<br><span class="new">Demo at 3pm</span></div></div></div>` },
    { name: 'Versions', title: 'Every deploy is kept. Undo takes a second.', text: 'Roll back to any kept version from the dashboard or the terminal. The data stays as it is.', code: 'npx shedcloud rollback standup v3',
      mock: `<div class="mock"><div class="top"><span>standup</span><span class="url">Versions</span></div><div class="in"><div class="ver is-live"><b>v4</b><span>today, 3:12 pm</span><span>live</span></div><div class="ver"><span>v3</span><span>today, 11:40 am</span><span>Restore</span></div><div class="ver"><span>v2</span><span>yesterday</span><span>Restore</span></div></div></div>` },
    { name: 'Agents', title: 'The agent that built it can ship it.', text: 'Claude Code, Cursor or any MCP client can deploy and share for you, and Claude can do it from a chat. Ask for a tool, get back a link.', code: 'claude mcp add shed -- npx -y shedcloud@latest mcp',
      mock: `<div class="mock"><div class="top"><span>Agent</span><span class="url">retro</span></div><div class="in"><div class="tool say">Build a retro board and share it with the design team.</div><div class="tool">wrote <b>retro/index.html</b></div><div class="tool"><b>shed_deploy</b> → retro v1</div><div class="tool"><b>shed_share</b> → 5 editors</div><div class="tool">retro.${esc(host)} is live</div></div></div>` },
  ];
  const tabs = slides.map((f, i) => `<button class="feat-tab" role="tab" id="ft${i}" aria-controls="fp${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}"><span class="no">${String(i + 1).padStart(2, '0')}</span><span>${f.name}</span><span class="prog" aria-hidden="true"><i></i></span></button>`).join('');
  const panes = slides.map((f, i) => `<div class="feat" role="tabpanel" id="fp${i}" aria-labelledby="ft${i}"${i ? ' hidden' : ''}>
      <div><span class="kick">${String(i + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')} · ${f.name}</span><h3>${f.title}</h3><p>${f.text}</p><code class="code-line">${f.code}</code></div>
      ${f.mock}
    </div>`).join('\n    ');
  return `<section id="features">
  <div class="section-head"><div><span class="kicker">What every app gets</span><h2 class="big">No backend to write. It's all built in.</h2></div></div>
  <div class="feats" id="feats">
    <div class="feat-tabs" role="tablist" aria-label="What every app gets">${tabs}</div>
    <div class="feat-panes">
    ${panes}
      <div class="feat-nav"><button type="button" class="is-quiet" data-step="-1" aria-label="Previous">←</button><button type="button" class="is-quiet" data-play aria-label="Pause the slideshow">Pause</button><button type="button" class="is-quiet" data-step="1" aria-label="Next">→</button></div>
    </div>
  </div>
</section>
<script>
(() => {
  const root = document.getElementById('feats'); if (!root) return;
  root.classList.add('js-feats');
  const tabs = [...root.querySelectorAll('[role=tab]')], panes = [...root.querySelectorAll('[role=tabpanel]')];
  const play = root.querySelector('[data-play]');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let i = 0, timer = null, playing = !still, held = false;
  const DUR = 6000;
  function show(n, focus) {
    i = (n + tabs.length) % tabs.length;
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === i); t.tabIndex = k === i ? 0 : -1; });
    panes.forEach((p, k) => { p.hidden = k !== i; });
    if (focus) tabs[i].focus();
    restart();
  }
  function restart() {
    clearTimeout(timer);
    const bar = tabs[i].querySelector('.prog i'); bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
    root.classList.toggle('is-playing', playing && !held);
    if (playing && !held) timer = setTimeout(() => show(i + 1), DUR);
  }
  root.style.setProperty('--dur', DUR / 1000 + 's');
  tabs.forEach((t, k) => t.addEventListener('click', () => { playing = false; play.textContent = 'Play'; play.setAttribute('aria-label', 'Play the slideshow'); show(k); }));
  root.querySelector('[role=tablist]').addEventListener('keydown', (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); playing = false; play.textContent = 'Play'; show(i + d, true); }
  });
  root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => show(i + Number(b.dataset.step))));
  play.addEventListener('click', () => { playing = !playing; play.textContent = playing ? 'Pause' : 'Play'; play.setAttribute('aria-label', (playing ? 'Pause' : 'Play') + ' the slideshow'); restart(); });
  if (!playing) { play.textContent = 'Play'; play.setAttribute('aria-label', 'Play the slideshow'); }
  // Hold while someone is reading or using it, and while it's off screen.
  root.addEventListener('mouseenter', () => { held = true; restart(); });
  root.addEventListener('mouseleave', () => { held = false; restart(); });
  root.addEventListener('focusin', () => { held = true; restart(); });
  root.addEventListener('focusout', () => { held = false; restart(); });
  new IntersectionObserver(([e]) => { if (!root.matches(':hover') && !root.contains(document.activeElement)) { held = !e.isIntersecting; restart(); } }).observe(root);
  show(0);
})();
</script>`;
}

export function home(cfg) {
  const body = `
<div class="home">
<div class="hero">
  <h1>A cloud for small software.</h1>
  <div class="hero-grid">
    <div>
      <p class="lead">Made something with AI? Shed puts it online behind a link you share like a Google Doc. Sign-in, shared live data and versions included.</p>
      <div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/connect">I use Claude</a><a href="#demos">See the demos</a></div>
      <p class="note">Team tools · Client demos · Things you made in a chat</p>
      <a class="chat-cta" href="/connect"><span class="sh-tape is-signal">New</span> Made something in Claude? Give it a link →</a>
    </div>
    ${demo(cfg)}
  </div>
</div>

<section class="why" id="why">
  <span class="kicker">Why Shed</span>
  <h2 class="big">Small software shouldn’t need big infrastructure.</h2>
  <p class="body">No cloud account, auth provider, database or pipeline to set up. A small app needs a link, a list of who can open it, somewhere to save things and a way to undo. Shed is exactly that.</p>
  <div class="segs">
    <div><span class="sh-tape is-ghost">Teams</span><h3>Tools your team builds with agents</h3><p>The sprint tracker, the on-call board, the lunch order. Share it with the team, and everyone sees the same data, live.</p></div>
    <div><span class="sh-tape is-ghost">Consultants and agencies</span><h3>Demos and prototypes for clients</h3><p>Send a client a working prototype on its own link. They sign in with their email and try it with real data. Ship changes, and roll back in a second.</p></div>
    <div><span class="sh-tape is-ghost">No code</span><h3>Things you made in a chat</h3><p>A sign-up sheet, an intake form, a quiz. Connect Shed to Claude and say "put this on Shed". No terminal.</p></div>
  </div>
</section>

<section id="start">
  <span class="kicker">How it works</span>
  <h2 class="big">Build it anywhere. Ship it in one line. Share it like a doc.</h2>
  <div class="steps">
    <div><div class="n">01</div><h3>Build</h3><p>With Claude, Claude Code, Cursor, or by hand. A folder with an <code>index.html</code> is an app.</p>
      <div class="art"><span class="sh-tape is-ghost">index.html</span></div></div>
    <div><div class="n">02</div><h3>Deploy</h3><p>One command, or one sentence to your agent, gives it its own address. Every deploy is a version you can roll back to.</p>
      <div class="art"><code>npx shedcloud deploy</code></div></div>
    <div><div class="n">03</div><h3>Share</h3><p>Add people, your whole company, or anyone with the link. They sign in with their email.</p>
      <div class="art"><span class="sh-tape is-signal">sam@example.com · can edit</span></div></div>
  </div>
  <div class="split is-even" style="margin-top:44px">
    <div><span class="kicker">With an agent</span>${promptBox(agentPrompt(cfg))}
      <p class="sh-mute" style="margin-top:14px">Say it to Claude Code, Cursor, Codex or any agent. It asks for your email, you click one link, it hands back a URL. To keep Shed's tools in your agent, see <a href="/docs/agents">Use it from your agent</a>.</p></div>
    <div><span class="kicker">By hand</span>${cmd(['npx shedcloud deploy ./my-folder     # signs you in the first time', 'npx shedcloud share my-folder --add sam@example.com'])}
      <p class="sh-mute" style="margin-top:14px">Building it yourself? The <a href="/docs/sdk">SDK reference</a> covers sign-in, roles, data and live updates.</p></div>
  </div>
</section>

${features(cfg)}

${shelf(`demo.${cfg.appsHost}`)}

<section id="self-host">
  <span class="kicker">Run it your way</span>
  <h2 class="big">Your cloud or ours.</h2>
  <div class="run">
    <div><h3>Hosted</h3><p>We host it, update it and keep it backed up, so you only ever deploy. ${esc(planNames(cfg).free)} is $0 with no card: ${(cfg.freePlan || FREE_DEFAULTS).apps} apps and unlimited viewers.</p>
      <div class="row"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/pricing">Pricing</a></div></div>
    <div><h3>Self-host</h3><p>Open source (AGPL-3.0, with an MIT-licensed SDK). One Node process and one SQLite file, anywhere Docker runs. The <a href="/docs/self-host">self-host guide</a> covers the rest.</p>
      ${cmd(['git clone https://github.com/emergentai/shed && cd shed', 'docker build -t shed . && docker run -p 8080:8080 -v shed:/data \\', '    -e SHED_BASE_URL=https://shed.example.com shed'])}</div>
  </div>
  <div class="pointer"><p><b>Reviewing Shed for your company?</b> Every app has its own origin, people sign in with their email, the server checks every role on every call, and nothing you upload runs on the server.</p><a class="sh-btn is-quiet" href="/docs/security">How Shed is secured</a></div>
</section>
</div>`;

  const band = `<div class="band"><div class="sh-frame">
  <h2>Small software deserves a home.</h2>
  <div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="${REPO}">View on GitHub</a></div>
</div></div>`;

  return layout('A cloud for small software', body, null, {
    after: band,
    description: 'Made something with AI? Shed puts it online behind a link you share like a Google Doc, with sign-in, shared live data and versions. For team tools, client demos and things you made in a chat.',
    head: `<style>${CSS}${PROMPT_CSS}.chat-cta { display: inline-flex; gap: 10px; align-items: center; margin-top: 22px; padding: 10px 14px; border: 2px solid var(--ink); color: var(--ink); text-decoration: none; font-weight: 600; background: var(--paper) } .chat-cta:hover { box-shadow: 4px 4px 0 var(--signal) }</style>`,
    nav: [['#start', 'How it works'], ['#demos', 'Demos'], ['/connect', 'Claude'], ['/docs/security', 'Security'], ['/pricing', 'Pricing'], ['/docs', 'Docs'], [REPO, 'GitHub']],
  });
}
