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
// Solo: one person's own apps, paid. Plain names (no suffix) and room to grow.
export const SOLO_DEFAULTS = Object.freeze({ apps: 20, deploy_mb: 25, records: 50000, data_mb: 100, versions: 10, files_mb: 1024 });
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
export const parseSoloPlan = (spec) => parsePlan(spec, SOLO_DEFAULTS, 'SHED_SOLO_PLAN');

// What the pricing page shows. Names and the team price come from the server's settings
// (SHED_FREE_NAME, SHED_TEAM_NAME, SHED_TEAM_PRICE), so nothing here is Shed Cloud's own.
// What plans are called on this server: neutral unless the operator names them.
export const planNames = (cfg) => cfg?.planNames || { free: 'Free plan', team: 'Team plan' };

const gb = (mb) => (mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`);

/** What changes when someone goes from Free to Solo: [what, now, then]. Only rows that get better. */
export function soloGains(cfg) {
  const f = cfg.freePlan || FREE_DEFAULTS, s = cfg.soloPlan || SOLO_DEFAULTS;
  const rows = [['Apps', f.apps, s.apps, String], ['Data in each app', f.data_mb, s.data_mb, gb], ['Files in each app', cfg.uploads === false ? 0 : f.files_mb ?? 100, cfg.uploads === false ? 0 : s.files_mb, gb],
    ['Size of an app', f.deploy_mb, s.deploy_mb, gb], ['Versions kept', f.versions, s.versions, String]]
    .filter(([, a, b]) => b > a).map(([k, a, b, say]) => [k, say(a), say(b)]);
  if (cfg.freeSuffix) rows.push(['New addresses', 'tracker-k7f2', 'tracker']);
  return rows;
}

export function plans(cfg) {
  const names = planNames(cfg);
  const split = (p, fallback) => { const [price, ...per] = (p || fallback).split(' '); return { price, per: per.join(' ') || '' }; };
  const out = [
    { id: 'free', name: names.free, price: '$0', per: 'forever', for: 'To try it', cta: 'Start free', href: '/start',
      lines: (f) => [`${f.apps} apps`, 'Sign-in, a database, sharing', `${f.data_mb} MB data per app`, 'Unlimited viewers'] },
  ];
  if (cfg.soloBilling || cfg.soloPrice) {
    const s = split(cfg.soloPrice, 'Ask');
    out.push({ id: 'solo', name: names.solo, ...s, for: 'For your own apps', cta: 'Go Solo', href: cfg.soloBilling ? '/upgrade?plan=solo' : cfg.contact || '/feedback',
      lines: () => { const p = cfg.soloPlan; return [`${p.apps} apps, your own names`, `${p.data_mb} MB data, ${gb(p.files_mb)} files per app`, `Last ${p.versions} versions`, 'Unlimited viewers']; } });
  }
  const t = split(cfg.teamPrice, 'Ask');
  out.push({ id: 'team', name: names.team, ...t, per: t.per || 'set up with you', for: 'For a group', cta: cfg.billing ? 'Start a team' : 'Reach out', href: cfg.billing ? '/upgrade' : cfg.contact || '/feedback',
    lines: (f, tp, host) => [`${tp.apps} shared apps`, `Up to ${tp.members} members`, `A team address: you.${host}`, 'Everyone can open and edit'] });
  return out;
}
