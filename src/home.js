// The landing page. Same kit as the rest of Shed; this file adds the page's own sections.
import { esc, layout, cmd, server } from './pages.js';
import { agentPrompt, promptBox, PROMPT_CSS } from './onboard.js';
import { FREE_DEFAULTS, planNames } from './plans.js';
import { hero, HERO_CSS } from './hero.js';

const CSS = `
.home section { margin-top: 72px; scroll-margin-top: 56px }
html { scroll-behavior: smooth } @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto } }
.home h2.big { font-size: clamp(22px, 2.4vw, 28px); line-height: 1.1; font-stretch: 120%; letter-spacing: -.015em; max-width: 30ch }
.home .kicker { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute); margin-bottom: 10px; display: block }

/* Hero: the pitch on the left, the animation on the right, both above the fold */
.home .hero { max-width: none; padding: 44px 0 0 }
.hero-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 44px; align-items: center }
.hero h1 { font-size: clamp(32px, 3.6vw, 46px); line-height: 1; max-width: 11ch }
.hero .lead { font-size: 16px; line-height: 1.5; color: var(--ink-2); max-width: 36ch; margin: 18px 0 0 }
.hero .ctas { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-top: 22px }
@media (max-width: 920px) { .home .hero { padding-top: 12px } .hero-grid { grid-template-columns: minmax(0, 1fr); gap: 36px } }

/* Why, and who it's for */
.segs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); margin-top: 22px }
.segs > div { padding: 16px 22px 18px 0; border-right: 1px solid var(--hair) } .segs > div + div { padding-left: 22px } .segs > div:last-child { border-right: 0 }
.segs .sh-tape { white-space: normal } .segs h3 { font-size: 16px; font-stretch: 112%; margin: 10px 0 6px } .segs p { color: var(--ink-2); font-size: 13.5px; margin: 0; max-width: 40ch }
@media (max-width: 860px) { .segs { grid-template-columns: minmax(0, 1fr) } .segs > div, .segs > div + div { padding: 16px 0; border-right: 0; border-bottom: 1px solid var(--hair) } .segs > div:last-child { border-bottom: 0 } }

/* Steps */
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 2px solid var(--ink); margin-top: 22px }
.steps > div { padding: 16px 22px 18px 0; border-right: 1px solid var(--hair) } .steps > div + div { padding-left: 22px } .steps > div:last-child { border-right: 0 }
.steps .n { font: 800 24px/1 var(--sans); font-stretch: 125%; letter-spacing: -.02em }
.steps h3 { font-size: 16px; font-stretch: 115%; margin: 10px 0 6px }
.steps p { color: var(--ink-2); font-size: 13.5px; margin: 0; max-width: 36ch }
.start-prompt { margin-top: 22px; max-width: 640px }
@media (max-width: 860px) { .steps { grid-template-columns: 1fr } .steps > div, .steps > div + div { padding: 16px 0; border-right: 0; border-bottom: 1px solid var(--hair) } }
@media (max-width: 600px) { .home section { margin-top: 56px } }

/* A one-line pointer, such as to the security page */
.pointer { display: flex; justify-content: space-between; align-items: center; gap: 20px; flex-wrap: wrap; margin-top: 40px; padding: 18px 0; border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink) }
.pointer p { margin: 0; color: var(--ink-2); max-width: 70ch }

/* Run it */
.run { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 32px; margin-top: 22px }
.run > div { border-top: 2px solid var(--ink); padding-top: 14px }
.run h3 { font-size: 16px; font-stretch: 115% } .run p { color: var(--ink-2); font-size: 13.5px; margin: 6px 0 14px }
@media (max-width: 860px) { .run { grid-template-columns: minmax(0, 1fr) } }
.pointer p { font-size: 13.5px }

/* Demo shelf */
.shelf-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; margin-top: 22px }
.exhibit { display: flex; flex-direction: column; color: inherit; text-decoration: none }
.exhibit:hover { background: none; color: inherit }
.exhibit .frame { border: 1.5px solid var(--ink); background: var(--paper); transition: transform .18s ease, box-shadow .18s ease }
.exhibit .shot { position: relative; aspect-ratio: 16 / 11; overflow: hidden; background: var(--paper-2) }
.exhibit .shot img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: var(--pos, 50% 0) }
.exhibit h3 { font-size: 16px; font-stretch: 115%; margin: 12px 0 4px }
.exhibit p { color: var(--ink-2); font-size: 13.5px; margin: 0 }
.shelf-foot { margin: 18px 0 0 }
.exhibit:hover .frame, .exhibit:focus-visible .frame { transform: translate(-4px, -4px); box-shadow: 4px 4px 0 var(--ink) }
.exhibit:focus-visible { outline: none } .exhibit:focus-visible .frame { outline: 2px solid var(--signal); outline-offset: 3px }
@media (prefers-reduced-motion: reduce) { .exhibit .frame { transition: none } }
@media (max-width: 860px) { .shelf-grid { grid-template-columns: minmax(0, 1fr) } }
`;

// The demo shelf: live apps on this server, each one index.html showing off one part of Shed.
// Every demo is a folder in one app called demo: demo.<apps domain>/<slug>/, with the full catalog at its root.
const DEMOS = [
  { slug: 'pulse', name: 'Pulse', shows: 'Live updates',
    alt: 'Pulse: a live poll asking where the Q1 offsite should be, with vote bars for each answer' },
  { slug: 'lunch', name: 'Friday lunch run', shows: 'Sign-in', pos: '0 0',
    alt: 'Lunch run: a menu of dishes and a live table of who ordered what' },
  { slug: 'golive', name: 'Go / No-go', shows: 'Roles', pos: '0 0',
    alt: 'Go / No-go: six team tiles, four at GO, one NO-GO, one waiting' },
];

function shelf(DEMO_HOST) {
  const card = (d) => `<a class="exhibit" href="https://${DEMO_HOST}/${d.slug}/" target="_blank" rel="noopener" aria-label="${esc(d.name)}: open the live demo in a new tab">
      <div class="frame"><div class="shot"><img src="/_shed/demos/${d.slug}.jpg" alt="${esc(d.alt)}" width="1280" height="800" loading="lazy" decoding="async"${d.pos ? ` style="--pos:${d.pos}"` : ''}></div></div>
      <h3>${esc(d.name)}</h3>
      <p>${esc(d.shows)}</p>
    </a>`;
  return `<section class="shelf" id="demos">
  <span class="kicker">Demos</span><h2 class="big">Real apps, running on Shed now.</h2>
  <div class="shelf-grid">
    ${DEMOS.map(card).join('\n    ')}
  </div>
  <p class="shelf-foot"><a href="https://${DEMO_HOST}/">All demos</a></p>
</section>`;
}

export function home(cfg) {
  const body = `
<div class="home">
<div class="hero">
  <div class="hero-grid">
    <div>
      <h1>A cloud for small software.</h1>
      <p class="lead">Made something with AI? Shed puts it online behind a link you share like a Google Doc. Sign-in, shared live data and versions included.</p>
      <div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/connect">I use Claude</a></div>
    </div>
    ${hero(cfg)}
  </div>
</div>

<section class="why" id="why">
  <span class="kicker">Why Shed</span>
  <h2 class="big">Small software shouldn’t need big infrastructure.</h2>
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
    <div><div class="n">01</div><h3>Build</h3><p>With Claude, Claude Code, Cursor, or by hand. A folder with an <code>index.html</code> is an app.</p></div>
    <div><div class="n">02</div><h3>Deploy</h3><p>One command, or one sentence to your agent, gives it its own address. Every deploy is a version you can roll back to.</p></div>
    <div><div class="n">03</div><h3>Share</h3><p>Add people, your whole company, or anyone with the link. They sign in with their email.</p></div>
  </div>
  <div class="start-prompt">${promptBox(agentPrompt(cfg))}
    <p class="sh-mute" style="margin-top:12px;font-size:13.5px">Building it yourself? Run <code>npx shedcloud deploy ./my-folder</code>, or read the <a href="/docs/sdk">SDK reference</a>.</p></div>
</section>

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

  return layout('A cloud for small software', body, null, {
    description: 'Made something with AI? Shed puts it online behind a link you share like a Google Doc, with sign-in, shared live data and versions. For team tools, client demos and things you made in a chat.',
    head: `<style>${CSS}${HERO_CSS}${PROMPT_CSS}</style>`,
    nav: [['#start', 'How it works'], ['#demos', 'Demos'], ['/pricing', 'Pricing'], ['/docs', 'Docs']],
  });
}
