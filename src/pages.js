// Server-rendered pages for the platform host. No build step, no framework.
// The look lives in sdk/kit.css (served at /_shed/kit.css); this file only adds page layout.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const REPO = 'https://github.com/emergentai/shed';
// The public pages' nav: four links, no more.
export const siteNav = (cfg) => [...(cfg?.site ? [['/use-cases', 'Use cases'], ['/pricing', 'Pricing']] : []), ['/docs', 'Docs'], [REPO, 'GitHub']];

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
.theme-btn span { display: none }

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

// What a link to a public page shows when it's pasted into a chat, a post or a search result. The server
// fills in the parts that need its own address (canonical link, og:url, the picture's full URL) where it
// finds the marker; opts.image is a picture on this server, such as '/_shed/demos/crm.jpg'.
const shareTags = (title, opts) => `<meta property="og:type" content="website"><meta property="og:site_name" content="Shed">`
  + `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(opts.description)}">`
  + `<!--sh-share:${String(opts.image || '').replace(/[^\w./@-]/g, '')}-->`;

export function layout(title, body, user, opts = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — Shed</title>${opts.description ? `<meta name="description" content="${esc(opts.description)}">${shareTags(title, opts)}` : ''}${opts.head || ''}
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
<footer class="sh-foot"><div class="sh-frame${opts.wide ? ' is-wide' : ''}"><span class="sh-label"><a href="https://emergentai.ca">EmergentAI</a></span>
<span class="sh-label"><!--sh-legal--><a href="${esc((opts.home || '').replace(/\/$/, ''))}/feedback" data-feedback>Feedback</a> · <a href="${esc((opts.home || '').replace(/\/$/, ''))}/abuse">Report abuse</a> · <a href="${REPO}">Open source</a></span></div></footer>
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
export { useCases, useCasePage } from './usecases.js';
export { dashboard } from './dashboard.js';
export { appPage } from './app-page.js';
export { connect } from './connect.js';
export { migrate } from './migrate.js';
export { teamPage, teamHome } from './teams.js';
import { SUN_CSS } from './home.js';
import { DEFAULT_SERVER } from './client.js';

// A quiet way to report an app for abuse, on Shed's own pages about that app (Shed adds nothing to apps' pages).
export const reportHref = (slug, home = '') => `${String(home).replace(/\/$/, '')}/feedback?kind=abuse&app=${encodeURIComponent(slug)}`;
const reportLink = (slug, home = '') => slug ? `<p class="sh-mute" style="font-size:13px;margin-top:28px">Something wrong with this app? <a href="${esc(reportHref(slug, home))}" rel="nofollow">Report it</a>.</p>` : '';

// The one account that signs in with a password (cfg.reviewLogin), for app-directory reviewers.
export function reviewLogin(email, next, error = '') {
  return layout('Sign in', `
<div class="narrow">
  <h1 class="h-msg">Sign in.</h1>
  <form method="post" action="/login/password" class="stack" style="margin-top:30px"><input type="hidden" name="next" value="${esc(next)}"><input type="hidden" name="email" value="${esc(email)}">
    ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
    <label>Password<input type="password" name="password" autocomplete="current-password" required autofocus></label>
    <div><button>Sign in</button></div>
  </form>
</div>`, null, { signingIn: true });
}

// Signing in and writing to us: one cream card on the yellow, like the rest of the public site.
// A function, because home.js and this file import each other.
const DOOR_CSS = () => `${SUN_CSS}
.door { background: #f2c200; padding: 64px 20px 96px; min-height: calc(100vh - 190px) }
.door-card { margin: 0 auto; background: #fffdf3; color: #15140f; border: 2px solid #15140f; box-shadow: 10px 10px 0 #15140f; padding: 44px 44px 40px; --ink: #15140f; --ink-2: #45413a; --mute: #6b675c; --paper: #fffdf3; --paper-2: #f0ecdc; --hair: rgba(21, 20, 15, .16); color-scheme: light }
@media (max-width: 600px) { .door { padding: 24px 14px 48px } .door-card { padding: 28px 20px; box-shadow: none } }
`;

export function login(next, { email = '', error = '', appName = '', google = false } = {}) {
  const connecting = String(next).startsWith('/oauth/authorize');
  return layout(appName ? `Sign in to open ${appName}` : connecting ? 'Sign in to connect' : 'Sign in', `
<div class="door"><div class="narrow door-card">
  <h1 class="h-msg">${appName ? `Sign in to open ${esc(appName)}.` : connecting ? 'Sign in to connect your AI app.' : 'Sign in.'}</h1>
  ${appName ? '<p class="lead">Use the email address it was shared with. We’ll send you a link to sign in, and there’s no password to make.</p>' : connecting ? '<p class="lead">Keep this window open. We’ll email you a link, and this page carries on when you click it.</p>' : '<p class="lead">We’ll email you a link, so there’s no password to remember. New here? This makes your account too.</p>'}
  <form method="post" action="/login" class="stack" style="margin-top:30px"><input type="hidden" name="next" value="${esc(next)}">
    ${error ? `<p class="form-error" id="login-error" role="alert">${esc(error)}</p>` : ''}
    <label>Email<input type="email" name="email" value="${esc(email)}" placeholder="you@example.com" autocomplete="email webauthn" required autofocus${error ? ' aria-invalid="true" aria-describedby="login-error"' : ''}></label>
    <div><button>Send link</button></div>
  </form>
  <div class="google-row" id="pk-row" hidden><button type="button" class="is-quiet" id="pk-btn">${KEY_ICON}Use a passkey</button></div>
  <p class="form-error" id="pk-error" role="alert" hidden></p>
  ${google ? `<form method="post" action="/login/google" class="google-row"><input type="hidden" name="next" value="${esc(next)}">
    <button class="is-quiet google">${GOOGLE_G}Continue with Google</button></form>` : ''}
  ${reportLink(appName)}
</div></div>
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
</script>`, null, { signingIn: true, head: `<style>${DOOR_CSS()}</style>` });
}

export const KEY_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M10.85 12.15 19 4M18 5l2 2M15 8l2 2"/></svg>`;

// Base64url both ways, and a JSON POST that throws the server's message. Shared by sign-in and the account page.
export const PASSKEY_JS = `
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

// Buttons that lead to Stripe: say so while it opens, show what went wrong in place, and wake up again if the person comes back.
export const BILLING_JS = `
async function goBilling(btn, path, body, fail) {
  const label = btn.textContent; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Opening Stripe…';
  const reset = () => { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = label; };
  addEventListener('pageshow', (e) => { if (e.persisted) reset(); }, { once: true });
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 502 ? 'Stripe didn’t answer. Nothing was charged. Try again in a minute.' : j.error || 'Something went wrong. Try again.');
    location.href = j.url;
  } catch (e) { reset(); fail(e instanceof TypeError ? 'You seem to be offline. Nothing was charged.' : e.message); }
}`;

const longDate = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// The plan on the account page: what it is, how much is used, what happens next, and the one button that fits.
function planBox(plan, cfg, { billing, upgrade }) {
  const { apps } = plan.limits, used = plan.usage.apps, b = plan.billing || {};
  const price = plan.name === 'solo' && cfg.soloPrice ? cfg.soloPrice : plan.name === 'free' ? '$0' : '';
  const late = b.status === 'past_due' || b.status === 'unpaid';
  const next = late ? 'Your last payment didn’t go through. Update your card to keep your plan.'
    : b.ends_at ? `Ends on ${longDate(b.ends_at)}, then you’re on ${cfg.planNames.free}. Your apps and data stay.`
    : b.renews_at > Date.now() ? `Renews on ${longDate(b.renews_at)}.`
    : plan.name === 'free' && apps && used >= apps ? 'Your apps keep running. To add another, make room or upgrade.' : '';
  const teams = plan.teams.map((t) => `<li><span><b>${esc(t.name)}</b> <span class="sh-mute">${esc(t.plan)} · ${t.usage.apps}${t.limits.apps ? ` of ${t.limits.apps}` : ''} apps</span></span><a href="/teams/${esc(t.slug)}">${t.role === 'admin' ? 'Manage' : 'Open'}</a></li>`).join('');
  return `<section class="plan-box${late ? ' is-late' : ''}"><div class="plan-top"><div><h2>${esc(plan.label)}</h2>${price ? `<span class="sh-mono sh-mute">${esc(price)}</span>` : ''}</div>
    <div class="row">${billing ? `<button class="${late ? '' : 'is-quiet '}is-small" id="billing">${late ? 'Update card' : b.ends_at ? `Keep ${esc(plan.label)}` : 'Billing'}</button>` : ''}${plan.name === 'free' && cfg.site ? `<a class="sh-btn is-small" href="${esc(upgrade)}${upgrade.includes('?') ? '&' : '?'}from=account">Upgrade</a>` : ''}</div></div>
    ${apps ? `<div class="plan-bar"><i style="width:${Math.min(100, Math.round((used / apps) * 100))}%"></i></div><p class="sh-mono">${used} of ${apps} apps</p>` : ''}
    ${next ? `<p>${esc(next)}</p>` : ''}<p class="form-error" id="billing-error" role="alert" hidden></p>${teams ? `<ul>${teams}</ul>` : ''}</section>`;
}
const PLAN_CSS = `<style>
.plan-box { margin-top: 30px; padding: 22px 24px; border: 2px solid var(--ink); background: #f2c200; color: #15140f; --ink: #15140f; --ink-2: #39331d; --mute: #5d4d0c; --paper: #f2c200; --hair: rgba(21, 20, 15, .25); --signal: #fffdf3 } .plan-box.is-late { border-left-width: 10px }
.plan-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap } .plan-top > div:first-child { display: flex; align-items: baseline; gap: 12px } .plan-box h2 { font-size: 30px }
.plan-bar { height: 12px; margin-top: 18px; border: 2px solid var(--ink) } .plan-bar i { display: block; height: 100%; background: var(--ink) } .plan-box p { margin: 8px 0 0 }
.plan-box ul { list-style: none; margin: 18px 0 0; padding: 0 } .plan-box li { display: flex; justify-content: space-between; gap: 14px; padding: 10px 0; border-top: 1px solid var(--hair) } .plan-box li:last-child { padding-bottom: 0 }
</style>`;

// Your account: who you're signed in as, and the passkeys that can sign you in.
export function account(user, cfg, passkeys, { plan = null, billing = false, upgrade = '/pricing' } = {}) {
  return layout('Your account', `
<div class="narrow">
  <h1 class="h-msg">Account</h1>
  <p class="lead">Your plan, and how you sign in.</p>
  ${plan && cfg.freePlan ? PLAN_CSS + planBox(plan, cfg, { billing, upgrade }) : ''}
  <section style="margin-top:36px">
    <h2>Passkeys</h2>
    <p class="form-error" id="pk-error" role="alert" hidden></p>
    <table class="sh-ledger" id="pk-list" style="margin-top:18px"${passkeys.length ? '' : ' hidden'}><thead><tr><th>Passkey</th><th>Added</th><th>Last used</th><th></th></tr></thead><tbody>${passkeys.map((k) => `
      <tr data-id="${esc(k.id)}"><td>${esc(k.name)}</td><td class="sh-mono">${new Date(k.created_at).toISOString().slice(0, 10)}</td><td class="sh-mono">${k.last_used_at ? new Date(k.last_used_at).toISOString().slice(0, 10) : 'Never'}</td>
      <td style="text-align:right;white-space:nowrap"><button class="is-quiet is-small" data-rename>Rename</button> <button class="is-quiet is-small" data-remove>Remove</button></td></tr>`).join('')}</tbody></table>
    <p class="sh-mute" id="pk-none"${passkeys.length ? ' hidden' : ''} style="margin-top:14px">Sign in with your face, fingerprint or screen lock, without waiting for an email. A passkey stays on your device or in your password manager, and you can remove it here.</p>
    <div class="row" style="margin-top:20px"><button id="pk-add">${KEY_ICON}Add a passkey</button></div>
    <p class="sh-mute" id="pk-unsupported" hidden>This browser can't make passkeys.</p>
  </section>
</div>
<script>${PASSKEY_JS}${BILLING_JS}
document.getElementById('billing')?.addEventListener('click', (e) => { const out = document.getElementById('billing-error'); out.hidden = true; goBilling(e.currentTarget, '/api/billing/portal', {}, (m) => { out.textContent = m; out.hidden = false; }); });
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
  <p class="lead">We sent a link to <b>${esc(email)}</b>. It works for 15 minutes.</p>
  ${waiting ? '<p class="sh-note" style="margin:0 0 18px"><b>Keep this window open.</b> Click the link, or type the code here.</p>' : ''}
  <form method="post" action="/login/code" class="code-form" style="margin:6px 0 22px"><input type="hidden" name="email" value="${esc(email)}"><input type="hidden" name="next" value="${esc(next)}">
    ${codeError ? `<p class="form-error" role="alert">${esc(codeError)}</p>` : ''}
    <label>Code from the email<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" placeholder="123 456" required style="font:600 24px/1.2 var(--mono);letter-spacing:.12em;max-width:200px"></label>
    <div style="margin-top:12px"><button>Sign in</button></div>
  </form>${devCode ? `<p class="sh-mute" style="font-size:14px">Dev mode code: <b>${esc(devCode)}</b></p>` : ''}
  <p class="sh-mute">Not there? Check spam or <a href="/login">send another</a>.</p>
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
  <p class="lead">Go back to your chat app. You can close this tab.</p>
  <p class="sh-mute"><a href="${esc(next)}">Or continue here</a>.</p>
</div>`, user, { signingIn: true });
}

export function confirm(token, next, row, code = null, appName = '') {
  const device = !!row.device_code;
  return layout('Confirm sign-in', `
<div class="narrow">
  <h1 class="h-msg">${device ? 'Approve this terminal?' : appName ? `Open ${esc(appName)}.` : 'One more click.'}</h1>
  <p class="lead">${device ? `It will sign in as <b>${esc(row.email)}</b>. Approve only if you started this and your terminal shows this code:` : `Signing in as <b>${esc(row.email)}</b>.`}</p>
  ${code ? `<p class="device-code sh-mono" aria-label="Code ${esc(code.split('').join(' '))}">${esc(code)}</p><p class="sh-mute" style="font-size:14px">Different code? Choose Not me.</p>` : ''}
  <form method="post" action="/login/verify" style="margin-top:28px"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="next" value="${esc(next)}">
    <div class="row">${device
      ? '<button>Approve terminal</button><a class="sh-btn is-quiet" href="/">Not me</a>'
      : `<button autofocus>Continue as ${esc(row.email)}</button><a class="sh-btn is-quiet" href="/login">Not you?</a>`}</div>
  </form>
  ${device ? '' : reportLink(appName)}
</div>`, null, { signingIn: true });
}

// After "Approve terminal": the person came from their terminal or agent, so send them back to it.
export function terminalDone(user) {
  return layout('Terminal signed in', `
<div class="narrow">
  <h1 class="h-msg">Your terminal is signed in.</h1>
  <p class="lead">Go back and tell your agent you've approved.</p>
  <div class="row" style="margin-top:28px"><a class="sh-btn" href="/">Your apps</a></div>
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
  <p class="lead">It isn't shared with <b>${esc(email)}</b>.</p>
  <table class="sh-ledger facts"><tbody>
    <tr><td>App</td><td><b>${esc(app.name)}</b></td></tr>
    <tr><td>Owner</td><td class="sh-mono">${esc(ownerEmail || 'unknown')}</td></tr>
    ${when ? `<tr><td>Updated</td><td class="sh-mono">${when} · v${app.current_version}</td></tr>` : ''}
  </tbody></table>
  <div class="row" style="margin-top:28px">${mail ? `<a class="sh-btn" href="${mail}">Ask for access</a>` : ''}<a class="sh-btn is-quiet" href="/_shed/logout?switch=1">Use another account</a></div>
  ${reportLink(app.slug, home)}
</div>`, null, { home });
}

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

// Feature requests, problems and anything else, from anyone, signed in or not. Read by the people who run this Shed.
export const FEEDBACK_KINDS = {
  idea: ['Idea', ''],
  problem: ['Problem', ''],
  other: ['Other', ''],
  abuse: ['Report an app', ''],
};
export function feedbackPage(user, { kind = 'idea', message = '', email = '', page = '', error = '', contact = '', abuseEmail = '' } = {}) {
  if (!FEEDBACK_KINDS[kind]) kind = 'idea';
  const abuse = kind === 'abuse';
  return layout(abuse ? 'Report an app' : 'Feedback', `
<div class="door"><div class="narrow door-card" style="max-width:780px">
  <h1 class="h-msg">${abuse ? 'Report an app.' : 'What should we fix or build?'}</h1>
  <p class="lead">${abuse
    ? `Phishing, malware, spam or anything illegal. We review every report.${page ? ` You're reporting <b class="sh-mono">${esc(page)}</b>.` : ' Include the app\'s address.'}${abuseEmail ? ` Or email <a href="mailto:${esc(abuseEmail)}">${esc(abuseEmail)}</a>.` : ''}`
    : 'Tell us what got in your way, or what you wish Shed could do. We read every message. Leave your email if you’d like a reply.'}</p>
  <form method="post" action="/feedback" class="stack" style="margin-top:30px">
    ${error ? `<p class="form-error" id="fb-error" role="alert">${esc(error)}</p>` : ''}
    <fieldset class="kinds"><legend class="skip">Kind</legend>
      ${Object.entries(FEEDBACK_KINDS).map(([k, [t, d]]) => `<label><input type="radio" name="kind" value="${k}"${k === kind ? ' checked' : ''}><span><b>${esc(t)}</b>${esc(d)}</span></label>`).join('')}
    </fieldset>
    <label>Message<textarea name="message" maxlength="4000" required placeholder="${abuse ? 'What does it do, and where did you find it?' : 'What were you trying to do, and what happened?'}"${error ? ' aria-invalid="true" aria-describedby="fb-error"' : ''}>${esc(message)}</textarea></label>
    ${user ? ``
      : `<label>Email, for a reply<input type="email" name="email" value="${esc(email)}" placeholder="you@company.com" autocomplete="email"></label>`}
    <input type="hidden" name="page" value="${esc(page)}">
    <label class="hp" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
    <div class="row"><button>Send</button>${contact ? `<span class="sh-mute" style="font-size:14px"><a href="${esc(contact)}">Or talk to us</a></span>` : ''}</div>
  </form>
</div></div>`, user, { head: `<style>${DOOR_CSS()}</style>` });
}

export function feedbackSent(user, kind) {
  return layout('Thanks', `
<div class="door"><div class="narrow door-card">
  <h1 class="h-msg">Thank you.</h1>
  <p class="lead">${kind === 'abuse' ? 'We\'ll look at the app and take it down if it breaks the rules.' : 'We read every message, and what people tell us decides what we fix next.'}</p>
  <div class="row" style="margin-top:28px"><a class="sh-btn" href="/">${user ? 'Back to your apps' : 'Back to Shed'}</a><a class="sh-btn is-quiet" href="/feedback">Send more</a></div>
</div></div>`, user, { head: `<style>${DOOR_CSS()}</style>` });
}
