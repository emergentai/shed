---
title: Operations
description: Watch a self-hosted Shed: the admin page, alerts, health checks, metrics and logs.
---

Shed watches itself and keeps everything on your own server.

| What | Where |
|---|---|
| **Admin page** | `/admin`, for the people in `SHED_ADMIN_EMAILS` |
| **Alerts** | Email to `SHED_ALERT_EMAILS` (or the admins), and a Slack or Discord webhook |
| **Health** | `/healthz` |
| **Metrics** | Prometheus, at `/metrics` on `SHED_METRICS_PORT` |
| **Logs** | stdout, one JSON object per line |

## The admin page

Sign-ups, active people, deploys, shares and errors for the last 14 days. It also shows how many new people deployed and shared an app, which apps are opened most, who hit a plan limit, and the feedback inbox. The same numbers are JSON at `/api/admin/usage?days=30`.

## Alerts

Shed alerts you when a request fails with a server error, an email can't be sent, the process crashes, or the disk is 80% full. Each problem alerts at most once every 30 minutes.

Email alerts need `RESEND_API_KEY`. Set `SHED_ALERT_WEBHOOK` to a [Slack](https://api.slack.com/messaging/webhooks) or [Discord](https://support.discord.com/hc/en-us/articles/228383668) webhook as well, so you still hear about it when email is what broke.

## Health

`/healthz` returns `200` when the database answers and the disk has room, and `503` when it doesn't. Point your platform's health check at it, and an outside uptime check too: a machine can't report that it's down.

## Metrics

Set `SHED_METRICS_PORT` and Shed serves Prometheus metrics on that port only, never the public one: requests and response times by route, errors, sign-ups, deploys and shares, open live connections, and how full the disk is. Metric names start with `shed_`. Routes are names like `api_deploy`, never paths, so metrics hold no app names, emails or tokens.

## Logs

```json
{"t":"2026-12-03T10:12:04.511Z","level":"info","msg":"request","method":"POST","route":"api_deploy","status":200,"ms":84}
```

Levels are `info`, `warn`, `error`, `alert` and `fatal`. Filter for `"level":"error"` to see problems.

## What's recorded

The usage log stores the account, the app's name and a few numbers for each sign-up, sign-in, deploy, share, invite, deletion, limit reached and server error, plus the first time each day someone opens an app shared with them. It never stores what's inside an app, or IP addresses, and deletes entries after about 13 months. Logs and metrics never contain full addresses, so sign-in tokens never reach them.
