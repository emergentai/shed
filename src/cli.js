import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { loadConfig, saveConfig, request, deployDir, login, shareNote, shareWarnings, STARTER } from './client.js';

const HELP = `shed: a cloud for small software

Hosting
  shed serve [--port 8080] [--data ./shed-data] [--base-url URL] [--org-domain example.com] [--dev]
             [--allow "ann@x.com,@acme.com"] [--max-deploy-mb 50]

Using a Shed
  shed login [--server URL] [--email you@company.com]
  shed init [folder]                    write a starter app
  shed deploy [folder] [--name app]     deploy a folder with an index.html
  shed ls                               apps you can open
  shed info <app>                       sharing, versions, data
  shed share <app> [--add email[:viewer|editor|owner]] [--remove email]   (people added without a role can view)
                   [--org none|viewer|editor] [--public none|viewer|editor]
  shed rollback <app> <version>         e.g. shed rollback my-app v2 (data is kept)
  shed rm <app> --yes
  shed whoami | logout
  shed mcp                              run as an MCP server for agents

Run any command as "npx shedcloud <command>", or as "shed <command>" after npm i -g shedcloud.
Start here: npx shedcloud login, then npx shedcloud init my-app, then npx shedcloud deploy my-app.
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
      });
      await shed.listen(port, args.host || process.env.HOST);
      console.log(`Shed is running at ${shed.platformUrl()}  (apps at ${shed.appUrl('<app>')})${shed.cfg.dev ? '  [dev mode]' : ''}`);
      return;
    }
    case 'login': {
      const cfg = loadConfig();
      const server = String(args.server || cfg.server || 'http://localhost:8080').replace(/\/$/, '');
      let email = args.email;
      if (!email) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        email = (await rl.question('Email: ')).trim();
        rl.close();
      }
      const who = await login(server, email, {
        onLink: (dev, code) => console.log((dev ? `Dev mode: open this link to approve:\n  ${dev}` : `Check ${email} for a sign-in link.`)
          + (code ? `\nThe page will show this code. Approve only if it matches:  ${code}` : '') + '\nWaiting…'),
      });
      console.log(`Signed in to ${server} as ${who}.`);
      return;
    }
    case 'logout': { const c = loadConfig(); delete c.token; saveConfig(c); console.log('Signed out.'); return; }
    case 'whoami': { const me = await request('GET', '/api/me'); console.log(`${me.email} on ${me.server}`); return; }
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
      const r = await deployDir(rest[0] || '.', { name: args.name });
      console.log(`Deployed ${r.slug} v${r.version} (${r.files} file${r.files === 1 ? "" : "s"})\n  ${r.url}\n  Access: ${access(r)}`);
      if (r.version === 1) console.log(`  Share it: npx shedcloud share ${r.slug} --add teammate@company.com`);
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

function need(v, what) { if (!v) throw new Error(`Missing <${what}>.`); return v; }

export function access(a) {
  const bits = ['people you add'];
  if (a.org_role && a.org_role !== 'none') bits.push(`your org can ${a.org_role === 'editor' ? 'edit' : 'view'}`);
  if (a.public_role && a.public_role !== 'none') bits.push(`anyone with the link can ${a.public_role === 'editor' ? 'edit' : 'view'}`);
  return bits.join(', ');
}
