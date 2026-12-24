import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { parseFreePlan, parseTeamPlan, parseSoloPlan } from './plans.js';
import { loadConfig, saveConfig, request, deployDir, login, shareNote, teamNote, shareWarnings, STARTER, DEFAULT_SERVER, NotSignedIn, gitEmail } from './client.js';

const HELP = `shed: put apps you make with AI online

Hosting
  shed serve [--port 8080] [--data ./shed-data] [--base-url URL] [--org-domain example.com] [--dev]
             [--allow "ann@x.com,@acme.com"] [--max-deploy-mb 50]
             [--free-plan on|"apps=5,deploy_mb=5"] [--team-plan on|"apps=20"] [--admins "you@x.com"]
             (Google sign-in: set SHED_GOOGLE_CLIENT_ID and SHED_GOOGLE_CLIENT_SECRET)
             [--alert-emails "you@x.com"] [--alert-webhook URL] [--metrics-port 9091]
             [--apps-url https://example-apps.com] [--free-suffix on] [--legacy-hosts old.example.com]
             [--cells auto|0-64]   (threads that hold apps' data; auto: one per spare core)
  shed restore --data <empty folder> [--from backup-folder] [--at 2026-12-17T09:30:00Z] [--app app]   bring a Shed back from its backup

Using a Shed
  shed login [--email you@company.com] [--no-wait] [--server URL]   (defaults to Shed Cloud, free)
  shed init [folder]                    write a starter app
  shed deploy [folder] [--name app] [--team team]   deploy a folder with an index.html (--team: into your team)
  shed ls                               apps you can open
  shed info <app>                       sharing, versions, data
  shed share <app> [--add email[:viewer|editor|owner]] [--remove email] [--invite]   (people added without a role can view;
                   --invite emails them a link that signs them in and opens the app)
                   [--signed-in none|viewer|editor] [--domain yourcompany.com]   (anyone signed in with the link; --domain: only emails there)
                   [--org none|viewer|editor] [--public none|viewer|editor]   (--org: everyone at your company's email domain)
                   [--team none|viewer|editor]   (a team app: what its team members can do; default editor)
  shed data <app> [collection] [--csv]  what people entered (--csv: one collection as CSV)
  shed data add <app> <collection> <file.json|file.csv|->   add entries, as if typed into the page
  shed data update <app> <collection> <id> '{"field":"value"}'   change some fields of one entry
  shed data rm <app> <collection> <id...>   remove entries (owners)
  shed domain <add|ls|check|rm> <app> [domain]   (beta) serve an app from your own domain, like example.com
  shed rollback <app> <version>         e.g. shed rollback my-app v2 (data is kept)
  shed rm <app> --yes

Teams (switched on by your Shed's admins; on Shed Cloud, see ${DEFAULT_SERVER}/pricing)
  shed team ls                          your teams, their apps and limits
  shed team info <team>                 members and apps
  shed team add <team> email[:admin] [--invite]   add people (admins only); --invite emails them a sign-in link
  shed team remove <team> email
  shed team move <app> <team>           move an app into a team, or back out with --personal
  shed team create <team> --name "Acme" --admin lead@acme.com   (Shed admins only)
  shed feedback "message" [--kind idea|problem|other]   ask for a feature or report a problem (default: idea)
  shed whoami | logout
  shed mcp                              run as an MCP server for agents

Run any command as "npx shedcloud <command>", or as "shed <command>" after npm i -g shedcloud.
Start here: npx shedcloud deploy <folder>   (signs you in the first time; free on Shed Cloud)
Using a coding agent? Tell it: "Follow ${DEFAULT_SERVER}/start.md to put this on Shed".
SDK reference (sign-in, roles, data, live updates): https://github.com/emergentai/shed/blob/main/docs/sdk.md
`;

// The options each command takes. Anything else is an error, so a typo never passes silently.
const SIGN_IN = ['email', 'server', 'no-wait', 'wait', 'resend'];
const OPTIONS = {
  restore: ['data', 'from', 'at', 'app'],
  serve: ['cells', 'port', 'data', 'base-url', 'org-domain', 'dev', 'allow', 'max-deploy-mb', 'client-ip-header', 'free-plan', 'team-plan', 'admins', 'host', 'alert-emails', 'alert-webhook', 'metrics-port', 'legacy-hosts', 'apps-url', 'free-suffix', 'abuse-email', 'contact', 'site', 'free-name', 'team-name', 'team-price', 'legal-dir', 'claude-plugin-url', 'chatgpt-app-url'],
  login: SIGN_IN, deploy: ['name', 'team', ...SIGN_IN], team: ['name', 'admin', 'invite', 'personal'], share: ['add', 'remove', 'invite', 'signed-in', 'domain', 'org', 'public', 'team'],
  rm: ['yes'], feedback: ['kind'], logout: [], whoami: [], init: [], ls: [], info: [], rollback: [], mcp: [],
};
const FLAGS = new Set(['dev', 'no-wait', 'resend', 'invite', 'yes', 'help', 'personal']); // take no value

function parse(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { args._.push(a); continue; }
    const [k, inline] = a.slice(2).split(/=(.*)/s);
    const v = inline !== undefined ? inline : !FLAGS.has(k) && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    if (k === 'add' || k === 'remove') (args[k] ||= []).push(v); else args[k] = v;
  }
  return args;
}

export function checkOptions(cmd, args) {
  const known = OPTIONS[cmd];
  if (!known) return;
  for (const k of Object.keys(args)) {
    if (k === '_' || k === 'help' || known.includes(k)) continue;
    const v = args[k] === true ? '' : String(args[k]);
    let hint = '';
    if (cmd === 'share' && ['viewer', 'editor', 'owner'].includes(k)) hint = `To add someone as ${k === 'viewer' ? 'a' : 'an'} ${k}: --add ${v || 'name@company.com'}:${k}`;
    else if (cmd === 'share' && ['email', 'user', 'person'].includes(k)) hint = `To add someone: --add ${v || 'name@company.com'}  (or --add ${v || 'name@company.com'}:editor)`;
    else {
      const near = known.find((o) => o.startsWith(k) || k.startsWith(o) || editDistance(o, k) <= 2);
      hint = near ? `Did you mean --${near}?` : known.length ? `"${cmd}" takes: ${known.map((o) => '--' + o).join(', ')}` : `"${cmd}" takes no options.`;
    }
    throw new Error(`Unknown option --${k} for "${cmd}". Nothing was changed.\n${hint}`);
  }
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

export async function main(argv) {
  const args = parse(argv);
  const [cmd, ...rest] = args._;
  checkOptions(cmd, args);
  switch (cmd) {
    case 'serve': {
      const { createShed } = await import('./server.js');
      const { cellCount } = await import('./cells.js');
      const { backupTarget } = await import('./blobs.js');
      const { emptyButBackedUp, restoreShed } = await import('./restore.js');
      const dataDir = path.resolve(args.data || process.env.SHED_DATA || './shed-data'), backups = backupTarget(process.env);
      // An empty disk and a full backup: a lost disk, or the wrong one. Starting an empty Shed over it would be the worst answer.
      if (backups && await emptyButBackedUp(backups, dataDir)) {
        if (process.env.SHED_RESTORE !== 'auto') throw new Error(`${dataDir} is empty, but the backup has a Shed in it. To bring it back: shed restore --data ${dataDir}   (or set SHED_RESTORE=auto). To start a new, empty Shed, point SHED_BACKUPS somewhere else.`);
        console.log('This disk is empty: restoring from the backup.');
        await restoreShed({ target: backups, dataDir, quick: true });
      }
      const port = Number(args.port || process.env.PORT || 8080);
      const shed = createShed({
        port, dataDir, cells: cellCount(args.cells ?? process.env.SHED_CELLS), backups, backupDays: Number(process.env.SHED_BACKUP_DAYS) || undefined, backupFlushMs: Number(process.env.SHED_BACKUP_FLUSH_MS) || undefined, offload: process.env.SHED_OFFLOAD ? process.env.SHED_OFFLOAD === 'on' : undefined, queryMs: process.env.SHED_QUERY_MS ? Number(process.env.SHED_QUERY_MS) : undefined, dev: !!args.dev || process.env.SHED_DEV === '1',
        baseUrl: args['base-url'] || process.env.SHED_BASE_URL || `http://localhost:${port}`,
        orgDomain: args['org-domain'] || process.env.SHED_ORG_DOMAIN,
        freeSuffix: ['1', 'on', 'true'].includes(String(args['free-suffix'] ?? process.env.SHED_FREE_SUFFIX ?? '').toLowerCase()) || args['free-suffix'] === true,
        abuseEmail: args['abuse-email'] || process.env.SHED_ABUSE_EMAIL || undefined,
        contact: args.contact || process.env.SHED_CONTACT || undefined,
        legalDir: args['legal-dir'] || process.env.SHED_LEGAL_DIR || undefined,
        claudePluginUrl: args['claude-plugin-url'] || process.env.SHED_CLAUDE_PLUGIN_URL || undefined,
        chatgptAppUrl: args['chatgpt-app-url'] || process.env.SHED_CHATGPT_APP_URL || undefined,
        reviewLogin: { email: process.env.SHED_REVIEW_EMAIL, password: process.env.SHED_REVIEW_PASSWORD },
        openaiChallenge: process.env.SHED_OPENAI_APPS_CHALLENGE || undefined,
        gaId: process.env.SHED_GA_ID || undefined,
        site: ['1', 'on', 'true'].includes(String(args.site ?? process.env.SHED_SITE ?? '').toLowerCase()) || args.site === true,
        freeName: args['free-name'] || process.env.SHED_FREE_NAME || undefined,
        teamName: args['team-name'] || process.env.SHED_TEAM_NAME || undefined,
        teamPrice: args['team-price'] || process.env.SHED_TEAM_PRICE || undefined,
        teamIntroPrice: process.env.SHED_TEAM_INTRO_PRICE || undefined,
        teamIntroNote: process.env.SHED_TEAM_INTRO_NOTE || undefined,
        soloName: process.env.SHED_SOLO_NAME || undefined,
        soloPrice: process.env.SHED_SOLO_PRICE || undefined,
        soloPlan: parseSoloPlan(process.env.SHED_SOLO_PLAN ?? 'on'),
        stripe: { secretKey: process.env.STRIPE_SECRET_KEY, priceId: process.env.STRIPE_PRICE_TEAM, soloPriceId: process.env.STRIPE_PRICE_SOLO, webhookSecret: process.env.STRIPE_WEBHOOK_SECRET, portalConfig: process.env.STRIPE_PORTAL_CONFIG },
        appsUrl: args['apps-url'] || process.env.SHED_APPS_URL || undefined,
        customDomains: ['1', 'on', 'true'].includes(String(args['custom-domains'] ?? process.env.SHED_CUSTOM_DOMAINS ?? '').toLowerCase()) || args['custom-domains'] === true,
        domainTarget: process.env.SHED_DOMAIN_TARGET || undefined,
        domainIps: String(process.env.SHED_DOMAIN_IPS || '').split(',').map((x) => x.trim()).filter(Boolean),
        legacyHosts: String(args['legacy-hosts'] || process.env.SHED_LEGACY_HOSTS || '').split(',').filter((h) => h.trim()),
        allowedEmails: allowList(args.allow || process.env.SHED_ALLOWED_EMAILS),
        maxDeployBytes: Number(args['max-deploy-mb'] || process.env.SHED_MAX_DEPLOY_MB || 50) * 1024 * 1024,
        uploads: !['0', 'off', 'false', 'no'].includes(String(args.uploads ?? process.env.SHED_UPLOADS ?? 'on').toLowerCase()),
        env: process.env,
        // Live connections (open tabs). Size them to the machine: each holds a socket and a little memory.
        maxStreams: Number(process.env.SHED_MAX_STREAMS) || undefined,
        maxStreamsPerApp: Number(process.env.SHED_MAX_STREAMS_PER_APP) || undefined,
        maxFileBytes: Number(args['max-upload-mb'] || process.env.SHED_MAX_UPLOAD_MB || 25) * 1024 * 1024,
        maxFilesBytesPerApp: Number(args['max-uploads-mb'] || process.env.SHED_MAX_UPLOADS_MB || 1024) * 1024 * 1024,
        clientIpHeader: args['client-ip-header'] || process.env.SHED_CLIENT_IP_HEADER,
        freePlan: parseFreePlan(args['free-plan'] ?? process.env.SHED_FREE_PLAN),
        teamPlan: parseTeamPlan(args['team-plan'] ?? process.env.SHED_TEAM_PLAN ?? 'on'),
        google: { clientId: process.env.SHED_GOOGLE_CLIENT_ID, clientSecret: process.env.SHED_GOOGLE_CLIENT_SECRET },
        adminEmails: allowList(args.admins || process.env.SHED_ADMIN_EMAILS),
        // Accounts the admin page leaves out of its growth numbers, like the admins: a comma list, * allowed.
        testAccounts: String(args['test-accounts'] || process.env.SHED_TEST_ACCOUNTS || '').split(',').map((x) => x.trim()).filter(Boolean),
        // Alerts go to SHED_ALERT_EMAILS, or else to the admins listed by address (not by @domain).
        alertEmails: emailsOnly(args['alert-emails'] || process.env.SHED_ALERT_EMAILS || args.admins || process.env.SHED_ADMIN_EMAILS),
        alertWebhook: args['alert-webhook'] || process.env.SHED_ALERT_WEBHOOK,
      });
      await shed.listen(port, args.host || process.env.HOST);
      const metricsPort = Number(args['metrics-port'] || process.env.SHED_METRICS_PORT || 0);
      if (metricsPort) await shed.listenMetrics(metricsPort, args.host || process.env.HOST);
      // A crash still reaches someone: log it, alert, then exit so the supervisor (Fly) restarts the process.
      const crash = (kind) => (err) => {
        shed.telemetry.log('fatal', kind, { error: String(err?.stack || err) });
        Promise.race([shed.telemetry.alert('crash', `Shed crashed (${kind}): ${String(err?.message || err).slice(0, 200)}`, { stack: String(err?.stack || '').split('\n').slice(0, 6).join(' | ') }), new Promise((r) => setTimeout(r, 4000))])
          .finally(() => process.exit(1));
      };
      process.on('uncaughtException', crash('uncaughtException'));
      process.on('unhandledRejection', crash('unhandledRejection'));
      // A deploy or a scale event stops the machine: finish what's in flight, close every app's database
      // cleanly (its WAL folded in), then exit. Ten seconds at most.
      let stopping = false;
      const stop = (sig) => {
        if (stopping) return; stopping = true;
        console.log(`${sig}: stopping`);
        Promise.race([shed.close(), new Promise((r) => setTimeout(r, 10e3))]).finally(() => process.exit(0));
      };
      process.on('SIGTERM', () => stop('SIGTERM'));
      process.on('SIGINT', () => stop('SIGINT'));
      console.log(`Shed is running at ${shed.platformUrl()}  (apps at ${shed.appUrl('<app>')})${shed.cfg.dev ? '  [dev mode]' : ''}`);
      if (metricsPort) console.log(`Metrics (Prometheus) on port ${metricsPort} at /metrics`);
      console.log(`Alerts: ${[...shed.cfg.alertEmails, shed.cfg.alertWebhook ? 'webhook' : null].filter(Boolean).join(', ') || 'off (set SHED_ALERT_EMAILS or SHED_ALERT_WEBHOOK)'}`);
      if (shed.cfg.freePlan) console.log(`${shed.cfg.planNames.free} is on: anyone can sign up and publish ${shed.cfg.freePlan.apps} apps. The allow list gets the server's full limits. Teams (created by admins) get ${shed.cfg.teamPlan.apps} apps each.`);
      console.log(`Google sign-in: ${shed.cfg.google ? 'on' : 'off (set SHED_GOOGLE_CLIENT_ID and SHED_GOOGLE_CLIENT_SECRET)'}`);
      console.log(`Uploads: ${!shed.cfg.uploads ? 'off' : shed.blobs.kind === 's3' ? 'on, in object storage' : 'on, in the data folder (set an S3 bucket to keep them off this disk; see docs/self-host.md)'}`);
      console.log(`App data: ${shed.cfg.cells ? `${shed.cfg.cells} cell${shed.cfg.cells === 1 ? '' : 's'} (threads)` : 'on the server\'s own thread'}`);
      console.log(`Backups: ${backups ? `on, every few seconds, to ${backups.dir || 'object storage'}; kept ${shed.cfg.backupDays} days` : 'off (see "Backups" in docs/self-host.md)'}`);
      return;
    }
    case 'restore': {
      const { backupTarget } = await import('./blobs.js');
      const { restoreShed } = await import('./restore.js');
      const target = args.from ? { dir: path.resolve(String(args.from)) } : backupTarget(process.env);
      if (!target) throw new Error('Where is the backup? Set SHED_BACKUPS as the server has it, or use --from <folder>.');
      const at = args.at ? Date.parse(String(args.at)) : undefined;
      if (Number.isNaN(at)) throw new Error('--at is a date and time, like 2026-12-17T09:30:00Z.');
      const r = await restoreShed({ target, dataDir: path.resolve(args.data || process.env.SHED_DATA || './shed-data'), at, app: args.app ? String(args.app) : null });
      if (r.problems?.length) process.exitCode = 1;
      return;
    }
    case 'login': {
      const who = await signIn(args);
      if (who) console.log(`Signed in to ${loadConfig().server} as ${who}.\nNext: npx shedcloud init my-app && npx shedcloud deploy my-app   (or deploy any folder with an index.html)`);
      return;
    }
    case 'logout': { const c = loadConfig(); delete c.token; saveConfig(c); console.log('Signed out.'); return; }
    case 'whoami': {
      const me = await request('GET', '/api/me');
      console.log(`${me.email} on ${me.server}`);
      if (me.plan && me.plan.name !== 'self-hosted') console.log(`  plan: ${me.plan.label}, ${planUsage(me.plan)}${me.plan.upgrade_url ? `\n  more: ${me.plan.upgrade_url}` : ''}`);
      for (const t of me.plan?.teams || []) console.log(`  team: ${t.name} (${t.slug}, ${t.role}) ${t.url}: ${t.usage.apps}${t.limits.apps ? ' of ' + t.limits.apps : ''} apps`);
      return;
    }
    case 'init': {
      const dir = path.resolve(rest[0] || '.');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'index.html');
      if (fs.existsSync(file)) throw new Error(`${file} already exists.`);
      fs.writeFileSync(file, STARTER);
      console.log(`Wrote ${file}. Deploy it with: npx shedcloud deploy ${rest[0] || '.'}`);
      return;
    }
    case 'deploy': {
      const dir = rest[0] || '.';
      // First run on this computer: sign in right here, then carry on with the deploy.
      if (process.stdin.isTTY) {
        try { await request('GET', '/api/me'); } catch (e) {
          if (!(e instanceof NotSignedIn)) throw e;
          console.log('First, sign in to Shed (free, no password). This happens once per computer.');
          await signIn(args);
        }
      }
      const r = await deployDir(dir, { name: args.name, team: args.team });
      console.log(`Deployed ${r.slug} v${r.version} (${r.files} file${r.files === 1 ? "" : "s"})${r.team ? ` into team ${r.team}` : ''}\n  ${r.url}\n  Access: ${access(r)}`);
      if (r.version === 1 && r.team) {
        console.log(`\nIt's live, and everyone on team ${r.team} can ${r.team_role === 'editor' ? 'edit' : 'view'} it. Share it further with: npx shedcloud share ${r.slug} --add someone@example.com --invite`);
      } else if (r.version === 1) {
        console.log(`\nIt's live, and only you can open it. Next:\n  Share it:    npx shedcloud share ${r.slug} --add teammate@example.com --invite   (emails them; add :editor to let them change data)\n  Or a team:   npx shedcloud share ${r.slug} --org editor   (everyone at your company's email domain)\n  Or publicly: npx shedcloud share ${r.slug} --public viewer\n  Update it:   edit the folder, run the same deploy again`);
        const me = await request('GET', '/api/me').catch(() => null);
        if (me?.plan?.name === 'free') console.log(`  Plan:        ${me.plan.label}, ${planUsage(me.plan)}`);
      }
      return;
    }
    case 'ls': {
      const { apps } = await request('GET', '/api/apps');
      if (!apps.length) return console.log('No apps yet. Try: npx shedcloud init my-app && npx shedcloud deploy my-app');
      for (const a of apps) console.log(`${a.slug.padEnd(24)} v${String(a.version).padEnd(4)} ${a.role.padEnd(7)} ${a.url}`);
      return;
    }
    case 'info': {
      const a = await request('GET', `/api/apps/${need(rest[0], 'app')}`);
      console.log(`${a.name} (${a.slug})  ${a.url}\n  owner: ${a.owner}   your role: ${a.role}   records: ${a.records}\n  access: ${access(a)}`);
      for (const m of a.members) console.log(`  member: ${m.email} (${m.role})`);
      for (const v of a.versions.slice(0, 10)) console.log(`  v${v.version}${v.version === a.version ? '*' : ' '} ${new Date(v.created_at).toISOString()} by ${v.created_by}, ${v.files} files`);
      return;
    }
    case 'share': {
      const slug = need(rest[0], 'app');
      const members = [
        ...(args.add || []).map((s) => { const [email, role = 'viewer'] = String(s).split(':'); return { email, role }; }),
        ...(args.remove || []).map((email) => ({ email, role: 'none' })),
      ];
      const body = { members };
      if (args.org) body.org_role = args.org;
      if (args.public) body.public_role = args.public;
      if (args['signed-in']) body.signin_role = args['signed-in'];
      if (args.domain !== undefined) body.signin_domain = args.domain === true ? '' : String(args.domain);
      if (args.invite) body.invite = true;
      if (args.team) body.team_role = args.team;
      const a = await request('POST', `/api/apps/${slug}/share`, body);
      console.log(`${a.url}\n  access: ${access(a)}`);
      for (const m of a.members) console.log(`  ${m.email} (${m.role})`);
      const added = members.filter((m) => m.role !== 'none').map((m) => m.email.trim().toLowerCase());
      if (added.length) console.log('\n' + shareNote(a, added));
      if ((args['signed-in'] || args.org || args.domain) && teamNote(a)) console.log('\n' + teamNote(a));
      if (args.domain && a.signin_role === 'none') console.log(`\nNote: --domain limits signed-in link access, which is off for ${a.slug}. Turn it on with --signed-in viewer or --signed-in editor.`);
      const owners = members.filter((m) => m.role === 'owner').map((m) => m.email.trim().toLowerCase());
      const warn = shareWarnings(a, { publicRole: args.public, owners, orgDomain: owners.length ? (await request('GET', '/api/me')).org_domain : null });
      if (warn) console.log('\n' + warn);
      return;
    }
    case 'domain': case 'domains': {
      const sub = rest[0] || 'ls', slug = need(rest[1], 'app'), host = rest[2];
      const show = (r) => {
        if (!r.enabled) { console.log('Custom domains aren’t available for this app yet.'); return; }
        if (r.unavailable || r.paused) console.log((r.unavailable || r.paused) + '\n');
        if (!r.domains.length) { console.log('No custom domains yet. Add one: shed domain add ' + slug + ' example.com'); return; }
        for (const d of r.domains) {
          console.log(`${d.host}  ${d.status === 'live' ? 'live' : d.status.replace('_', ' ')}${d.reason ? ' · ' + d.reason : ''}`);
          for (const x of d.records || []) console.log(`  ${x.type.padEnd(5)} ${x.name}  →  ${x.value}`);
        }
        console.log('\nCustom domains are in beta.');
      };
      if (sub === 'ls') return show(await request('GET', `/api/apps/${slug}/domains`));
      if (sub === 'add') { need(host, 'domain'); const r = await request('POST', `/api/apps/${slug}/domains`, { host }); console.log('Add these records at your domain’s DNS provider, then run: shed domain check ' + slug + ' ' + host + '\n'); return show(r); }
      if (sub === 'check') { need(host, 'domain'); return show(await request('POST', `/api/apps/${slug}/domains/${encodeURIComponent(host)}/check`)); }
      if (sub === 'rm' || sub === 'remove') { need(host, 'domain'); await request('DELETE', `/api/apps/${slug}/domains/${encodeURIComponent(host)}`); console.log(`Removed ${host}. You can delete its DNS records too.`); return; }
      throw new Error('Use: shed domain add|ls|check|rm <app> [domain]');
    }
    case 'rollback': {
      const slug = need(rest[0], 'app');
      const before = await request('GET', `/api/apps/${slug}`);
      const a = await request('POST', `/api/apps/${slug}/rollback`, { version: need(rest[1], 'version') });
      console.log(`${a.slug} now serves v${a.version} (was v${before.version}). Data is unchanged.`);
      if (before.version !== a.version) console.log(`Undo with: npx shedcloud rollback ${a.slug} ${before.version}`);
      return;
    }
    case 'rm': {
      const slug = need(rest[0], 'app');
      if (!args.yes) throw new Error(`This deletes ${slug}, its versions and its data. Add --yes to confirm.`);
      await request('DELETE', `/api/apps/${slug}`);
      console.log(`Deleted ${rest[0]}.`);
      return;
    }
    case 'data': return data(rest, args);
    case 'team': return team(rest, args);
    case 'feedback': {
      const message = rest.join(' ').trim();
      if (!message) throw new Error('Usage: shed feedback "what you\'d like Shed to do" [--kind idea|problem|other]');
      const kind = typeof args.kind === 'string' ? args.kind : 'idea';
      await request('POST', '/api/feedback', { kind, message, page: 'cli' });
      console.log(kind === 'problem' ? 'Sent. Thanks for reporting it: we look at every problem.' : 'Sent. Thank you: feedback decides what we build next.');
      return;
    }
    case 'mcp': { const { runMcp } = await import('./mcp.js'); return runMcp(); }
    case undefined: case 'help': case '--help': console.log(HELP); return;
    default: throw new Error(`Unknown command "${cmd}".\n\n${HELP}`);
  }
}

// "ann@x.com,@acme.com" -> ["ann@x.com"]: the addresses in a list, without the domains.
export function emailsOnly(spec) {
  return String(spec || '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
}

// "ann@x.com,@acme.com" -> invite-only: those emails and anyone at those domains may sign in.
export function allowList(spec) {
  const items = String(spec || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!items.length) return null;
  return (email) => items.some((x) => (x.startsWith('@') ? email.endsWith(x) : email === x));
}

// Terminal sign-in, shared by login and a first deploy. Returns the email, or null with --no-wait.
async function signIn(args) {
  const cfg = loadConfig();
  const server = String(args.server || cfg.server || DEFAULT_SERVER).replace(/\/$/, '');
  let email = typeof args.email === 'string' ? args.email.trim() : '';
  if (!email) {
    const guess = gitEmail();
    if (!process.stdin.isTTY) throw new Error(`Which email? Run: npx shedcloud login --email ${guess || 'you@example.com'}${server === DEFAULT_SERVER ? '' : ' --server ' + server}${guess ? '   (that\'s the address in git config; check with the user first)' : ''}`);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    email = (await rl.question(guess ? `Email [${guess}]: ` : 'Email: ')).trim() || guess;
    rl.close();
  }
  const wait = args.wait !== false && !args['no-wait'];
  const who = await login(server, email, {
    wait, resend: !!args.resend,
    onLink: (dev, code, resumed) => {
      if (dev) console.log(`Dev mode: open this link to approve:\n  ${dev}`);
      else if (resumed) console.log(`Still waiting on the sign-in email already sent to ${email}. (Lost it? Add --resend.)`);
      else console.log(`Sent a sign-in link to ${email}. Open the email "Sign in to Shed" and click the link.`);
      console.log(`Approve the terminal only if the page shows this code:  ${code}`);
      console.log(wait ? 'Waiting… (if this stops, any later shed command finishes the sign-in)' : 'Once it\'s approved, run any shed command: it finishes the sign-in.');
    },
  });
  if (!who && !wait && !process.stdout.isTTY) console.log('Agents: tell the user to click the link, then continue with the deploy.');
  return who;
}

async function team([sub, ...rest], args) {
  const show = (t) => {
    console.log(`${t.name} (${t.slug})  ${t.url}\n  ${t.plan}: ${t.usage.apps}${t.limits.apps ? ' of ' + t.limits.apps : ''} apps, ${t.usage.members}${t.limits.members ? ' of ' + t.limits.members : ''} members${t.role ? `   you: ${t.role}` : ''}`);
    for (const m of t.members || []) console.log(`  member: ${m.email} (${m.role})`);
    for (const a of t.apps || []) console.log(`  app:    ${a.slug.padEnd(24)} v${String(a.version).padEnd(4)} ${a.url}`);
  };
  switch (sub) {
    case 'ls': case undefined: {
      const { teams } = await request('GET', '/api/teams');
      if (!teams.length) {
        const server = loadConfig().server || DEFAULT_SERVER;
        return console.log(`You're not on a team. Teams are switched on by your Shed's admins${server === DEFAULT_SERVER ? `: see ${DEFAULT_SERVER}/pricing` : '.'}`);
      }
      for (const t of teams) show(t);
      return;
    }
    case 'info': return show(await request('GET', `/api/teams/${need(rest[0], 'team')}`));
    case 'create': {
      const t = await request('POST', '/api/teams', { slug: need(rest[0], 'team'), name: typeof args.name === 'string' ? args.name : undefined, admin: typeof args.admin === 'string' ? args.admin : undefined });
      console.log(`Team ${t.name} is on: ${t.url}`);
      return show(t);
    }
    case 'add': case 'remove': {
      const slug = need(rest[0], 'team');
      const people = rest.slice(1);
      if (!people.length) throw new Error(`Missing <email>. e.g. npx shedcloud team ${sub} ${slug} ann@company.com${sub === 'add' ? '[:admin]' : ''}`);
      const members = people.map((s) => { const [email, role = 'member'] = String(s).split(':'); return { email, role: sub === 'remove' ? 'none' : role }; });
      const t = await request('POST', `/api/teams/${slug}/members`, { members, invite: !!args.invite });
      show(t);
      if (t.invited?.length) console.log(`\nEmailed ${t.invited.join(', ')} a link that signs them in and opens ${t.url}`);
      if (t.invite_failed?.length) console.log(`\nCouldn't email ${t.invite_failed.join(', ')}: send them ${t.url} yourself.`);
      else if (sub === 'add' && !args.invite) console.log(`\nTell them: open ${t.url} and sign in with that address. (Or add --invite to email them.)`);
      return;
    }
    case 'move': {
      const app = need(rest[0], 'app');
      if (!rest[1] && !args.personal) throw new Error(`Move ${app} where? npx shedcloud team move ${app} <team>, or --personal to take it out of its team.`);
      const a = await request('POST', `/api/apps/${app}/team`, { team: args.personal ? null : rest[1] });
      console.log(a.team ? `${a.slug} is now in team ${a.team}: it counts against the team's apps, and the team can ${a.team_role === 'editor' ? 'edit' : a.team_role === 'viewer' ? 'view' : 'not open'} it.` : `${a.slug} is now one of ${a.owner}'s own apps.`);
      return;
    }
    default: throw new Error(`Unknown team command "${sub}". Try: ls, info, add, remove, move, create.`);
  }
}

export function planUsage(plan) {
  const l = plan.limits;
  return `${plan.usage.apps}${l.apps ? ' of ' + l.apps : ''} apps · ${l.deploy_mb} MB per deploy · ${l.data_mb_per_app} MB data per app`;
}

function need(v, what) { if (!v) throw new Error(`Missing <${what}>.`); return v; }

export function access(a) {
  const can = (r) => (r === 'editor' ? 'edit' : 'view');
  const wide = [];
  if (a.team && a.team_role && a.team_role !== 'none') wide.push(`team ${a.team} can ${can(a.team_role)}`);
  if (a.org_role && a.org_role !== 'none') wide.push(`your org can ${can(a.org_role)}`);
  if (a.signin_role && a.signin_role !== 'none') wide.push(`${a.signin_domain ? `anyone at ${a.signin_domain} who signs in` : 'anyone signed in'} with the link can ${can(a.signin_role)}`);
  if (a.public_role && a.public_role !== 'none') wide.push(`anyone with the link can ${can(a.public_role)}`);
  return wide.length ? `${wide.join(', ')}, plus people you add` : 'only people you add';
}

// shed data: read and write an app's entries. Writes follow the app's rules, as if typed into its page.
async function data(rest, args) {
  const { readEntries, readEntriesFile, addEntries, updateEntry, removeEntries, toCsv } = await import('./entries.js');
  const [sub, ...more] = rest;
  if (sub === 'add' && more.length >= 2) {
    const [app, collection, file = '-'] = more;
    const records = readEntriesFile(file);
    if (!records.length) throw new Error(`No entries in ${file === '-' ? 'the input' : file}.`);
    const r = await addEntries(app, collection, records, 'cli');
    console.log(`Added ${r.added.length} to "${collection}" in ${app}${r.replaced.length ? `, replaced ${r.replaced.length}` : ''}.`);
    return;
  }
  if (sub === 'update' && more.length >= 4) {
    const [app, collection, id, json] = more;
    let fields;
    try { fields = JSON.parse(json); } catch { throw new Error(`Fields are JSON, e.g. '{"stage":"done"}'.`); }
    const r = await updateEntry(app, collection, id, fields, 'cli');
    const { _meta, ...shown } = r;
    console.log(JSON.stringify(shown));
    return;
  }
  if (sub === 'rm' && more.length >= 3) {
    const [app, collection, ...ids] = more;
    const r = await removeEntries(app, collection, ids);
    console.log(`Removed ${r.removed.length} from "${collection}" in ${app}.${r.missing.length ? ` Not found: ${r.missing.join(', ')}.` : ''}`);
    return;
  }
  const [app, collection] = rest;
  if (!app) throw new Error('Usage: shed data <app> [collection] [--csv]   (more: shed help)');
  const cols = await readEntries(app, collection);
  if (!cols.length) return console.log(`${app} has no data${collection ? ` in "${collection}"` : ''} yet.`);
  if (args.csv) {
    if (cols.length > 1) throw new Error(`--csv is for one collection. ${app} has: ${cols.map((c) => c.name).join(', ')}.`);
    return console.log(toCsv(cols[0].records));
  }
  for (const c of cols) {
    console.log(`# ${c.name}: ${c.count} entr${c.count === 1 ? 'y' : 'ies'}${c.rule ? ` (${c.rule})` : ''}${c.hidden ? ', only your own shown' : ''}`);
    for (const r of c.records) console.log(JSON.stringify(r));
  }
}
