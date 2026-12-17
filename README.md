<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
    <img src="docs/images/logo-light.png" alt="Shed" width="240">
  </picture>
</p>

<p align="center"><b>The open alternative to Claude artifacts and ChatGPT Sites.</b><br>
Put what you make with any AI on a link you share like a Google Doc. Sign-in for anyone, a database for every app, file uploads, and apps that share data. No backend to write, and no lock-in.</p>

<p align="center">
  <a href="https://github.com/emergentai/shed/actions/workflows/ci.yml"><img src="https://github.com/emergentai/shed/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/shedcloud"><img src="https://img.shields.io/npm/v/shedcloud" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/server-AGPL--3.0-15140f" alt="Server: AGPL-3.0"></a>
  <a href="sdk/LICENSE"><img src="https://img.shields.io/badge/SDK-MIT-15140f" alt="SDK: MIT"></a>
</p>

<p align="center">
  <a href="https://shedcloud.dev">Website</a> ·
  <a href="https://shedcloud.dev/docs">Docs</a> ·
  <a href="https://shedcloud.dev/docs/ai-apps">Use it from Claude</a> ·
  <a href="https://shedcloud.dev/docs/self-host">Self-host</a> ·
  <a href="#shed-cloud">Shed Cloud</a>
</p>

---

AI now makes useful software in minutes: the sign-up sheet from a chat, the tracker your team needs, the prototype a client wants to click through. Getting it in front of people still means choosing a host, adding sign-in and setting up a database, so most of it never leaves the chat.

Shed is the missing last step. Publish a page or a folder, get a link, and choose who can open it: named people, everyone at your company, or anyone with the link. They sign in with their email, and what they enter is saved and shows up live for everyone else.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
    <img src="docs/images/dashboard-light.png" alt="The Shed Cloud dashboard: a team's apps at their own addresses, who can open each one, its version, and a Connect Claude button" width="860">
  </picture>
</p>

## Start in one step

Pick whichever way you already work. All three use [Shed Cloud](#shed-cloud), which is free to start, or [your own server](#self-host).

**In Claude.** Add the [Shed Cloud plugin](https://claude.ai/plugins/id/plugin_01Hyfv3NtspGLq3R1UtMN8qf) from Claude's directory, sign in and click **Allow**. Then, in any chat:

> Make a sign-up sheet for Saturday and put it on Shed. Anyone with the link can add their name.

It works on every Claude plan, Free included, on the web, desktop and phone. In ChatGPT, install the [Shed Cloud plugin](https://chatgpt.com/plugins/plugin_asdk_app_6b17ad45f8bc8191a2642b9e584f7745) from its directory. Any other app that takes a remote MCP server connects to `https://shedcloud.dev/mcp`. [Step-by-step setup](https://shedcloud.dev/docs/ai-apps).

**With a coding agent** (Claude Code, Cursor, Codex or any other). Say:

```text
Put this on Shed so I can share it. Follow https://shedcloud.dev/start.md
```

**From a terminal**, with Node 22.13 or newer:

```sh
npx shedcloud deploy ./standup        # the first run signs you in by email
npx shedcloud share standup --add sam@example.com:editor --invite
```

You get back `https://standup.shedcloud.app/`, private to you until you share it.

## What every app gets

- **Its own address**, on its own origin: `standup.shedcloud.app`, or a subdomain of your own domain when you self-host.
- **Sign-in** with an email link, Google or a passkey. No passwords, and no accounts for anyone to create.
- **Sharing like a doc.** Add people as viewers, editors or owners, or open the app to everyone at your company or anyone with the link.
- **A database of its own**, in its own file, with no backend code: `shed.db('signups').add({...})`. Filter, sort and total on the server (`query`, `count`, `group`), change counters safely when everyone clicks at once (`shed.inc(1)`), and add hundreds of records at once. Indexes appear as your queries need them. Editors write, viewers read.
- **File uploads**: `shed.files.upload(file)` for photos, receipts and PDFs, on the server's disk or any S3-compatible bucket.
- **Connected apps.** Two apps can use the same data, live: `shed.db('requests', { app: 'intake' })`. Each person gets the lesser of their roles in the two apps, and the source app's privacy rules hold.
- **Privacy per collection.** Entries can be seen by everyone with access, kept *private* (each person sees only their own; owners see all) or made *anonymous* (only owners see them, and no names are kept). The server enforces it, whatever the page's code does.
- **Live updates.** Every open tab re-renders when anyone changes something.
- **Versions.** Every publish is kept, and any one can be put back. People's data is kept either way.
- **Changes by asking.** From a chat: "make it green", "who has signed up?", "add these 20 names", "undo that". Each change lands at the same link.
- **Copies.** "Make me a copy of this app" gives you your own, at your own link, with none of the original's data.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/sharing-dark.png">
    <img src="docs/images/sharing-light.png" alt="An app's settings page on Shed Cloud: its address and version, the people it's shared with and their roles, and access for anyone signed in or anyone with the link" width="860">
  </picture>
</p>

## Write an app

An app is a folder with an `index.html`, or a single React component like a Claude artifact. This is [`examples/standup`](examples/standup), a whole team standup tool in one file:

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
  const { user, role } = await shed.me();          // who is here: a viewer, an editor or an owner?
  const updates = shed.db('updates');
  await updates.add({ today: 'Ship it' });
  updates.subscribe((records) => render(records)); // now, and on every change, in everyone's tabs
</script>
```

Claude artifacts that save with `window.storage` work as they are. The [SDK reference](https://shedcloud.dev/docs/sdk) covers every call, roles, rules, errors and limits, and [Build an app](https://shedcloud.dev/docs/build-an-app) walks through one from scratch.

## Try it on your laptop

No accounts and no DNS. Needs Node 22.13 or newer and nothing else.

```sh
git clone https://github.com/emergentai/shed && cd shed
npm run dev        # Shed on http://localhost:8080; prints sign-in links instead of emailing them
```

In a second terminal:

```sh
npx . login --server http://localhost:8080 --email you@example.com   # open the printed link, click Approve
npx . deploy examples/standup                                         # → http://standup.localhost:8080
```

Browsers send `*.localhost` to your own machine, so every app gets its own subdomain with no setup. Then deploy [`examples/tour`](examples/tour) and open it in two windows for an eight-step tour of everything above.

## For agents

Everything a person can do in Shed, an agent can do too, over [MCP](https://modelcontextprotocol.io) or the CLI.

- **Coding agents** run the MCP server locally: `claude mcp add shed -- npx shedcloud mcp`. Ask *"build us a retro board and share it with the design team"* and you get a link back. See [Use it from your agent](https://shedcloud.dev/docs/agents).
- **Chat apps** use the hosted connector at `/mcp`, which signs people in with OAuth 2.1. Its tools publish, update, copy and share apps, read and edit their data, and restore versions. Every tool is marked as read-only, destructive or affecting other people, so the chat app can ask before it acts. See [Use it from Claude](https://shedcloud.dev/docs/ai-apps).
- **Scripts and CI** use the same CLI, with a token in `SHED_TOKEN`. See the [CLI reference](https://shedcloud.dev/docs/cli).

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.png">
    <img src="docs/images/architecture-light.png" alt="One Node process serves the platform at shed.example.com and every app on its own subdomain; a single-use code hands sign-in from the platform to an app; everything is stored in one SQLite file and a folder of versions" width="860">
  </picture>
</p>

Shed is one Node process and one SQLite file. Every app runs on its own subdomain, so no app can read another's cookies, sessions or data. Sign-in is handed to an app with a code that works once, and nothing anyone uploads runs on the server: apps are static files plus Shed's data API, which checks each person's role on every call.

[Security](https://shedcloud.dev/docs/security) sets out the model, and what it doesn't protect against, for whoever reviews Shed before a team adopts it.

## Self-host

Run Shed for your company on anything with a disk and wildcard DNS, free under AGPL-3.0.

```sh
docker build -t shed .
docker run -d -p 8080:8080 -v shed-data:/data \
  -e SHED_BASE_URL=https://shed.example.com \
  -e SHED_ORG_DOMAIN=example.com \
  -e SHED_ALLOWED_EMAILS=@example.com \
  shed
```

Without Docker: `npx shedcloud serve --base-url https://shed.example.com`. Point the CLI at it with `--server https://shed.example.com`, and chat apps at `https://shed.example.com/mcp`. The [self-host guide](https://shedcloud.dev/docs/self-host) covers TLS, email, Google sign-in, backups and upgrades.

## Shed Cloud

Don't want to run it? **Shed Cloud** at [shedcloud.dev](https://shedcloud.dev) is Shed hosted by EmergentAI. Same code, and the CLI uses it by default.

| | Cloud Free | Cloud Team |
|---|---|---|
| Price | $0, no card | $25 a month per team, flat |
| Apps | 3 | 20 per team, plus each member's own |
| People | Unlimited viewers and editors | Up to 10 members, plus anyone you share an app with |
| Data per app | 10 MB | 100 MB |
| Team address | | `your-team.shedcloud.dev`, listing every team app |
| | [Get started](https://shedcloud.dev/start) | [Ask for a team](https://shedcloud.dev/pricing) |

Every limit is in [Limits and errors](https://shedcloud.dev/docs/limits), and teams are explained in [Teams](docs/teams.md).

## Status

Shed is 0.x: the SDK and CLI may still change before 1.0.

Apps are static pages plus the built-in database, with no custom server code. That's deliberate: server code is the hard part to make safe when people who aren't engineers share what they made. Next, roughly in order: **functions** in a per-app sandbox with admin-set secrets and network rules, **connectors** that let an app use company data without seeing the credentials, **org policy** for publishing and retention, and more single sign-on providers.

## Documentation

| | |
|---|---|
| [Quickstart](https://shedcloud.dev/docs/quickstart) | Publish and share your first app in two minutes. |
| [Use it from Claude](https://shedcloud.dev/docs/ai-apps) | Connect a chat app once, then say "put this on Shed". |
| [Build an app](https://shedcloud.dev/docs/build-an-app) | Sign-in, roles and live data, step by step. |
| [Sharing and roles](https://shedcloud.dev/docs/sharing) | People, your company or anyone with the link. |
| [SDK](https://shedcloud.dev/docs/sdk) · [CLI](https://shedcloud.dev/docs/cli) | Every call and every command. |
| [Security](https://shedcloud.dev/docs/security) · [Self-host](https://shedcloud.dev/docs/self-host) | For whoever reviews or runs Shed. |
| [Troubleshooting](https://shedcloud.dev/docs/troubleshooting) | The problems people hit, and the fix for each. |

The same pages are in [`docs/`](docs), and every Shed serves them at `/docs`.

## Contributing

Issues and pull requests are welcome. To work on Shed:

```sh
npm install      # Better Auth (for Google sign-in) and the dev tools
npm run dev      # a local Shed on http://localhost:8080
npm test         # the whole suite; CI runs it on Node 22 and 24
```

It's plain JavaScript modules with no build step: the server is in [`src/`](src), the CLI in [`bin/`](bin), and the browser SDK and style kit in [`sdk/`](sdk).

## License

The server is [AGPL-3.0](LICENSE): free to use, change and self-host for your company. If you offer a modified Shed as a service to others, share your changes. A commercial license is available for companies that can't use the AGPL.

The browser SDK and style kit in [`sdk/`](sdk) are [MIT](sdk/LICENSE), and the bundled fonts are SIL OFL 1.1, so the apps you build on Shed are yours, under any license you like.
