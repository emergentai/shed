---
title: Self-host
description: Run Shed for your company on any server with a disk and wildcard DNS: settings, TLS, email, backups and upgrades.
---

Shed is one Node process and one data folder: a SQLite file (`shed.db`) plus the files of every app version (`apps/`). Anything that can run a container with a disk and wildcard DNS can run it.

You need:

1. **A domain with wildcard DNS.** Shed lives at `shed.example.com`, and each app gets its own subdomain, `<app>.shed.example.com`. That is what keeps apps isolated from each other, so it isn't optional.
2. **TLS for both.** A certificate for `shed.example.com` and a wildcard certificate for `*.shed.example.com`.
3. **A way to send email** for sign-in links. Shed sends it through the Resend API, the one provider supported today. Without it, links are printed in the server log, which is enough to sign yourself in on day one.
4. **A persistent disk** mounted at `/data`.

## Run it

```sh
git clone https://github.com/emergentai/shed && cd shed
docker build -t shed .
docker run -d --name shed -p 8080:8080 -v shed-data:/data \
  -e SHED_BASE_URL=https://shed.example.com \
  -e SHED_ORG_DOMAIN=example.com \
  -e SHED_ALLOWED_EMAILS=@example.com \
  -e RESEND_API_KEY=re_... \
  -e SHED_EMAIL_FROM="Shed <login@shed.example.com>" \
  shed
```

Without Docker: `npx shedcloud serve --base-url https://shed.example.com --data ./shed-data` (Node 22.13 or later).

Put any TLS-terminating proxy or load balancer in front that sends both `shed.example.com` and `*.shed.example.com` to port 8080 and keeps the `Host` header. The wildcard certificate usually needs a DNS challenge, so pick a proxy or certificate tool that supports your DNS provider.

## Settings

| Variable | Flag | What it does |
|---|---|---|
| `SHED_BASE_URL` | `--base-url` | The public address. Apps live at its subdomains. **Required in production.** |
| `SHED_APPS_URL` | `--apps-url` | Optional: a separate domain for apps, such as `https://example-apps.com`, so apps live at `<app>.example-apps.com` and the platform keeps `SHED_BASE_URL` to itself. Recommended when strangers can publish: apps then count as a different site from the platform, so a bad page can't set cookies for it or get its domain flagged. For the strongest separation, also add the apps domain to the [Public Suffix List](https://publicsuffix.org). Apps' old addresses under `SHED_BASE_URL` redirect to the new ones; team addresses stay under `SHED_BASE_URL`. Needs its own wildcard certificate and DNS. |
| `SHED_FREE_SUFFIX` | `--free-suffix` | With `SHED_FREE_PLAN`: `on` gives new free apps a short suffix (`standup-k7f2`). Team apps and people with full limits keep plain names. |
| `SHED_ABUSE_EMAIL` | `--abuse-email` | Optional: an address for abuse reports, shown on `/abuse` beside the report form. |
| `SHED_CONTACT` | `--contact` | Optional: where "Reach out" links go, such as `mailto:it@example.com`. Without it, people are told to ask the server's admins. |
| `SHED_LEGAL_DIR` | `--legal-dir` | Optional: a folder with your own `privacy.md` and `terms.md`. Shed serves them at `/privacy` and `/terms` and links them in the footer. Read once at start. |
| `SHED_REVIEW_EMAIL`, `SHED_REVIEW_PASSWORD` | | Optional: a password sign-in for one account, for app-directory reviewers who can't receive a sign-in email. Typing that email on the sign-in page asks for the password instead. Off unless both are set; the password must be at least 16 characters. |
| `SHED_CLAUDE_PLUGIN_URL` | `--claude-plugin-url` | Optional: your Shed's plugin page in Claude's directory, if you've published one (`https://claude.ai/plugins/id/…`). `/connect` then sends people there to add Shed in one click, and keeps the connector-address steps as a fallback. Only `https://claude.ai` links are used. |
| `SHED_CHATGPT_APP_URL` | `--chatgpt-app-url` | Optional: your Shed's plugin page in ChatGPT's directory, if you've published one (`https://chatgpt.com/plugins/…`). `/connect` then sends people there to install it, and keeps the connector-address steps as a fallback. Without it, `/connect` says ChatGPT Free, Plus and Pro can't add Shed. Only `https://chatgpt.com` links are used. |
| `SHED_OPENAI_APPS_CHALLENGE` | | Optional: the token OpenAI gives you to prove you own the domain when listing your Shed in ChatGPT. Served at `/.well-known/openai-apps-challenge`. |
| `SHED_SITE` | `--site` | `on` serves a public homepage at `/` and a pricing page at `/pricing`, as on Shed Cloud. Off by default: `/` opens on sign-in. |
| `SHED_GA_ID` | none | A Google Analytics measurement id (`G-XXXXXXXXXX`). Adds an opt-in cookie bar (Accept / Decline) and Google Analytics to the public pages only (not apps, not signed-in people). Off by default. |
| `SHED_FREE_NAME`, `SHED_SOLO_NAME`, `SHED_TEAM_NAME` | `--free-name`, `--team-name` | With `SHED_FREE_PLAN`: what the plans are called. |
| `SHED_SOLO_PRICE`, `SHED_TEAM_PRICE` | `--team-price` | With `SHED_FREE_PLAN`: the prices as people read them, such as `$25 per team / month`. Unset, no price is shown, and there is no Solo plan. |
| `SHED_TEAM_INTRO_PRICE`, `SHED_TEAM_INTRO_NOTE` | | An introductory price for new teams, such as `$25 per team / month`, shown with `SHED_TEAM_PRICE` struck out, and a line about it. Charge it with `STRIPE_PRICE_TEAM`. Unset, the usual price shows alone. |
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_TEAM`, `STRIPE_PRICE_SOLO`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PORTAL_CONFIG` | | Optional: take payment by card for the Solo and team plans. Off unless the key and a price are set. |
| `FLY_API_TOKEN`, `FLY_APP_NAME` | | Custom domains on Fly: the token lets Shed ask Fly for a certificate for each customer domain and take it away again. `FLY_APP_NAME` is set by Fly itself. Set the token as a secret with the whole value, space included (`FlyV1 fm2_…`); Shed sends a `FlyV1 …` token as it is and any other as `Bearer …`. Without a token, custom domains stay off for everyone. See [Custom domains](custom-domains.md#running-your-own-shed). |
| `FLY_API_AUTH` | | Only if Fly refuses the token: `raw` sends it exactly as given, `bearer` always puts `Bearer` in front. Default `auto`. |
| `SHED_CUSTOM_DOMAINS` | `--custom-domains` | Custom domains somewhere other than Fly: `on` says a proxy in front (such as Caddy with on-demand TLS) gets the certificates, so Shed marks a domain live once its TXT record is found. Without `FLY_API_TOKEN` or this, custom domains are off. Who may use them is the `custom_domains` flag in the admin Flags tab. |
| `SHED_DOMAIN_TARGET` | | The name a subdomain's CNAME points at. It can be any name of yours that resolves to this Shed's addresses (a name on your own domain such as `domains.shedcloud.app` works, and lets you move the app later without customers touching their DNS). On Fly it defaults to `<FLY_APP_NAME>.fly.dev`. |
| `SHED_DOMAIN_IPS` | | Comma-separated addresses (IPv4 and IPv6) a bare domain's A and AAAA records point at: on Fly, the app's own IPs from `fly ips list`. Without them only names with something in front (`www.example.com`) can be added. |
| `SHED_LEGACY_HOSTS` | `--legacy-hosts` | Domains this Shed used to live on, comma-separated. Pages and apps there redirect to the same path on `SHED_BASE_URL`; the API keeps answering, so CLIs signed in to the old address keep working. Keep their DNS and certificates. |
| `SHED_ORG_DOMAIN` | `--org-domain` | Your company's email domain. Turns on "everyone at example.com" sharing. |
| `SHED_ALLOWED_EMAILS` | `--allow` | Who may publish apps: emails and `@domains`, comma-separated. Leave empty to let anyone who can sign in publish. People an app is shared with can always sign in to open it. |
| `RESEND_API_KEY` | | Sends sign-in emails through Resend. |
| `SHED_FREE_PLAN` | `--free-plan` | Run Shed as an open cloud: anyone can sign up and publish within free limits, and the people in `SHED_ALLOWED_EMAILS` get your full limits. `on` for the defaults (3 apps, 5 MB deploys, 10,000 records and 10 MB of data per app, 5 versions), or override some: `apps=5,deploy_mb=2`. Keys: `apps`, `deploy_mb`, `records`, `data_mb`, `versions`. |
| `SHED_ADMIN_EMAILS` | `--admins` | Emails that may delete any app, to take down abuse on an open server (`shed rm <app> --yes`), see `/admin`, and create [teams](teams.md). |
| `SHED_TEST_ACCOUNTS` | `--test-accounts` | Test accounts the admin page leaves out of its growth numbers, like the admins: a comma list of addresses, `*` allowed (`qa*@example.com`). Admins and their `+` aliases are left out already. |
| `SHED_SOLO_PLAN` | | Limits for people on the Solo plan. `on` (the default) for 20 apps, 25 MB deploys, 50,000 records and 100 MB of data per app, 10 versions; or override some, with the same keys as `SHED_FREE_PLAN`. |
| `SHED_TEAM_PLAN` | `--team-plan` | Limits for team apps when `SHED_FREE_PLAN` is on. `on` (the default) for 20 apps, 10 members, 25 MB deploys, 50,000 records and 100 MB of data per app, 10 versions; or override some: `apps=40,members=100`. Keys: `apps`, `members`, `deploy_mb`, `records`, `data_mb`, `versions`. Never above the server's own limits. |
| `SHED_GOOGLE_CLIENT_ID`, `SHED_GOOGLE_CLIENT_SECRET` | | Turn on **Continue with Google** (through [Better Auth](https://better-auth.com)). Make an OAuth client ("Web application") in the [Google Cloud console](https://console.cloud.google.com/apis/credentials) with the redirect URI `<SHED_BASE_URL>/api/auth/callback/google`. |
| `BETTER_AUTH_SECRET` | | Signs Google sign-in's short-lived state. 32+ random characters (`openssl rand -base64 32`). If unset, one is generated and kept in the data folder. |
| `SHED_EMAIL_FROM` | | The sender, e.g. `Shed <login@shed.example.com>`. Its domain must be verified in Resend. |
| `SHED_DATA` | `--data` | Where the data folder lives (`/data` in the image). |
| `PORT`, `HOST` | `--port`, `--host` | Where to listen (8080). |
| `SHED_MAX_DEPLOY_MB` | `--max-deploy-mb` | Largest deploy accepted (50). |
| `SHED_UPLOADS` | `--uploads` | Pages can upload files (`shed.files`): photos, receipts, documents. On by default; `off` turns it off. Files go to object storage when it's set (below), or else into the data folder, so size your disk for them. |
| `SHED_S3_BUCKET`, `SHED_S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | | Optional: keep uploads in any S3-compatible store (Tigris, Cloudflare R2, AWS S3, MinIO) instead of on the server's disk. Downloads then go straight from the store through links that last five minutes. `SHED_S3_REGION` defaults to `auto`; `SHED_S3_PREFIX` puts every key under a folder. On Fly, `fly storage create` sets `BUCKET_NAME`, `AWS_ENDPOINT_URL_S3` and the keys, and Shed reads those names too. |
| `SHED_MAX_STREAMS`, `SHED_MAX_STREAMS_PER_APP` | | Live connections (open tabs) the server holds, in all and per app (150 and 60). Raise them on a bigger machine: each costs a socket and a few KB. |
| `SHED_CELLS` | `--cells` | Threads that hold apps' data: `auto` (the default: one per core, less one, at least 1 and at most 8) or a number. `0` does everything on one thread. See [Growing](#growing). |
| `SHED_QUERY_MS` | | The longest one query may run, in milliseconds (2000). `0` for no limit. |
| `SHED_BACKUPS`, `SHED_BACKUP_BUCKET`, `SHED_BACKUP_DAYS`, `SHED_RESTORE` | | Continuous backups: where they go, how many days back they reach (5), and whether an empty server restores itself (`auto`). See [Backups](#backups). |
| `SHED_OFFLOAD` | | `on` or `off`: move unused apps to object storage when the disk fills. On when `SHED_BACKUPS=on`. See [Storage](#storage). |
| `SHED_MAX_UPLOAD_MB`, `SHED_MAX_UPLOADS_MB` | `--max-upload-mb`, `--max-uploads-mb` | With `SHED_UPLOADS`: largest file a page can upload (25), and the most uploads one app can hold (1024). |
| `SHED_CLIENT_IP_HEADER` | `--client-ip-header` | Behind a proxy, the header holding the visitor's IP, such as `fly-client-ip` or `x-real-ip`, for per-visitor limits. Only set it if your proxy overwrites that header. |
| `SHED_ALERT_EMAILS` | `--alert-emails` | Who gets alert emails (server errors, failing sign-in emails, crashes, a filling disk). Defaults to the addresses in `SHED_ADMIN_EMAILS`. Needs `RESEND_API_KEY`. |
| `SHED_ALERT_WEBHOOK` | `--alert-webhook` | A Slack or Discord incoming-webhook URL that also gets alerts. |
| `SHED_METRICS_PORT` | `--metrics-port` | Serve Prometheus metrics at `/metrics` on this port. Keep the port private. |
| `SHED_DEV=1` | `--dev` | Shows sign-in links on screen instead of emailing them. Never use it on a server other people can reach. |

Monitoring, alerts and the admin page are covered in [Operations](operations.md).

## DNS

| Type | Name | Value |
|---|---|---|
| A / CNAME | `shed` | your server or proxy |
| A / CNAME | `*.shed` | the same |

## Backups

### Continuous backups

Set `SHED_BACKUPS` and Shed copies every change to object storage, or to another disk, about every five seconds. If the server or its disk is lost, you lose seconds of work, and you can go back to any moment in the last five days.

| `SHED_BACKUPS` | Where backups go |
|---|---|
| `on` | The object storage set up for uploads (`SHED_S3_BUCKET` and its keys), under `_backup/`. `SHED_BACKUP_BUCKET` uses another bucket with the same keys. |
| a folder, such as `/mnt/backup` | That folder. Put it on another disk: a copy on the same disk goes with it. |
| `off` | Nowhere. The default. |

It covers accounts, sharing, every app's data and every version of every app's code. Uploads aren't copied, because they're already in object storage; if yours are in the data folder, back up that folder too. Each Shed needs a place of its own: never point two servers at the same one.

Backups hold everything people put in your apps, so keep the bucket private. Deleted data leaves them within about a week (five days, plus up to a day or so for the next fresh copy).

**Bring it all back** into an empty folder, with the same settings:

```sh
shed restore --data /data
shed restore --data /data --at 2026-12-17T09:30:00Z   # as it was then
```

Then start Shed. Apps' code comes back as each app is opened. A server that starts with an empty data folder while its backup has a Shed in it refuses to start, so a missing disk never turns into an empty Shed. With `SHED_RESTORE=auto` it restores by itself instead.

**Bring back one app's data**, beside the running server, to look at or copy from:

```sh
shed restore --app lunch-poll --data ./look --at 2026-12-17T09:30:00Z   # writes ./look/apps/lunch-poll/data.db
```

Try a restore before you need one. Shed alerts you when backups fall ten minutes behind, and `/admin` → Infra shows how they're doing.

### By hand

Everything is in the data folder. Back up both parts:

```sh
# A consistent copy of the accounts database while Shed runs:
docker exec shed node -e "new (require('node:sqlite').DatabaseSync)('/data/shed.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker cp shed:/data/backup.db ./shed-$(date +%F).db
# The apps: their code and their data.
docker cp shed:/data/apps ./shed-apps-$(date +%F)
```

Each app's data is in `apps/<app>/data.db`. Copy it while Shed is stopped, or use `VACUUM INTO` on each `data.db` the same way, for a consistent copy. Uploads in object storage are backed up by the store, not by this.

To restore, stop Shed, put `shed.db` and `apps/` back in the data folder, and start it again.

## Storage

Every app has its own SQLite database, in a file of its own (`apps/<app>/data.db`). One app's queries, locks and size never touch another's, and an app's data can be copied, restored or removed by itself.

With continuous backups going to object storage, the data disk only has to hold the apps people are using. When it's 70% full (by space or by number of files), the apps used least recently move off it until it's at 60%: their old versions first, then their pages and data. Each database is first rebuilt from storage and compared byte for byte with the one on disk; only then is it removed, leaving a small note in its place. The next time someone uses the app it comes back by itself, in well under a second for most apps. `SHED_OFFLOAD=off` keeps everything on the disk. Once apps have moved off, a Shed needs its `SHED_BACKUPS` setting to open them, and a version of Shed from before this feature must not be run on that data folder.

Without object storage, everything stays on the disk, so watch how full it is. Either way, when there's no room left Shed refuses new data with a clear message, and keeps serving what it has.

What one app can take up is bounded: its data (see [Limits](limits.md)), about as much again for undo history, its indexes, and the versions it keeps. Space left by deleted entries is given back once a day.

## Growing

Apps' data is handled by **cells**: threads that each look after some of the apps. One app's slow query never holds up the sign-in page or the apps in other cells, and an app that keeps hogging its cell is moved to one kept for slow apps. By default there's a cell for each core, less one for the server itself, so a bigger machine serves more without any settings.

Watch `/admin` → Infra. When the cells are busy most of the time, add cores. When the server's event loop is slow and the cells aren't busy, you need faster cores. Adding more tabs open at once takes memory: raise `SHED_MAX_STREAMS` with it.

Run one server per data folder. Two at once would undo each other's work.

## Upgrades

Pull, rebuild and restart. Shed creates any new tables it needs when it starts.

```sh
git pull && docker build -t shed . && docker rm -f shed && docker run ... (same command as above)
```

Take a backup first. Changes are listed in the [commit history](https://github.com/emergentai/shed/commits/main) and on [npm](https://www.npmjs.com/package/shedcloud).

## Security checklist

- Serve only over HTTPS, and set `SHED_BASE_URL` to the `https://` address. Cookies are marked `Secure` automatically.
- Set `SHED_ALLOWED_EMAILS` so only your people can publish.
- Never run with `--dev` where others can reach it.
- Keep backups off the server.
