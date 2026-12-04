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
  <a href="https://shedcloud.dev">Website</a> ·
  <a href="https://shedcloud.dev/docs">Docs</a> ·
  <a href="https://shedcloud.dev/docs/self-host">Self-host</a> ·
  <a href="#shed-cloud">Shed Cloud</a>
</p>

---

AI now writes useful apps in minutes: the sprint tracker for your team, the prototype a client needs to see, the sign-up sheet you made in a chat. Getting it in front of people still means picking a cloud, wiring up auth and standing up a database. Shed removes all of it: deploy a folder, get a link, share it like a Google Doc.

```sh
npx shedcloud deploy ./standup        # first run signs you in; Cloud Free is $0
npx shedcloud share standup --add sam@example.com:editor --public viewer
```

Using a coding agent? Say this to it:

```text
Put this on Shed so I can share it. Follow https://shedcloud.dev/start.md
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
    <img src="docs/images/dashboard-light.png" alt="The Shed dashboard with the share panel open: people, company-wide access, link access and versions" width="860">
  </picture>
</p>

Every app gets, with no backend code:

- **Its own URL**, on its own origin: `standup.shedcloud.app`, or under your own domain if you [self-host](https://shedcloud.dev/docs/self-host).
- **Sign-in** with email magic links. Apps learn who is using them from `shed.me()`.
- **Google-Doc sharing**: people as viewer, editor or owner, everyone at your company, or anyone with the link.
- **A shared database**: `shed.db('updates').add({...})`. Editors write, viewers read.
- **Live updates**: every open tab re-renders when anyone changes something.
- **Versions**: every deploy is kept, and any one can be restored. Data is kept.
- **Agent-native deploys**: Claude Code, Cursor or any MCP client can deploy and share what it just built.
- **An AI builder**: describe an app in plain words at `/build`, watch Claude make it, try it in a live preview, and publish it. Bring your own Anthropic API key.
- **A connector for Claude** (and ChatGPT Business, Enterprise and Edu): add `https://shedcloud.dev/mcp` once, then say "put this on Shed". No code or terminal.

## Get started

| | |
|---|---|
| **Made it in Claude?** | Connect Shed to Claude once and say "put this on Shed". Works on every Claude plan, including Free. [Connect](https://shedcloud.dev/connect). |
| **Use Shed Cloud, free** | `npx shedcloud deploy ./folder`, or say one sentence to your agent. [Start](https://shedcloud.dev/start). |
| **Try it on your laptop** | One command, no accounts, no DNS. [Below](#try-it-locally-60-seconds). |
| **Run it for your company** | One Node process and one SQLite file, free under AGPL-3.0. [Self-host guide](https://shedcloud.dev/docs/self-host). |

## Try it locally (60 seconds)

Needs Node 22.13 or newer, and nothing else.

```sh
git clone https://github.com/emergentai/shed && cd shed
npm run dev                                  # Shed on http://localhost:8080; dev mode prints sign-in links
npx . login --server http://localhost:8080 --email you@example.com   # open the printed link, click Approve
npx . deploy examples/standup                # → http://standup.localhost:8080
```

`*.localhost` resolves to your machine in every major browser, so subdomains work with no DNS setup. Then deploy [`examples/tour`](examples/tour) and open it in two windows for an eight-step tour of every feature.

## Write an app

An app is a folder with an `index.html`. This is [`examples/standup`](examples/standup), a whole team standup tool in one file:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/app-dark.png">
    <img src="docs/images/app-light.png" alt="The standup example app: a form for yesterday, today and blockers, and the team's updates below it" width="860">
  </picture>
</p>

It loads the SDK from its own origin, with no build step and no keys:

```html
<script src="/_shed/sdk.js"></script>
<script type="module">
  const { user, role } = await shed.me();          // who is here, and are they a viewer, editor or owner?
  const updates = shed.db('updates');
  await updates.add({ today: 'Ship it' });
  updates.subscribe((records) => render(records)); // now, and on every change, in everyone's tabs
</script>
```

The [SDK reference](https://shedcloud.dev/docs/sdk) covers every call, roles, errors and limits.

## Let your agent ship it

```sh
claude mcp add shed -- npx shedcloud mcp
```

Ask *"build us a retro board and share it with the design team"* and you get a link back. The [CLI reference](https://shedcloud.dev/docs/cli) covers every command, for people and agents.

## From Claude

Shed is also a hosted MCP server with OAuth, so it works as a custom connector in Claude (every plan, web, desktop and mobile) and as an app in ChatGPT (Business, Enterprise and Edu). Add `https://shedcloud.dev/mcp`, sign in, click **Allow**, then ask: *"make a sign-up sheet for Saturday and put it on Shed; anyone with the link can add their name"*. The chat publishes HTML or a React component (Claude artifacts work as they are, `window.storage` included), shares it, reads the data people enter, changes it and rolls it back. On ChatGPT Free, Plus or Pro? Use Claude instead: it works on every plan, including Free. Details: [Use it from Claude or ChatGPT](https://shedcloud.dev/docs/ai-apps).

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.png">
    <img src="docs/images/architecture-light.png" alt="One Node process serves the platform at shed.example.com and every app on its own subdomain; a single-use code hands sign-in from the platform to an app; everything is stored in one SQLite file and a folder of versions" width="860">
  </picture>
</p>

Each app runs on its own subdomain, so no app can read another's cookies, sessions or data, and nothing a user uploads runs on the server. [Security](https://shedcloud.dev/docs/security) explains the model, and what it doesn't protect against, for whoever reviews Shed before your team adopts it.

## Shed Cloud

Don't want to run it? **Shed Cloud** is the hosted distribution at [shedcloud.dev](https://shedcloud.dev). Same code, same CLI, and the CLI uses it by default.

- **Cloud Free**, $0 and open to everyone: 3 apps, unlimited viewers and editors, 5 MB deploys, 10 MB of data per app. [Get started](https://shedcloud.dev/start).
- **Cloud Team**, $25 a month per team (flat, up to 10 members) and switched on per organization: 20 apps per team, a team address (`your-team.shedcloud.dev`) listing every team app, everyone on the team can open them, sign in with Google. [Reach out to EmergentAI](mailto:emergentaisolutions@gmail.com) to get one. See [Teams](docs/teams.md).
- Need more than that? [Talk to EmergentAI](mailto:emergentaisolutions@gmail.com), or self-host.

## What's next

Shed hosts static front-ends plus the built-in database, with no custom backend code yet. That is deliberate: it's the part that is hard to make safe when non-engineers share arbitrary code. Next, in order: **functions** in a per-app sandbox with admin-set secrets and network policy, **connectors** to company data an app can use without seeing the credentials, **org policy** for publishing and retention, and more SSO providers (Google sign-in is in).

Shed is 0.x, so the SDK and CLI may still change.

## Contributing

`npm run dev` starts a local Shed and `npm test` runs the suite; CI runs it on Node 22 and 24. Issues and pull requests are welcome.

## License

The server is [AGPL-3.0](LICENSE): free to use, change and self-host for your company. If you offer a modified Shed as a service to others, share your changes. A commercial license is available for companies that can't use AGPL.

The browser SDK and style kit in `sdk/` are [MIT](sdk/LICENSE), and the bundled fonts are SIL OFL 1.1, so the apps you build on Shed are yours under any license you like.
