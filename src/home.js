// The landing page. Same kit as the rest of Shed. Few words: each section says one thing.
import { esc, layout, siteNav } from './pages.js';
import { FREE_DEFAULTS } from './plans.js';

const CSS = `
.home section { margin-top: 140px }
.home h2.big { font-size: clamp(30px, 3.6vw, 48px); line-height: 1.02; font-stretch: 120%; letter-spacing: -.02em; max-width: 26ch; text-wrap: balance }
.home .kicker { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute); margin-bottom: 16px; display: block }

/* Hero: one idea, centered, with the product below it */
.home .hero { text-align: center; padding: 88px 0 0; max-width: none }
.hero h1 { font-size: clamp(44px, 6.4vw, 92px); line-height: .94; letter-spacing: -.035em; font-stretch: 122%; margin: 18px auto 0; max-width: 14ch }
.hero .lead { font-size: 20px; line-height: 1.45; color: var(--ink-2); max-width: 36ch; margin: 26px auto 0 }
.hero .ctas { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; margin-top: 34px }
.hero .kicker { margin: 0 }

/* The product, as one still frame: a chat on the left, the app it made on the right */
.frame { margin: 72px auto 0; max-width: 1040px; border: 2px solid var(--ink); display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); text-align: left; background: var(--paper) }
.frame .chat { padding: 28px; border-right: 2px solid var(--ink); display: flex; flex-direction: column; gap: 16px; justify-content: center; background: var(--paper-2) }
.msg { max-width: 30ch; padding: 12px 14px; font-size: 16px; line-height: 1.45 }
.msg.you { align-self: flex-end; background: var(--ink); color: var(--paper) }
.msg.ai { border: 1.5px solid var(--ink); background: var(--paper) }
.msg .who { display: block; font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; opacity: .65; margin-bottom: 6px }
.msg b { font-weight: 650 }
.app .bar { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1.5px solid var(--hair); font: 400 13px/1 var(--mono); color: var(--mute) }
.app .bar .url { flex: 1; padding: 7px 10px; background: var(--paper-2) }
.app .in { padding: 22px 24px 26px }
.app .top { display: flex; justify-content: space-between; align-items: center; gap: 12px }
.app h3 { font-size: 24px; font-stretch: 115% }
.chip { font: 500 12px/1 var(--mono); padding: 6px 8px; border: 1.5px solid var(--ink) }
.chip .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #2f9e44; margin-right: 6px; vertical-align: 1px }
.app ul { list-style: none; margin: 18px 0 0; padding: 0; border-top: 1.5px solid var(--ink) }
.app li { display: flex; justify-content: space-between; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--hair); font-size: 15.5px }
.app li span:last-child { color: var(--mute); font: 400 13px/1.6 var(--mono) }
.app li.new span:first-child { background: var(--signal); color: #15140f; padding: 0 4px }
@media (prefers-reduced-motion: no-preference) {
  .frame .msg, .app li { animation: rise .6s cubic-bezier(.2,.7,.2,1) both }
  .msg.ai { animation-delay: .5s } .app li:nth-child(1) { animation-delay: .8s } .app li:nth-child(2) { animation-delay: .9s } .app li:nth-child(3) { animation-delay: 1.4s }
}
@keyframes rise { from { opacity: 0; transform: translateY(8px) } }
@media (max-width: 860px) { .hero { padding-top: 40px } .frame { grid-template-columns: 1fr } .frame .chat { border-right: 0; border-bottom: 2px solid var(--ink) } }

/* Steps and grids: a title and a few words each */
.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 2px solid var(--ink); margin-top: 36px }
.grid > div { padding: 24px 24px 28px 0; border-bottom: 1px solid var(--hair) }
.grid > div:not(:nth-child(3n+1)) { padding-left: 24px; border-left: 1px solid var(--hair) }
.grid h3 { font-size: 21px; font-stretch: 112% } .grid p { color: var(--ink-2); margin: 8px 0 0 }
.grid .n { font: 800 44px/1 var(--sans); font-stretch: 125%; letter-spacing: -.03em; display: block; margin-bottom: 16px }
.grid .ex { margin-top: 14px; padding-left: 10px; border-left: 3px solid var(--ink); font-size: 15px; color: var(--ink) }
.grid .ex b { display: block; font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute); margin-bottom: 5px }
@media (max-width: 860px) { .grid { grid-template-columns: 1fr } .grid > div:not(:nth-child(3n+1)) { padding-left: 0; border-left: 0 } }

.cmp-wrap { overflow-x: auto; margin-top: 36px; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
.cmp { width: 100%; border-collapse: collapse; min-width: 640px }
.cmp th, .cmp td { text-align: left; padding: 14px 16px 14px 0; border-bottom: 1px solid var(--hair); font-size: 15.5px }
.cmp thead th { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--mute) }
.cmp tbody th { font-weight: 650; width: 28% } .cmp td { color: var(--ink-2) } .cmp .us { color: var(--ink); font-weight: 650 }
.cmp tbody tr:last-child > * { border-bottom: 0 }

.end { text-align: center; padding: 120px 0 40px }
.end h2.big { margin: 0 auto }
.end .ctas { display: flex; gap: 14px; justify-content: center; margin-top: 30px }
`;

// Facts we can stand behind; anything we couldn't confirm says so. From each product's help pages, December 2026.
const COMPARE = [
  ['Guests need', 'An email address', 'A Claude account', 'A ChatGPT account'],
  ['Guests can edit data', 'Yes', 'View only', 'View only'],
  ['Database', 'One per app', 'Key-value storage', 'One per site'],
  ['Apps share data', 'Yes', 'Not that we found', 'Not that we found'],
  ['Your AI sees visitor errors', 'Yes', 'Not that we found', 'Not that we found'],
  ['Undo for data', 'Yes, 30 days', 'Not that we found', 'Not that we found'],
  ['Works with', 'Any AI', 'Claude', 'ChatGPT'],
  ['Open source', 'Yes', 'No', 'No'],
];

export function home(cfg) {
  const host = (cfg.appsHost || cfg.baseHost).replace(/:\d+$/, '');
  const f = cfg.freePlan || FREE_DEFAULTS;
  const grid = (items) => `<div class="grid">${items.map(([h, p, ex]) => `<div><h3>${h}</h3>${p ? `<p>${p}</p>` : ''}${ex || ''}</div>`).join('')}</div>`;
  const ex = (you, ai) => `<div class="ex"><b>You</b>${you}</div><div class="ex"><b>Your AI</b>${ai}</div>`;
  const body = `<div class="home">
<div class="hero">
  <span class="kicker">The open alternative to Claude artifacts and ChatGPT Sites</span>
  <h1>Your AI built it. Shed puts it online.</h1>
  <p class="lead">A real link with sign-in, a database and sharing. From any chat, in one sentence.</p>
  <div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/connect">Connect Claude or ChatGPT</a></div>
  <div class="frame" role="img" aria-label="A chat puts a standup app on Shed and shares it with a team of four">
    <div class="chat">
      <div class="msg you"><span class="who">You</span>Put this on Shed and share it with my team.</div>
      <div class="msg ai"><span class="who">Claude</span>Done. It’s live at <b>standup.${esc(host)}</b> and your team can edit it.</div>
    </div>
    <div class="app">
      <div class="bar"><span>●●●</span><span class="url">standup.${esc(host)}</span></div>
      <div class="in">
        <div class="top"><h3>Standup</h3><span class="chip"><span class="dot"></span>4 people</span></div>
        <ul><li><span>Shipped the login fix</span><span>ana</span></li><li><span>Demo for Acme at 3pm</span><span>sam</span></li><li class="new"><span>Reviewing the PR</span><span>you · now</span></li></ul>
      </div>
    </div>
  </div>
</div>

<section>
  <span class="kicker">How it works</span>
  <h2 class="big">One sentence. A real app.</h2>
  <div class="grid">
    <div><span class="n">01</span><h3>Build it in any AI.</h3></div>
    <div><span class="n">02</span><h3>Say “put this on Shed”.</h3></div>
    <div><span class="n">03</span><h3>Send the link.</h3></div>
  </div>
</section>

<section>
  <span class="kicker">Included</span>
  <h2 class="big">Everything an app needs.</h2>
  ${grid([['Sign-in', 'Email, Google or passkey.'], ['A database', 'One per app. Live everywhere.'], ['Sharing', 'Like a Google Doc.'],
    ['Uploads', 'Photos, PDFs, receipts.'], ['Versions', 'Roll back in one click.'], ['Connected apps', 'Two apps, one set of data.']])}
</section>

<section>
  <span class="kicker">After you publish</span>
  <h2 class="big">Your AI keeps working on it.</h2>
  ${grid([['Sees what broke', '', ex('Sam says it’s broken.', 'Line 142 failed on Safari. Fixed.')],
    ['Knows the numbers', '', ex('How many signed up?', '47: Design 18, Sales 16, Ops 13.')],
    ['Undoes mistakes', '', ex('Undo that import.', 'Removed 120 entries. Back as it was.')]])}
</section>

<section>
  <span class="kicker">Compare</span>
  <h2 class="big">Built in a chat. Not stuck in one.</h2>
  <div class="cmp-wrap"><table class="cmp">
    <thead><tr><th></th><th class="us">Shed</th><th>Claude artifacts</th><th>ChatGPT Sites</th></tr></thead>
    <tbody>${COMPARE.map(([k, a, b, c]) => `<tr><th scope="row">${esc(k)}</th><td class="us">${esc(a)}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody>
  </table></div>
  <p class="sh-mute" style="margin-top:12px;font-size:13px">From each product’s help pages, December 2026.</p>
</section>

<div class="end">
  <h2 class="big">${cfg.freePlan ? `Free for ${f.apps} apps. No card.` : 'Free and open source.'}</h2>
  <div class="ctas"><a class="sh-btn" href="/start">Start free</a>${cfg.site ? '<a class="sh-btn is-quiet" href="/pricing">Pricing</a>' : ''}</div>
</div>
</div>`;
  return layout('The open alternative to Claude artifacts and ChatGPT Sites', body, null, {
    head: `<style>${CSS}</style>`, wide: true, nav: siteNav(cfg),
    description: 'Your AI built it. Shed puts it online: a real link with sign-in, a database and sharing, from any chat.',
  });
}
