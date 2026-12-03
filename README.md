# Shed

**A cloud for small software.** Deploy a folder, get a link, share it like a Google Doc.

Agents now write useful tools in minutes: the sprint tracker, the on-call dashboard, the pricing calculator, the prototype you want feedback on. Getting that tool to your teammates still means picking a cloud, wiring up auth, and standing up a database. Shed removes all of it.

```sh
npx shedcloud login --server https://shed.yourcompany.com
npx shedcloud deploy ./standup
npx shedcloud share standup --org editor --add contractor@agency.io:viewer
```

Every app gets, with no backend code:

- **Its own URL**: `standup.shed.yourcompany.com`, on its own origin.
- **Sign-in**: email magic links. Apps learn who is using them from `shed.me()`.
- **Google-Doc sharing**: add people as viewer, editor or owner; open to everyone at your company; or to anyone with the link.
- **A shared database**: `shed.db('updates').add({...})`. Editors write, viewers read.
- **Live updates**: `subscribe()` re-renders every open tab when anyone changes something.
- **Versions and rollback**: every deploy is kept; `shed rollback standup 3`.
- **Agent-native deploys**: `shed mcp` lets Claude Code, Cursor or any MCP client deploy and share what it just built.

## Try it locally (60 seconds)

Needs Node 22.13 or newer. No other dependencies.

```sh
git clone https://github.com/emergentai/shed && cd shed
npm run dev                                  # Shed on http://localhost:8080, dev mode prints sign-in links
npx . login --email you@example.com          # open the printed link, click Approve
npx . deploy examples/standup                # → http://standup.localhost:8080
```

`*.localhost` resolves to your machine in Chrome, Firefox, Safari and curl, so subdomains work with no DNS setup.

## Write an app

An app is a folder with an `index.html`. Load the SDK from your own origin:

```html
<script src="/_shed/sdk.js"></script>
<script type="module">
  const { user, role } = await shed.me();          // { email } or null; viewer | editor | owner
  const todos = shed.db('todos');
  await todos.add({ text: 'Ship it' });            // id and _meta {created_by, created_at, ...} are added
  await todos.update(id, { done: true });
  todos.subscribe((records) => render(records));   // live, across everyone's tabs
</script>
```

Want it to look like Shed? Add `<link rel="stylesheet" href="/_shed/kit.css">`: paper and ink, square controls, Archivo and IBM Plex Mono served from your own origin, plus a few classes (`.sh-label`, `.sh-tape`, `.sh-cmd`, `.sh-note`, `table.sh-ledger`). It is optional and MIT-licensed.

`shed init my-app` writes a working starter. `examples/standup` is a full team standup tool in one file, and `examples/tour` is an eight-step interactive tour of every feature: deploy it and open it in two windows.

## Let your agent ship it

```sh
claude mcp add shed -- npx shedcloud mcp
```

The MCP server exposes `shed_deploy`, `shed_share`, `shed_list`, `shed_info` and `shed_init`, and its instructions teach the agent the SDK. Ask *"build us a retro board and share it with the design team"* and you get a link back.

## How it works

```
                 shed.example.com                     standup.shed.example.com
  browser ──▶  platform: login, dashboard, API  ──▶   app origin: files, /_shed/db, /_shed/events
                       │  one-time code handoff  ▲            │
                       └─────────────────────────┘            ▼
                                 one process, one SQLite file, one folder of versions
```

- **One process, one file.** Metadata, sessions and app data live in SQLite (`node:sqlite`); deploys are folders under `data/apps/<app>/v<n>`. Back it up with `cp`.
- **Origin isolation.** Each app is served from its own subdomain. The platform session cookie is host-only, so app code can never read it, and each app gets its own host-only session minted from a single-use, 60-second, app-bound code.
- **CSRF.** The data API requires an `X-Shed` header. Shed never answers CORS preflights, so pages on other origins, sibling apps included, cannot call it.
- **One access rule.** Your role is the highest of: owner, a direct grant, the org grant (if your email is on the org domain), and the link grant. Viewers read, editors write, owners deploy and share.
- **Magic links need a click.** Opening a link shows a confirm button, so mail scanners cannot burn tokens, and a terminal sign-in is approved deliberately.

## Self-host

```sh
docker run -p 8080:8080 -v shed-data:/data \
  -e SHED_BASE_URL=https://shed.example.com \
  -e SHED_ORG_DOMAIN=example.com \
  -e RESEND_API_KEY=... -e SHED_EMAIL_FROM="Shed <shed@example.com>" \
  $(docker build -q .)
```

Point `shed.example.com` and `*.shed.example.com` at it and terminate TLS with a wildcard certificate. `deploy/docker-compose.yml` does this with Caddy; [deploy/FLY.md](deploy/FLY.md) runs it on Fly.io for about $3–4 a month. The [self-host guide](docs/self-host.md) covers every setting, DNS, email, backups and upgrades.

| Setting | Flag | Env |
|---|---|---|
| Public URL | `--base-url` | `SHED_BASE_URL` |
| Company email domain (enables "everyone at…") | `--org-domain` | `SHED_ORG_DOMAIN` |
| Data folder | `--data` | `SHED_DATA` |
| Print sign-in links instead of emailing | `--dev` | `SHED_DEV=1` |
| Email via Resend | | `RESEND_API_KEY`, `SHED_EMAIL_FROM` |
| Invite-only publishing (emails or `@domains`) | `--allow` | `SHED_ALLOWED_EMAILS` |
| Largest deploy | `--max-deploy-mb` | `SHED_MAX_DEPLOY_MB` |

## Shed Cloud

Don't want to run it? **Shed Cloud** (in private beta) is the hosted distribution: a workspace for your company with Google and Microsoft SSO, SCIM, audit log, custom domains and backups. Same code, same CLI: `shed login --server <your workspace URL>`.

## What Shed is not (yet)

Shed 0.1 hosts static front-ends plus the built-in database. There is no custom backend code yet. That is deliberate: it is the part that is hard to make safe when non-engineers share arbitrary code. Next, in order:

1. **Functions**: server-side handlers in a per-app V8 isolate / microVM, with secrets and outbound-network policy set by an admin.
2. **Connectors**: admin-approved credentials (Postgres, Snowflake, Salesforce, Slack) an app can use without seeing.
3. **Org policy**: who may publish publicly, data retention, allowed domains, app review.
4. **SSO** (OIDC/SAML) and SCIM for self-hosters.

## License

The server is **AGPL-3.0**: use it, change it, self-host it for your company, free. If you offer a modified Shed as a service to others, share your changes. See [LICENSE](LICENSE).

The browser SDK and style kit in `sdk/` are **MIT** ([sdk/LICENSE](sdk/LICENSE)); the bundled fonts are SIL OFL 1.1 (`sdk/fonts/`), so the apps you build on Shed are yours under any license you like. A commercial license for the server is available for companies that can't use AGPL.
