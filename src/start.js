// Getting started, written for coding agents. Most people meet Shed through an agent:
// they say one sentence ("follow <server>/start.md") and the agent does the rest,
// stopping only for the one thing it can't do, clicking the sign-in email.
//   /start.md  the full walkthrough an agent follows the first time
//   /skill.md  a short skill (Claude Code SKILL.md format) so later sessions know Shed
import { DEFAULT_SERVER } from './client.js';
import { planNames } from './plans.js';

const origin = (cfg) => `${cfg.proto}//${cfg.baseHost}`;
const isCloud = (cfg) => origin(cfg) === DEFAULT_SERVER;
// Every command an agent runs: pinned to the latest CLI, never prompting to install.
const sh = (cfg) => (rest) => `npx -y shedcloud@latest ${rest}`;
const loginCmd = (cfg) => `login --email THEIR_EMAIL --no-wait${isCloud(cfg) ? '' : ' --server ' + origin(cfg)}`;

const SDK = `<script src="/_shed/sdk.js"></script>
<script type="module">
  const me = await shed.me();          // { user: { email } | null, role: 'viewer'|'editor'|'owner', app }
  const todos = shed.db('todos');      // a shared collection; make up any name
  await todos.add({ text: 'Ship it' }); // also: list(), get(id), put(id, obj), update(id, patch), remove(id)
  todos.subscribe((records) => render(records)); // runs now and whenever anyone changes it
  if (await shed.can('edit')) showEditControls(); // viewers can read but not write
</script>`;

export function startMarkdown(cfg) {
  const x = sh(cfg);
  const server = origin(cfg);
  const plan = cfg.freePlan;
  return `# Put it on Shed: a guide for coding agents

You're a coding agent, and the person you're working with wants what you built (or are about to build) online, with a link they can share. Follow this page from top to bottom. It takes about two minutes, and the person only has to do one thing: click a sign-in link in their email.

**What Shed is.** Shed hosts small web apps. A folder with an \`index.html\` gets its own address, sign-in, a shared JSON database, live updates and Google-Docs-style sharing (viewer, editor, owner). There is no backend to write and none to run.${plan ? `

**What it costs.** Nothing. ${planNames(cfg).free} is $0 with no card: ${plan.apps} apps, unlimited viewers and editors, ${plan.deploy_mb} MB per deploy, ${plan.data_mb} MB of data per app. Don't ask the person about pricing unless they hit a limit.` : ''}

**Server:** ${server}

## 1. Check whether this computer is already signed in

\`\`\`sh
${x('whoami')}
\`\`\`

If it prints an email address, skip to step 3. If it also lists a \`team:\`, the person is on a team: ask whether this app is for that team. If it is, add \`--team <team>\` to the deploy below, so everyone on the team can open it and it doesn't use up the person's own apps.

## 2. Sign in (the person clicks one link)

Ask the person which email address to use. You can suggest the one in \`git config user.email\`, but confirm it: the link goes to that inbox. Then run:

\`\`\`sh
${x(loginCmd(cfg))}
\`\`\`

\`--no-wait\` returns straight away instead of waiting for the click, so your command can't time out. It prints a code such as \`WQKL-U9UN\`. Tell the person, in these words or close to them:

> I've sent a sign-in link to **their@email**. Open the email "Sign in to Shed", click the link, check the page shows **WQKL-U9UN**, and choose **Approve terminal**. Tell me when that's done.

When they say it's done, run \`${x('whoami')}\`. It finishes the sign-in and prints their address. If it says sign-in is still waiting, they haven't approved yet: ask again. If the email doesn't arrive in a minute, ask them to check spam, then run the login command again with \`--resend\`.

Never try to open their inbox or click the link yourself. The sign-in is saved in \`~/.shed/config.json\`, so this happens once per computer.

## 3. Make sure the app fits Shed

Shed serves static files. Check the project against these rules before deploying:

- **One folder with an \`index.html\` at its top.** Plain HTML, CSS and JS work as they are. For React, Vue, Svelte, Vite or similar, build first and deploy the output folder (usually \`dist/\` or \`build/\`). Root-relative paths work: each app is served at the root of its own subdomain, and unknown paths fall back to \`index.html\`, so client-side routing works too.
- **No server code.** No Express, Flask, Next.js API routes or server actions. If the app needs to save or share data, use Shed's SDK instead of a backend or a database service. Use it instead of \`localStorage\` too whenever other people should see the data, or it should follow the person to another device.
- **No secrets.** Everything in the folder is downloadable by whoever can open the app. Don't deploy API keys, \`.env\` files or private data. Dotfiles and \`node_modules\` are skipped automatically.

The SDK, if the app needs sign-in or shared data:

\`\`\`html
${SDK}
\`\`\`

Records are JSON objects shared by everyone who can open the app; each comes back with an \`id\` and \`_meta\` (\`created_by\`, \`updated_by\`, \`created_at\`, \`updated_at\`). Viewers can read, editors and owners can write.

If people should only change their own records (posts, votes, standup updates), say so in the app's \`shed.json\` (the file deploy writes: in the app folder, or the project folder when you deploy a build folder like \`dist/\`). Shed enforces it on the server:

\`\`\`json
{ "rules": { "posts": "author" } }
\`\`\`

Editors can still add records to \`posts\`, but only the person who added one (or an owner) can change or delete it. In the page, show edit buttons only where \`record._meta.created_by === me.user.email\`. For a quick start, \`${x('init my-app')}\` writes a complete one-file example (a shared notes list). Full reference: ${server}/docs/sdk.md

Optional look: \`<link rel="stylesheet" href="/_shed/kit.css">\` gives clean paper-and-ink styling with no classes needed.

## 4. Deploy

\`\`\`sh
${x('deploy ./dist --name my-app')}
\`\`\`

Use the app's folder (\`.\` for the current one). \`--name\` becomes the address, \`${cfg.proto}//my-app.${(cfg.appsHost || cfg.baseHost)}\`: 1 to 40 lowercase letters, digits or dashes. Without it, the folder's name is used. The deploy writes \`shed.json\` with the name (into the project root when you deploy a build folder like \`dist/\`, so rebuilds don't erase it). Keep it and commit it: deploying again updates the same app as a new version. Data is never touched by a deploy.

If it fails:

| Message | What to do |
|---|---|
| "…" is taken | Someone else has that name. Pick another \`--name\`. |
| No index.html in … | Deploy the folder that has \`index.html\` at its top (the build output). |
| Deploy is too large | Deploy only the built output, without source maps, videos or data files. |${plan ? `
| ${planNames(cfg).free} includes ${plan.apps} apps | Tell the person. They can delete an app they don't need (\`${x('rm <app> --yes')}\`, ask first: it deletes its data) or redeploy over an existing one. |` : ''}
| Not signed in | Go back to step 2. |

## 5. Share it

A new app opens only for its owner. Ask the person who should have it, then:

\`\`\`sh
${x('share my-app --add sam@example.com --invite')}           # can view; Shed emails them a link
${x('share my-app --add sam@example.com:editor --invite')}    # can view and change data
${x('share my-app --org editor')}                             # everyone at the person's company email domain
${x('share my-app --signed-in editor')}                       # anyone who signs in with the link
${x('share my-app --public viewer')}                          # anyone with the link, no sign-in
\`\`\`

\`--invite\` emails each person a link that signs them in and opens the app, so they don't have to type anything. Use it unless the person wants to send the link themselves; without it, the command prints a message for them to send.

For "my team should be able to post" when you don't have everyone's email, use \`--org editor\`: anyone who signs in with an address at the person's own company domain can post. It needs a company address; for a personal one such as gmail.com, use \`--signed-in editor\`, which lets in anyone with the link who signs in (add \`--domain theircompany.com\` to keep it to one company). Every record shows who wrote it. These print a message for the person to post to their team; pass it on.

Don't use \`--public editor\` unless they ask for it: it lets anyone with the link change the data without signing in.

## 6. Tell the person

End with the link and what happens next, for example:

> **It's live: ${cfg.proto}//my-app.${(cfg.appsHost || cfg.baseHost)}**
> Only you can open it right now. I can share it with people (view or edit), or make it public. To change it, ask me; I'll redeploy to the same address, and every version is kept so we can roll back with \`shedcloud rollback my-app v1\`.

## Optional: remember Shed for next time

So future sessions can deploy without this page:

- **Claude Code:** save ${server}/skill.md as \`~/.claude/skills/shed/SKILL.md\`, and add the MCP server: \`claude mcp add shed -- ${x('mcp')}\`
- **Cursor, Windsurf and other MCP clients:** add an MCP server with command \`npx\` and arguments \`-y shedcloud@latest mcp\`.
- **Any other agent:** add a line to the project's \`AGENTS.md\` or \`CLAUDE.md\`: "Deploy with \`${x('deploy <folder>')}\`; Shed guide: ${server}/start.md".

Ask the person before changing their agent's settings.

## More

- All the docs, for agents: ${server}/docs/llms.txt
- SDK reference: ${server}/docs/sdk.md
- Integrations (beta), e.g. a WhatsApp reminder button: ${server}/docs/integrations.md
- CLI reference: ${server}/docs/cli.md
- Limits and every error message: ${server}/docs/limits.md
`;
}

export function skillMarkdown(cfg) {
  const x = sh(cfg);
  const server = origin(cfg);
  return `---
name: shed
description: Use when the user wants to deploy, host, publish, share or put online a small web app, tool, dashboard, prototype or page, especially one other people should open, sign in to, or save shared data in. Shed gives a static folder an address, sign-in, a shared database, live updates and per-person sharing.
---

# Shed

Shed (${server}) hosts small web apps: a folder with an \`index.html\` gets its own address, sign-in, a shared JSON database, live updates and viewer/editor/owner sharing. No backend.

## Deploy and share

\`\`\`sh
${x('whoami')}                                   # signed in? if not, see "Sign in"
${x('deploy <folder> --name <app>')}             # prints ${cfg.proto}//<app>.${(cfg.appsHost || cfg.baseHost)}
${x('share <app> --add person@example.com --invite')}   # :editor to let them change data; --invite emails them
${x('share <app> --org editor')}                 # everyone at the user's company email domain
${x('share <app> --signed-in editor')}           # anyone who signs in with the link (--domain x.com to limit)
${x('share <app> --public viewer')}              # anyone with the link, no sign-in
${x('ls')} | info <app> | rollback <app> v2
\`\`\`

Deploy the folder with \`index.html\` at its top: the build output (\`dist/\`) for framework projects. Keep the \`shed.json\` the deploy writes, so redeploys update the same app. With \`--invite\`, Shed emails each person a link that signs them in and opens the app; otherwise give the user the message the share command prints.

## Sign in (once per computer)

Ask the user for their email (never guess), then run \`${x(loginCmd(cfg))}\`. Tell them to open the email "Sign in to Shed", click the link and approve the code it printed. When they confirm, \`${x('whoami')}\` finishes the sign-in.

## Writing apps for Shed

Static files only: no server code, and no secrets in the folder (viewers can download everything). For shared or saved data, use the SDK, not \`localStorage\` or a backend:

\`\`\`html
${SDK}
\`\`\`

Records are JSON objects with \`id\` and \`_meta\` {created_by, updated_by, created_at, updated_at}. Viewers read; editors and owners write. To let people change only their own records, add \`"rules": { "<collection>": "author" }\` to the app folder's \`shed.json\`. Optional styling: \`<link rel="stylesheet" href="/_shed/kit.css">\`.

Full first-time walkthrough: ${server}/start.md · SDK: ${server}/docs/sdk.md · Limits and errors: ${server}/docs/limits.md
`;
}
