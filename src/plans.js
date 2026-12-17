// Plans. A self-hosted Shed has no plans and no limits beyond the server's own.
// A server started with a free plan (SHED_FREE_PLAN) is open to everyone: anyone can
// sign up and publish, within the free limits. People on the allow list, or with a
// plan set in the database, get the server's full limits ("No limits").
//
// The team plan is for groups: a team has its own address (<team>.<server>), members who
// can all open its apps, and its own allowance of apps. It's switched on per organization by
// a server admin: people ask for it rather than sign up. Its apps don't count against
// anyone's free apps. What it costs, if anything, is the operator's setting (SHED_TEAM_PRICE).

// files_mb: what people upload in one app (shed.files), all files together.
export const FREE_DEFAULTS = Object.freeze({ apps: 3, deploy_mb: 5, records: 10000, data_mb: 10, versions: 5, files_mb: 100 });
// members: people per team. Teams are created by a server admin (SHED_ADMIN_EMAILS), not self-serve.
export const TEAM_DEFAULTS = Object.freeze({ apps: 20, deploy_mb: 25, records: 50000, data_mb: 100, versions: 10, members: 10, files_mb: 1024 });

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

// What the pricing page shows. Names and the team price come from the server's settings
// (SHED_FREE_NAME, SHED_TEAM_NAME, SHED_TEAM_PRICE), so nothing here is Shed Cloud's own.
// What plans are called on this server: neutral unless the operator names them.
export const planNames = (cfg) => cfg?.planNames || { free: 'Free plan', team: 'Team plan' };

export function plans(cfg) {
  const names = planNames(cfg);
  // "$25 a month per team, flat" shows as "$25" over "a month per team, flat".
  const [price, ...per] = (cfg.teamPrice || 'Ask').split(' ');
  return [
    { id: 'free', name: names.free, price: '$0', per: 'forever', for: 'You, and the people you share with',
      cta: 'Start free',
      lines: (f) => [`${f.apps} apps`, 'Unlimited viewers and editors', 'Sign-in, sharing, a database per app and live updates', `${f.deploy_mb} MB per deploy · ${f.data_mb} MB data per app`, `${f.files_mb ?? 100} MB of uploads per app`, 'Apps that share data', `Last ${f.versions} versions, one-click rollback`, 'Deploy from any agent: CLI or MCP'] },
    { id: 'team', name: names.team, price, per: per.join(' ') || 'set up with you', for: 'A group that shares its tools',
      cta: 'Reach out', contact: true,
      lines: (f, t, host) => [`${t.apps} apps per team, on top of your own`, `A team address: your-team.${host}`, 'Everyone on the team can open its apps', 'Sign in with Google', `Up to ${t.members} members · unlimited viewers`, `${t.deploy_mb} MB per deploy · ${t.data_mb} MB data per app`, `${t.files_mb >= 1024 ? t.files_mb / 1024 + ' GB' : t.files_mb + ' MB'} of uploads per app`, `Last ${t.versions} versions, one-click rollback`] },
  ];
}
