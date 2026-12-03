// Plans. A self-hosted Shed has no plans and no limits beyond the server's own.
// A server started with a free plan (SHED_FREE_PLAN) is open to everyone: anyone can
// sign up and publish, within the free limits. People on the allow list, or with a
// plan set in the database, get the server's full limits ("Cloud (no limits)").
//
// Cloud Team is for groups: a team has its own address (<team>.<server>), members who
// can all open its apps, and its own allowance of apps. It is $25 a month per team, flat, up to 10 members, and switched on
// per organization by a Shed admin: people ask for it rather than sign up. Its apps don't
// count against anyone's Cloud Free apps.

export const FREE_DEFAULTS = Object.freeze({ apps: 3, deploy_mb: 5, records: 10000, data_mb: 10, versions: 5 });
// members: people per team. Teams are created by a server admin (SHED_ADMIN_EMAILS), not self-serve.
export const TEAM_DEFAULTS = Object.freeze({ apps: 20, deploy_mb: 25, records: 50000, data_mb: 100, versions: 10, members: 10 });
export const TEAM_PRICE = '$25';

// "1" or "on" -> the defaults; "apps=3,deploy_mb=2" -> the defaults with those changed.
function parsePlan(spec, defaults, envName) {
  const s = String(spec ?? '').trim().toLowerCase();
  if (!s || s === '0' || s === 'off' || s === 'false') return null;
  const out = { ...defaults };
  if (!['1', 'on', 'true', 'yes'].includes(s)) {
    for (const part of s.split(',')) {
      const [k, v] = part.split('=').map((x) => x.trim());
      if (!(k in defaults) || !(Number(v) > 0)) throw new Error(`${envName}: "${part}" isn't one of ${Object.keys(defaults).map((x) => x + '=N').join(', ')}.`);
      out[k] = Number(v);
    }
  }
  return out;
}
export const parseFreePlan = (spec) => parsePlan(spec, FREE_DEFAULTS, 'SHED_FREE_PLAN');
export const parseTeamPlan = (spec) => parsePlan(spec, TEAM_DEFAULTS, 'SHED_TEAM_PLAN');

// What the pricing page shows.
export const PLANS = [
  { id: 'free', name: 'Cloud Free', price: '$0', per: 'forever', for: 'You, and the people you share with',
    cta: 'Start free',
    lines: (f) => [`${f.apps} apps`, 'Unlimited viewers and editors', 'Sign-in, sharing, data and live updates', `${f.deploy_mb} MB per deploy · ${f.data_mb} MB data per app`, `Last ${f.versions} versions, one-click rollback`, 'Deploy from any agent: CLI or MCP'] },
  { id: 'team', name: 'Cloud Team', price: TEAM_PRICE, per: 'per team / month, flat', for: 'A group that shares its tools',
    cta: 'Reach out to EmergentAI', contact: true,
    lines: (f, t, host) => [`${t.apps} apps per team, on top of your own`, `A team address: your-team.${host}`, 'Everyone on the team can open its apps', 'Sign in with Google', `Up to ${t.members} members · unlimited viewers`, `${t.deploy_mb} MB per deploy · ${t.data_mb} MB data per app`, `Last ${t.versions} versions, one-click rollback`] },
];
