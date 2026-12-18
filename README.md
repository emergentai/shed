<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
    <img src="docs/images/logo-light.png" alt="Shed" width="240">
  </picture>
</p>

<p align="center"><b>Your AI built it. Shed puts it online.</b><br>
The open alternative to Claude artifacts and ChatGPT Sites.</p>

<p align="center">
  <a href="https://github.com/emergentai/shed/actions/workflows/ci.yml"><img src="https://github.com/emergentai/shed/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/shedcloud"><img src="https://img.shields.io/npm/v/shedcloud" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/server-AGPL--3.0-15140f" alt="Server: AGPL-3.0"></a>
  <a href="sdk/LICENSE"><img src="https://img.shields.io/badge/SDK-MIT-15140f" alt="SDK: MIT"></a>
</p>

<p align="center">
  <a href="https://shedcloud.dev">Website</a> ·
  <a href="https://shedcloud.dev/docs">Docs</a> ·
  <a href="https://shedcloud.dev/pricing">Pricing</a>
</p>

<p align="center">
  <a href="https://shedcloud.dev"><img src="docs/images/hero.png" alt="A team poll made with AI, running on Shed. Beside it: the sentence that made it, and the list of people who can open it" width="860"></a>
</p>

Claude and ChatGPT can make a useful app in minutes. Shed is where it lives once other people need it: a real link, sign-in for anyone with an email address, and a database of its own.

Try some real ones: [a team poll](https://demo.shedcloud.app/pulse/), [lunch orders](https://demo.shedcloud.app/lunch/), [a launch board](https://demo.shedcloud.app/golive/) and [more](https://demo.shedcloud.app/).

## Start

**In Claude or ChatGPT:** [connect Shed](https://shedcloud.dev/connect) once, then say *"Put this on Shed."*

**In Claude Code, Cursor, Codex or any coding agent,** open your project and say:

```text
Put this on Shed so I can share it. Follow https://shedcloud.dev/start.md
```

Your AI publishes the app and gives you the link. Ask for changes later and the link stays the same. There's also a [command line](https://shedcloud.dev/docs/cli).

## Every app gets

- **An address of its own**, like `standup.shedcloud.app`.
- **Sign-in** by email link, Google or passkey. Nobody needs a Claude or ChatGPT account.
- **Sharing like a Google Doc.** Choose who views, who edits and who owns it, or open it to your company or anyone with the link.
- **A database** that updates every open screen, with filters, totals and 30 days of undo.
- **File uploads**, kept with the entry they belong to.
- **Versions.** Go back to an earlier one without losing data.
- **Connected apps.** A client form and your team's dashboard can use the same data.

Your AI can also look after the app: it can see errors visitors hit, answer questions about the data, and undo a bad edit.

## Write one

An `index.html`, or a React component like a Claude artifact. No build step, no keys:

```html
<script src="/_shed/sdk.js"></script>
<script type="module">
  const updates = shed.db('updates');
  await updates.add({ today: 'Ship it' });
  updates.subscribe((records) => render(records)); // live, for everyone
</script>
```

[SDK](https://shedcloud.dev/docs/sdk) · [Tutorial](https://shedcloud.dev/docs/build-an-app) · [Examples](examples)

## Run it yourself

On your laptop:

```sh
git clone https://github.com/emergentai/shed && cd shed
npm run dev
```

On a server:

```sh
docker build -t shed .
docker run -d -p 8080:8080 -v shed-data:/data \
  -e SHED_BASE_URL=https://shed.example.com \
  -e SHED_ALLOWED_EMAILS=@example.com \
  shed
```

You also need wildcard DNS, TLS and an email key: see the [self-host guide](https://shedcloud.dev/docs/self-host). Or use [Shed Cloud](https://shedcloud.dev), free for 3 apps.

## How it works

One Node process. Each app has its own subdomain and its own SQLite file, so apps can't read each other. Nothing you upload runs on the server. [Security](https://shedcloud.dev/docs/security).

Shed is 0.x, so the SDK and CLI may still change.

## Contributing

Issues and pull requests are welcome. Before your first pull request is merged, we ask you to agree to the [contributor agreement](CLA.md) once: you keep the copyright, and EmergentAI can use your code under other licences too. See [CONTRIBUTING.md](CONTRIBUTING.md).

```sh
npm install
npm test
```

## License

The server is [AGPL-3.0](LICENSE), with a commercial license available. The [SDK and style kit](sdk) are [MIT](sdk/LICENSE) and the fonts SIL OFL 1.1, so your apps are yours.
