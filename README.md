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
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/app-dark.png">
    <img src="docs/images/app-light.png" alt="The standup example app: a form for yesterday, today and blockers, and the team's updates below it" width="860">
  </picture>
</p>

## Start

**In Claude or ChatGPT:** [connect Shed](https://shedcloud.dev/connect), then say *"Put this on Shed."*

**In a coding agent:**

```text
Put this on Shed so I can share it. Follow https://shedcloud.dev/start.md
```

**In a terminal** (Node 22.13+):

```sh
npx shedcloud deploy ./standup
npx shedcloud share standup --add sam@example.com:editor --invite
```

## Every app gets

- **An address** of its own, like `standup.shedcloud.app`
- **Sign-in** by email, Google or passkey
- **Sharing** like a Google Doc
- **A database**, live in every tab
- **Uploads**, versions and undo
- **Connected apps** that share data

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

Issues and pull requests are welcome.

```sh
npm install
npm test
```

## License

The server is [AGPL-3.0](LICENSE), with a commercial license available. The [SDK and style kit](sdk) are [MIT](sdk/LICENSE) and the fonts SIL OFL 1.1, so your apps are yours.
