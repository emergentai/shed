// Plans. A self-hosted Shed has no plans and no limits beyond the server's own.
// A server started with a free plan (SHED_FREE_PLAN) is open to everyone: anyone can
// sign up and publish, within the free limits. People on the allow list, or with a
// plan set in the database, are on Team and get the server's full limits.

export const FREE_DEFAULTS = Object.freeze({ apps: 3, deploy_mb: 5, records: 10000, data_mb: 10, versions: 5 });

// "1" or "on" -> the defaults; "apps=3,deploy_mb=2" -> the defaults with those changed.
export function parseFreePlan(spec) {
  const s = String(spec ?? '').trim().toLowerCase();
  if (!s || s === '0' || s === 'off' || s === 'false') return null;
  const out = { ...FREE_DEFAULTS };
  if (!['1', 'on', 'true', 'yes'].includes(s)) {
    for (const part of s.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (!(k in FREE_DEFAULTS) || !(Number(v) > 0)) throw new Error(`SHED_FREE_PLAN: "${part}" isn't one of ${Object.keys(FREE_DEFAULTS).map((x) => x + '=N').join(', ')}.`);
      out[k] = Number(v);
    }
  }
  return out;
}

// What the pricing page and the docs show. Prices match the launch plan.
export const PLANS = [
  { id: 'free', name: 'Cloud Free', price: '$0', per: 'forever', for: 'You, and the people you share with',
    cta: 'Start free',
    lines: (f) => [`${f.apps} apps`, 'Unlimited viewers and editors', 'Sign-in, sharing, data and live updates', `${f.deploy_mb} MB per deploy · ${f.data_mb} MB data per app`, `Last ${f.versions} versions, one-click rollback`, 'Deploy from any agent: CLI or MCP'] },
  { id: 'team', name: 'Cloud Team', price: '$15', per: 'per publisher / month', for: 'Teams of 5–200',
    cta: 'Join the beta',
    lines: () => ['Unlimited apps', 'Everyone-at-your-company sharing', 'Custom domain', 'Google and Microsoft sign-in', '30-day version history'] },
  { id: 'business', name: 'Cloud Business', price: '$35', per: 'per publisher / month', for: 'Companies with a security review',
    cta: 'Talk to us',
    lines: () => ['SAML SSO and SCIM', 'Audit log', 'Publishing policy', 'Functions and a connectors vault'] },
];
