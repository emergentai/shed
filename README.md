# Shed

**A cloud for small software.** Deploy a folder, get a link, share it like a Google Doc.

Agents now write useful tools in minutes: the sprint tracker, the on-call dashboard, the pricing calculator, the prototype you want feedback on. Getting that tool to your teammates still means picking a cloud, wiring up auth and standing up a database. Shed removes all of it.

```sh
npx shedcloud login --server https://shed.yourcompany.com
npx shedcloud deploy ./standup
npx shedcloud share standup --org editor --add contractor@agency.io:viewer
```

Every app gets, with no backend code:

- **Its own URL**: `standup.shed.yourcompany.com`, on its own origin.
- **Sign-in**: email magic links. Apps learn who is using them from `shed.me()`.
- **Google-Doc sharing**: add people as viewer, editor or owner, or open it to everyone at your company or to anyone with the link.
- **A shared database**: `shed.db('updates').add({...})`. Editors write, viewers read.
- **Live updates**: `subscribe()` re-renders every open tab when anyone changes something.
- **Versions and rollback**: every deploy is kept, and `shed rollback standup 3` brings one back.
- **Agent-native deploys**: `shed mcp` lets Claude Code, Cursor or any MCP client deploy and share what it just built.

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

An app is a folder with an `index.html`. Load the SDK from your app's own origin:

```html
<script src="/_shed/sdk.js"></script>
<script type="module">
  const { user, role } = await shed.me();          // user: { email } or null; role: viewer | editor | owner
  const todos = shed.db('todos');

  const { id } = await todos.add({ text: 'Ship it' });
  await todos.update(id, { done: true });
  todos.subscribe((records) => render(records));   // now, and again on every change, in everyone's tabs

  if (!(await shed.can('edit'))) hideControls();   // viewers can read but not write
</script>
```

The whole SDK:

| Call | What it does |
|---|---|
| `shed.me()` | `{ user, role, app }`: who is signed in, their role, and the app's name and owner. |
| `shed.can('view' \| 'edit' \| 'own')` | Whether the current user may do that. Use it to hide controls people can't use. |
| `shed.login()`, `shed.logout()` | Send the user to sign in or out, and back. |
| `shed.db(name)` | A collection. Collections are created on first write. |
| `.add(record)` | Insert, and get the record back with its `id`: yours if the record has one, otherwise generated. |
| `.list({ limit })`, `.get(id)` | Read the records (1,000 by default, up to 5,000), or one (`null` if it doesn't exist). |
| `.put(id, record)` | Create or replace the record with that `id`. |
| `.update(id, patch)` | Change some fields of an existing record. |
| `.remove(id)` | Delete a record. |
| `.subscribe(fn)` | Call `fn(records)` now and after every change by anyone. Returns an unsubscribe function. |
| `shed.on(fn)` | Every change event in the app, across all collections. |

Every record carries `_meta`: `created_by`, `updated_by`, `created_at` and `updated_at`. Writes from a viewer are refused by the server whatever the page does.

Want it to look like Shed? Add `<link rel="stylesheet" href="/_shed/kit.css">`: paper and ink, square controls, Archivo and IBM Plex Mono served from your own origin, and a few classes (`.sh-label`, `.sh-tape`, `.sh-cmd`, `.sh-note`, `table.sh-ledger`). It is optional and MIT-licensed.

`shed init my-app` writes a working starter. [`examples/standup`](examples/standup) is a full team standup tool in one file.

## Let your agent ship it

```sh
claude mcp add shed -- npx shedcloud mcp
```

The MCP server exposes `shed_deploy`, `shed_share`, `shed_list`, `shed_info` and `shed_init`, and its instructions teach the agent the SDK. Ask *"build us a retro board and share it with the design team"* and you get a link back.

## The CLI

`npx shedcloud <command>`, or `shed <command>` once it's installed.

| Command | What it does |
|---|---|
| `shed login [--server URL] [--email you@company.com]` | Sign in: open the emailed link, check the code matches, approve. |
| `shed init [folder]` | Write a starter app. |
| `shed deploy [folder] [--name app]` | Deploy a folder with an `index.html`. The name is saved in `shed.json`, so later deploys update the same app. |
| `shed ls` | The apps you can open. |
| `shed info <app>` | Its URL, sharing, versions and data. |
| `shed share <app> --add email[:viewer\|editor\|owner] --remove email --org none\|viewer\|editor --public none\|viewer\|editor` | Change who can open it. |
| `shed rollback <app> <version>` | Serve an earlier version. The data is untouched. |
| `shed rm <app> --yes` | Delete an app. |
| `shed whoami`, `shed logout` | Who you're signed in as, and on which server. |
| `shed mcp` | Run as an MCP server for agents. |

## How it works

```mermaid
flowchart LR
    browser(["Browser"])
    cli(["shed CLI or MCP"])
    subgraph proc ["One Node process"]
        direction TB
        platform["<b>Platform</b><br/>shed.example.com<br/><small>sign-in, dashboard, API</small>"]
        app["<b>App origin</b><br/>standup.shed.example.com<br/><small>files, /_shed/db, /_shed/events</small>"]
        platform -- "one-time code<br/><small>single-use, 60 s, app-bound</small>" --> app
    end
    db[("<b>One SQLite file</b><br/><small>users, sessions, sharing, app data</small>")]
    versions[("<b>One folder of versions</b><br/><small>data/apps/&lt;app&gt;/v&lt;n&gt;</small>")]
    browser --> platform
    browser --> app
    cli -- "deploy, share" --> platform
    platform --> db
    app --> db
    platform -- "writes deploys" --> versions
    app -- "serves files" --> versions
```

- **One process, one file.** Metadata, sessions and app data live in SQLite (`node:sqlite`), and deploys are folders under `data/apps/<app>/v<n>`. Back it up with `cp`.
- **Origin isolation.** Each app is served from its own subdomain. The platform's session cookie is host-only, so app code can never read it. Each app gets its own host-only session, minted from a single-use, 60-second, app-bound code.
- **CSRF.** The data API requires an `X-Shed` header, and Shed never answers CORS preflights, so pages on other origins, sibling apps included, cannot call it.
- **One access rule.** Your role is the highest of: owner, a direct grant, the org grant (if your email is on the org domain), and the link grant. Viewers read, editors write, owners deploy and share.
- **Magic links need a click.** Opening a link shows a confirm button, so mail scanners can't burn tokens, and a terminal sign-in is approved deliberately.

## Self-host

```sh
docker run -p 8080:8080 -v shed-data:/data \
  -e SHED_BASE_URL=https://shed.example.com \
  -e SHED_ORG_DOMAIN=example.com \
  -e RESEND_API_KEY=... -e SHED_EMAIL_FROM="Shed <shed@example.com>" \
  $(docker build -q .)
```

Point `shed.example.com` and `*.shed.example.com` at it, and terminate TLS with a wildcard certificate in front of it. Shed keeps everything in the `/data` volume.

| Setting | Flag | Env |
|---|---|---|
| Public URL | `--base-url` | `SHED_BASE_URL` |
| Company email domain (enables "everyone at…") | `--org-domain` | `SHED_ORG_DOMAIN` |
| Data folder | `--data` | `SHED_DATA` |
| Port | `--port` | `PORT` |
| Print sign-in links instead of emailing them | `--dev` | `SHED_DEV=1` |
| Email via Resend | | `RESEND_API_KEY`, `SHED_EMAIL_FROM` |
| Invite-only publishing (emails or `@domains`) | `--allow` | `SHED_ALLOWED_EMAILS` |
| Largest deploy | `--max-deploy-mb` | `SHED_MAX_DEPLOY_MB` |

## Shed Cloud

Don't want to run it? **Shed Cloud** (in private beta) is the hosted distribution: a workspace for your company with Google and Microsoft SSO, SCIM, an audit log, custom domains and backups. Same code, same CLI: `shed login --server <your workspace URL>`.

## What Shed is not (yet)

Shed 0.2 hosts static front-ends plus the built-in database. There is no custom backend code yet. That is deliberate: it is the part that is hard to make safe when non-engineers share arbitrary code. Next, in order:

1. **Functions**: server-side handlers in a per-app V8 isolate or microVM, with secrets and an outbound-network policy set by an admin.
2. **Connectors**: admin-approved credentials (Postgres, Snowflake, Salesforce, Slack) an app can use without seeing them.
3. **Org policy**: who may publish publicly, data retention, allowed domains, app review.
4. **SSO** (OIDC and SAML) and SCIM for self-hosters.

## License

The server is **AGPL-3.0**: use it, change it and self-host it for your company, free. If you offer a modified Shed as a service to others, share your changes. See [LICENSE](LICENSE).

The browser SDK and style kit in `sdk/` are **MIT** ([sdk/LICENSE](sdk/LICENSE)), and the bundled fonts are SIL OFL 1.1 (`sdk/fonts/`), so the apps you build on Shed are yours under any license you like. A commercial license for the server is available for companies that can't use AGPL.
