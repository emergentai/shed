// The getting-started page (/start). Most people arrive with a coding
// agent open, so the first thing /start offers is one sentence to say to it.
import { esc, layout, server, siteNav } from './pages.js';
import { planNames, FREE_DEFAULTS } from './plans.js';
import { LANDING_CSS } from './landing-css.js';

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
