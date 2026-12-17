# Running Shed on Fly.io

The cheapest setup that does everything Shed needs: wildcard TLS, a persistent disk for SQLite, long-lived connections for live updates. One `shared-cpu-1x` 256 MB machine, a 1 GB volume and a wildcard certificate cost roughly $3–4 a month, less when the machine auto-stops overnight. Check [fly.io/pricing](https://fly.io/pricing) for current rates.

Start from the example config: `cp deploy/fly.example.toml fly.toml` at the repo root (it's git-ignored), then change `app`, `primary_region`, `SHED_BASE_URL`, `SHED_ORG_DOMAIN`, `SHED_EMAIL_FROM` and the health check's `Host` for your own domain.

Moving a running Shed to a new domain? Put the old one in `SHED_LEGACY_HOSTS` (comma-separated) and keep its certificates and DNS. Pages and app links on the old domain redirect to the same path on the new one, and the API keeps answering there, so CLIs signed in to the old address keep working. People sign in again once, since cookies belong to a domain.

## 1. Create the app, volume and secrets

```sh
fly apps create shed-example
fly volumes create shed_data --region yyz --size 1 -y
fly secrets set SHED_ALLOWED_EMAILS="@yourcompany.com,friend@example.com" RESEND_API_KEY=re_...
fly deploy --ha=false        # one machine; add --depot=false if the image push fails with 401
```

With `SHED_FREE_PLAN` set (as in the example config), the server is an open cloud: anyone can sign up and publish within the free limits, the allow list gets your full limits, and `SHED_ADMIN_EMAILS` (a secret) names who may delete any app to take down abuse. Without it, `SHED_ALLOWED_EMAILS` makes the server invite-only: those people (or whole `@domains`) can publish. Anyone an app is shared with can still sign in to open it.

## 2. Certificates

```sh
fly certs add shed.example.com
fly certs add "*.shed.example.com"
fly certs show "*.shed.example.com"     # prints the _acme-challenge CNAME to create
```

## 3. DNS (at your registrar)

| Type | Name | Value |
|---|---|---|
| CNAME | `shed` | `shed-example.fly.dev` |
| CNAME | `*.shed` | `shed-example.fly.dev` |
| CNAME | `_acme-challenge.shed` | the target `fly certs show` printed |

Wildcard certificates are validated through that `_acme-challenge` CNAME, so no DNS API access is needed.

## 4. Email

Sign-in links go out through [Resend](https://resend.com). Add `shed.example.com` as a sending domain there, create the DNS records it lists, and put the API key in `RESEND_API_KEY`. Without a key the links only appear in `fly logs`, which is enough to sign yourself in on day one.

## Operating it

- Logs: `fly logs`
- Continuous backup (recommended): `fly storage create`, then set `SHED_BACKUPS = "on"` in `fly.toml` and deploy. See [docs/self-host.md](../docs/self-host.md#backups).
- Backup by hand: `fly ssh console -C "node -e \"new (require('node:sqlite').DatabaseSync)('/data/shed.db').exec(\\\"VACUUM INTO '/data/backup.db'\\\")\""` then `fly ssh sftp get /data/backup.db`, or snapshot the volume (`fly volumes snapshots list`). The image has no `sqlite3` binary; Node's built-in SQLite does the job. See [docs/self-host.md](../docs/self-host.md#backups).
- Deploy a new version of Shed: `fly deploy`
