// Custom domains (beta): an app served from the owner's own domain, like rohan.example.com or example.com.
//
// A domain goes waiting_dns -> issuing -> live.
//   waiting_dns  the owner hasn't added the TXT record that proves they own the domain
//   issuing      ownership is proven; waiting for the certificate (and for DNS to point at Shed)
//   live         served over HTTPS
//   failed       never verified within a week
// Who may add or advance a domain is the custom_domains flag (server.js asks it through mayAdvance); a live domain is served whatever the flag says.
// Only live domains are routed. Looking up DNS and asking for certificates are injected, so tests run without either.
import dns from 'node:dns/promises';

export const DOMAIN_STATES = ['waiting_dns', 'issuing', 'live', 'failed'];
export const GIVE_UP_MS = 7 * 24 * 3600e3;
const FAST_MS = 60e3, SLOW_MS = 10 * 60e3, LIVE_MS = 24 * 3600e3;
export const PER_APP = 2; // a domain and its www (or apex) twin
export const PER_PERSON = 10; // domains one person may hold across all their apps

const LABEL = /^(?:xn--)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
// Second-level public suffixes people commonly buy under, so example.co.uk reads as an apex.
const SECOND_LEVEL = /^(?:co|com|org|net|gov|ac|edu)\.[a-z]{2}$/;

/** A host as typed ("https://Rohan.Example.com/") to what we store, or throws a message for the person. */
export function normalizeHost(raw, { reserved = [] } = {}) {
  let h = String(raw ?? '').trim().toLowerCase();
  h = h.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/[/?#].*$/, '').replace(/\.$/, '');
  if (!h) throw new Error('Enter the domain, like example.com or www.example.com.');
  if (/[:@\s]/.test(h)) throw new Error('Enter only the domain, without a port, path or spaces.');
  if (h.includes('*')) throw new Error('Wildcard domains aren’t supported yet. Use one name, like www.example.com.');
  if (/^\d+(\.\d+){3}$/.test(h) || h.includes('[')) throw new Error('Use a domain name, not an IP address.');
  let ascii;
  try { ascii = new URL('http://' + h).hostname; } catch { throw new Error('That doesn’t look like a domain.'); }
  if (ascii.length > 253) throw new Error('That domain is too long.');
  const labels = ascii.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) throw new Error('That doesn’t look like a domain. Try example.com or www.example.com.');
  if (labels[labels.length - 1].match(/^\d+$/) || ['localhost', 'local', 'internal', 'test', 'invalid', 'example'].includes(labels[labels.length - 1])) throw new Error('That domain can’t be used.');
  for (const r of reserved) {
    const x = String(r || '').split(':')[0].toLowerCase();
    if (x && (ascii === x || ascii.endsWith('.' + x))) throw new Error(`${x} is Shed’s own address. Use your own domain.`);
  }
  return ascii;
}

/** Is it a name with nothing in front (example.com, example.co.uk), where a CNAME isn't allowed? */
export function isApex(host) {
  const l = host.split('.');
  return l.length === 2 || (l.length === 3 && SECOND_LEVEL.test(l.slice(1).join('.')));
}

/** The twin that goes with it: www.example.com for example.com and back. */
// The address an app is known by: its main live custom domain (the one added first; its twin redirects to it), else null.
// Only a live domain counts. It ignores the custom_domains flag: a live domain keeps serving, so it keeps showing.
export function primaryDomain(rows) {
  return (rows || []).filter((d) => d.status === 'live').sort((a, b) => (a.created_at - b.created_at) || (a.host < b.host ? -1 : 1))[0] || null;
}
export function twinOf(host) { return host.startsWith('www.') ? host.slice(4) : 'www.' + host; }

/** The DNS records the owner adds. */
export function records(host, token, cfg) {
  const out = [{ type: 'TXT', name: '_shed-verify.' + host, value: 'shed-verify=' + token, why: 'Proves the domain is yours.' }];
  if (isApex(host)) {
    for (const ip of cfg.domainIps || []) out.push({ type: ip.includes(':') ? 'AAAA' : 'A', name: host, value: ip, why: 'Sends visitors to Shed.' });
  } else if (cfg.domainTarget) out.push({ type: 'CNAME', name: host, value: cfg.domainTarget, why: 'Sends visitors to Shed.' });
  return out;
}

/** When to look again at a domain, as ms from the last look. */
export function nextLookMs(row, now) {
  if (row.status === 'live') return LIVE_MS;
  return now - row.created_at < 3600e3 ? FAST_MS : SLOW_MS;
}

/** Real DNS. */
export const systemDns = { resolveTxt: (h) => dns.resolveTxt(h) };

/** The Authorization header for the Fly API. Fly's newer tokens look like "FlyV1 fm2_..." (the space is part of the token) and go as they are;
 *  older ones are sent as "Bearer <token>". scheme overrides the guess (FLY_API_AUTH): "raw" sends the token as it is, "bearer" always adds Bearer. */
export function flyAuthHeader(token, scheme = 'auto') {
  const t = String(token || '').trim(), how = String(scheme || 'auto').toLowerCase();
  if (how === 'raw' || (how !== 'bearer' && /^FlyV1\s/.test(t))) return t;
  return `Bearer ${t}`;
}

/** Certificates from Fly: one Let's Encrypt certificate per hostname, asked for and renewed by Fly (Machines API, .../apps/<app>/certificates).
 *  Needs FLY_API_TOKEN (a token for this app) and FLY_APP_NAME (Fly sets it on every machine). */
export function flyCerts({ token, app, scheme, fetch: f = globalThis.fetch }) {
  const base = `https://api.machines.dev/v1/apps/${encodeURIComponent(app)}/certificates`;
  const auth = flyAuthHeader(token, scheme);
  const call = async (method, p, body) => {
    const r = await f(base + p, { method, headers: { Authorization: auth, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    return { ok: r.ok, status: r.status, json, text };
  };
  // Fly's certificate has status "Ready" once issued; "configured" only says the DNS points at Fly. A fly-issued certificate that is "issued" counts too.
  const ready = (j) => !!j && (String(j.status || '').toLowerCase() === 'ready' || (Array.isArray(j.certificates) && j.certificates.some((c) => c.source === 'fly' && String(c.status || '').toLowerCase() === 'issued')));
  return {
    // { ready, reason } once asked for. Asking again for a hostname Fly already has is fine.
    async ensure(host) {
      let r = await call('GET', '/' + encodeURIComponent(host));
      if (r.status === 404) {
        r = await call('POST', '/acme', { hostname: host });
        if (!r.ok && r.status !== 409 && r.status !== 422) throw new Error(`Fly said ${r.status} when asked for a certificate.`);
        r = await call('GET', '/' + encodeURIComponent(host));
      } else if (r.ok && !ready(r.json)) {
        const c = await call('POST', `/${encodeURIComponent(host)}/check`);
        if (c.ok && c.json) r = c;
      }
      if (!r.ok) throw new Error(`Fly said ${r.status} when checking the certificate.`);
      return ready(r.json) ? { ready: true } : { ready: false, reason: 'Waiting for the certificate. Make sure the DNS record that points at Shed is in place; this can take a few minutes after it is.' };
    },
    async remove(host) { await call('DELETE', '/' + encodeURIComponent(host)); },
  };
}

/** The domains service. store: Shed's store. dnsLookup: { resolveTxt }. certs: { ensure, remove } or null (no certificates to ask for). */
export function createDomains({ store, dnsLookup = systemDns, certs = null, now = Date.now, log = () => {}, mayAdvance = () => true }) {
  const txtHas = async (host, token) => {
    let rows;
    try { rows = await dnsLookup.resolveTxt('_shed-verify.' + host); } catch { return false; }
    const want = 'shed-verify=' + token;
    return rows.some((r) => (Array.isArray(r) ? r.join('') : String(r)).trim() === want);
  };

  // One look at one domain: moves it along and saves where it got to.
  async function advance(row) {
    const t = now();
    // A domain that isn't live yet waits while it isn't allowed to move (the flag is off for its owner, or this Shed can't get certificates).
    if (row.status !== 'live' && !mayAdvance(row)) {
      const reason = 'Custom domains are paused for this app. Nothing happens until they are switched on again.';
      if (row.reason !== reason) store.setCustomDomain(row.host, { reason });
      return store.customDomain(row.host);
    }
    const patch = { last_check_at: t };
    const proven = await txtHas(row.host, row.token);
    if (!proven) {
      if (row.status === 'live') {
        // Proof gone: keep serving for a week in case it's a DNS hiccup, then stop.
        patch.lapsed_at = row.lapsed_at || t;
        if (t - patch.lapsed_at > 7 * 24 * 3600e3) { await release(row); store.deleteCustomDomain(row.host); return null; }
        patch.reason = 'The verification record has gone. Put it back or this domain will stop working.';
      } else if (t - row.created_at > GIVE_UP_MS) { patch.status = 'failed'; patch.reason = 'We never saw the verification record. Remove the domain and add it again to start over.'; }
      else { patch.status = 'waiting_dns'; patch.reason = 'We can’t see the verification record yet. DNS changes can take a few hours to spread.'; }
      store.setCustomDomain(row.host, patch);
      return store.customDomain(row.host);
    }
    patch.lapsed_at = null;
    if (!certs) { patch.status = 'live'; patch.reason = null; patch.verified_at = row.verified_at || t; }
    else {
      try {
        const c = await certs.ensure(row.host);
        patch.verified_at = row.verified_at || t;
        patch.status = c.ready ? 'live' : 'issuing';
        patch.reason = c.ready ? null : c.reason;
      } catch (e) {
        log('warn', 'domain_cert', { host: row.host, error: e.message });
        patch.status = row.status === 'live' ? 'live' : 'issuing';
        patch.reason = 'Shed couldn’t reach the certificate service just now. It will try again.';
      }
    }
    store.setCustomDomain(row.host, patch);
    return store.customDomain(row.host);
  }
  async function release(row) { try { await certs?.remove(row.host); } catch (e) { log('warn', 'domain_cert_remove', { host: row.host, error: e.message }); } }

  return {
    advance,
    txtHas,
    /** Claim a host for an app. Returns the row. Throws { status, message } style errors as Error with .status. */
    async claim({ host, app, owner, maxPerApp = PER_APP, maxPerPerson = PER_PERSON.default }) {
      const err = (status, message) => Object.assign(new Error(message), { status });
      const mine = store.customDomainsFor(app.slug);
      const cur = store.customDomain(host);
      if (cur && cur.app_slug === app.slug) return cur;
      if (cur && (cur.status === 'live' || cur.status === 'issuing')) {
        // Held by someone. It changes hands only when the holder's proof has gone and this person can show theirs.
        if (await txtHas(host, cur.token)) throw err(409, `${host} is already connected to another Shed app. If it’s yours, remove it there first.`);
      }
      if (mine.length >= maxPerApp) throw err(400, `An app can have ${maxPerApp} domains: one and its www or bare twin. Remove one first.`);
      if (store.customDomainsBy(owner.id).length >= maxPerPerson) throw err(400, `You’ve reached ${maxPerPerson} custom domains. Remove one to add another.`);
      if (cur) { await release(cur); store.deleteCustomDomain(host); }
      return store.addCustomDomain({ host, app_slug: app.slug, owner_id: owner.id, token: store.newDomainToken(), status: 'waiting_dns', created_at: now() });
    },
    async remove(host) {
      const row = store.customDomain(host);
      if (!row) return false;
      store.deleteCustomDomain(host);
      await release(row);
      return true;
    },
    /** An app is going away: its certificates go with it. */
    async releaseApp(slug) { for (const r of store.customDomainsFor(slug)) await release(r); },
    /** The background pass: look at every domain that's due. */
    async tick() {
      const t = now();
      for (const row of store.allCustomDomains()) {
        if (row.status === 'failed') continue;
        if (row.last_check_at && t - row.last_check_at < nextLookMs(row, t)) continue;
        try { await advance(row); } catch (e) { log('warn', 'domain_check', { host: row.host, error: e.message }); }
      }
    },
  };
}
