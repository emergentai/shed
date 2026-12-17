// Paying for a team plan with Stripe: Checkout to start, the customer portal to manage or cancel,
// and webhooks to keep the subscription's state. Off unless the operator sets STRIPE_SECRET_KEY and
// STRIPE_PRICE_TEAM; a self-hosted Shed has no billing at all.
//
// No Stripe SDK: three form-encoded calls and one HMAC check. A team is made the moment Stripe says
// it's paid, from whichever arrives first: the person landing back on /upgrade/done, or the webhook.
// Both paths are idempotent. A lapsed subscription never deletes anything: the team keeps working,
// its page says so, and the operator decides (see the operations runbook).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { esc, layout, BILLING_JS } from './pages.js';
import { SUN_CSS } from './home.js';
import { plans, soloGains, TEAM_DEFAULTS } from './plans.js';

const API = 'https://api.stripe.com/v1';
export const LAPSED = new Set(['canceled', 'unpaid', 'incomplete_expired', 'past_due']);
/** Over for good: Stripe never restarts these, so a new checkout is the only way back. */
export const ENDED = new Set(['canceled', 'incomplete_expired']);

/** When a subscription renews, and when it ends if it's been cancelled. Newer Stripe API versions keep the period on its items. */
export function periodOf(sub) {
  if (!sub || typeof sub !== 'object') return undefined;
  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  const cancel = sub.cancel_at ?? (sub.cancel_at_period_end ? end : null);
  return { renews_at: end ? end * 1000 : null, cancel_at: cancel ? cancel * 1000 : null };
}

// Stripe's form encoding: nested keys as a[b][0][c].
export function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

// Checks a Stripe-Signature header against the raw body (Stripe's scheme: HMAC-SHA256 of "t.body").
export function verifySignature(raw, header, secret, { now = Date.now(), tolerance = 300 } = {}) {
  const parts = {};
  const v1 = [];
  for (const p of String(header || '').split(',')) {
    const [k, v] = p.split('=');
    if (k === 't') parts.t = v;
    if (k === 'v1' && v) v1.push(v);
  }
  if (!parts.t || !v1.length) return false;
  if (Math.abs(now / 1000 - Number(parts.t)) > tolerance) return false;
  const want = Buffer.from(createHmac('sha256', secret).update(`${parts.t}.${raw}`).digest('hex'));
  return v1.some((s) => { const got = Buffer.from(s); return got.length === want.length && timingSafeEqual(got, want); });
}

export function createStripe({ secretKey, priceId, soloPriceId, webhookSecret, portalConfig, fetch = globalThis.fetch } = {}) {
  const enabled = !!(secretKey && priceId);
  const solo = enabled && !!soloPriceId;
  async function call(method, path, body, version = '2024-06-20') {
    const r = await fetch(API + path, {
      method, headers: { authorization: `Bearer ${secretKey}`, 'content-type': 'application/x-www-form-urlencoded', 'stripe-version': version },
      body: body ? form(body).toString() : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error?.message || `Stripe answered ${r.status}`); e.status = 502; e.refused = r.status < 500; throw e; }
    return j;
  }
  return {
    enabled,
    solo,
    webhooks: !!webhookSecret,
    // kind 'team' (slug and name of the team to make, or to restart) or 'solo' (the person's own plan).
    // customer: who they were at Stripe last time, so one person keeps one billing history.
    // brand: { name, icon }, so Stripe's page looks like the one they came from, even on an account that sells other things.
    async checkout({ kind = 'team', email, customer, brand, slug, name, restart, planName, successUrl, cancelUrl }) {
      const md = kind === 'solo' ? { kind, email } : { kind, team_slug: slug, team_name: name, email, restart: restart ? '1' : undefined };
      const create = (who, look) => call('POST', '/checkout/sessions', {
        mode: 'subscription', ...who, client_reference_id: kind === 'solo' ? 'solo' : slug, allow_promotion_codes: 'true',
        line_items: { 0: { price: kind === 'solo' ? soloPriceId : priceId, quantity: 1 } },
        custom_text: planName ? { submit: { message: `${kind === 'solo' ? planName : name} is ready as soon as you pay, and you come straight back to Shed. Cancel any time.` } } : undefined,
        success_url: successUrl, cancel_url: cancelUrl, metadata: md, subscription_data: { metadata: md },
        branding_settings: look ? { display_name: look.name, background_color: '#f2c200', button_color: '#15140f', border_style: 'rectangular', icon: look.icon ? { type: 'url', url: look.icon } : undefined } : undefined,
      }, look ? '2025-09-30.clover' : undefined);
      // If Stripe turns down the nice version (a customer since removed, a picture it can't use), the plain one still takes the payment.
      const plain = { customer_email: email };
      let failed;
      for (const [who, look] of [...(customer ? [[{ customer }, brand]] : []), [plain, brand], ...(brand ? [[plain, null]] : [])]) {
        try { return await create(who, look); } catch (e) { if (!e.refused) throw e; failed = e; }
      }
      throw failed;
    },
    // With its subscription, to know when the plan renews and that it hasn't ended since.
    // A key that may not read subscriptions still gets the session.
    session: (id) => { const path = `/checkout/sessions/${encodeURIComponent(id)}`; return call('GET', path + '?expand[]=subscription').catch((e) => { if (!e.refused) throw e; return call('GET', path); }); },
    // The account's default portal settings unless the operator names Shed's own (STRIPE_PORTAL_CONFIG), for an
    // account that also sells other things.
    portal: (customer, returnUrl) => call('POST', '/billing_portal/sessions', { customer, return_url: returnUrl, configuration: portalConfig || undefined }),
    event(raw, header) {
      if (!webhookSecret) { const e = new Error('Webhooks are not set up.'); e.status = 404; throw e; }
      if (!verifySignature(raw, header, webhookSecret)) { const e = new Error('Bad signature.'); e.status = 400; throw e; }
      return JSON.parse(raw);
    },
  };
}

// A function, because home.js and this file import each other through pages.js.
const CSS = () => `${SUN_CSS}
.up { padding: 20px 0 88px; min-height: calc(100vh - 170px) }
.up .back { display: inline-block; font: 500 12px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--ink-2); text-decoration: none } .up .back:hover { background: none; color: var(--ink); text-decoration: underline }
.up-cols { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); grid-template-rows: auto 1fr; gap: 0 72px; align-items: start; margin-top: 36px }
.up h1 { font-size: clamp(44px, 6.2vw, 84px) }
.up .sub { margin: 20px 0 0; font-size: 19px; line-height: 1.45; color: var(--ink-2); max-width: 44ch }
.gain { width: 100%; max-width: 560px; margin-top: 36px; border-collapse: collapse; border-top: 2px solid var(--ink) }
.gain th, .gain td { padding: 12px 0; text-align: left; border-bottom: 1px solid var(--hair); font-size: 16px } .gain thead th { font: 500 11.5px/1 var(--mono); text-transform: uppercase; letter-spacing: .09em; color: var(--mute) }
.gain tbody th { font-weight: 500 } .gain td { font: 400 15px/1.4 var(--mono); color: var(--mute) } .gain td:last-child { font-weight: 600; color: var(--ink) }
.gets { list-style: none; margin: 36px 0 0; padding: 0; max-width: 560px; border-top: 2px solid var(--ink) } .gets li { padding: 13px 0; border-bottom: 1px solid var(--hair); font-size: 16.5px }
.up-card { background: #fffdf3; border: 2px solid #15140f; box-shadow: 10px 10px 0 #15140f; padding: 30px 30px 26px; --paper: #fffdf3; --signal: #f2c200; --mute: #6b675c; --ink-2: #45413a; color-scheme: light; animation: up-in .35s cubic-bezier(.2, .7, .2, 1) both }
@keyframes up-in { from { opacity: 0; transform: translateY(10px) } } @media (prefers-reduced-motion: reduce) { .up-card { animation: none } }
.up-for { display: grid; grid-template-columns: 1fr 1fr; margin: 0 0 26px; border: 1.5px solid #15140f } .up-for a { padding: 11px 10px; text-align: center; text-decoration: none; font: 650 14.5px/1 var(--sans) } .up-for a[aria-current], .up-for a[aria-current]:hover { background: #15140f; color: #fffdf3 }
.up-price { display: flex; align-items: flex-end; gap: 12px } .up-intro { margin: 12px 0 0; font-size: 14.5px; font-weight: 600; color: var(--ink-2) } .up-price s { display: block; margin-bottom: 6px; font: 800 24px/1 var(--sans); color: var(--mute); text-decoration-thickness: 2px } .up-bigger { margin: 18px 0 0; font-size: 15px } .up-price b { font: 800 76px/.82 var(--sans); font-stretch: 122%; letter-spacing: -.06em; margin-left: -3px } .up-price span { font-size: 15.5px; line-height: 1.25; color: var(--ink-2) }
.up-facts { margin: 0 0 22px; border-top: 1px solid var(--hair) } .up-facts div { display: flex; justify-content: space-between; gap: 16px; padding: 11px 0; border-bottom: 1px solid var(--hair); font-size: 15px } .up-facts dt { color: var(--mute) } .up-facts dd { margin: 0; text-align: right; overflow-wrap: anywhere; min-width: 0 }
.up-card form { margin: 26px 0 0 } .up-hint + .up-facts { margin-top: 18px } .up-card label + label { margin-top: 18px } .up-card label input { width: 100% } .addr { display: flex; align-items: stretch } .addr input { flex: 1 1 0 } .addr > span { flex: none; display: flex; align-items: center; padding: 0 12px; border: 1.5px solid #15140f; border-left: 0; background: #f0ecdc; font: 400 14px/1.3 var(--mono); text-transform: none; letter-spacing: 0; color: var(--ink-2) }
.up-hint { min-height: 1.4em; margin: 8px 0 0; font-size: 14px; color: var(--mute) } .up-hint.is-ok { color: #2c6e3f } .up-hint.is-bad { color: #b02a14; font-weight: 600 }
.up-card button { width: 100%; justify-content: center; padding: 18px 20px; font-size: 17px } .up-card button:disabled, .up-card button:disabled:hover { background: #15140f; color: #fffdf3; border-color: #15140f; opacity: .72; cursor: progress }
.up-fine { margin: 14px 0 0; max-width: none; font-size: 13.5px; line-height: 1.45; color: var(--mute) } .up-err { margin: 12px 0 0; font-size: 14.5px; font-weight: 600; color: #b02a14 } .up-err:empty { display: none }
.up-note { margin: 0 0 22px; max-width: none; padding: 11px 13px; border-left: 5px solid #f2c200; background: #f0ecdc; font-size: 15px }
.up-one { max-width: 720px; padding-top: 8vh } .up-one .row { margin-top: 30px }
.wait { width: 220px; height: 12px; margin-top: 34px; border: 2px solid var(--ink); overflow: hidden } .wait i { display: block; width: 40%; height: 100%; background: var(--ink); animation: wait 1.3s ease-in-out infinite alternate } @keyframes wait { to { transform: translateX(150%) } }
@media (prefers-reduced-motion: reduce) { .wait i { animation: none; width: 100% } }
@media (max-width: 900px) { .up { padding-bottom: 56px } .up-cols { grid-template-columns: minmax(0, 1fr); margin-top: 26px; gap: 26px } .up .sub { font-size: 17px; margin-top: 14px } .gain, .gets { margin-top: 4px } .up-more { order: 2 } .up-card { padding: 24px 20px 22px; box-shadow: 6px 6px 0 #15140f } }
`;

// /upgrade: the last page before Stripe's. What you get, what it costs, and one button.
// Solo has nothing to fill in; a team needs its name and address. The payer is the team's admin.
export function upgradePage(user, cfg, { solo = false, plan = 'free', canSolo = false, cancelled = false, apps = 0, name = '', slug = '' } = {}) {
  const list = plans(cfg), p = list.find((x) => x.id === (solo ? 'solo' : 'team'));
  const page = (title, body) => layout(title, `<div class="sun up"><div class="w">${body}</div></div>`, user, { head: `<style>${CSS()}</style>` });
  if (solo && plan !== 'free') {
    const paid = plan === 'solo';
    return page(p.name, `<div class="up-one"><h1>${paid ? `You’re on ${esc(p.name)}.` : 'You have plenty of room.'}</h1>
      <p class="sub">${paid ? 'You’re all set. Your card, invoices and cancelling are on your account page.' : `Your account already has more room than ${esc(p.name)} gives, so there’s nothing to buy.`}</p>
      <div class="row"><a class="sh-btn" href="/">Your apps</a><a class="sh-btn is-quiet" href="/account">Your account</a></div></div>`);
  }
  const t = cfg.teamPlan || TEAM_DEFAULTS, free = cfg.freePlan;
  const full = solo && free && apps >= free.apps;
  const lines = p.lines(free, t, cfg.baseHost);
  const more = solo
    ? `<table class="gain"><thead><tr><th></th><th>Now</th><th>${esc(p.name)}</th></tr></thead><tbody>${soloGains(cfg).map(([k, a, b]) => `<tr><th scope="row">${k}</th><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table>`
    : `<ul class="gets">${[...lines, 'Viewers outside the team are free'].map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${p.bigger ? `<p class="up-bigger"><a href="${esc(p.bigger.href)}">${esc(p.bigger.text(t))}</a></p>` : ''}`;
  const legal = cfg.legal?.terms ? ' By paying you agree to the <a href="/terms" target="_blank">terms</a>.' : '';
  return page(solo ? `Go ${p.name}` : 'Start a team', `<a class="back" href="/">← Your apps</a>
<div class="up-cols">
  <div class="up-say"><h1>${solo ? `Go ${esc(p.name)}.` : 'Start a team.'}</h1>
    <p class="sub">${solo ? `${full ? `You’ve used all ${free.apps} of your free apps. ` : ''}Keep everything you’ve made, at the same links, and get room for more.` : 'One place for the apps a group makes together. Your own apps stay yours, and nobody else needs a card.'}</p></div>
  <div class="up-card" style="grid-row: span 2">
    ${canSolo ? `<nav class="up-for" aria-label="Who it's for"><a href="/upgrade?plan=solo"${solo ? ' aria-current="page"' : ''}>Just me</a><a href="/upgrade"${solo ? '' : ' aria-current="page"'}>A group</a></nav>` : ''}
    ${cancelled ? '<p class="up-note" role="status"><b>No charge was made.</b> Everything here is as you left it.</p>' : ''}
    <div class="up-price"><b>${esc(p.price)}</b><span>${p.was ? `<s>${esc(p.was)}</s>` : ''}${esc(p.per)}</span></div>${p.note ? `<p class="up-intro">${esc(p.note)}</p>` : ''}
    <form id="up">
      ${solo ? '' : `<label>Team name <input name="name" required maxlength="80" value="${esc(name)}" placeholder="Acme" autocomplete="organization"${name ? '' : ' autofocus'}></label>
      <label>Team address <span class="addr"><input name="slug" required maxlength="40" pattern="[a-z0-9\\-]{1,40}" value="${esc(slug)}" placeholder="acme" autocapitalize="off" autocomplete="off" spellcheck="false" aria-describedby="hint"><span>.${esc(cfg.baseHost)}</span></span></label>
      <p class="up-hint" id="hint" role="status">Where your team finds its apps.</p>`}
      <dl class="up-facts"><div><dt>Account</dt><dd>${esc(user.email)}</dd></div><div><dt>Renews</dt><dd>Every month, until you cancel</dd></div><div><dt>If you cancel</dt><dd>Your apps and data stay</dd></div></dl>
      <button id="go">Continue to payment</button>
      <p class="up-err" role="alert" id="err"></p>
      <p class="up-fine">Next is Stripe’s secure payment page. Your card never touches Shed, and you come straight back here. Stripe may show the price in your own currency, and tax may be added where it applies.${legal}</p>
    </form>
  </div>
  <div class="up-more">${more}</div>
</div>
<script>${BILLING_JS}
(() => {
  const f = document.getElementById('up'), go = document.getElementById('go'), err = document.getElementById('err'), hint = document.getElementById('hint');
  const name = f.elements.name, slug = f.elements.slug;
  if (slug) {
    const tidy = (v) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    const say = (text, cls) => { hint.textContent = text; hint.className = 'up-hint' + (cls ? ' ' + cls : ''); };
    let touched = !!slug.value, wait, n = 0;
    const check = () => {
      clearTimeout(wait); const mine = ++n, want = slug.value;
      if (!want) return say('Where your team finds its apps.');
      say('Checking…');
      wait = setTimeout(async () => {
        try {
          const r = await fetch('/api/billing/address?slug=' + encodeURIComponent(want), { headers: { 'x-shed-csrf': '1' } }), j = await r.json();
          if (mine === n) r.ok ? say('✓ ' + want + '.${cfg.baseHost} is yours if you want it.', 'is-ok') : say(j.error, 'is-bad');
        } catch { if (mine === n) say(''); }
      }, 300);
    };
    name.addEventListener('input', () => { if (!touched) { slug.value = tidy(name.value).replace(/^-|-$/g, ''); check(); } });
    slug.addEventListener('input', () => { touched = !!slug.value; const v = tidy(slug.value); if (v !== slug.value) slug.value = v; check(); });
    if (slug.value) check();
  }
  f.addEventListener('submit', (e) => {
    e.preventDefault(); err.textContent = '';
    goBilling(go, '/api/billing/checkout', ${solo ? "{ plan: 'solo' }" : '{ name: name.value, slug: slug.value }'}, (m) => { err.textContent = m; });
  });
})();
</script>`);
}

// Back from Stripe, but Stripe isn't answering us yet. Look again by itself; never leave someone who just paid at a dead end.
export function confirmingPage(user, cfg, id, tries) {
  const slow = tries >= 8;
  const next = `/upgrade/done?session_id=${encodeURIComponent(id)}&try=${slow ? 0 : tries + 1}`;
  return layout('Confirming your payment', `<div class="sun up"><div class="w"><div class="up-one"><h1>${slow ? 'This is taking longer than usual.' : 'Confirming your payment.'}</h1>
<p class="sub">${slow ? 'If you paid, your plan switches on by itself in a few minutes, and we’ll email you when it does. You don’t need to pay again.' : 'It usually takes a few seconds. You don’t need to do anything.'}</p>
${slow ? `<div class="row"><a class="sh-btn" href="${esc(next)}">Check again</a><a class="sh-btn is-quiet" href="/">Your apps</a>${cfg.contact ? `<a href="${esc(cfg.contact)}">Get help</a>` : ''}</div>` : '<div class="wait" aria-hidden="true"><i></i></div>'}</div></div></div>`,
  user, { head: `<style>${CSS()}</style>${slow ? '' : `<meta http-equiv="refresh" content="2;url=${esc(next)}">`}` });
}
