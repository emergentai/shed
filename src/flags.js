// Feature flags: switch a feature on for some people first, then everyone, from the admin Flags tab.
//
// A new flag is one line in FLAGS below (name, description). It starts off for everyone. Then in the code:
//
//   flags.on('my_flag', user)               is it on for this person?
//   flags.onForApp('my_flag', app)          is it on for this app? Judged by the app's owner (its creator).
//
// and answer a "no" on the server, in every way in (page, API, MCP), not only by hiding a box.
//
// A flag's audience is any mix of: named emails, chosen Shed teams, everyone on Solo, everyone on Team, everyone.
// It is on for a person when any one of them holds.

// One line each. Names are lowercase letters, digits and underscores.
export const FLAGS = [
  ['gtm', 'Google Tag Manager: app owners can add their own container ID, and Shed puts it on their app\'s pages.'],
  ['custom_domains', 'Custom domains: app owners can serve an app from their own domain. Nothing to switch on yet.'],
];

export const emptyAudience = () => ({ emails: [], teams: [], solo: false, team: false, everyone: false });

// Who a flag is on for, tidied: emails lower-cased and unique, the rest true or false. Throws a short message when it's wrong.
export function cleanAudience(a = {}) {
  if (a.emails !== undefined && !Array.isArray(a.emails)) throw new Error('emails must be a list.');
  const emails = [...new Set((a.emails || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  for (const e of emails) if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) throw new Error(`"${e}" isn't an email address.`);
  if (a.teams !== undefined && !Array.isArray(a.teams)) throw new Error('teams must be a list.');
  const teams = [...new Set((a.teams || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
  for (const t of teams) if (!/^[a-z0-9-]{1,63}$/.test(t)) throw new Error(`"${t}" isn't a team address.`);
  if (teams.length > 100) throw new Error('At most 100 teams on one flag.');
  if (emails.length > 500) throw new Error('At most 500 emails on one flag. Use a team, a plan or everyone instead.');
  return { emails, teams, solo: !!a.solo, team: !!a.team, everyone: !!a.everyone };
}

// Is a person (described as { email, teams, plan }: the slugs of the teams they or their app belong to) in an audience?
export function inAudience(aud, who) {
  if (aud.everyone) return true;
  if (!who) return false;
  return aud.emails.includes(who.email) || who.teams.some((t) => aud.teams.includes(t)) || (aud.solo && who.plan === 'solo') || (aud.team && who.plan === 'team');
}

// store: openStore() (flag rows, teams). planOf(user): the plan name planFor() gives.
export function createFlags({ store, planOf = () => 'free' }) {
  const known = new Map(FLAGS.map(([name, description]) => [name, description]));
  const need = (name) => { if (!known.has(name)) throw new Error(`Unknown flag "${name}". Add it to FLAGS in src/flags.js.`); };

  // Where this person stands: their email, their teams, and a plan. Teams: every team they are a member of, and for an app also
  // the team the app is in (even when its owner has since left that team: the app is still on that team). The plan of an app is Team when the app is in a team
  // (team apps are on Cloud Team whoever made them) and otherwise the owner's own plan (Solo or not). With no app, Team is
  // someone who belongs to a team, or whom an admin set to Team.
  function whoIs(user, app = null) {
    if (!user) return null;
    const email = String(user.email || '').toLowerCase();
    let plan = planOf(user);
    if (app) plan = app.team_slug ? 'team' : plan === 'team' ? 'free' : plan;
    else if (plan !== 'solo' && (user.plan === 'team' || store.isTeamMemberAnywhere(email))) plan = 'team';
    const teams = new Set(store.teamsFor(email).map((t) => t.slug));
    if (app?.team_slug) teams.add(app.team_slug);
    return { email, teams: [...teams], plan };
  }
  const audience = (name) => { need(name); return store.flag(name) || emptyAudience(); };
  return {
    list: () => FLAGS.map(([name, description]) => ({ name, description, ...audience(name), ...(store.flagChange(name) || {}) })),
    audience,
    on: (name, user, { app = null } = {}) => inAudience(audience(name), whoIs(user, app)),
    // For a feature of an app: the owner's flag, whoever is looking.
    onForApp: (name, app) => inAudience(audience(name), app ? whoIs(store.userById(app.owner_id), app) : null),
    set(name, aud, by) { need(name); const a = cleanAudience(aud); const was = audience(name); store.setFlag(name, a, by); return { was, now: a }; },
    describe: (name) => known.get(name),
  };
}
