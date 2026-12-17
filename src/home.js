// The landing page. Same kit as the rest of Shed; this file adds the page's own sections.
import { esc, layout, cmd, server, REPO } from './pages.js';
import { agentPrompt, promptBox, PROMPT_CSS } from './onboard.js';
import { FREE_DEFAULTS, planNames } from './plans.js';
import { hero, HERO_CSS } from './hero.js';

const CSS = `
.home section { margin-top: 128px; scroll-margin-top: 56px }
html { scroll-behavior: smooth } @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto } }
.home h2.big { font-size: clamp(30px, 3.6vw, 46px); line-height: 1.02; font-stretch: 120%; letter-spacing: -.02em; max-width: 18ch }
.home .kicker { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute); margin-bottom: 18px; display: block }
.home .body { font-size: 18px; line-height: 1.5; color: var(--ink-2); max-width: 44ch }

/* Hero: the pitch on the left, the animation on the right, both above the fold */
.home .hero { max-width: none; padding: 72px 0 24px }
.hero-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 64px; align-items: center }
.hero h1 { font-size: clamp(40px, 4.4vw, 64px); line-height: .95; max-width: 9ch }
.hero .lead { font-size: 19px; line-height: 1.5; color: var(--ink-2); max-width: 32ch; margin: 28px 0 0 }
.hero .ctas { display: flex; gap: 14px 22px; align-items: center; flex-wrap: wrap; margin-top: 32px }
@media (max-width: 920px) { .hero { padding-top: 32px } .hero-grid { grid-template-columns: minmax(0, 1fr); gap: 48px } .hero h1 { font-size: clamp(40px, 10vw, 64px) } .hero .lead { font-size: 18px } }

/* Why, and who it's for */
.why .big { max-width: 20ch }
.why .body { margin-top: 18px; max-width: 58ch }
.segs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); margin-top: 40px }
.segs > div { padding: 26px 28px 28px 0; border-right: 1px solid var(--hair) } .segs > div + div { padding-left: 28px } .segs > div:last-child { border-right: 0 }
.segs .sh-tape { white-space: normal } .segs h3 { font-size: 21px; font-stretch: 112%; margin: 14px 0 8px } .segs p { color: var(--ink-2); margin: 0; max-width: 34ch }
@media (max-width: 860px) { .segs { grid-template-columns: minmax(0, 1fr) } .segs > div, .segs > div + div { padding: 22px 0; border-right: 0; border-bottom: 1px solid var(--hair) } .segs > div:last-child { border-bottom: 0 } }

/* After you publish: three chat exchanges */
.after { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 28px; margin-top: 34px }
.after h3 { font-size: 21px } .after > div > p { margin-top: 10px; color: var(--ink-2); line-height: 1.55 }
.after .chat { margin-top: 18px; border: 1.5px solid var(--ink); background: var(--paper); padding: 14px; display: grid; gap: 10px }
.after .msg .who { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute) }
.after .msg p { margin: 6px 0 0; font-size: 15px; line-height: 1.5 }
.after .msg.ai { border-left: 3px solid var(--ink); padding-left: 10px }
.after code { font-size: 13px; overflow-wrap: anywhere }
@media (max-width: 960px) { .after { grid-template-columns: minmax(0, 1fr) } }
/* Four pillars, and the comparison table */
.segs.pillars { grid-template-columns: repeat(4, minmax(0, 1fr)) }
@media (max-width: 1080px) { .segs.pillars { grid-template-columns: repeat(2, minmax(0, 1fr)) } .segs.pillars > div:nth-child(3) { padding-left: 0 } }
@media (max-width: 860px) { .segs.pillars { grid-template-columns: minmax(0, 1fr) } }
.cmp-wrap { overflow-x: auto; margin-top: 36px; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
.cmp { width: 100%; border-collapse: collapse; min-width: 720px }
.cmp th, .cmp td { text-align: left; vertical-align: top; padding: 14px 16px 14px 0; border-bottom: 1px solid var(--hair); font-size: 15.5px; line-height: 1.4 }
.cmp thead th { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute); padding-top: 18px }
.cmp tbody th { font-weight: 650; width: 22% }
.cmp td { color: var(--ink-2); width: 26% }
.cmp .us { color: var(--ink); font-weight: 600 } .cmp thead .us { color: var(--ink) }
.cmp tbody tr:last-child th, .cmp tbody tr:last-child td { border-bottom: 0 }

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

// Shed beside the places people build today. Claims about Claude artifacts and ChatGPT Sites come from their
// own help pages (December 2026, see src/migrate.js): keep them short, checkable and fair, and recheck before changing.
const COMPARE = [
  ['Who can open it', 'Anyone you share it with, signed in by email, Google or a passkey', 'People outside your workspace need a Claude account', 'Invited viewers need a ChatGPT account'],
  ['Can those people add and change data?', 'Yes: give anyone view, edit or owner', 'Outsiders can view shared data, not change it', 'Invited viewers can only view'],
  ['Database', 'One per app, with queries, totals and live updates', 'Key-value storage (window.storage)', 'A database for the site'],
  ['Apps sharing one set of data', 'Yes, with each app’s rules intact', 'Not that we found', 'Not that we found'],
  ['File uploads', 'Yes', 'Yes', 'Yes'],
  ['Your AI sees errors visitors hit', 'Yes: script errors, failed loads and blank pages, counted per version', 'Not that we found', 'Not that we found'],
  ['Undo for data', 'Every change kept 30 days; your AI can put it back', 'Not that we found', 'Not that we found'],
  ['Build it with', 'Claude, ChatGPT, Cursor, any agent or by hand', 'Claude', 'ChatGPT'],
  ['Take it with you', 'Open source: run the same apps on your own server. Download all data any time', 'Copy the code out; sign-in, sharing and data stay with Claude', 'Export the code; sign-in, sharing and data stay with ChatGPT'],
];
function compare() {
  const cell = (t, us) => `<td${us ? ' class="us"' : ''}>${esc(t)}</td>`;
  return `<section id="compare">
  <span class="kicker">Compare</span>
  <h2 class="big">Shed, Claude artifacts and ChatGPT Sites.</h2>
  <p class="body" style="margin-top:18px">Keep building where you like. Shed is where the app lives once other people need it. Already have one? <a href="/migrate">Move it to Shed</a> from the same chat.</p>
  <div class="cmp-wrap"><table class="cmp">
    <thead><tr><th></th><th class="us">Shed</th><th>Claude artifacts</th><th>ChatGPT Sites</th></tr></thead>
    <tbody>${COMPARE.map(([k, a, b, c]) => `<tr><th scope="row">${esc(k)}</th>${cell(a, true)}${cell(b)}${cell(c)}</tr>`).join('')}</tbody>
  </table></div>
  <p class="sh-mute" style="margin-top:14px;font-size:14px">From each product’s own help pages, December 2026. They change often; tell us if something here is out of date.</p>
</section>`;
}

// What the AI can still do once the app is live: Shed's own tools for the model, shown as the chat they make.
function afterPublish() {
  const say = (who, t) => `<div class="msg ${who}"><span class="who">${who === 'you' ? 'You' : 'Your AI'}</span><p>${t}</p></div>`;
  const cards = [
    ['Sees what broke', 'Every page tells Shed when a visitor’s browser hits an error, a file fails to load or the screen stays blank. Your AI reads it and fixes the line, without anyone sending a screenshot.',
      say('you', 'Sam says the booking page is broken.') + say('ai', 'Two people on Safari hit <code>Cannot read properties of undefined (reading \'map\')</code> at line 142 since 3:10 pm. Fixed in v8, same link.')],
    ['Knows the numbers', 'Questions about an app’s data are answered by its database, not by an AI reading rows and guessing. Exact with ten entries or ten thousand.',
      say('you', 'How many signed up for Saturday, per team?') + say('ai', '47 in all: Design 18, Sales 16, Ops 13. Eleven came in since yesterday.')],
    ['Undoes mistakes', 'Every change to an app’s data is kept for 30 days, with who made it and from where. Bulk edits gone wrong come back in one sentence.',
      say('you', 'Undo what you just imported, it was the wrong list.') + say('ai', 'Removed the 120 entries I added at 2:04 pm and put back the 3 I changed. Everyone with it open sees it now.')],
  ];
  return `<section id="after">
  <span class="kicker">After you publish</span>
  <h2 class="big">Your AI keeps working on it.</h2>
  <p class="body" style="margin-top:18px">Other hosts stop at a link. Shed gives the AI that built your app the tools to look after it: in Claude, ChatGPT or any agent, from the same chat.</p>
  <div class="after">${cards.map(([h, p, chat]) => `<div><h3>${h}</h3><p>${p}</p><div class="chat">${chat}</div></div>`).join('')}</div>
</section>`;
}

// What every app gets: one slide per part, each with a small picture of it working.
function features(cfg) {
  const host = (cfg.appsHost || cfg.baseHost).replace(/:\d+$/, '');
  const org = cfg.orgDomain || 'example.com';
  const slides = [
    { name: 'Address', title: 'Its own link, ready to send.', text: 'Every app gets its own address. Send it to anyone you\'ve shared the app with, and it opens in their browser. Nothing to install.', code: 'npx shedcloud deploy ./standup',
      mock: `<div class="mock"><div class="top"><span>●●●</span><span class="url">https://standup.${esc(host)}</span></div><div class="big-url"><span class="lock">■</span>standup.${esc(host)}</div></div>` },
    { name: 'Sign-in', title: 'People sign in with their email.', text: 'A link in their inbox, or a passkey. No passwords, no accounts to make. The app is told who is using it.', code: "const me = await shed.me()",
      mock: `<div class="mock"><div class="top"><span>Inbox</span><span class="url">Sign in to standup</span></div><div class="in"><div class="row"><span>From</span><span>Shed</span></div><div class="row"><span>To</span><span>sam@${esc(org)}</span></div><div class="row"><b>Sign in →</b><span>works once</span></div></div></div>` },
    { name: 'Sharing', title: 'Share it like a Google Doc.', text: 'Add people by email as viewers, editors or owners, open it to your whole company, or to anyone with the link. Change it any time.', code: 'npx shedcloud share standup --add sam@' + esc(org),
      mock: `<div class="mock"><div class="top"><span>standup</span><span class="url">Who can open it</span></div><div class="in"><div class="row"><span>you</span><span>owner</span></div><div class="row"><span>sam@${esc(org)}</span><span>can edit</span></div><div class="row"><span>client@acme.com</span><span>can view</span></div><div class="row"><span>anyone with the link</span><span>no access</span></div></div></div>` },
    { name: 'Data', title: 'A database of its own, with no backend.', text: 'Each app gets its own database. Filter, sort and total on the server, and count votes safely when everyone clicks at once. Editors write, viewers read, and rules can keep entries private or anonymous.', code: "shed.db('tasks').query({ where: { done: false } })",
      mock: `<div class="mock"><div class="top"><span>updates</span><span class="url">3 entries</span></div><div class="in"><div class="row"><span>Shipped the login fix</span><span>ana</span></div><div class="row"><span>Demo for Acme at 3pm</span><span>sam</span></div><div class="row"><span>Reviewing the PR</span><span>you</span></div></div></div>` },
    { name: 'Files', title: 'Uploads, kept with the entry.', text: 'Photos, receipts, CVs and PDFs, saved with the record they belong to. Anyone with access can open them; files that could run code only download.', code: 'await shed.files.upload(input.files[0])',
      mock: `<div class="mock"><div class="top"><span>expenses</span><span class="url">Receipts</span></div><div class="in"><div class="row"><span>taxi-0312.jpg</span><span>sam · 1.2 MB</span></div><div class="row"><span>hotel-invoice.pdf</span><span>ana · 340 KB</span></div><div class="row"><span class="new">lunch.png</span><span>you · just now</span></div></div></div>` },
    { name: 'Connected', title: 'Two apps, one set of data.', text: 'A form your clients fill in and the dashboard your team reads, both live on the same data. Each person only ever gets what both apps let them do.', code: "shed.db('requests', { app: 'intake' })",
      mock: `<div class="mock"><div class="top"><span>Two apps</span><span class="url">one source</span></div><div class="in pair"><div><div class="h">intake.${esc(host)}</div>New request<br><span class="new">Logo refresh</span></div><div><div class="h">dashboard</div>3 open<br><span class="new">Logo refresh</span></div></div></div>` },
    { name: 'Live', title: 'Every screen updates at once.', text: 'When anyone changes something, every open tab re-renders. Polls, boards and trackers just work in a meeting.', code: '.subscribe(render)',
      mock: `<div class="mock"><div class="top"><span>Two windows</span><span class="url">standup</span></div><div class="in pair"><div><div class="h">Ana</div>Ship it ✓<br><span class="new">Demo at 3pm</span></div><div><div class="h">Sam</div>Ship it ✓<br><span class="new">Demo at 3pm</span></div></div></div>` },
    { name: 'Versions', title: 'Every deploy is kept. Undo takes a second.', text: 'Roll back to any kept version from the dashboard or the terminal. The data stays as it is.', code: 'npx shedcloud rollback standup v3',
      mock: `<div class="mock"><div class="top"><span>standup</span><span class="url">Versions</span></div><div class="in"><div class="ver is-live"><b>v4</b><span>today, 3:12 pm</span><span>live</span></div><div class="ver"><span>v3</span><span>today, 11:40 am</span><span>Restore</span></div><div class="ver"><span>v2</span><span>yesterday</span><span>Restore</span></div></div></div>` },
  ];
  const tabs = slides.map((f, i) => `<button class="feat-tab" role="tab" id="ft${i}" aria-controls="fp${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}"><span class="no">${String(i + 1).padStart(2, '0')}</span><span>${f.name}</span><span class="prog" aria-hidden="true"><i></i></span></button>`).join('');
  const panes = slides.map((f, i) => `<div class="feat" role="tabpanel" id="fp${i}" aria-labelledby="ft${i}"${i ? ' hidden' : ''}>
      <div><span class="kick">${String(i + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')} · ${f.name}</span><h3>${f.title}</h3><p>${f.text}</p><code class="code-line">${f.code}</code></div>
      ${f.mock}
    </div>`).join('\n    ');
  return `<section id="features">
  <div class="section-head"><div><span class="kicker">What every app gets</span><h2 class="big">Everything an app needs. No backend to write.</h2></div></div>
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
  <div class="hero-grid">
    <div>
      <h1>Your AI apps, without the lock-in.</h1>
      <p class="lead">The open alternative to Claude artifacts and ChatGPT Sites. Put what you make in any chat on a real link that anyone can open. Sign-in, a database of its own, file uploads and apps that share data come with it.</p>
      <div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/connect">I use Claude</a><a href="/migrate">Move an app to Shed</a></div>
    </div>
    ${hero(cfg)}
  </div>
</div>

<section class="why" id="why">
  <span class="kicker">Why Shed</span>
  <h2 class="big">Built in a chat. Not stuck in one.</h2>
  <p class="body">Claude and ChatGPT make useful apps in minutes. Then the app lives inside that one AI: the people you share it with need an account there, it can’t share data with your other apps, and you can’t take it anywhere else. Shed is the home that doesn’t care which AI built it.</p>
  <div class="segs pillars">
    <div><span class="sh-tape is-ghost">01 · No lock-in</span><h3>Yours to keep and move</h3><p>Publish from Claude, ChatGPT, Cursor or a terminal. Shed is open source, so you can run it on your own server, and you can download every entry and upload whenever you like.</p></div>
    <div><span class="sh-tape is-ghost">02 · Identity</span><h3>Real sign-in for real people</h3><p>Anyone signs in with their email, Google or a passkey. No AI account needed. Give each person view, edit or owner, or open it to your company or anyone with the link.</p></div>
    <div><span class="sh-tape is-ghost">03 · Database</span><h3>A database for every app</h3><p>Each app gets its own database, kept apart from every other. Filter, sort and total on the server, count votes safely when everyone clicks at once, and upload files.</p></div>
    <div><span class="sh-tape is-ghost">04 · Connected</span><h3>Apps that share data</h3><p>A client form and your team’s dashboard can use the same data, live, with each app’s privacy rules intact. One line: <code>shed.db('requests', { app: 'intake' })</code>.</p></div>
  </div>
</section>
${compare(cfg)}
${afterPublish()}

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
    <div><h3>Self-host</h3><p>Open source (AGPL-3.0, with an MIT-licensed SDK). One Node process, SQLite, and any S3-compatible bucket for uploads if you want one, anywhere Docker runs. The same apps run unchanged. The <a href="/docs/self-host">self-host guide</a> covers the rest.</p>
      ${cmd(['git clone https://github.com/emergentai/shed && cd shed', 'docker build -t shed . && docker run -p 8080:8080 -v shed:/data \\', '    -e SHED_BASE_URL=https://shed.example.com shed'])}</div>
  </div>
  <div class="pointer"><p><b>Reviewing Shed for your company?</b> Every app has its own origin and its own database, people sign in with their email, the server checks every role on every call, and nothing you upload runs on the server.</p><a class="sh-btn is-quiet" href="/docs/security">How Shed is secured</a></div>
</section>
</div>`;

  const band = `<div class="band"><div class="sh-frame">
  <h2>Your apps. Your data. Any AI.</h2>
  <div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="${REPO}">View on GitHub</a></div>
</div></div>`;

  return layout('The open alternative to Claude artifacts and ChatGPT Sites', body, null, {
    after: band,
    description: 'Shed is the open alternative to Claude artifacts and ChatGPT Sites. Put what you make with any AI on a real link: sign-in for anyone, a database for every app, file uploads, and apps that share data. Open source, no lock-in.',
    head: `<style>${CSS}${HERO_CSS}${PROMPT_CSS}</style>`,
    nav: [['#compare', 'Compare'], ['#start', 'How it works'], ['#demos', 'Demos'], ['/connect', 'AI chats'], ['/migrate', 'Move to Shed'], ['/docs/security', 'Security'], ['/pricing', 'Pricing'], ['/docs', 'Docs'], [REPO, 'GitHub']],
  });
}
