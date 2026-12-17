// Server-rendered pages for the platform host. No build step, no framework.
// The look lives in sdk/kit.css (served at /_shed/kit.css); this file only adds page layout.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const REPO = 'https://github.com/emergentai/shed';

// A lean-to shed: one sloping roof, a plank wall, a door. Not a house icon.
const MARK = `<svg viewBox="0 0 28 26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="miter" stroke-linecap="square">
<path d="M2 11.5 26 4"/><path d="M5 10.6V24h18V5.5"/><path d="M5 24h18"/><rect x="9" y="15.5" width="5" height="8.5" fill="currentColor" stroke="none"/><path d="M17 14.5h3" stroke-width="2"/></svg>`;

const PAGE_CSS = `
.view-as { position: sticky; top: 0; z-index: 50; display: flex; gap: 12px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 8px 16px; background: var(--signal, #f2c200); color: #12110d; font-size: 14px }
.view-as form { margin: 0 }
body { min-height: 100vh; display: flex; flex-direction: column }
main { flex: 1 0 auto; width: 100% }
.page { padding-top: 56px }
@media (max-width: 720px) { .page { padding-top: 32px } }
.split { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 56px; align-items: start }
.split.is-even { grid-template-columns: 1fr 1fr }
.narrow { max-width: 600px }
.narrow h1 + p, .narrow .lead { margin-top: 18px }
.facts { margin-top: 28px } .facts td:first-child { width: 110px; font: 500 11.5px/1.9 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute) }
@media (max-width: 860px) { .split, .split.is-even { grid-template-columns: 1fr; gap: 28px } }
.row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center }
.stack > * + * { margin-top: 14px }
.lead { font-size: 19px; line-height: 1.45; color: var(--ink-2); max-width: 46ch }
.h-msg { font-size: clamp(34px, 4.6vw, 56px) }
.section { margin-top: 88px }
.section-head { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; margin-bottom: 18px }
.who { display: flex; align-items: center; gap: 14px }
.who form { margin: 0 }
.sh-frame.is-wide { max-width: 1440px }
.skip { position: absolute; left: -999px; top: 8px; z-index: 10; background: var(--signal); color: #15140f; padding: 8px 12px } .skip:focus { left: 8px }
.linkish { all: unset; cursor: pointer; text-decoration: underline; text-underline-offset: 3px } .linkish:focus-visible { outline: 2px solid var(--signal); outline-offset: 2px }
.device-code { font-size: 34px; font-weight: 600; letter-spacing: .12em; margin: 18px 0 6px; padding: 14px 18px; border: 2px solid var(--ink); display: inline-block }
.google-row { display: flex; align-items: center; gap: 16px; margin-top: 22px; padding-top: 22px; border-top: 1px solid var(--hair) }
.google { display: inline-flex; align-items: center; gap: 10px }
.form-error { margin: 14px 0; max-width: none; padding: 12px 14px; border-left: 3px solid var(--signal); background: var(--paper-2); font-weight: 600 }
/* In a form laid out as a stack, the stack spaces the error: none above when it leads the form, 14px from whatever is next to it. */
.stack > .form-error { margin: 0 }
.stack > :not([type=hidden]) + .form-error, .stack > .form-error + * { margin-top: 14px }
.top-nav { display: flex; gap: 26px; margin-left: auto; margin-right: 22px; font: 500 14px/1 var(--sans) } .top-nav a { text-decoration: none } .top-nav a:hover { text-decoration: underline; background: none; color: inherit }
@media (max-width: 860px) { .top-nav { display: none } }
@media (max-width: 560px) { .who .sh-mono { display: none } }
.top-end { display: flex; align-items: center; gap: 14px }
.top-nav + .top-end { margin-left: 0 } .sh-mark + .top-end { margin-left: auto }
.theme-btn { padding: 7px 10px; font: 500 11.5px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; background: transparent; color: var(--ink); border-color: var(--hair) }
.theme-btn svg { width: 15px; height: 15px; flex: none }
@media (max-width: 560px) { .theme-btn span { display: none } }

/* Feedback */
.kinds { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; border: 0; padding: 0; margin: 0 }
.kinds legend { font: 500 11.5px/1.2 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute); padding: 0; margin-bottom: 6px }
.kinds label { display: flex; align-items: flex-start; gap: 10px; padding: 14px; border: 1.5px solid var(--hair); cursor: pointer; text-transform: none; letter-spacing: 0; font: 400 14px/1.35 var(--sans); color: var(--ink-2) }
.kinds label b { display: block; font: 700 16px/1.2 var(--sans); font-stretch: 108%; color: var(--ink); margin-bottom: 4px }
.kinds input { width: auto; margin: 2px 0 0; accent-color: var(--ink) }
.kinds label:has(input:checked) { border-color: var(--ink); box-shadow: inset 0 0 0 1px var(--ink) }
.kinds label:has(input:focus-visible) { outline: 3px solid var(--signal); outline-offset: 2px }
@media (max-width: 640px) { .kinds { grid-template-columns: 1fr } }
textarea { width: 100%; min-height: 180px; resize: vertical; line-height: 1.45 }
.hp { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden }

/* Home */
.hero { max-width: 900px; padding: 40px 0 8px }
.hero .lead { margin-top: 26px; max-width: 40ch }
.parts { table-layout: fixed }
.parts col.c-no { width: 64px } .parts col.c-part { width: 170px } .parts col.c-code { width: 270px }
.parts td { padding-top: 18px; padding-bottom: 18px; vertical-align: baseline }
.parts td:nth-child(1) { font: 500 13px/1 var(--mono); color: var(--mute) }
.parts td:nth-child(2) { font-weight: 700; font-stretch: 110%; font-size: 17px }
.parts td:nth-child(3) { color: var(--ink-2); padding-right: 32px }
.parts td:nth-child(4) code { font-size: 13px; padding: 3px 7px; white-space: nowrap; display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom }
.parts tbody tr:hover td { background: var(--paper-2) }
@media (max-width: 860px) { .parts col.c-code, .parts th:nth-child(4), .parts td:nth-child(4) { display: none } }
@media (max-width: 600px) {
  .parts thead, .parts colgroup { display: none }
  .parts tr { display: grid; grid-template-columns: 40px 1fr; padding: 14px 0; border-bottom: 1px solid var(--hair) } .parts tr:last-child { border: 0 }
  .parts td { padding: 0 !important; border: 0 !important }
  .parts td:nth-child(3) { grid-column: 2; margin-top: 4px }
}


/* Dashboard */
#apps { margin-top: 36px }
.group + .group { margin-top: 64px }
.group-head { display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 12px 24px; margin-bottom: 16px }
.group-head h2 { font-size: 26px; overflow-wrap: anywhere }
.group-head h2 .sh-label { display: block; margin-bottom: 10px }
.group-meta { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-top: 8px; font: 400 13px/1.5 var(--mono); color: var(--mute) }
.group-meta a { color: var(--ink) }
.group-empty { padding: 20px 18px; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); color: var(--ink-2) }
.apps { table-layout: fixed }
.apps td { vertical-align: middle }
.apps col.c-app { width: 32% } .apps col.c-access { width: 34% } .apps col.c-ver { width: 14% } .apps col.c-you { width: 10% } .apps col.c-act { width: 10% }
.apps .ver { font: 400 14px/1.3 var(--mono) } .apps .ver span { color: var(--mute) }
.apps .name, .apps .addr { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.apps .name { font-weight: 700; font-stretch: 110%; font-size: 17px }
.apps .addr { font-family: var(--mono); font-size: 13px; color: var(--mute); text-decoration: none }
.apps .addr:hover { color: #15140f }
.apps .access { font-size: 14px; color: var(--ink-2) }
.apps .access-m { display: none }
.inv { display: flex; gap: 8px; align-items: center; font-size: 14px; color: var(--ink-2); margin-top: 10px; text-transform: none; letter-spacing: 0; font-weight: 400 }
.inv input { width: auto; margin: 0 }
button.is-danger.is-quiet { color: var(--stop); border-color: var(--stop) }
button.is-danger.is-quiet:hover { background: var(--stop); color: #fff }
.apps tr.is-link { cursor: pointer }
.apps tr.is-link:hover td { background: var(--paper-2) }
.apps a.name { color: inherit; text-decoration: none } .apps a.name:hover { text-decoration: underline; background: none; color: inherit }
/* Inset every row, so text never touches the edge of a hovered row's shaded band. */
.apps th:first-child, .apps td:first-child { padding-left: 18px } .apps th:last-child, .apps td:last-child { padding-right: 18px }
.people > div { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--hair) }
.people .sh-mono { overflow: hidden; text-overflow: ellipsis }
.people select { padding: 6px 28px 6px 8px; font-size: 14px }
.add { display: grid; grid-template-columns: 1fr auto auto; gap: 8px }
@media (max-width: 720px) { .apps .access-m { display: block; font-size: 13px; color: var(--ink-2); margin-top: 4px; white-space: normal } .add { grid-template-columns: 1fr } .apps .name, .apps .addr { white-space: normal; overflow-wrap: anywhere } .apps col.c-access, .apps col.c-ver, .apps th:nth-child(2), .apps td:nth-child(2), .apps th:nth-child(3), .apps td:nth-child(3) { display: none } .apps col.c-app { width: 50% } .apps col.c-you { width: 24% } .apps col.c-act { width: 26% } .apps th:first-child, .apps td:first-child { padding-left: 12px } .apps th:last-child, .apps td:last-child { padding-right: 12px } }
.entries + .entries { margin-top: 26px }
.empty { padding: 34px 0; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink) }
`;

// Light, dark, or whatever the system says (the default). The choice is kept in this browser.
const THEME_BTN = `<button type="button" class="theme-btn" data-theme-toggle hidden aria-label="Colour theme: follows your system. Change theme"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor"/></svg><span>Auto</span></button>`;
const THEME_JS = `(() => {
  const b = document.querySelector('[data-theme-toggle]'); if (!b) return;
  const root = document.documentElement, order = ['auto', 'light', 'dark'], text = { auto: 'Auto', light: 'Light', dark: 'Dark' };
  const say = { auto: 'follows your system', light: 'light', dark: 'dark' };
  const show = (t) => { b.querySelector('span').textContent = text[t]; b.setAttribute('aria-label', 'Colour theme: ' + say[t] + '. Change theme'); b.title = 'Theme: ' + say[t] + ' (click to change)'; };
  b.hidden = false; show(root.dataset.theme || 'auto');
  b.addEventListener('click', () => {
    const t = order[(order.indexOf(root.dataset.theme || 'auto') + 1) % order.length];
    if (t === 'auto') delete root.dataset.theme; else root.dataset.theme = t;
    try { t === 'auto' ? localStorage.removeItem('shed-theme') : localStorage.setItem('shed-theme', t); } catch {}
    show(t);
  });
})();`;

export function layout(title, body, user, opts = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — Shed</title>${opts.description ? `<meta name="description" content="${esc(opts.description)}">` : ''}${opts.head || ''}
<link rel="icon" href="/_shed/favicon.svg" type="image/svg+xml"><link rel="icon" href="/_shed/favicon.ico" sizes="48x48"><link rel="apple-touch-icon" href="/_shed/apple-touch-icon.png">
<meta name="theme-color" content="#f4f4f0" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#12110d" media="(prefers-color-scheme: dark)">
<script>try { const t = localStorage.getItem('shed-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch {}</script>
<link rel="preload" href="/_shed/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/_shed/kit.css"><style>${PAGE_CSS}</style></head><body>
<a class="skip" href="#main">Skip to content</a>${user?.readOnly ? `<div class="view-as" role="status"><span>Viewing as <b>${esc(user.email)}</b>, read only. Nothing you do here changes anything.</span><form method="post" action="/admin/view-as/stop"><button class="is-small">Stop viewing</button></form></div>` : ''}<header class="sh-top"><div class="sh-frame${opts.wide ? ' is-wide' : ''}"><a class="sh-mark" href="${esc(opts.home || '/')}">${MARK}shed</a>
${opts.nav ? `<nav class="top-nav">${opts.nav.map(([h, l]) => `<a href="${h}">${l}</a>`).join('')}</nav>` : ''}<div class="top-end">${THEME_BTN}${opts.home || opts.signingIn ? '' : user ? `<div class="who"><a class="sh-mono sh-mute" href="/account" title="Your account and passkeys">${esc(user.email)}</a><form method="post" action="/logout"><button class="is-quiet is-small">Sign out</button></form></div>`
    : '<a class="sh-btn is-quiet is-small" href="/login" style="padding:8px 12px;font-size:14px">Sign in</a>'}</div>
</div></header>
<main id="main" class="sh-frame page${opts.wide ? ' is-wide' : ''}">${body}</main>${opts.after || ''}
<footer class="sh-foot"><div class="sh-frame${opts.wide ? ' is-wide' : ''}"><span class="sh-label">Made by <a href="https://emergentai.ca">EmergentAI</a></span>
<span class="sh-label"><!--sh-legal--><a href="${esc((opts.home || '').replace(/\/$/, ''))}/feedback" data-feedback>Send feedback</a> · <a href="${esc((opts.home || '').replace(/\/$/, ''))}/abuse">Report abuse</a> · Shed 0.10 · <a href="${REPO}">Open source</a>, AGPL-3.0</span></div></footer>
<script>
${THEME_JS}
// Feedback links say which page they came from, so a report about "this" has context.
document.querySelectorAll('a[data-feedback]').forEach((a) => { if (location.pathname !== '/feedback') a.search = 'from=' + encodeURIComponent(location.pathname); });
document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => {
  navigator.clipboard.writeText(b.parentElement.dataset.text).then(() => { b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1400); });
}));
</script>
</body></html>`;
}

// A terminal strip. Lines starting with "#" are comments.
export function cmd(lines) {
  const text = lines.filter((l) => !l.startsWith('#')).map((l) => l.split('  #')[0].trimEnd()).join('\n');
  return `<pre class="sh-cmd" data-text="${esc(text)}"><button class="sh-copy" data-copy>Copy</button>${lines.map((l) => '<span class="l">' + (l.startsWith('#')
    ? `<span class="c">${esc(l)}</span>` : l.startsWith('  ') ? esc(l) : `<span class="p">$ </span>${esc(l.split('  #')[0].trimEnd())}${l.includes('  #') ? `<span class="c">  #${esc(l.split('  #')[1])}</span>` : ''}`) + '</span>').join('')}</pre>`;
}

export const server = (cfg) => `${cfg.proto}//${cfg.baseHost}`;

export { home } from './home.js';
export { start, pricing } from './onboard.js';
export { connect } from './connect.js';
export { migrate } from './migrate.js';
export { teamPage, teamHome } from './teams.js';
import { agentPrompt, promptBox, PROMPT_CSS } from './onboard.js';
import { DEFAULT_SERVER } from './client.js';

// A quiet way to report an app for abuse, on Shed's own pages about that app (Shed adds nothing to apps' pages).
export const reportHref = (slug, home = '') => `${String(home).replace(/\/$/, '')}/feedback?kind=abuse&app=${encodeURIComponent(slug)}`;
const reportLink = (slug, home = '') => slug ? `<p class="sh-mute" style="font-size:13px;margin-top:28px">Something wrong with this app? <a href="${esc(reportHref(slug, home))}" rel="nofollow">Report it</a>.</p>` : '';

// The one account that signs in with a password (cfg.reviewLogin), for app-directory reviewers.
export function reviewLogin(email, next, error = '') {
  return layout('Sign in', `
<div class="narrow">
  <h1 class="h-msg">Sign in.</h1>
  <p class="lead">This is the review account. Type its password.</p>
  <form method="post" action="/login/password" class="stack" style="margin-top:30px"><input type="hidden" name="next" value="${esc(next)}"><input type="hidden" name="email" value="${esc(email)}">
    ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
    <label>Password<input type="password" name="password" autocomplete="current-password" required autofocus></label>
    <div><button>Sign in</button></div>
  </form>
</div>`, null, { signingIn: true });
}

export function login(next, { email = '', error = '', appName = '', google = false } = {}) {
  const connecting = String(next).startsWith('/oauth/authorize');
  return layout(appName ? `Sign in to open ${appName}` : connecting ? 'Sign in to connect' : 'Sign in', `
<div class="narrow">
  <h1 class="h-msg">${appName ? `Sign in to open ${esc(appName)}.` : connecting ? 'Sign in to connect your AI app.' : 'Sign in.'}</h1>
  <p class="lead">${appName ? 'If someone shared it with you, use the email address they sent it to. ' : connecting ? 'New to Shed? This makes your free account. Keep this window open: when you click the link in the email, it carries on here. ' : ''}No password. We email you a link and a code that work once, for fifteen minutes.</p>
  <form method="post" action="/login" class="stack" style="margin-top:30px"><input type="hidden" name="next" value="${esc(next)}">
    ${error ? `<p class="form-error" id="login-error" role="alert">${esc(error)}</p>` : ''}
    <label>Your email<input type="email" name="email" value="${esc(email)}" placeholder="you@example.com" autocomplete="email webauthn" required autofocus${error ? ' aria-invalid="true" aria-describedby="login-error"' : ''}></label>
    <div><button>Email me a link</button></div>
  </form>
  <div class="google-row" id="pk-row" hidden><span class="sh-label">Or</span><button type="button" class="is-quiet" id="pk-btn">${KEY_ICON}Sign in with a passkey</button></div>
  <p class="form-error" id="pk-error" role="alert" hidden></p>
  ${google ? `<form method="post" action="/login/google" class="google-row"><input type="hidden" name="next" value="${esc(next)}">
    <span class="sh-label">Or</span><button class="is-quiet google">${GOOGLE_G}Continue with Google</button></form>` : ''}
  ${reportLink(appName)}
</div>
<script>${PASSKEY_JS}
(() => {
  if (!window.PublicKeyCredential || !navigator.credentials) return;
  const NEXT = ${JSON.stringify(next).replace(/</g, '\\u003c')};
  const row = document.getElementById('pk-row'), btn = document.getElementById('pk-btn'), err = document.getElementById('pk-error');
  row.hidden = false;
  let ctl = null;
  // conditional: the passkey is offered in the email field's autofill, without a button press.
  async function signIn(conditional) {
    if (ctl) ctl.abort();
    const mine = ctl = new AbortController();
    const o = await post('/login/passkey/options');
    const cred = await navigator.credentials.get({ signal: mine.signal, ...(conditional ? { mediation: 'conditional' } : {}),
      publicKey: { challenge: fromB64u(o.challenge), rpId: o.rpId, timeout: o.timeout, userVerification: o.userVerification, allowCredentials: [] } });
    if (!cred) return;
    const r = cred.response;
    const done = await post('/login/passkey', { id: cred.id, clientDataJSON: toB64u(r.clientDataJSON), authenticatorData: toB64u(r.authenticatorData),
      signature: toB64u(r.signature), userHandle: r.userHandle ? toB64u(r.userHandle) : null, next: NEXT });
    location.replace(done.next);
  }
  // The browser's own errors (DOMException) say why in its words; Shed's say what to do.
  const show = (e) => { if (e.name === 'AbortError') return; err.hidden = false;
    err.textContent = e.name === 'NotAllowedError' ? 'No passkey was used. Try again, or use your email.' : e instanceof DOMException ? 'This browser cannot use a passkey here. Use your email instead.' : e.message; };
  // Autofill is a bonus: if the browser can't do it, say nothing. Only Shed's answer to a passkey someone chose is shown.
  const quiet = () => Promise.resolve(PublicKeyCredential.isConditionalMediationAvailable?.()).then((ok) => ok && signIn(true)).catch((e) => e instanceof DOMException || show(e));
  btn.addEventListener('click', () => { err.hidden = true; btn.disabled = true; signIn(false).catch((e) => { show(e); quiet(); }).finally(() => { btn.disabled = false; }); });
  quiet();
})();
</script>`, null, { signingIn: true });
}

const KEY_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M10.85 12.15 19 4M18 5l2 2M15 8l2 2"/></svg>`;

// Base64url both ways, and a JSON POST that throws the server's message. Shared by sign-in and the account page.
const PASSKEY_JS = `
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toB64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
const post = async (p, body, method) => {
  const r = await fetch(p, { method: method || 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', 'x-shed-csrf': '1' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.');
  return j;
};
// Make a passkey on this device and give Shed its public key.
async function addPasskey() {
  const o = await post('/api/passkeys/options');
  const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: fromB64u(o.challenge), user: { ...o.user, id: fromB64u(o.user.id) },
    excludeCredentials: o.excludeCredentials.map((c) => ({ ...c, id: fromB64u(c.id) })) } });
  const r = cred.response;
  if (typeof r.getPublicKey !== 'function' || !r.getPublicKey()) throw new Error('This browser is too old to add a passkey. Update it and try again.');
  return post('/api/passkeys', { id: cred.id, clientDataJSON: toB64u(r.clientDataJSON), authenticatorData: toB64u(r.getAuthenticatorData()),
    publicKey: toB64u(r.getPublicKey()), alg: r.getPublicKeyAlgorithm(), transports: r.getTransports ? r.getTransports() : [] });
}`;

// Your account: who you're signed in as, and the passkeys that can sign you in.
export function account(user, cfg, passkeys) {
  return layout('Your account', `
<div class="narrow">
  <h1 class="h-msg">Your account.</h1>
  <p class="lead">You sign in to Shed as <b>${esc(user.email)}</b>.</p>
  <section style="margin-top:36px">
    <h2>Passkeys</h2>
    <p class="sh-mute" style="margin-top:8px">Sign in with Face ID, Touch ID, Windows Hello or your phone, instead of waiting for an email. The passkey stays on your device; Shed only keeps a key that can check it.</p>
    <p class="form-error" id="pk-error" role="alert" hidden></p>
    <table class="sh-ledger" id="pk-list" style="margin-top:18px"${passkeys.length ? '' : ' hidden'}><thead><tr><th>Passkey</th><th>Added</th><th>Last used</th><th></th></tr></thead><tbody>${passkeys.map((k) => `
      <tr data-id="${esc(k.id)}"><td>${esc(k.name)}</td><td class="sh-mono">${new Date(k.created_at).toISOString().slice(0, 10)}</td><td class="sh-mono">${k.last_used_at ? new Date(k.last_used_at).toISOString().slice(0, 10) : 'Never'}</td>
      <td style="text-align:right;white-space:nowrap"><button class="is-quiet is-small" data-rename>Rename</button> <button class="is-quiet is-small" data-remove>Remove</button></td></tr>`).join('')}</tbody></table>
    <p class="sh-mute" id="pk-none"${passkeys.length ? ' hidden' : ''} style="margin-top:14px">No passkeys yet. You sign in with an email link${cfg.google ? ' or Google' : ''}.</p>
    <div class="row" style="margin-top:20px"><button id="pk-add">${KEY_ICON}Add a passkey</button></div>
    <p class="sh-mute" id="pk-unsupported" hidden>This browser can't make passkeys. Try Safari, Chrome, Edge or Firefox on an up-to-date device.</p>
  </section>
</div>
<script>${PASSKEY_JS}
const err = document.getElementById('pk-error');
const show = (e) => { if (e.name === 'AbortError') return; err.hidden = false; err.textContent = e.name === 'NotAllowedError' ? 'No passkey was made. Try again when you\\'re ready.' : e.name === 'InvalidStateError' ? 'This device already has a Shed passkey for you.' : e.message; };
const add = document.getElementById('pk-add');
if (!window.PublicKeyCredential || !navigator.credentials) { add.hidden = true; document.getElementById('pk-unsupported').hidden = false; }
add.addEventListener('click', async () => {
  err.hidden = true; add.disabled = true;
  try {
    await addPasskey();
    location.reload();
  } catch (e) { show(e); } finally { add.disabled = false; }
});
document.getElementById('pk-list').addEventListener('click', async (e) => {
  const tr = e.target.closest('tr[data-id]'); if (!tr) return;
  const path = '/api/passkeys/' + encodeURIComponent(tr.dataset.id);
  err.hidden = true;
  try {
    if (e.target.closest('[data-remove]')) {
      if (!confirm('Remove the passkey "' + tr.cells[0].textContent + '"? It won\\'t sign you in to Shed any more. Also delete it from the device, in its password settings.')) return;
      await post(path, null, 'DELETE');
      tr.remove();
      if (!document.querySelector('#pk-list tbody tr')) { document.getElementById('pk-list').hidden = true; document.getElementById('pk-none').hidden = false; }
    } else if (e.target.closest('[data-rename]')) {
      const name = prompt('Name this passkey', tr.cells[0].textContent);
      if (!name) return;
      await post(path, { name }, 'PATCH');
      tr.cells[0].textContent = name.trim().slice(0, 60);
    }
  } catch (x) { show(x); }
});
</script>`, user);
}

const GOOGLE_G = `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>`;

export function sent(email, devLink, appName = '', next = '/', { devCode = null, codeError = '' } = {}) {
  // Connecting Claude or ChatGPT happens in a small window. The email link opens elsewhere, so this
  // window waits for the sign-in (same browser, same cookie) and carries on by itself.
  const waiting = String(next).startsWith('/oauth/authorize');
  return layout('Check your email', `
<div class="narrow">
  <h1 class="h-msg">Check your inbox.</h1>
  <p class="lead">A sign-in link is on its way to <b>${esc(email)}</b>. It expires in fifteen minutes.${appName ? ` It takes you straight to <b>${esc(appName)}</b>.` : ''}</p>
  ${waiting ? '<p class="sh-note" style="margin:0 0 18px"><b>Keep this window open.</b> Click the link in the email and this window carries on by itself. Reading email on another device or app? Type the code from the email here instead.</p>' : ''}
  <form method="post" action="/login/code" class="code-form" style="margin:6px 0 22px"><input type="hidden" name="email" value="${esc(email)}"><input type="hidden" name="next" value="${esc(next)}">
    ${codeError ? `<p class="form-error" role="alert">${esc(codeError)}</p>` : ''}
    <label>Code from the email<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" placeholder="123 456" required style="font:600 24px/1.2 var(--mono);letter-spacing:.12em;max-width:200px"></label>
    <div style="margin-top:12px"><button>Sign in</button></div>
  </form>${devCode ? `<p class="sh-mute" style="font-size:14px">Dev mode code: <b>${esc(devCode)}</b></p>` : ''}
  <p class="sh-mute">Nothing after a minute? Look in spam, or <a href="/login">send another</a>.</p>
  ${devLink ? `<div class="sh-note" style="margin-top:24px"><span class="sh-tape is-signal">Dev mode</span><p style="margin:10px 0 6px">Email isn't configured on this server, so here is the link:</p><a href="${esc(devLink)}" style="word-break:break-all">${esc(devLink)}</a></div>` : ''}
</div>${waiting ? `<script>
const next = ${JSON.stringify(next).replace(/</g, '\\u003c')};
const tick = () => fetch('/login/status', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.signed_in) location.replace(next); else setTimeout(tick, 2000); }, () => setTimeout(tick, 4000));
setTimeout(tick, 2000);
</script>` : ''}`, null, { signingIn: true });
}

// The email link, opened in another tab while Claude or ChatGPT's sign-in window waits.
export function connectSignedIn(user, next) {
  return layout('Signed in', `
<div class="narrow">
  <h1 class="h-msg">You're signed in.</h1>
  <p class="lead">Go back to the Shed window your chat app opened: it carries on by itself. You can close this tab.</p>
  <p class="sh-mute">No Shed window any more? <a href="${esc(next)}">Continue here</a>.</p>
</div>`, user, { signingIn: true });
}

export function confirm(token, next, row, code = null, appName = '') {
  const device = !!row.device_code;
  return layout('Confirm sign-in', `
<div class="narrow">
  <h1 class="h-msg">${device ? 'Approve this terminal?' : appName ? `Open ${esc(appName)}.` : 'One more click.'}</h1>
  <p class="lead">${device ? `A terminal asked to sign in as <b>${esc(row.email)}</b>. Approve it only if you just ran <code>shed login</code> yourself and your terminal shows this code:` : `You are signing in to Shed as <b>${esc(row.email)}</b>${appName ? ', then going straight to the app' : ''}.`}</p>
  ${code ? `<p class="device-code sh-mono" aria-label="Code ${esc(code.split('').join(' '))}">${esc(code)}</p><p class="sh-mute" style="font-size:14px">Different code, or you didn't run it? Choose Not me.</p>` : ''}
  <form method="post" action="/login/verify" style="margin-top:28px"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="next" value="${esc(next)}">
    <div class="row">${device
      ? '<button>Approve terminal</button><a class="sh-btn is-quiet" href="/">Not me</a>'
      : `<button autofocus>Continue as ${esc(row.email)}</button><a class="sh-btn is-quiet" href="/login">Not you?</a>`}</div>
  </form>
  <p class="sh-mute" style="font-size:14px;margin-top:18px">This step stops mail scanners from using your link before you do.</p>
  ${device ? '' : reportLink(appName)}
</div>`, null, { signingIn: true });
}

// After "Approve terminal": the person came from their terminal or agent, so send them back to it.
export function terminalDone(user) {
  return layout('Terminal signed in', `
<div class="narrow">
  <h1 class="h-msg">Your terminal is signed in.</h1>
  <p class="lead">You're <b>${esc(user.email)}</b>, in this browser too. Go back to your terminal or coding agent and tell it you've approved: it carries on from there.</p>
  <div class="row" style="margin-top:28px"><a class="sh-btn" href="/">Your apps</a><a class="sh-btn is-quiet" href="/start">Getting started</a></div>
</div>`, user);
}

export function message(text, link, opts = {}) {
  return layout(text.replace(/\.$/, '').slice(0, 60), `<div class="narrow"><h1 class="h-msg">${esc(text)}</h1>${opts.detail ? `<p class="lead">${esc(opts.detail)}</p>` : ''}${link ? `<div style="margin-top:28px"><a class="sh-btn" href="${esc(link)}">${esc(opts.linkText || 'Continue')}</a></div>` : ''}</div>`, null, opts);
}

export function noAccess(email, app, ownerEmail, home) {
  const mail = ownerEmail ? `mailto:${esc(ownerEmail)}?subject=${encodeURIComponent('Access to ' + app.name)}` : null;
  const when = app.updated_at ? new Date(app.updated_at).toISOString().slice(0, 10) : '';
  return layout('No access', `
<div class="narrow">
  <h1 class="h-msg">You can't open this yet.</h1>
  <p class="lead">You're signed in as <b>${esc(email)}</b>, and this app hasn't been shared with that address.</p>
  <table class="sh-ledger facts"><tbody>
    <tr><td>App</td><td><b>${esc(app.name)}</b></td></tr>
    <tr><td>Owner</td><td class="sh-mono">${esc(ownerEmail || 'unknown')}</td></tr>
    ${when ? `<tr><td>Updated</td><td class="sh-mono">${when} · v${app.current_version}</td></tr>` : ''}
  </tbody></table>
  <div class="row" style="margin-top:28px">${mail ? `<a class="sh-btn" href="${mail}">Ask for access</a>` : ''}<a class="sh-btn is-quiet" href="/_shed/logout?switch=1">Use another account</a></div>
  ${reportLink(app.slug, home)}
</div>`, null, { home });
}

const OB_CSS = `
#onboard { margin: 40px 0 56px }
.ob-head { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding-bottom: 12px; border-bottom: 2px solid var(--ink) }
.ob { list-style: none; margin: 0; padding: 0; counter-reset: ob }
.ob > li { counter-increment: ob; display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 8px 16px; padding: 20px 0; border-bottom: 1px solid var(--hair) }
.ob > li::before { content: counter(ob, decimal-leading-zero); grid-row: span 4; font: 500 14px/1.4 var(--mono); color: var(--mute) }
.ob > li > * { grid-column: 2 } .ob > li > b { font-size: 18px; font-stretch: 110% }
.ob > li > span { color: var(--ink-2); max-width: 70ch }
.ob .prompt { margin: 10px 0 6px; max-width: 760px }
.ob > li.is-done::before { content: "✓"; color: var(--go); font-size: 18px }
.ob > li.is-done > b { text-decoration: line-through; text-decoration-color: var(--mute) }
.ob > li.is-done > :not(b) { display: none }
.ob > li.is-done[data-step=signin] > span { display: block }
.pk-nudge { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px 16px; margin: 0 0 36px; font-family: inherit; font-size: 15px }
.pk-nudge svg { vertical-align: -3px; margin-right: 8px }
.pk-acts { display: flex; gap: 8px } .pk-nudge .pk-err { flex-basis: 100%; margin: 0; background: var(--paper) }
.ob-acts { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 10px }
`;

// Client helpers shared by the dashboard and an app's settings page.
export const clientBase = (user, cfg) => `
const ORG = ${JSON.stringify(cfg.orgDomain)};
const ME = ${JSON.stringify(user.email).replace(/</g, '\\u003c')};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api = async (p, body, method) => {
  const r = await fetch(p, { method: method || (body ? 'POST' : 'GET'), headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j;
};
const sel = (cur, list, attrs) => '<select ' + attrs + '>' + list.map(([v, l]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000), h = Math.round(m / 60), d = Math.round(m / 1440);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  if (d === 1) return 'yesterday';
  if (d < 30) return d + ' days ago';
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d > 300 ? 'numeric' : undefined });
};
const host = (url) => url.replace(/^https?:\\/\\//, '').replace(/\\/$/, '');
// inTeam: the list is already under the team's heading, so the team goes without its name.
function access(a, inTeam) {
  const can = (r) => (r === 'editor' ? 'edit' : 'view');
  const wide = [];
  if (a.team && a.team_role && a.team_role !== 'none') wide.push((inTeam ? 'the team' : 'team ' + a.team) + ' can ' + can(a.team_role));
  if (a.org_role !== 'none') wide.push('everyone at ' + ORG + ' can ' + can(a.org_role));
  if (a.signin_role && a.signin_role !== 'none') wide.push((a.signin_domain ? 'anyone at ' + a.signin_domain + ' with the link' : 'anyone signed in with the link') + ' can ' + can(a.signin_role));
  if (a.public_role !== 'none') wide.push('anyone with the link can ' + can(a.public_role));
  const n = Array.isArray(a.members) ? a.members.length : a.members;
  const first = a.role !== 'owner' ? 'Shared by ' + a.owner : n ? 'You and ' + n + (n === 1 ? ' other' : ' others') : wide.length ? '' : 'Only you';
  const s = [first, ...wide].filter(Boolean).join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
`;

// initial: { onboarding, apps } from the server, so the first paint is the finished page.
export function dashboard(user, cfg, initial = null) {
  return layout('Your apps', `<style>${PROMPT_CSS}${OB_CSS}</style>
<div class="section-head"><div class="stack"><div class="sh-label" id="count">&nbsp;</div><h1 class="h-msg">Your apps</h1></div><div class="head-acts" style="display:flex;gap:10px;flex-wrap:wrap"><a class="sh-btn is-quiet is-small" href="/migrate">Move from ChatGPT or Claude</a><a class="sh-btn is-small" href="/connect">Connect Claude</a></div></div>
<div id="onboard" hidden>
  <div class="ob-head"><h2>Get your first app live</h2><span class="sh-label" id="ob-count"></span></div>
  <ol class="ob">
    <li class="is-done" data-step="signin"><b>Sign in</b><span>Done. You're ${esc(user.email)}.</span></li>
    <li data-step="deployed"><b>Put something online</b><span><b>Made it in Claude?</b> Connect Shed to Claude once, then say “put this on Shed”. Works on every Claude plan, including Free.</span>
      <span class="ob-acts"><a class="sh-btn is-small" href="/connect">Connect Claude</a><span class="sh-mute" data-connected hidden>✓ Your chat is connected: ask it to “put this on Shed”.</span></span>
      <span style="margin-top:12px"><b>Already made it as a ChatGPT Site or a Claude artifact?</b> <a href="/migrate">Move it to Shed</a> in one click: your chat brings the app, its data and its people.</span>
      <span style="margin-top:14px"><b>Using a coding agent?</b> Say this to it, in the project you want online:</span>
      ${promptBox(agentPrompt(cfg))}
      <span class="sh-mute">Or in a terminal: <code>npx shedcloud deploy ./folder</code> (any folder with an <code>index.html</code>), or <code>npx shedcloud init my-app</code> for a working starter.</span></li>
    <li data-step="shared"><b>Share it</b><span>Click <b>Manage</b> next to the app below, or tell your agent who should have it. People you add sign in with their email; viewers are free.</span></li>
  </ol>
</div>
<div class="sh-note pk-nudge" id="pk-nudge" hidden><span>${KEY_ICON}<b>Skip the email next time.</b> Add a passkey and sign in with Face ID, Touch ID, Windows Hello or your phone.</span>
  <span class="pk-acts"><button class="is-small" id="pk-nudge-add">Add a passkey</button><button class="is-quiet is-small" id="pk-nudge-no" aria-label="Don't show this again">Not now</button></span></div>
<div id="apps"><p class="sh-mute">Loading…</p></div>

<section class="section split">
  <div><h2>From Claude</h2><p class="sh-mute" style="margin-top:10px">Connect Shed to Claude once, then say “put this on Shed”. It can share, change and read your apps for you, too. On ChatGPT Business, Enterprise or Edu? It works there as well.</p></div>
  <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><a class="sh-btn" href="/connect">Connect Claude</a></div>
</section>
<details class="section dev-box"${initial?.onboarding?.terminal ? ' open' : ''}><summary class="sh-label" style="cursor:pointer">For developers: deploy from a terminal</summary>
<section class="split" style="margin-top:18px">
  <div><h2>Deploy a folder</h2><p class="sh-mute" style="margin-top:10px">Any folder with an <code>index.html</code>. Run it again to publish a new version.</p></div>
  ${cmd([...(server(cfg) === DEFAULT_SERVER ? [] : ['npx shedcloud login --server ' + server(cfg)]), 'npx shedcloud deploy ./my-tool', '# give your agent deploy and share tools:', 'claude mcp add shed -- npx -y shedcloud@latest mcp'])}
</section></details>

<script>${clientBase(user, cfg)}${PASSKEY_JS}
let plan = null;
// Once someone is using Shed (an app in their list) and has no passkey, offer one, until they add it or say not now.
function passkeyNudge(o, apps) {
  const box = document.getElementById('pk-nudge');
  let dismissed = false; try { dismissed = localStorage.getItem('shed-pk-nudge') === 'no'; } catch {}
  box.hidden = !(window.PublicKeyCredential && navigator.credentials) || dismissed || o.passkeys > 0 || !apps.length;
}
document.getElementById('pk-nudge-no').addEventListener('click', () => { try { localStorage.setItem('shed-pk-nudge', 'no'); } catch {} document.getElementById('pk-nudge').hidden = true; });
document.getElementById('pk-nudge-add').addEventListener('click', async (e) => {
  const box = document.getElementById('pk-nudge'), btn = e.currentTarget;
  btn.disabled = true;
  try { await addPasskey(); box.innerHTML = '<span>✓ <b>Passkey added.</b> Next time, choose “Sign in with a passkey”. Manage passkeys in <a href="/account">your account</a>.</span>'; }
  catch (x) {
    if (x.name === 'AbortError' || x.name === 'NotAllowedError') return;
    box.querySelector('.pk-err')?.remove();
    box.insertAdjacentHTML('beforeend', '<span class="pk-err form-error">' + esc(x.name === 'InvalidStateError' ? 'This device already has a Shed passkey for you.' : x.message) + '</span>');
  } finally { btn.disabled = false; }
});
function onboarding(o) {
  plan = o.plan;
  const box = document.getElementById('onboard');
  const done = { signin: true, deployed: o.deployed, shared: o.shared };
  box.hidden = o.deployed && o.shared;
  box.querySelectorAll('[data-step]').forEach((li) => li.classList.toggle('is-done', !!done[li.dataset.step]));
  box.querySelector('[data-connected]').hidden = !o.connected;
  const n = Object.values(done).filter(Boolean).length;
  document.getElementById('ob-count').textContent = n + ' of 3 done';
}
function table(list, inTeam) {
  // Owners manage an app on its own page; the row only says who can open it.
  return '<table class="sh-ledger apps"><colgroup><col class="c-app"><col class="c-access"><col class="c-ver"><col class="c-you"><col class="c-act"></colgroup><thead><tr><th>App</th><th>Who can open it</th><th>Version</th><th>You</th><th></th></tr></thead><tbody>' +
    list.map((a) => {
      const manage = '/apps/' + encodeURIComponent(a.slug);
      const owner = a.role === 'owner';
      const who = esc(access(a, inTeam));
      return '<tr' + (owner ? ' class="is-link" data-href="' + manage + '"' : '') + '><td>' + (owner ? '<a class="name" href="' + manage + '">' + esc(a.name) + '</a>' : '<span class="name">' + esc(a.name) + '</span>') +
        '<a class="addr" href="' + esc(a.url) + '">' + esc(host(a.url)) + '</a><span class="access-m">' + who + '</span></td>' +
        '<td class="access">' + who + '</td>' +
        '<td class="ver">v' + a.version + '<br><span>' + ago(a.updated_at) + '</span></td><td><span class="sh-tape' + (owner ? '' : ' is-ghost') + '">' + esc(a.role) + '</span></td>' +
        '<td style="text-align:right">' + (owner ? '<a class="sh-btn is-quiet is-small" href="' + manage + '">Manage</a>' : '<a class="sh-btn is-quiet is-small" href="' + esc(a.url) + '">Open</a>') + '</td></tr>';
    }).join('') + '</tbody></table>';
}
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const group = (title, meta, action, body) => '<section class="group"><div class="group-head"><div><h2>' + title + '</h2><p class="group-meta">' + meta + '</p></div>' + action + '</div>' + body + '</section>';
function teamGroup(t, list) {
  const page = '/teams/' + encodeURIComponent(t.slug);
  const meta = '<a href="' + esc(t.url) + '">' + esc(host(t.url)) + '</a><span>' + (t.limits.apps ? t.usage.apps + ' of ' + t.limits.apps + ' apps' : plural(t.usage.apps, 'app')) +
    '</span><span>' + (t.usage.members === 1 ? '1 person' : t.usage.members + ' people') + '</span><span>You\\'re ' + (t.role === 'admin' ? 'an admin' : 'a member') + '</span>';
  return group('<span class="sh-label">Team</span>' + esc(t.name), meta,
    '<a class="sh-btn is-quiet is-small" href="' + page + '">' + (t.role === 'admin' ? 'Manage team' : 'Team details') + '</a>',
    list.length ? table(list, true) : '<p class="group-empty">No apps in this team for you yet.</p>');
}
// Every app is listed once, under whose it is: each team's, then your own, then what others shared with you.
function render(apps) {
  const lim = plan && plan.name === 'free' ? ' · ' + plan.label + ': ' + plan.usage.apps + ' of ' + plan.limits.apps + ' apps' : '';
  document.getElementById('count').textContent = apps.length + (apps.length === 1 ? ' app' : ' apps') + ' on ' + location.host + lim;
  const teams = (plan && plan.teams) || [];
  const inMine = new Set(teams.map((t) => t.slug));
  const rest = apps.filter((a) => !inMine.has(a.team));
  const own = rest.filter((a) => a.role === 'owner');
  const shared = rest.filter((a) => a.role !== 'owner');
  let html = teams.map((t) => teamGroup(t, apps.filter((a) => a.team === t.slug))).join('');
  // With no teams and nothing shared, the page title already says whose these are.
  const alone = !teams.length && !shared.length;
  if (own.length) html += alone ? table(own) : group('Personal', '<span>' + plural(own.length, 'app') + ' you own, outside any team</span>', '', table(own));
  if (shared.length) html += group('Shared with you', '<span>' + plural(shared.length, 'app') + ' owned by other people</span>', '', table(shared));
  document.getElementById('apps').innerHTML = html;
}
// The whole row opens an app's settings, except clicks on its own links.
document.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-href]');
  if (!tr || e.target.closest('a, button') || getSelection().toString()) return;
  location.href = tr.dataset.href;
});
const INITIAL = ${JSON.stringify(initial).replace(/</g, '\\u003c')};
const fail = (e) => { document.getElementById('apps').innerHTML = '<div class="sh-note is-bad">' + esc(e.message) + '</div>'; };
if (INITIAL) { onboarding(INITIAL.onboarding); render(INITIAL.apps); passkeyNudge(INITIAL.onboarding, INITIAL.apps); }
else api('/api/onboarding').then((o) => { onboarding(o); return o; }, () => null)
  .then((o) => api('/api/apps').then((r) => { render(r.apps); if (o) passkeyNudge(o, r.apps); })).catch(fail);
</script>`, user);
}

const APP_CSS = `
.back { font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute); text-decoration: none }
.back:hover { color: var(--ink); background: none; text-decoration: underline }
.app-head { padding: 26px 0 34px; border-bottom: 2px solid var(--ink) }
.app-head h1 { margin-top: 12px; overflow-wrap: anywhere }
.app-meta { font: 400 14px/1.7 var(--mono); color: var(--mute); margin-top: 14px; display: flex; flex-wrap: wrap; gap: 0 18px }
.app-meta a { color: var(--ink) }
.app-head .row { margin-top: 24px }
.set { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 7fr); gap: 56px; padding: 40px 0; border-bottom: 1px solid var(--hair) }
.set:last-child { border-bottom: 0 }
.set-h h2 { font-size: 21px }
.set-h p { margin-top: 10px; color: var(--ink-2); font-size: 15px; line-height: 1.5; max-width: 36ch }
.set-h p b { color: var(--ink) }
.set.is-danger h2 { color: var(--stop) }
.grants { border-top: 1px solid var(--hair) }
.grant { display: flex; justify-content: space-between; align-items: center; gap: 18px; padding: 14px 0; border-bottom: 1px solid var(--hair);
  font: 400 15.5px/1.35 var(--sans); text-transform: none; letter-spacing: 0; color: var(--ink) }
.grant small { display: block; color: var(--mute); font-size: 13.5px; margin-top: 3px }
.grant select { width: 140px; flex: none; padding: 8px 28px 8px 10px; font-size: 15px }
.grant input { width: 240px; flex: none; padding: 8px 10px; font-size: 15px }
.grant.is-sub { padding-left: 22px; position: relative }
.grant.is-sub::before { content: ""; position: absolute; left: 6px; top: 0; height: 50%; width: 10px; border-left: 1.5px solid var(--hair); border-bottom: 1.5px solid var(--hair) }
.grant.is-sub[hidden] { display: none }
.versions .sh-mono { min-width: 0 }
.stats { display: flex; gap: 40px; flex-wrap: wrap; align-items: flex-end }
.stat b { display: block; font: 700 40px/1 var(--sans); font-stretch: 110% } .stat span { font-size: 14px; color: var(--ink-2) }
.bars { display: flex; align-items: flex-end; gap: 2px; height: 56px; margin-top: 20px; border-bottom: 1px solid var(--hair) }
.bars i { flex: 1; height: 100%; display: flex; align-items: flex-end; cursor: default }
.bars i::after { content: ''; display: block; width: 100%; height: var(--h); min-height: 0; background: var(--ink); border-radius: 4px 4px 0 0 }
.bars i.is-zero::after { height: 0 }
.bars i:hover::after { background: var(--signal) }
.bars-axis { display: flex; justify-content: space-between; font: 12px/1.6 var(--mono); color: var(--mute); margin-top: 4px }
.opt { display: flex; gap: 12px; align-items: flex-start; text-transform: none; letter-spacing: 0; font: 600 16px/1.45 var(--sans); color: var(--ink) }
.opt input { width: 18px; height: 18px; margin: 2px 0 0; flex: none; accent-color: var(--ink) }
.opt small { display: block; color: var(--ink-2); font: 400 14px/1.5 var(--sans); margin-top: 2px }
.kv { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 10px 14px; align-items: center; margin-top: 16px }
.kv > span { font-size: 14px; color: var(--ink-2) }
@media (max-width: 560px) { .kv { grid-template-columns: 1fr } }
.snippet { font: 13px/1.5 var(--mono); background: var(--paper-2); padding: 10px 12px; margin-top: 12px; overflow-x: auto; white-space: pre }
@media (max-width: 860px) { .set { grid-template-columns: 1fr; gap: 20px; padding: 30px 0 } .set-h p { max-width: 60ch } }
@media (max-width: 560px) { .grant { flex-wrap: wrap } .grant select, .grant input { width: 100% } }
`;

// One app's settings: who can open it, its versions, and deleting it.
// Owners change things here; anyone else with access sees a read-only summary.
export function appPage(user, cfg, slug) {
  return layout(slug, `<style>${APP_CSS}</style>
<a class="back" href="/">← Your apps</a>
<div id="app"><p class="sh-mute" style="margin-top:26px">Loading…</p></div>
<script>${clientBase(user, cfg)}
const SLUG = ${JSON.stringify(slug)};
let flash = '';
const roles = [['viewer', 'Can view'], ['editor', 'Can edit'], ['owner', 'Owner'], ['none', 'Remove']];
const grants = [['none', 'No access'], ['viewer', 'Can view'], ['editor', 'Can edit']];
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
function section(title, blurb, body, cls) {
  return '<section class="set' + (cls ? ' ' + cls : '') + '"><div class="set-h"><h2>' + title + '</h2><p>' + blurb + '</p></div><div class="set-b">' + body + '</div></section>';
}
async function load() {
  const el = document.getElementById('app');
  let a;
  try { a = await api('/api/apps/' + SLUG); }
  catch (err) {
    el.innerHTML = '<div class="app-head"><h1 class="h-msg">' + (err.status === 404 ? 'No app here.' : 'Something went wrong.') + '</h1><p class="lead" style="margin-top:14px">' + esc(err.message) + '</p></div>';
    return;
  }
  document.title = a.name + ' — Shed';
  const owner = a.role === 'owner';
  const note = flash; flash = '';
  const head = '<header class="app-head"><div class="row"><span class="sh-label">App</span><span class="sh-tape' + (owner ? '' : ' is-ghost') + '">' + esc(a.role) + '</span></div>' +
    '<h1 class="h-msg">' + esc(a.name) + '</h1>' +
    '<div class="app-meta"><a href="' + esc(a.url) + '">' + esc(host(a.url)) + '</a><span>v' + a.version + ', ' + ago(a.updated_at) + '</span><span>' + plural(a.records, 'entry').replace('entrys', 'entries') + ' saved</span></div>' +
    '<div class="row"><a class="sh-btn" href="' + esc(a.url) + '">Open app</a><button class="is-quiet" data-copy-link="' + esc(a.url) + '">Copy link</button></div></header>';
  if (!owner) {
    el.innerHTML = head + section('Who can open it', esc(access(a)) + '.', '<p class="sh-mute">Only an owner can change who has access. Ask ' + esc(a.owner) + '.</p>');
    return;
  }
  const people = '<div class="people">' +
    '<div><span class="sh-mono">' + esc(a.owner) + '</span><span class="sh-label">Creator</span></div>' +
    a.members.map((m) => '<div><span class="sh-mono">' + esc(m.email) + '</span>' + sel(m.role, roles, 'data-member="' + esc(m.email) + '" aria-label="Role for ' + esc(m.email) + '"') + '</div>').join('') + '</div>' +
    '<form data-act="add" style="margin-top:18px"><div class="add"><input type="email" name="email" placeholder="name@example.com" required aria-label="Email to add">' + sel('viewer', roles.slice(0, 3), 'name="role" aria-label="Role"') + '<button>Add</button></div>' +
    '<label class="inv"><input type="checkbox" name="invite" checked> Email them an invite with a sign-in link</label></form>' +
    (note ? '<p class="sh-note" role="status" style="margin-top:14px">' + esc(note) + '</p>' : '');
  const signedIn = a.signin_role && a.signin_role !== 'none';
  const general = '<div class="grants">' +
    (ORG ? '<label class="grant"><span>Everyone at ' + esc(ORG) + '<small>Anyone who signs in with an @' + esc(ORG) + ' email</small></span>' + sel(a.org_role, grants, 'data-k="org_role"') + '</label>' : '') +
    '<label class="grant"><span>Anyone signed in, with the link<small>Any email address, once they sign in</small></span>' + sel(a.signin_role || 'none', grants, 'data-k="signin_role"') + '</label>' +
    '<label class="grant is-sub"' + (signedIn || a.signin_domain ? '' : ' hidden') + '><span>…only emails at<small>Leave empty for any domain</small></span><input data-domain value="' + esc(a.signin_domain || '') + '" placeholder="yourcompany.com" aria-label="Only emails at this domain"></label>' +
    '<label class="grant"><span>Anyone with the link<small>No sign-in, so you won\\'t know who</small></span>' + sel(a.public_role, grants, 'data-k="public_role"') + '</label></div>';
  const versions = '<div class="people versions">' +
    a.versions.slice(0, 6).map((v) => '<div><span class="sh-mono">v' + v.version + ' <span class="sh-mute">' + ago(v.created_at) + ' · ' + esc(v.created_by) + '</span></span>' +
      (v.version === a.version ? '<span class="sh-tape is-signal">Live</span>' : '<button class="is-quiet is-small" data-restore="' + v.version + '">Restore</button>') + '</div>').join('') + '</div>' +
    (a.versions.length > 6 ? '<p class="sh-mute" style="font-size:14px;margin-top:10px">' + (a.versions.length - 6) + ' older versions: <code>npx shedcloud info ' + esc(SLUG) + '</code></p>' : '');
  const v = a.visits, st = a.settings;
  const peak = Math.max(1, ...v.daily.map((d) => d.visitors));
  const visits = '<div class="stats"><div class="stat"><b>' + v.visitors + '</b><span>' + (v.visitors === 1 ? 'visitor' : 'visitors') + ', last 30 days</span></div><div class="stat"><b>' + v.views + '</b><span>page views</span></div></div>' +
    '<div class="bars" role="img" aria-label="Visitors per day over the last 30 days">' + v.daily.map((d) => '<i class="' + (d.visitors ? '' : 'is-zero') + '" style="--h:' + Math.round(d.visitors / peak * 100) + '%" title="' + d.date + ': ' + d.visitors + ' visitor' + (d.visitors === 1 ? '' : 's') + ', ' + d.views + ' view' + (d.views === 1 ? '' : 's') + '"></i>').join('') + '</div>' +
    '<div class="bars-axis"><span>' + v.daily[0].date + '</span><span>today</span></div>' +
    (v.people.length ? '<p style="margin:22px 0 6px"><b>Signed-in people who opened it</b></p><div class="people">' + v.people.map((x) => '<div><span class="sh-mono">' + esc(x.email) + '</span><span class="sh-mute" style="font-size:14px">' + ago(x.last_at) + ' · ' + x.views + (x.views === 1 ? ' view' : ' views') + '</span></div>').join('') + '</div>'
      : '<p class="sh-mute" style="margin-top:18px;font-size:14px">' + (v.visitors ? 'Nobody signed in has opened it yet: visitors without an account are counted but not named.' : 'Nobody but its owners has opened it yet. Share the link, and visits show up here.') + '</p>');
  const files = !a.files ? '' : a.files.count ? '<p class="sh-mute" style="font-size:14px">' + a.files.count + (a.files.count === 1 ? ' file, ' : ' files, ') + (a.files.bytes < 1048576 ? Math.max(1, Math.round(a.files.bytes / 1024)) + ' KB' : (a.files.bytes / 1048576).toFixed(1) + ' MB') + '</p><div class="people">' +
      a.files.recent.map((f) => '<div><span class="sh-mono"><a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.name) + '</a> <span class="sh-mute">' + Math.max(1, Math.round(f.size / 1024)) + ' KB · ' + esc(f.created_by || 'anonymous') + ' · ' + ago(f.created_at) + '</span></span><button class="is-quiet is-small" data-file="' + esc(f.id) + '">Remove</button></div>').join('') + '</div>'
    : '<p class="sh-mute">No uploads yet. Pages upload with <code>shed.files.upload(file)</code>; ask your AI to add a file field.</p>';
  const notify = '<label class="opt"><input type="checkbox" data-set="notify"' + (st.notify ? ' checked' : '') + '><span>Email me when someone adds an entry<small>To ' + esc(a.owner) + '. Entries are gathered for a couple of minutes into one email. Your own entries, and ones you add from a chat, are left out.</small></span></label>';
  const iframe = '<iframe src="' + a.url + '" style="width:100%;height:700px;border:0"></iframe>';
  const embed = '<form data-act="embed"><div class="add" style="grid-template-columns:1fr auto"><input name="sites" value="' + esc(st.embed.join(', ')) + '" placeholder="acme.com, www.acme.com" aria-label="Websites that may show this app"><button>Save</button></div></form>' +
    (st.embed.length ? '<p class="sh-mute" style="font-size:14px;margin-top:12px">Paste this into a page on ' + esc(st.embed.join(' or ')) + ':</p><div class="snippet">' + esc(iframe) + '</div>' +
      (a.public_role === 'none' ? '<p class="sh-note" style="margin-top:12px">Visitors to your site will be asked to sign in, and most browsers block that inside a frame. For a public form, set <b>Anyone with the link</b> above.</p>' : '') : '');
  el.innerHTML = head +
    section('Visitors', 'Who opened it, not counting owners. People without an account are counted, never named.', visits) +
    section('People', 'They sign in with the email you add here. Viewers are free.', people) +
    section('General access', 'On top of the people above. Right now: <b>' + esc(access(a)) + '</b>.', general) +
    section('Entries', 'What people have entered in the app. Remove a duplicate or a mistake here, or download it all.', '<div id="entries"><p class="sh-mute">Loading…</p></div><p style="margin-top:16px"><button class="is-quiet is-small" data-export>Download everything (JSON)</button></p>') +
    (a.files ? section('Uploads', 'Files people added in the app: photos, receipts, documents.', files) : '') +
    section('Emails', 'Hear about new entries without opening the app.', notify) +
    section('On your website', 'Show the app inside pages on sites you name. Every other site is blocked from framing it.', embed) +
    section('Versions', 'Every publish is a new version. Restoring changes the code people see; data stays as it is.', versions +
      '<p class="sh-mute" style="margin-top:14px;font-size:14px">To change it, ask Claude in a chat (<a href="/connect">connect Claude</a> first), or deploy again from a terminal.</p>') +
    (a.owner === ME ? section('Delete app', 'Removes the app, its ' + plural(a.versions.length, 'version') + ' and ' + plural(a.records, 'entry').replace('entrys', 'entries') + ' for good, and frees its name. There is no undo.',
      '<button class="is-quiet is-danger" data-delete>Delete ' + esc(a.name) + '…</button>', 'is-danger') : '');
  loadEntries();
}
const RULE = { private: 'Private: each person sees only their own', anonymous: 'Anonymous: only you see these, without names', author: 'Shared: people change only their own' };
let entryData = [];
const VIA = { ai: 'via a chat app', agent: 'via an agent', cli: 'via the command line' };
async function loadEntries() {
  const box = document.getElementById('entries'); if (!box) return;
  try { entryData = (await api('/api/apps/' + SLUG + '/entries')).collections; } catch (err) { box.innerHTML = '<p class="sh-mute">' + esc(err.message) + '</p>'; return; }
  if (!entryData.length) { box.innerHTML = '<p class="sh-mute">Nothing yet. When people enter things in the app, they show up here.</p>'; return; }
  const show = (v) => { const t = typeof v === 'string' ? v : JSON.stringify(v); return esc(t.length > 80 ? t.slice(0, 80) + '…' : t); };
  box.innerHTML = entryData.map((c) => {
    const keys = [...new Set(c.records.flatMap((r) => Object.keys(r).filter((k) => k !== 'id' && k !== '_meta')))].slice(0, 5);
    const rows = c.records.slice().reverse();
    return '<div class="entries"><div class="row" style="justify-content:space-between"><b>' + esc(c.name) + '</b><span class="sh-mute" style="font-size:14px">' + c.count + (c.count === 1 ? ' entry' : ' entries') + (c.rule ? ' · ' + esc(RULE[c.rule] || c.rule) : '') +
      ' · <a href="#" data-csv="' + esc(c.name) + '">Download</a></span></div><div style="overflow-x:auto"><table class="sh-ledger" style="margin-top:8px;font-size:14px"><thead><tr>' + keys.map((k) => '<th>' + esc(k) + '</th>').join('') + '<th>By</th><th>When</th><th></th></tr></thead><tbody>' +
      rows.slice(0, 50).map((r) => '<tr>' + keys.map((k) => '<td>' + (r[k] === undefined ? '' : show(r[k])) + '</td>').join('') + '<td class="sh-mono">' + esc(r._meta.created_by || (c.rule === 'anonymous' ? 'anonymous' : 'visitor')) + (r._meta.via ? '<br><span class="sh-mute" style="font-family:var(--sans);font-size:12px">' + esc(VIA[r._meta.via] || '') + '</span>' : '') + '</td><td>' + ago(r._meta.created_at) + '</td>' +
        '<td><button class="is-quiet is-small" data-entry="' + esc(r.id) + '" data-col="' + esc(c.name) + '">Remove</button></td></tr>').join('') + '</tbody></table></div>' +
      (rows.length > 50 ? '<p class="sh-mute" style="font-size:14px">Showing the newest 50. Download has them all.</p>' : '') + '</div>';
  }).join('');
}
document.addEventListener('click', async (e) => {
  const rm = e.target.closest('[data-entry]');
  if (rm) {
    if (!confirm('Remove this entry for good? Everyone with the app open sees it go.')) return;
    rm.disabled = true;
    try { await api('/api/apps/' + SLUG + '/entries/' + encodeURIComponent(rm.dataset.col) + '/' + encodeURIComponent(rm.dataset.entry), null, 'DELETE'); } catch (err) { alert(err.message); }
    return loadEntries();
  }
  const dl = e.target.closest('[data-csv]');
  if (dl) {
    e.preventDefault();
    const c = entryData.find((x) => x.name === dl.dataset.csv);
    const keys = [...new Set(c.records.flatMap((r) => Object.keys(r).filter((k) => k !== 'id' && k !== '_meta')))];
    const cell = (v) => { const t = v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v); return /[",\\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const csv = [[...keys, 'by', 'when'].join(','), ...c.records.map((r) => [...keys.map((k) => cell(r[k])), cell(r._meta.created_by || ''), new Date(r._meta.created_at).toISOString()].join(','))].join('\\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = SLUG + '-' + c.name + '.csv'; a.click();
  }
});
const share = async (body) => {
  try {
    const r = await api('/api/apps/' + SLUG + '/share', body);
    const can = (e) => { const m = (r.members || []).find((x) => x.email === e); return m ? e + (m.role === 'viewer' ? ' (can view)' : m.role === 'editor' ? ' (can edit)' : ' (owner)') : e; };
    if (r.invited && r.invited.length) flash = 'Invite emailed to ' + r.invited.map(can).join(', ') + '. Its link signs them in and opens the app.';
    else if (body.members && body.members.length) flash = 'Added ' + body.members.map((m) => can(String(m.email).trim().toLowerCase())).join(', ') + '.';
    if (r.invite_failed && r.invite_failed.length) flash = "Couldn't email " + r.invite_failed.join(', ') + ': send them the link yourself (Copy link).';
  } catch (err) { alert(err.message); }
  await load();
};
const saveSettings = async (body) => { try { await api('/api/apps/' + SLUG + '/settings', body); } catch (err) { alert(err.message); } await load(); };
document.addEventListener('click', async (e) => {
  const fx = e.target.closest('[data-file]');
  if (fx) {
    if (!confirm('Remove this file for good? Entries that link to it will show a broken link.')) return;
    fx.disabled = true;
    try { await api('/api/apps/' + SLUG + '/files/' + encodeURIComponent(fx.dataset.file), null, 'DELETE'); } catch (err) { alert(err.message); }
    return load();
  }
  const ex = e.target.closest('[data-export]');
  if (ex) {
    ex.disabled = true;
    try {
      const r = await fetch('/api/apps/' + SLUG + '/export', { headers: { 'x-shed-csrf': '1' } });
      if (!r.ok) throw new Error((await r.json()).error);
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = SLUG + '-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    } catch (err) { alert(err.message); }
    ex.disabled = false;
    return;
  }
  const c = e.target.closest('[data-copy-link]');
  if (c) { await navigator.clipboard.writeText(c.dataset.copyLink); c.textContent = 'Copied'; setTimeout(() => (c.textContent = 'Copy link'), 1400); return; }
  const del = e.target.closest('[data-delete]');
  if (del) {
    const typed = prompt('This deletes ' + SLUG + ', every version and all its data. There is no undo.\\n\\nType the app name to confirm:');
    if (typed === null) return;
    if (typed.trim() !== SLUG) { alert('That isn\\'t "' + SLUG + '", so nothing was deleted.'); return; }
    del.disabled = true; del.textContent = 'Deleting…';
    try { await api('/api/apps/' + SLUG, null, 'DELETE'); location.href = '/'; } catch (err) { alert(err.message); load(); }
    return;
  }
  const r = e.target.closest('[data-restore]');
  if (r) {
    r.disabled = true; r.textContent = 'Restoring…';
    try { await api('/api/apps/' + SLUG + '/rollback', { version: Number(r.dataset.restore) }); } catch (err) { alert(err.message); }
    return load();
  }
});
const outsideOwner = (email, role) => role === 'owner' && ORG && !email.trim().toLowerCase().endsWith('@' + ORG)
  && !confirm(email + ' is outside ' + ORG + '. As an owner they can deploy, share and delete data. Make them an owner?');
document.addEventListener('submit', (e) => {
  const em = e.target.closest('[data-act=embed]');
  if (em) { e.preventDefault(); return saveSettings({ embed: em.sites.value }); }
  const f = e.target.closest('[data-act=add]'); if (!f) return; e.preventDefault();
  if (outsideOwner(f.email.value, f.role.value)) return;
  share({ members: [{ email: f.email.value, role: f.role.value }], invite: f.invite.checked });
});
document.addEventListener('change', (e) => {
  const s = e.target;
  if (s.dataset.set === 'notify') return saveSettings({ notify: s.checked });
  if (s.dataset.k === 'public_role' && s.value === 'editor' && !confirm("Anyone with the link will be able to change this app's data, without signing in. Continue?")) return load();
  if (s.dataset.member && outsideOwner(s.dataset.member, s.value)) return load();
  if ('domain' in s.dataset) share({ signin_domain: s.value });
  else if (s.dataset.k) share({ [s.dataset.k]: s.value });
  else if (s.dataset.member) share({ members: [{ email: s.dataset.member, role: s.value }] });
});
load();
</script>`, user);
}

// Feature requests, problems and anything else, from anyone, signed in or not. Read by the people who run this Shed.
export const FEEDBACK_KINDS = {
  idea: ['Feature request', 'Something Shed should do, or do differently.'],
  problem: ['Something\'s wrong', 'A bug, an error, or a step that confused you.'],
  other: ['Anything else', 'A question, a note, or what you like.'],
  abuse: ['Report an app', 'Phishing, malware, spam, or something illegal or harmful on a Shed app.'],
};
export function feedbackPage(user, { kind = 'idea', message = '', email = '', page = '', error = '', contact = '', abuseEmail = '' } = {}) {
  if (!FEEDBACK_KINDS[kind]) kind = 'idea';
  const abuse = kind === 'abuse';
  return layout(abuse ? 'Report an app' : 'Feedback', `
<div class="narrow" style="max-width:720px">
  <span class="sh-label">${abuse ? 'Report an app' : 'Feedback'}</span>
  <h1 class="h-msg" style="margin-top:12px">${abuse ? 'Tell us what\'s wrong with this app.' : 'Tell us what Shed should do next.'}</h1>
  <p class="lead">${abuse
    ? `Apps on Shed are made by the people who publish them, not by Shed. If one is phishing, spreading malware, spamming or breaking the law, tell us and we'll look at it and take it down if it breaks the rules.${page ? ` You're reporting <b class="sh-mono">${esc(page)}</b>.` : ' Include the app\'s address.'}${abuseEmail ? ` You can also email <a href="mailto:${esc(abuseEmail)}">${esc(abuseEmail)}</a>.` : ''}`
    : `Ask for a feature, report something that broke, or just say what you think. Every message is read by the people building Shed${user ? ', and we reply to your email when there\'s news' : ''}.`}</p>
  <form method="post" action="/feedback" class="stack" style="margin-top:30px">
    ${error ? `<p class="form-error" id="fb-error" role="alert">${esc(error)}</p>` : ''}
    <fieldset class="kinds"><legend>What is it?</legend>
      ${Object.entries(FEEDBACK_KINDS).map(([k, [t, d]]) => `<label><input type="radio" name="kind" value="${k}"${k === kind ? ' checked' : ''}><span><b>${esc(t)}</b>${esc(d)}</span></label>`).join('')}
    </fieldset>
    <label>Your message<textarea name="message" maxlength="4000" required placeholder="${abuse ? 'What does the app do that it shouldn\'t? Where did you find the link?' : 'What would you like Shed to do? What were you trying to get done?'}"${error ? ' aria-invalid="true" aria-describedby="fb-error"' : ''}>${esc(message)}</textarea></label>
    ${user ? `<p class="sh-mute" style="font-size:14px;margin:0">Sending as <b class="sh-mono">${esc(user.email)}</b>.</p>`
      : `<label>Your email, if you'd like a reply<input type="email" name="email" value="${esc(email)}" placeholder="you@company.com" autocomplete="email"></label>`}
    <input type="hidden" name="page" value="${esc(page)}">
    <label class="hp" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
    <div class="row"><button>${abuse ? 'Send report' : 'Send feedback'}</button>${contact ? `<span class="sh-mute" style="font-size:14px">Rather talk? <a href="${esc(contact)}">Reach out</a>.</span>` : ''}</div>
  </form>
</div>`, user);
}

export function feedbackSent(user, kind) {
  return layout('Thanks', `
<div class="narrow">
  <span class="sh-label">Feedback sent</span>
  <h1 class="h-msg" style="margin-top:12px">Thank you. We've got it.</h1>
  <p class="lead">${kind === 'abuse' ? 'Thanks for telling us. Someone who runs Shed looks at every report.' : kind === 'problem' ? 'We look at every problem report. If we need more detail, we\'ll ask.' : kind === 'idea' ? 'Feature requests decide what we build next. Yours is on the list.' : 'We read every message.'}</p>
  <div class="row" style="margin-top:28px"><a class="sh-btn" href="/">${user ? 'Back to your apps' : 'Back to Shed'}</a><a class="sh-btn is-quiet" href="/feedback">Send more</a></div>
</div>`, user);
}
