<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
    <img src="docs/images/logo-light.png" alt="Shed" width="240">
  </picture>
</p>

<p align="center"><b>A cloud for small software.</b><br>Deploy a folder, get a link, share it like a Google Doc.</p>

<p align="center">
  <a href="https://github.com/emergentai/shed/actions/workflows/ci.yml"><img src="https://github.com/emergentai/shed/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/shedcloud"><img src="https://img.shields.io/npm/v/shedcloud" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/server-AGPL--3.0-15140f" alt="Server: AGPL-3.0"></a>
  <a href="sdk/LICENSE"><img src="https://img.shields.io/badge/SDK-MIT-15140f" alt="SDK: MIT"></a>
</p>

<p align="center">
  <a href="https://shed.emergentai.ca">Website</a> ·
  <a href="docs/sdk.md">SDK reference</a> ·
  <a href="docs/self-host.md">Self-host guide</a> ·
  <a href="#shed-cloud">Shed Cloud</a>
</p>

---

Agents now write useful tools in minutes: the sprint tracker, the on-call dashboard, the pricing calculator, the prototype you want feedback on. Getting that tool to your teammates still means picking a cloud, wiring up auth and standing up a database. Shed removes all of it.

```sh
npx shedcloud login --server https://shed.yourcompany.com
npx shedcloud deploy ./standup
npx shedcloud share standup --org editor --add contractor@agency.io:viewer
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
    <img src="docs/images/dashboard-light.png" alt="The Shed dashboard with the share panel open: people, company-wide access, link access and versions" width="860">
  </picture>
</p>

Every app gets, with no backend code:

- **Its own URL**: `standup.shed.yourcompany.com`, on its own origin.
- **Sign-in**: email magic links. Apps learn who is using them from `shed.me()`.
- **Google-Doc sharing**: add people as viewer, editor or owner, or open it to everyone at your company or to anyone with the link.
- **A shared database**: `shed.db('updates').add({...})`. Editors write, viewers read.
- **Live updates**: `subscribe()` re-renders every open tab when anyone changes something.
- **Versions and rollback**: every deploy is kept, and any version can be restored from the dashboard or with `shed rollback standup v2`. Data is kept.
- **Agent-native deploys**: `shed mcp` lets Claude Code, Cursor or any MCP client deploy and share what it just built.

## Get started

| | |
|---|---|
| **Try it on your laptop** | One command, no accounts, no DNS. [Below](#try-it-locally-60-seconds). |
| **Run it for your company** | One Node process and one SQLite file, free under AGPL-3.0. [Self-host](#self-host). |
| **Let us run it** | Shed Cloud, a hosted workspace with SSO, now in private beta. [Shed Cloud](#shed-cloud). |

## Try it locally (60 seconds)

Needs Node 22.13 or newer. Nothing else: Shed has no dependencies.

```sh
git clone https://github.com/emergentai/shed && cd shed
npm run dev                                  # Shed on http://localhost:8080; dev mode prints sign-in links
npx . login --email you@example.com          # open the printed link, click Approve
npx . deploy examples/standup                # → http://standup.localhost:8080
```

`*.localhost` resolves to your machine in Chrome, Firefox, Safari and curl, so subdomains work with no DNS setup.

Then deploy [`examples/tour`](examples/tour) and open it in two windows: it walks through every feature in eight steps.

## Write an app

An app is a folder with an `index.html`. This is [`examples/standup`](examples/standup), a whole team standup tool in one file:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/app-dark.png">
    <img src="docs/images/app-light.png" alt="The standup example app: a form for yesterday, today and blockers, and the team's updates below it" width="860">
  </picture>
</p>

Load the SDK from the app's own origin. It needs no build step and no keys:

```html
<script src="/_shed/sdk.js"></script>
<script type="module">
  const { user, role } = await shed.me();          // user: { email } or null; role: viewer | editor | owner
  const updates = shed.db('updates');

  await updates.add({ today: 'Ship it', blocked: '' });
  updates.subscribe((records) => render(records)); // now, and again on every change, in everyone's tabs

  if (!(await shed.can('edit'))) hideForm();       // viewers can read but not write
</script>
```

That's most of it. `get`, `put`, `update` and `remove` round out the database, and every record carries `_meta` with who wrote it and when. The server enforces roles whatever the page does: a viewer's write fails with a 403. The [SDK reference](docs/sdk.md) covers every call, error and limit.

Want it to look like Shed? Add `<link rel="stylesheet" href="/_shed/kit.css">`: paper and ink, square controls, dark mode, and Archivo and IBM Plex Mono served from your own origin. It's optional and MIT-licensed.

## Let your agent ship it

```sh
claude mcp add shed -- npx shedcloud mcp
```

The MCP server exposes `shed_deploy`, `shed_share`, `shed_list`, `shed_info` and `shed_init`, and its instructions teach the agent the SDK. Ask *"build us a retro board and share it with the design team"* and you get a link back.

## The CLI

`npx shedcloud <command>`, or `shed <command>` after `npm i -g shedcloud`.

| Command | What it does |
|---|---|
| `shed login [--server URL] [--email you@company.com]` | Sign in: open the emailed link, check the code matches your terminal, approve. |
| `shed init [folder]` | Write a starter app. |
| `shed deploy [folder] [--name app]` | Deploy a folder with an `index.html`. The name is saved in `shed.json`, so later deploys update the same app. |
| `shed ls` | The apps you can open. |
| `shed info <app>` | Its URL, sharing, versions and data. |
| `shed share <app> --add email[:viewer\|editor\|owner] --remove email --org none\|viewer\|editor --public none\|viewer\|editor` | Change who can open it. People added without a role can view. |
| `shed rollback <app> <version>` | Serve an earlier version. Data is kept. |
| `shed rm <app> --yes` | Delete an app. |
| `shed whoami`, `shed logout` | Who you're signed in as, and on which server. |
| `shed mcp` | Run as an MCP server for agents. |

A deploy can be up to 50 MB and 2,000 files.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.png">
    <img src="docs/images/architecture-light.png" alt="One Node process serves the platform at shed.example.com and every app on its own subdomain; a single-use code hands sign-in from the platform to an app; everything is stored in one SQLite file and a folder of versions" width="860">
  </picture>
</p>

Shed is one process and one data folder: a SQLite file (`node:sqlite`) for users, sessions, sharing and app data, and a folder per deployed version. There is no queue, cache or second service to run.

## Security

Shed is built for the moment someone in finance shares an agent-built tool with the whole company, so the defaults assume the app's author is not a security engineer.

- **One origin per app.** Each app is served from its own subdomain. The platform's session cookie is host-only, so app code can never read it, and no app can read another's cookies, sessions or data.
- **Sessions are handed over, never shared.** Each app gets its own host-only session, minted from a single-use, 60-second code bound to that app. Signing out of Shed ends your app sessions too.
- **No cross-origin calls.** The data API requires an `X-Shed` header and Shed never answers CORS preflights, so pages on other origins, sibling apps included, cannot call it.
- **One access rule.** Your role is the highest of: owner, a direct grant, the org grant (if your email is on the org domain), and the link grant. Viewers read, editors write, owners deploy and share.
- **Magic links need a click.** Opening a link shows a confirm button, so mail scanners can't burn tokens, and a terminal sign-in shows a code you match before approving.
- **No server code to attack.** Apps are static pages plus Shed's data API. Nothing a user uploads runs on the server.

**What it doesn't do.** An app's code runs in the visitor's browser like any web page, so it can call other sites, and anyone who can edit an app's data can change all of it. Treat an app like a shared doc from its author: open the ones you trust, and give edit access to people, not links.

## Self-host

```sh
git clone https://github.com/emergentai/shed && cd shed
docker build -t shed .
docker run -p 8080:8080 -v shed-data:/data \
  -e SHED_BASE_URL=https://shed.example.com \
  -e SHED_ORG_DOMAIN=example.com \
  -e SHED_ALLOWED_EMAILS=@example.com \
  -e RESEND_API_KEY=... -e SHED_EMAIL_FROM="Shed <shed@example.com>" \
  shed
```

You need wildcard DNS (`shed.example.com` and `*.shed.example.com`), TLS for both in front of port 8080, a way to send sign-in email, and a persistent disk at `/data`. The [self-host guide](docs/self-host.md) covers each of these, every setting, backups and upgrades.

## Shed Cloud

Don't want to run it? **Shed Cloud** is the hosted distribution: a workspace for your company with Google and Microsoft SSO, SCIM, an audit log, custom domains and backups. Same code, same CLI: `shed login --server <your workspace URL>`.

It's in private beta. [Talk to EmergentAI](https://emergentai.ca) to get a workspace.

## What Shed is not (yet)

Shed hosts static front-ends plus the built-in database. There is no custom backend code yet. That is deliberate: it is the part that is hard to make safe when non-engineers share arbitrary code. Next, in order:

1. **Functions**: server-side handlers in a per-app V8 isolate or microVM, with secrets and an outbound-network policy set by an admin.
2. **Connectors**: admin-approved credentials (Postgres, Snowflake, Salesforce, Slack) an app can use without seeing them.
3. **Org policy**: who may publish publicly, data retention, allowed domains, app review.
4. **SSO** (OIDC and SAML) and SCIM for self-hosters.

Shed is 0.x: the SDK and CLI may still change, and breaking changes will be called out in release notes.

## Contributing

```sh
npm run dev     # a local Shed with sign-in links printed, not emailed
npm test        # the full suite, on Node's built-in test runner
```

Issues and pull requests are welcome. CI runs the suite on Node 22 and 24.

## License

The server is **AGPL-3.0**: use it, change it and self-host it for your company, free. If you offer a modified Shed as a service to others, share your changes. See [LICENSE](LICENSE).

The browser SDK and style kit in `sdk/` are **MIT** ([sdk/LICENSE](sdk/LICENSE)), and the bundled fonts are SIL OFL 1.1 (`sdk/fonts/`), so the apps you build on Shed are yours under any license you like. A commercial license for the server is available for companies that can't use AGPL.
