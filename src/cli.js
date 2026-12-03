import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { parseFreePlan } from './plans.js';
import { loadConfig, saveConfig, request, deployDir, login, shareNote, shareWarnings, STARTER, DEFAULT_SERVER, NotSignedIn, gitEmail } from './client.js';

const HELP = `shed: a cloud for small software

Hosting
  shed serve [--port 8080] [--data ./shed-data] [--base-url URL] [--org-domain example.com] [--dev]
             [--allow "ann@x.com,@acme.com"] [--max-deploy-mb 50]
             [--free-plan on|"apps=5,deploy_mb=5"] [--admins "you@x.com"]

Using a Shed
  shed login [--email you@company.com] [--no-wait] [--server URL]   (defaults to Shed Cloud, free)
  shed init [folder]                    write a starter app
  shed deploy [folder] [--name app]     deploy a folder with an index.html
  shed ls                               apps you can open
  shed info <app>                       sharing, versions, data
  shed share <app> [--add email[:viewer|editor|owner]] [--remove email]   (people added without a role can view)
                   [--org none|viewer|editor] [--signed-in none|viewer|editor] [--public none|viewer|editor]
  shed rollback <app> <version>         e.g. shed rollback my-app v2 (data is kept)
  shed rm <app> --yes
  shed whoami | logout
  shed mcp                              run as an MCP server for agents

Run any command as "npx shedcloud <command>", or as "shed <command>" after npm i -g shedcloud.
Start here: npx shedcloud deploy <folder>   (signs you in the first time; Cloud Free is $0)
Using a coding agent? Tell it: "Follow ${DEFAULT_SERVER}/start.md to put this on Shed".
SDK reference (sign-in, roles, data, live updates): https://github.com/emergentai/shed/blob/main/docs/sdk.md
`;

function parse(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { args._.push(a); continue; }
    const [k, inline] = a.slice(2).split(/=(.*)/s);
    const v = inline !== undefined ? inline : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    if (k === 'add' || k === 'remove') (args[k] ||= []).push(v); else args[k] = v;
  }
  return args;
}

export async function main(argv) {
  const args = parse(argv);
  const [cmd, ...rest] = args._;
  switch (cmd) {
    case 'serve': {
      const { createShed } = await import('./server.js');
      const port = Number(args.port || process.env.PORT || 8080);
      const shed = createShed({
        port, dataDir: args.data || process.env.SHED_DATA, dev: !!args.dev || process.env.SHED_DEV === '1',
        baseUrl: args['base-url'] || process.env.SHED_BASE_URL || `http://localhost:${port}`,
        orgDomain: args['org-domain'] || process.env.SHED_ORG_DOMAIN,
        allowedEmails: allowList(args.allow || process.env.SHED_ALLOWED_EMAILS),
        maxDeployBytes: Number(args['max-deploy-mb'] || process.env.SHED_MAX_DEPLOY_MB || 50) * 1024 * 1024,
        clientIpHeader: args['client-ip-header'] || process.env.SHED_CLIENT_IP_HEADER,
        freePlan: parseFreePlan(args['free-plan'] ?? process.env.SHED_FREE_PLAN),
        adminEmails: allowList(args.admins || process.env.SHED_ADMIN_EMAILS),
      });
      await shed.listen(port, args.host || process.env.HOST);
      console.log(`Shed is running at ${shed.platformUrl()}  (apps at ${shed.appUrl('<app>')})${shed.cfg.dev ? '  [dev mode]' : ''}`);
      if (shed.cfg.freePlan) console.log(`Cloud Free is on: anyone can sign up and publish ${shed.cfg.freePlan.apps} apps. The allow list gets the server's full limits.`);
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
      const r = await deployDir(dir, { name: args.name });
      console.log(`Deployed ${r.slug} v${r.version} (${r.files} file${r.files === 1 ? "" : "s"})\n  ${r.url}\n  Access: ${access(r)}`);
      if (r.version === 1) {
        console.log(`\nIt's live, and only you can open it. Next:\n  Share it:    npx shedcloud share ${r.slug} --add teammate@example.com   (add :editor to let them change data)\n  Or a team:   npx shedcloud share ${r.slug} --signed-in editor   (anyone who signs in with the link)\n  Or publicly: npx shedcloud share ${r.slug} --public viewer\n  Update it:   edit the folder, run the same deploy again`);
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
      const a = await request('POST', `/api/apps/${slug}/share`, body);
      console.log(`${a.url}\n  access: ${access(a)}`);
      for (const m of a.members) console.log(`  ${m.email} (${m.role})`);
      const added = members.filter((m) => m.role !== 'none').map((m) => m.email.trim().toLowerCase());
      if (added.length) console.log('\n' + shareNote(a, added));
      const owners = members.filter((m) => m.role === 'owner').map((m) => m.email.trim().toLowerCase());
      const warn = shareWarnings(a, { publicRole: args.public, owners, orgDomain: owners.length ? (await request('GET', '/api/me')).org_domain : null });
      if (warn) console.log('\n' + warn);
      return;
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
      if (!args.yes) throw new Error('This deletes the app, its versions and its data. Add --yes to confirm.');
      await request('DELETE', `/api/apps/${need(rest[0], 'app')}`);
      console.log(`Deleted ${rest[0]}.`);
      return;
    }
    case 'mcp': { const { runMcp } = await import('./mcp.js'); return runMcp(); }
    case undefined: case 'help': case '--help': console.log(HELP); return;
    default: throw new Error(`Unknown command "${cmd}".\n\n${HELP}`);
  }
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

export function planUsage(plan) {
  const l = plan.limits;
  return `${plan.usage.apps}${l.apps ? ' of ' + l.apps : ''} apps · ${l.deploy_mb} MB per deploy · ${l.data_mb_per_app} MB data per app`;
}

function need(v, what) { if (!v) throw new Error(`Missing <${what}>.`); return v; }

export function access(a) {
  const bits = ['people you add'];
  if (a.org_role && a.org_role !== 'none') bits.push(`your org can ${a.org_role === 'editor' ? 'edit' : 'view'}`);
  if (a.signin_role && a.signin_role !== 'none') bits.push(`anyone signed in with the link can ${a.signin_role === 'editor' ? 'edit' : 'view'}`);
  if (a.public_role && a.public_role !== 'none') bits.push(`anyone with the link can ${a.public_role === 'editor' ? 'edit' : 'view'}`);
  return bits.join(', ');
}
