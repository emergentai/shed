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

// What the pricing page shows. Paid plans aren't public yet.
export const PLANS = [
  { id: 'free', name: 'Cloud Free', price: '$0', per: 'forever', for: 'You, and the people you share with',
    cta: 'Start free',
    lines: (f) => [`${f.apps} apps`, 'Unlimited viewers and editors', 'Sign-in, sharing, data and live updates', `${f.deploy_mb} MB per deploy · ${f.data_mb} MB data per app`, `Last ${f.versions} versions, one-click rollback`, 'Deploy from any agent: CLI or MCP'] },
];
