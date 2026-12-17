---
title: Self-host
description: One process, one data folder, your server.
---

You need a domain with wildcard DNS, TLS for it, a disk, and a [Resend](https://resend.com) key for email.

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

Point `shed.example.com` and `*.shed.example.com` at a TLS proxy that forwards to port 8080 and keeps the `Host` header. Without an email key, sign-in links print in the log.

## Settings

Most have a flag too: `SHED_BASE_URL` is `--base-url`.

### Basics

| Variable | Sets |
|---|---|
| `SHED_BASE_URL` | Public address. **Required** |
| `SHED_APPS_URL` | Separate domain for apps. Use it if strangers can publish |
| `SHED_ORG_DOMAIN` | Your company's email domain |
| `SHED_ALLOWED_EMAILS` | Who may publish: emails and `@domains`. Empty means anyone |
| `SHED_ADMIN_EMAILS` | Who runs the server |
| `SHED_DATA`, `PORT`, `HOST` | Data folder, port, address |
| `SHED_LEGACY_HOSTS` | Old domains to redirect |
| `SHED_CLIENT_IP_HEADER` | Visitor IP header, only if your proxy overwrites it |
| `SHED_DEV=1` | Shows sign-in links on screen. Local only |

### Sign-in and email

| Variable | Sets |
|---|---|
| `RESEND_API_KEY`, `SHED_EMAIL_FROM` | Email, and its verified sender |
| `SHED_GOOGLE_CLIENT_ID`, `SHED_GOOGLE_CLIENT_SECRET` | Google sign-in. Redirect to `<SHED_BASE_URL>/api/auth/callback/google` |
| `BETTER_AUTH_SECRET` | Signs Google's state. Generated if unset |
| `SHED_REVIEW_EMAIL`, `SHED_REVIEW_PASSWORD` | One password account, for app reviewers |

### Limits and uploads

| Variable | Sets |
|---|---|
| `SHED_MAX_DEPLOY_MB` | Largest deploy (50) |
| `SHED_UPLOADS` | `off` stops uploads |
| `SHED_MAX_UPLOAD_MB`, `SHED_MAX_UPLOADS_MB` | Per file (25), per app (1024) |
| `SHED_S3_BUCKET`, `SHED_S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Keep uploads in S3-compatible storage. Also `SHED_S3_REGION`, `SHED_S3_PREFIX` |
| `SHED_MAX_STREAMS`, `SHED_MAX_STREAMS_PER_APP` | Live connections (150, 60) |

### Watching it

| Variable | Sets |
|---|---|
| `SHED_ALERT_EMAILS`, `SHED_ALERT_WEBHOOK` | Where [alerts](operations.md) go |
| `SHED_METRICS_PORT` | Prometheus port |

### Running an open cloud

| Variable | Sets |
|---|---|
| `SHED_FREE_PLAN`, `SHED_SOLO_PLAN`, `SHED_TEAM_PLAN` | Plan limits: `on`, or `apps=5,deploy_mb=2,records=10000,data_mb=10,versions=5`. Teams add `members` |
| `SHED_FREE_NAME`, `SHED_SOLO_NAME`, `SHED_TEAM_NAME` | Plan names |
| `SHED_SOLO_PRICE`, `SHED_TEAM_PRICE` | Prices as shown |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_SOLO`, `STRIPE_PRICE_TEAM`, `STRIPE_PORTAL_CONFIG` | Payment by card |
| `SHED_FREE_SUFFIX` | `on` adds a suffix to free apps |
| `SHED_SITE` | `on` shows the homepage and pricing |
| `SHED_CONTACT`, `SHED_ABUSE_EMAIL` | Contact addresses |
| `SHED_LEGAL_DIR` | Folder with `privacy.md` and `terms.md` |
| `SHED_CLAUDE_PLUGIN_URL`, `SHED_CHATGPT_APP_URL` | Your directory listings |
| `SHED_OPENAI_APPS_CHALLENGE` | OpenAI's domain check |

## Backups

Back up `shed.db` and `apps/`, where each app keeps its own `data.db`. Stop Shed and copy the folder, or copy each database live:

```sh
docker exec shed node -e "new (require('node:sqlite').DatabaseSync)('/data/shed.db').exec(\"VACUUM INTO '/data/backup.db'\")"
```

To restore, stop Shed and put both back. Object storage needs its own backup.

## Upgrades

Back up, `git pull`, rebuild, restart. Shed updates its own tables.

## Checklist

- HTTPS only.
- `SHED_ALLOWED_EMAILS` set.
- Never `--dev` in public.
- Backups kept elsewhere.
