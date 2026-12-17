// /use-cases: every job we have a live demo for, and a page for each at /use-cases/<slug>.
// Shed Cloud's public site only (SHED_SITE=on): the demos live on its apps domain.
import { esc, layout, siteNav } from './pages.js';
import { LANDING_CSS } from './home.js';
import { promptBox, PROMPT_CSS } from './onboard.js';
import { GROUPS, USE_CASES, useCase } from './usecases-data.js';

const CSS = `${LANDING_CSS}${PROMPT_CSS}
.uc-hero { padding: 64px 0 0; overflow: hidden } .uc-hero h1 { font-size: clamp(42px, 7.6vw, 112px); line-height: .92; letter-spacing: -.045em; max-width: 13ch; text-wrap: balance }
.uc-hero .sub { max-width: 50ch; font-size: clamp(18px, 1.6vw, 21px) } .uc-hero .ctas { margin-top: 30px }
.uc-fan { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 16px; margin-top: 56px; height: 300px; overflow: hidden }
.uc-fan > div { display: grid; gap: 16px; align-content: start } .uc-fan > div:nth-child(odd) { margin-top: 34px } .uc-fan > div:nth-child(3) { margin-top: 0 }
.uc-fan img { display: block; width: 100%; height: auto; border: 2px solid #15140f }
@media (max-width: 760px) { .uc-fan { grid-template-columns: repeat(3, minmax(0, 1fr)); height: 200px; gap: 10px } .uc-fan > div { gap: 10px } .uc-fan > div:nth-child(n+4) { display: none } }
.uc-nav { position: sticky; top: 0; z-index: 5; background: var(--paper); border-bottom: 2px solid var(--ink) } .uc-nav .w { display: flex; gap: 26px; overflow-x: auto; white-space: nowrap; scrollbar-width: none }
.uc-nav a { padding: 18px 0; font-weight: 650; text-decoration: none } .uc-nav a:hover { background: none; color: inherit; text-decoration: underline }
.uc-group { padding: 104px 0 0; scroll-margin-top: 20px } .uc-group:last-of-type { padding-bottom: 128px } @media (max-width: 760px) { .uc-group { padding-top: 68px } }
.uc-lead { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); margin-top: 44px; text-decoration: none; background: var(--paper-2) } .uc-lead:hover { background: var(--paper-2); color: inherit } .uc-lead:hover h3 { text-decoration: underline }
.uc-lead img { display: block; width: 100%; height: 100%; aspect-ratio: 16 / 10; object-fit: cover; object-position: top } .uc-lead .tx { padding: 36px; display: flex; flex-direction: column } .home .uc-lead h3 { font-size: clamp(28px, 2.8vw, 40px); line-height: 1.02 } .uc-lead p { font-size: 18px !important } .uc-lead .more { margin-top: auto; padding-top: 24px; font-weight: 650; text-decoration: underline; text-underline-offset: 4px }
@media (max-width: 860px) { .uc-lead { grid-template-columns: 1fr } .uc-lead .tx { padding: 24px 20px 28px } }
.uc-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 36px 24px; margin-top: 28px } @media (max-width: 860px) { .uc-row { grid-template-columns: 1fr } }
.uc-own { background: #f2c200; color: #15140f; padding: 28px; display: flex; flex-direction: column; align-items: flex-start; gap: 12px } .uc-own p { color: #39331d !important; margin: 0 !important } .uc-own .sh-btn { margin-top: auto; background: #15140f; color: #f2c200; border-color: #15140f }
/* One use case */
.uc-top { padding: 40px 0 0; background: linear-gradient(#f2c200 calc(100% - 230px), var(--under) 0) } .uc-top h1 { font-size: clamp(40px, 6.2vw, 92px); line-height: .94; letter-spacing: -.04em; max-width: 14ch; margin-top: 24px; text-wrap: balance }
.uc-top .crumb { font: 500 13px/1.3 var(--mono) } .uc-top .sub { max-width: 46ch; font-size: clamp(18px, 1.6vw, 21px) } .uc-top .ctas { margin-top: 30px } .uc-top .stage { margin-top: 52px } @media (max-width: 860px) { .uc-top { background: linear-gradient(#f2c200 calc(100% - 180px), var(--under) 0) } }
.uc-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 52px } @media (max-width: 860px) { .uc-two { grid-template-columns: 1fr } }
.uc-two > div { background: var(--paper-2); padding: 32px; display: flex; flex-direction: column; gap: 18px } .uc-two .prompt { box-shadow: none } .uc-two .prompt p { font: 600 18px/1.4 var(--sans) !important; color: var(--ink) !important } .uc-two h3 + p { margin: -8px 0 0 !important } .uc-two .ctas { margin-top: auto }
@media (max-width: 560px) { .uc-two > div { padding: 24px 18px } }
`;

const shot = (x, lazy = true) => `<img src="/_shed/demos/${x.demo}.jpg" alt="${esc(x.alt)}" width="1280" height="800"${lazy ? ' loading="lazy" decoding="async"' : ''}>`;
/** A small card: picture, what it replaces, name. Shared with the landing page. */
export const useCard = (x) => `<a class="uc-card" href="/use-cases/${x.slug}"><div class="pic">${shot(x)}</div><h3>${esc(x.name)}</h3><p>${esc(x.line)}</p><span class="was">Instead of ${esc(x.was)}</span></a>`;

const demoUrl = (cfg, x) => `https://demo.${cfg.appsHost || cfg.baseHost}/${x.demo}/`;
const inClaude = (text) => `https://claude.ai/new?q=${encodeURIComponent(text)}`;
const closing = (h, p) => `<div class="last sun" style="padding-bottom:120px"><div class="w"><h2>${h}</h2><p class="sub">${p}</p><div class="ctas"><a class="sh-btn" href="/start">Start free</a><a class="sh-btn is-quiet" href="/connect">Connect Claude or ChatGPT</a></div></div></div>`;

export function useCases(cfg, user) {
  const pick = (s) => USE_CASES.find((x) => x.demo === s);
  const fan = [['crm', 'till'], ['dispatch', 'canvas'], ['proposal', 'metrics'], ['planner', 'clinic'], ['issues', 'portal']];
  const body = `<div class="home">
<div class="uc-hero sun"><div class="w">
  <h1>Build the app you’d normally pay for.</h1>
  <p class="sub">${USE_CASES.length} working apps, from a full CRM to a Friday lunch order. Every one was made with an AI and runs on Shed. Open one and use it, then make it yours in a sentence.</p>
  <div class="ctas"><a class="sh-btn" href="/start">Start free</a></div>
  <div class="uc-fan" aria-hidden="true">${fan.map((c) => `<div>${c.map((s) => `<img src="/_shed/demos/${pick(s).demo}.jpg" alt="" width="1280" height="800">`).join('')}</div>`).join('')}</div>
</div></div>
<nav class="uc-nav" aria-label="Kinds of use case"><div class="w">${GROUPS.map((g) => `<a href="#${g.id}">${esc(g.name)}</a>`).join('')}</div></nav>
<div class="w">${GROUPS.map((g, i) => {
    const [first, ...rest] = USE_CASES.filter((x) => x.group === g.id);
    return `<section class="uc-group" id="${g.id}"><h2>${esc(g.title)}</h2><p class="sub">${esc(g.text)}</p>
  <a class="uc-lead" href="/use-cases/${first.slug}">${shot(first, i > 0)}<div class="tx"><h3>${esc(first.name)}</h3><p>${esc(first.line)}</p><span class="was">Instead of ${esc(first.was)}</span><span class="more">See how it works</span></div></a>
  <div class="uc-row">${rest.map(useCard).join('')}${rest.length % 3 ? `<div class="uc-own"><h3>Something else?</h3><p>If you can describe it, your AI can make it. Tell it what you need, then say “put this on Shed”.</p><a class="sh-btn" href="/start">Make your own</a></div>` : ''}</div></section>`;
  }).join('')}</div>
${closing('What will you stop paying for?', 'Describe the app you wish you had. Your AI builds it, and Shed puts it online.')}
</div>`;
  return layout('Use cases', body, user, { head: `<style>${CSS}</style>`, nav: siteNav(cfg), description: `${USE_CASES.length} live apps you can open, copy and make your own: a CRM, a project tracker, a help desk, a client portal, a shop till, a clinic diary and more.` });
}

export function useCasePage(cfg, user, slug) {
  const x = useCase(slug);
  if (!x) return null;
  const g = GROUPS.find((y) => y.id === x.group);
  const url = demoUrl(cfg, x);
  const copy = `Make me a copy of ${url} in my Shed.`;
  const near = USE_CASES.filter((y) => y.group === x.group && y !== x).slice(0, 3);
  const body = `<div class="home">
<div class="uc-top sun"><div class="w">
  <span class="crumb"><a href="/use-cases">Use cases</a> / <a href="/use-cases#${g.id}">${esc(g.name)}</a></span>
  <h1>${esc(x.head)}</h1>
  <p class="sub">${esc(x.line)} Use it instead of ${esc(x.was)}.</p>
  <div class="ctas"><a class="sh-btn" href="#yours">Make it yours</a><a class="sh-btn is-quiet" href="${esc(url)}" target="_blank" rel="noopener">Try the live app</a></div>
  <div class="stage"><div class="win"><div class="bar"><i></i><span class="url">${esc(url.replace(/^https:\/\/|\/$/g, ''))}</span><a href="${esc(url)}" target="_blank" rel="noopener">Open it live ↗</a></div>${shot(x, false)}</div>
    <div class="say"><b>You, in any chat</b><p>${esc(x.say)}</p></div></div>
</div></div>
<section class="band"><div class="w">
  <h2>${esc(x.name)}, the easy way.</h2>
  <div class="steps" style="margin-top:44px">${x.points.map(([h, p]) => `<div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div>
</div></section>
<section class="band" id="yours" style="padding-top:0"><div class="w">
  <h2>Make it yours.</h2>
  <p class="sub">You need Shed connected to your AI. <a href="/connect">Connect it once</a>, then say either of these.</p>
  <div class="uc-two">
    <div><h3>Start from this one</h3><p>You get your own copy at your own link, private until you share it. Then ask for changes.</p>${promptBox(copy, 'Say')}<div class="ctas"><a class="sh-btn" href="${esc(inClaude(copy))}" target="_blank" rel="noopener">Open in Claude</a></div></div>
    <div><h3>Or describe your own</h3><p>Change the details to match how you work. Your AI writes the app and puts it online.</p>${promptBox(x.say, 'Say')}<div class="ctas"><a class="sh-btn is-quiet" href="${esc(inClaude(x.say))}" target="_blank" rel="noopener">Open in Claude</a></div></div>
  </div>
</div></section>
<section class="band" style="padding-top:0"><div class="w">
  <div class="split-head"><h2>More for ${esc(g.name.charAt(0).toLowerCase() + g.name.slice(1))}.</h2><a class="sh-btn is-quiet" href="/use-cases">All use cases</a></div>
  <div class="uc-row" style="margin-top:44px">${near.map(useCard).join('')}</div>
</div></section>
${closing('Online in about two minutes.', 'Start with three apps for free. No card needed.')}
</div>`;
  return layout(`${x.name}`, body, user, { head: `<style>${CSS}</style>`, nav: siteNav(cfg), description: `${x.line} Open the live app, copy it, and make it your own on Shed.` });
}
