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

Tabs, so each question fits on one screen:

- **Growth:** the page that answers four questions: is it worth keeping up (real people active each week, retention by sign-up week, the apps people come back to), how do people find Shed (sign-ups by source, and how far each source gets), what are people building (kinds of app, entries, who opens them, which AI app made them) and is there product-market fit (came back, still using at 4 weeks, paying, and the "how would you feel" answers). A percentage shows only when `10` or more people are behind it; below that you see the count and "too few to tell".
- **Overview:** people, activity, publishes, shares, opens by others and errors, each with a 14-day trend; how far new people get (signed up, published, shared, someone else opened it); who has been around lately; and a live feed of what people do.
- **People:** everyone who has signed in, with how far they've got, when they were last seen, a square for each of the last 14 days they did something, their apps, publishes, shares, reach (who opened their apps), entries, and any limits or errors they hit. Search by email or app, filter by stage, sort by any column. Click a person for their page.
- **A person** (`/admin/people/<id or email>`): their activity by day for 30 days, their apps with visitors and entries, who opened them, the apps shared with them, the AI apps they connected, how they sign in, their feedback, and everything they did, latest first.
- **Infra:** how the server itself is doing. Requests a minute, server errors and response times, each with a trend; requests over the last hour and the last 24 hours, split into OK, 4xx and 5xx; every route with its requests, errors, average and 95th-percentile time; the process's memory, CPU and event-loop delay, sampled every minute; disk; how busy each cell is (the threads that hold apps' data) and which apps are slow; how far behind backups are; the database file and its rows; and what's stored, with the biggest apps. Requests and samples are kept in memory, so they start again when the server restarts; for history, scrape `/metrics` (see above). JSON at `/api/admin/infra`.
- **Apps, Feedback, Errors and Teams:** every app with its owner, sharing and visitors; the feedback inbox; recent server errors with who hit them; and the teams on the server.

**Include our team and test accounts** is off by default, so you see your users and not yourself. "Ours" means the people in `SHED_ADMIN_EMAILS`, their `+` aliases, the review login and the addresses in `SHED_TEST_ACCOUNTS` (a comma list, `*` allowed). Our own apps still count when other people use them; we are only left out as the people using them.

**What counts as a real user.** One rule, used by the People stages, the funnel and `/api/admin/growth`: someone who isn't ours and either (a) *reached* someone, meaning a signed-in person or real anonymous traffic (5 or more visitor-days over 2 or more days, bots left out) used an app they made, or (b) is *regular*, meaning they opened apps others shared with them on 3 or more different days, even if they built nothing. A visitor-day is a new daily pseudonym, so it counts days, never people. "Active" means they published, shared, added entries or opened a shared app; signing in alone doesn't count. "Paid" means an active Stripe subscription; a plan set by hand is "comped".

**Where people came from.** When someone first lands on the site, a coarse label (`chatgpt`, `claude`, `ad`, `shared-app`, `referral`, `other`) is kept in a cookie for 30 days and saved with their sign-up. Nothing else is kept: not the referrer, the address or the query. Sign-ins that start in ChatGPT or Claude, or in a shared app, are labelled without the cookie. For an ad, add `utm_medium=cpc` to its link; `?ref=friend` marks a referral. The pages show counts and names, never what people put in their apps (see [Viewing as someone](#viewing-as-someone) for when you need that). The same numbers are JSON at `/api/admin/usage?days=30`, `/api/admin/people` and `/api/admin/people/<id or email>`.

### Viewing as someone

For security, or to check an app against your terms (for example after an abuse report), an admin can see Shed exactly as one person sees it: **View as them, read only** on their page in `/admin`. You get their dashboard, their apps' settings, and their apps and data as they can open them, with a bar across the top that says whose view it is.

- **Read only.** Nothing can be changed: publishing, sharing, deleting, adding or changing entries, connecting an AI app and every other change is refused, on Shed's pages, its API and inside apps.
- **An hour at most.** It ends after an hour, when you click **Stop viewing**, when you sign out, or as soon as you're no longer in `SHED_ADMIN_EMAILS`. It only works in the browser you're signed in to as yourself.
- **Logged under you.** `view_as_start`, `view_as_open` (each app opened) and `view_as_stop` are recorded with your account and the person's email. What you do while viewing never counts as their activity or as visits to their apps.
- The admin pages stay your own while you view.

Tell the people who use your server that admins can do this, for example in your privacy policy.

## Alerts

Shed alerts you when a request fails with a server error, an email can't be sent, the process crashes, the disk is 80% full, or [backups](self-host.md#backups) fall ten minutes behind. Each problem alerts at most once every 30 minutes.

Email alerts need `RESEND_API_KEY`. Set `SHED_ALERT_WEBHOOK` to a [Slack](https://api.slack.com/messaging/webhooks) or [Discord](https://support.discord.com/hc/en-us/articles/228383668) webhook as well, so you still hear about it when email is what broke.

## Health

`/healthz` returns `200` when the database answers, and `503` when it doesn't. When the disk is over 97% full it says `"disk_full": true`: apps can still be read, and a restart wouldn't help, so it stays `200`. Point your platform's health check at it, and an outside uptime check too: a machine can't report that it's down.

## Metrics

Set `SHED_METRICS_PORT` and Shed serves Prometheus metrics on that port only, never the public one: requests and response times by route, errors, sign-ups, deploys and shares, open live connections, how busy the cells are, how far behind backups are, and how full the disk is. Metric names start with `shed_`. Routes are names like `api_deploy`, never paths, so metrics hold no app names, emails or tokens.

## Logs

```json
{"t":"2026-12-03T10:12:04.511Z","level":"info","msg":"request","method":"POST","route":"api_deploy","status":200,"ms":84}
```

Levels are `info`, `warn`, `error`, `alert` and `fatal`. Filter for `"level":"error"` to see problems.

## What's recorded

The usage log stores the account, the app's name and a few numbers for each sign-up, sign-in, deploy, share, invite, deletion, limit reached and server error, plus the first time each day someone opens an app shared with them. It never stores what's inside an app, or IP addresses, and deletes entries after about 13 months. Logs and metrics never contain full addresses, so sign-in tokens never reach them.
