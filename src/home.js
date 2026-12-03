// The landing page. Same kit as the rest of Shed; this file adds the page's own sections.
import { esc, layout, cmd, server, REPO } from './pages.js';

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

/* Big vs small */
.gap .big { max-width: 22ch; margin-bottom: 36px }
.versus { width: 100%; border-collapse: collapse; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
.versus th { text-align: left; padding: 14px 16px 12px 0; border-bottom: 1px solid var(--ink) }
.versus td { padding: 15px 16px 15px 0; border-bottom: 1px solid var(--hair); vertical-align: baseline; width: 50% }
.versus td:first-child { color: var(--mute); text-decoration: line-through; text-decoration-color: var(--hair); text-decoration-thickness: 1px }
.versus td:last-child { font-weight: 600 }
.versus tr:last-child td { border: 0 }
.versus { table-layout: fixed } .versus th .sh-tape { white-space: normal }
@media (max-width: 600px) { .versus th .sh-tape { font-size: 10px; letter-spacing: .06em } .versus td { font-size: 15px } }

/* Steps */
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 2px solid var(--ink); margin-top: 40px }
.steps > div { padding: 26px 28px 30px 0; border-right: 1px solid var(--hair) } .steps > div + div { padding-left: 28px } .steps > div:last-child { border-right: 0 }
.steps .n { font: 800 64px/1 var(--sans); font-stretch: 125%; letter-spacing: -.03em }
.steps h3 { font-size: 22px; font-stretch: 115%; margin: 22px 0 10px }
.steps p { color: var(--ink-2); max-width: 32ch }
.steps .art { margin-top: 18px; min-height: 34px }
@media (max-width: 860px) { .steps { grid-template-columns: 1fr } .steps > div, .steps > div + div { padding: 24px 0; border-right: 0; border-bottom: 1px solid var(--hair) } }

/* Agent transcript */
.agent { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 64px; align-items: start }
.agent .big { font-size: clamp(30px, 3vw, 40px) }
.log { border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
.log > div { display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 16px; padding: 14px 0; border-bottom: 1px solid var(--hair); align-items: baseline }
.log > div:last-child { border: 0 }
.log .who .sh-tape { font-size: 11px; padding: 4px 6px 3px }
.log .say { font-size: 17px } .log .tool { font: 400 13.5px/1.5 var(--mono); color: var(--ink-2) } .log .tool b { color: var(--ink); font-weight: 600 }
@media (max-width: 920px) { .agent { grid-template-columns: minmax(0, 1fr); gap: 32px } }
@media (max-width: 600px) { .home section { margin-top: 88px } .steps .n { font-size: 44px } .band { margin-top: 96px; padding: 64px 0 72px } .log > div { grid-template-columns: 64px minmax(0, 1fr) } }

/* Security */
.safe { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); margin-top: 40px }
.safe > div { padding: 28px 32px 30px 0; border-bottom: 1px solid var(--hair) }
.safe > div:nth-child(even) { padding-left: 32px; padding-right: 0; border-left: 1px solid var(--hair) }
.safe > div:nth-last-child(-n+2) { border-bottom: 0 }
.limits { margin-top: 22px; max-width: 72ch; font-size: 16px }
.safe h3 { font-size: 20px; font-stretch: 112%; margin-bottom: 8px } .safe p { color: var(--ink-2); margin: 0 }
@media (max-width: 760px) { .safe { grid-template-columns: 1fr } .safe > div, .safe > div:nth-child(even) { padding: 22px 0; border-left: 0; border-bottom: 1px solid var(--hair) } }

/* Run it */
.run { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 40px; margin-top: 40px }
.run > div { border-top: 2px solid var(--ink); padding-top: 20px }
.run h3 { font-size: 24px; font-stretch: 115% } .run p { color: var(--ink-2); margin: 10px 0 18px }
@media (max-width: 860px) { .run { grid-template-columns: minmax(0, 1fr) } }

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
  const host = cfg.baseHost.replace(/:\d+$/, '');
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

export function home(cfg) {
  const body = `
<div class="home">
<div class="hero">
  <h1>A cloud for small software.</h1>
  <div class="hero-grid">
    <div>
      <p class="lead">Your team builds tools with agents every week. Shed is where they live: one command gives a folder an address, sign-in, a database and a share button.</p>
      <div class="ctas"><a class="sh-btn" href="#start">Deploy your first app</a><a href="${REPO}">View on GitHub</a></div>
      <p class="note">Open source · Self-host with Docker · Works with any agent</p>
    </div>
    ${demo(cfg)}
  </div>
</div>

<section class="gap" id="why">
  <div><span class="kicker">Why Shed</span><h2 class="big">Clouds were built for millions of users. Most software has six.</h2></div>
  <div>
    <table class="versus">
      <thead><tr><th><span class="sh-tape is-ghost">Big software needs</span></th><th><span class="sh-tape is-signal">Small software needs</span></th></tr></thead>
      <tbody>
        <tr><td>Load balancers, autoscaling, regions</td><td>A link</td></tr>
        <tr><td>IAM policies, VPCs, an identity provider</td><td>A list of who can open it</td></tr>
        <tr><td>Managed Postgres, migrations, backups</td><td>Somewhere to save things</td></tr>
        <tr><td>CI pipelines, staging, preview environments</td><td>A way to undo</td></tr>
        <tr><td>An on-call rotation</td><td>Nobody paged at 3am</td></tr>
      </tbody>
    </table>
    <p class="body" style="margin-top:20px">Shed is the right-hand column, and nothing else.</p>
  </div>
</section>

<section id="start">
  <span class="kicker">How it works</span>
  <h2 class="big">Build it anywhere. Ship it in one line. Share it like a doc.</h2>
  <div class="steps">
    <div><div class="n">01</div><h3>Build</h3><p>With Claude Code, Cursor, or by hand. A folder with an <code>index.html</code> is an app.</p>
      <div class="art"><span class="sh-tape is-ghost">index.html</span></div></div>
    <div><div class="n">02</div><h3>Deploy</h3><p>One command gives it its own address. Every deploy is a version you can roll back.</p>
      <div class="art"><code>npx shedcloud deploy</code></div></div>
    <div><div class="n">03</div><h3>Share</h3><p>Add people, your whole company, or anyone with the link. They sign in with their email.</p>
      <div class="art"><span class="sh-tape is-signal">sam@example.com · can edit</span></div></div>
  </div>
  <div style="margin-top:36px;max-width:720px">${cmd(['npx shedcloud login --server ' + server(cfg), 'npx shedcloud init my-app       # a starter app to edit', 'npx shedcloud deploy my-app', 'npx shedcloud share my-app --add sam@example.com'])}
    <p class="sh-mute" style="margin-top:14px">Building it yourself? The <a href="${REPO}/blob/main/docs/sdk.md">SDK reference</a> covers sign-in, roles, data and live updates.</p></div>
</section>

<section>
  <div class="section-head"><h2>What every app gets</h2><span class="sh-label">No backend to write</span></div>
  <table class="sh-ledger parts">
    <colgroup><col class="c-no"><col class="c-part"><col><col class="c-code"></colgroup>
    <thead><tr><th>No.</th><th>Part</th><th>What it does</th><th>In your code</th></tr></thead>
    <tbody>
      <tr><td>01</td><td>Address</td><td>Its own subdomain, so no app can read another's sessions or data.</td><td><code>standup.${esc(cfg.baseHost)}</code></td></tr>
      <tr><td>02</td><td>Sign-in</td><td>Email links, no passwords. The app is told who is using it.</td><td><code>shed.me()</code></td></tr>
      <tr><td>03</td><td>Sharing</td><td>Viewer, editor or owner, per person, for your company, or for anyone with the link.</td><td><code>shed share</code></td></tr>
      <tr><td>04</td><td>Data</td><td>A shared store per app. Editors write, viewers read.</td><td><code>shed.db('notes').add()</code></td></tr>
      <tr><td>05</td><td>Live</td><td>Every open tab updates the moment anyone changes something.</td><td><code>.subscribe(render)</code></td></tr>
      <tr><td>06</td><td>Versions</td><td>Every deploy is kept. Rolling back takes a second and keeps the data.</td><td><code>shed rollback</code></td></tr>
      <tr><td>07</td><td>Agents</td><td>An MCP server, so the agent that wrote the app can ship and share it.</td><td><code>shed mcp</code></td></tr>
    </tbody>
  </table>
</section>

<section class="agent" id="agents">
  <div>
    <span class="kicker">For agents</span>
    <h2 class="big">Your agent can ship it, too.</h2>
    <p class="body" style="margin-top:18px">Add Shed as an MCP server and your agent gets deploy and share tools, plus the SDK in its instructions. Ask for a tool; get back a link.</p>
    <div style="margin-top:24px">${cmd(['claude mcp add shed -- npx shedcloud mcp'])}</div>
  </div>
  <div class="log" aria-label="Example agent session">
    <div><span class="who"><span class="sh-tape is-ghost">You</span></span><span class="say">Build a retro board for the design team and share it with them.</span></div>
    <div><span class="who"><span class="sh-tape">Agent</span></span><span class="tool">wrote <b>retro/index.html</b> · 146 lines</span></div>
    <div><span class="who"><span class="sh-tape">Agent</span></span><span class="tool"><b>shed_deploy</b>(folder: "retro") → retro v1</span></div>
    <div><span class="who"><span class="sh-tape">Agent</span></span><span class="tool"><b>shed_share</b>(app: "retro", add: design team, role: editor)</span></div>
    <div><span class="who"><span class="sh-tape is-signal">Shed</span></span><span class="say">retro.${esc(cfg.baseHost.replace(/:\d+$/, ''))} is live. 5 people can edit.</span></div>
  </div>
</section>

<section id="security">
  <span class="kicker">Security</span>
  <h2 class="big">Built to pass the security review, not to go around it.</h2>
  <div class="safe">
    <div><h3>One origin per app</h3><p>Each app runs on its own subdomain. No app can read another's cookies, sessions or data.</p></div>
    <div><h3>No server code to attack</h3><p>Apps are static pages plus Shed's data API. Nothing you share runs on the server.</p></div>
    <div><h3>You decide who publishes</h3><p>Limit publishing to your people. Anyone an app is shared with can still open it.</p></div>
    <div><h3>Open source</h3><p>Read every line, or run it inside your own cloud. AGPL-3.0, with an MIT-licensed SDK.</p></div>
  </div>
  <p class="body limits"><b>What it doesn't do.</b> An app's code runs in the visitor's browser like any web page, so it can call other sites, and anyone who can edit an app's data can change all of it. Treat an app like a shared doc from its author: open the ones you trust, and give edit access to people, not links.</p>
</section>

<section id="self-host">
  <span class="kicker">Run it your way</span>
  <h2 class="big">Your cloud or ours.</h2>
  <div class="run">
    <div><h3>Self-host</h3><p>One Node process and one SQLite file. Runs anywhere Docker does, for a few dollars a month. The <a href="${REPO}/blob/main/docs/self-host.md">self-host guide</a> covers DNS, TLS, email, who can publish, backups and upgrades.</p>
      ${cmd(['git clone https://github.com/emergentai/shed && cd shed', 'docker build -t shed .', 'docker run -p 8080:8080 -v shed:/data \\', '    -e SHED_BASE_URL=https://shed.example.com shed'])}</div>
    <div><h3>Shed Cloud</h3><p>We host it, update it and keep it backed up, so your team only ever deploys. Now in private beta.</p>
      <a class="sh-btn is-quiet" href="https://emergentai.ca">Talk to EmergentAI</a></div>
  </div>
</section>
</div>`;

  const band = `<div class="band"><div class="sh-frame">
  <h2>Small software deserves a home.</h2>
  <div class="ctas"><a class="sh-btn" href="#start">Deploy your first app</a><a class="sh-btn is-quiet" href="${REPO}">View on GitHub</a></div>
</div></div>`;

  return layout('A cloud for small software', body, null, {
    after: band,
    description: 'Shed hosts the small tools your team builds with agents: one command gives a folder an address, sign-in, a database and a share button.',
    head: `<style>${CSS}</style>`,
    nav: [['#start', 'How it works'], ['#agents', 'Agents'], ['#security', 'Security'], ['#self-host', 'Self-host'], [REPO, 'GitHub']],
  });
}
