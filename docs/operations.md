---
title: Operations
description: Watch your own Shed.
---

| What | Where |
|---|---|
| **Admin** | `/admin`, for `SHED_ADMIN_EMAILS` |
| **Alerts** | `SHED_ALERT_EMAILS` and `SHED_ALERT_WEBHOOK` |
| **Health** | `/healthz` |
| **Metrics** | `/metrics` on `SHED_METRICS_PORT` |
| **Logs** | stdout, as JSON |

## Admin page

Overview, people, apps, feedback, errors, teams and the server itself. It shows counts and names, never what's inside apps. As JSON: `/api/admin/usage?days=30`, `/api/admin/people` and `/api/admin/infra`. Server numbers reset on restart.

### Viewing as someone

To check abuse or a security problem, admins can choose **View as them, read only** on a person's page. They see that person's apps and data.

- Nothing can be changed.
- It ends after an hour, or when you stop.
- It's logged under your account.

Tell your users that admins can do this.

## Alerts

You hear about server errors, failed emails, crashes and a disk that's 80% full. Each problem alerts once every 30 minutes at most. Email needs `RESEND_API_KEY`. Add a Slack or Discord webhook too, in case email is what broke.

## Health

`200` is healthy and `503` isn't. Check it from outside too.

## Metrics

Prometheus, starting with `shed_`. No app names, emails or tokens. Keep the port private.

## Logs

Filter for `"level":"error"`. Levels: `info`, `warn`, `error`, `alert`, `fatal`.

## What's recorded

Sign-ups, sign-ins, deploys, shares, invites, deletions, limits hit, errors, and the first time each day someone opens an app shared with them. With the account and app name, for about 13 months. Never app content or IP addresses.
