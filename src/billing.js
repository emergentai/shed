// Paying for a team plan with Stripe: Checkout to start, the customer portal to manage or cancel,
// and webhooks to keep the subscription's state. Off unless the operator sets STRIPE_SECRET_KEY and
// STRIPE_PRICE_TEAM; a self-hosted Shed has no billing at all.
//
// No Stripe SDK: three form-encoded calls and one HMAC check. A team is made the moment Stripe says
// it's paid, from whichever arrives first: the person landing back on /upgrade/done, or the webhook.
// Both paths are idempotent. A lapsed subscription never deletes anything: the team keeps working,
// its page says so, and the operator decides (see the operations runbook).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { esc, layout } from './pages.js';

const API = 'https://api.stripe.com/v1';
export const LAPSED = new Set(['canceled', 'unpaid', 'incomplete_expired', 'past_due']);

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
  const solo = !!(secretKey && soloPriceId);
  async function call(method, path, body) {
    const r = await fetch(API + path, {
      method, headers: { authorization: `Bearer ${secretKey}`, 'content-type': 'application/x-www-form-urlencoded', 'stripe-version': '2024-06-20' },
      body: body ? form(body).toString() : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error?.message || `Stripe answered ${r.status}`); e.status = 502; throw e; }
    return j;
  }
  return {
    enabled,
    solo,
    webhooks: !!webhookSecret,
    // kind 'team' (slug and name of the team to make) or 'solo' (the person's own plan).
    checkout: ({ kind = 'team', email, slug, name, successUrl, cancelUrl }) => {
      const md = kind === 'solo' ? { kind, email } : { kind, team_slug: slug, team_name: name, email };
      return call('POST', '/checkout/sessions', {
        mode: 'subscription', customer_email: email, client_reference_id: kind === 'solo' ? 'solo' : slug, allow_promotion_codes: 'true',
        line_items: { 0: { price: kind === 'solo' ? soloPriceId : priceId, quantity: 1 } },
        success_url: successUrl, cancel_url: cancelUrl, metadata: md, subscription_data: { metadata: md },
      });
    },
    session: (id) => call('GET', `/checkout/sessions/${encodeURIComponent(id)}`),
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

const CSS = `<style>
.up { max-width: 620px; padding: 26px 0 40px }
.up form { display: grid; gap: 18px; margin-top: 30px }
.up label { display: grid; gap: 8px; font-weight: 600 }
.up .addr { display: flex; align-items: center; gap: 8px; flex-wrap: wrap } .up .addr input { flex: 1 1 200px }
.up ul { margin: 26px 0 0; padding-left: 20px; line-height: 1.8; color: var(--ink-2) }
.up .err { color: var(--signal); min-height: 1.4em }
</style>`;

// /upgrade: pay for Solo (nothing to fill in) or a team (its name and address). The payer is the team's admin.
export function upgradePage(user, cfg, { solo = false, already = false, cancelled = false } = {}) {
  const name = solo ? cfg.planNames.solo : cfg.planNames.team;
  const price = solo ? cfg.soloPrice : cfg.teamPrice;
  const body = `${CSS}<div class="up">
<span class="sh-label">${esc(name)}${price ? ' · ' + esc(price) : ''}</span>
<h1 class="h-msg" style="margin-top:14px">${already ? `You're on ${esc(name)}.` : solo ? 'Go Solo.' : 'Start a team.'}</h1>
<p class="lead" style="margin-top:18px">${already ? 'Manage it from <a href="/account">your account</a>.' : cancelled ? 'No charge was made.' : solo ? 'More apps, more room, your own names.' : 'You\'re the admin. Add people after.'}</p>
${already ? '' : `<form id="up">
${solo ? '' : `  <label>Team name <input name="name" required maxlength="80" placeholder="Acme" autocomplete="organization"></label>
  <label>Address <span class="addr"><input name="slug" required maxlength="40" pattern="[a-z0-9-]{1,40}" placeholder="acme" autocapitalize="off" spellcheck="false"><span class="sh-mono sh-mute">.${esc(cfg.baseHost)}</span></span></label>`}
  <p class="err" role="alert" id="err"></p>
  <div class="row"><button id="go">Continue to payment</button><span class="sh-mute" style="font-size:14px">${esc(user.email)} · cancel any time</span></div>
</form>`}</div>
<script>
const f = document.getElementById('up');
if (f && f.name && f.name.tagName === 'INPUT') {
  f.name.addEventListener('input', () => { if (!f.slug.dataset.touched) f.slug.value = f.name.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); });
  f.slug.addEventListener('input', () => { f.slug.dataset.touched = '1'; });
}
if (f) f.addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = document.getElementById('go'); b.disabled = true; b.textContent = 'Opening Stripe…';
  const body = ${solo ? "{ plan: 'solo' }" : "{ name: f.name.value, slug: f.slug.value.trim().toLowerCase() }"};
  try {
    const r = await fetch('/api/billing/checkout', { method: 'POST', headers: { 'x-shed-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Something went wrong.');
    location.href = j.url;
  } catch (err) { document.getElementById('err').textContent = err.message; b.disabled = false; b.textContent = 'Continue to payment'; }
});
</script>`;
  return layout(solo ? 'Go Solo' : 'Start a team', body, user);
}
