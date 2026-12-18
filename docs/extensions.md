---
title: Extensions
description: Add your own pages, billing or sign-up tracking to Shed without changing it, with a module the server loads at start.
---

An extension is a JavaScript module that adds to your Shed without changing Shed itself: a public homepage, a pricing page, payments, or a note of where new people came from. Shed loads the ones you list in `SHED_EXTENSIONS` when it starts.

Shed Cloud is built this way. Shed is the software any company can run; Shed Cloud's homepage, prices and billing are an extension that only Shed Cloud loads. A company's own Shed has none of it unless it adds its own.

## Loading one

```sh
SHED_EXTENSIONS=./my-site/index.js shed serve
```

Give paths (starting with `.` or `/`) or package names, separated by commas. A module that fails to load stops the server from starting, so a typo can't quietly leave a page missing.

## Writing one

The module default-exports a function. Shed calls it once with the server's context, and it returns hooks. Every hook is optional.

```js
export default function mySite(ctx) {
  ctx.cfg.site = true;                        // serve robots.txt and a sitemap, and allow a homepage
  ctx.cfg.siteLinks = [['/pricing', 'Pricing']];  // extra links in the top bar of Shed's public pages
  return {
    // Answer a page request. Return true when you've answered it. Runs before Shed's own pages.
    page(req, res, url, user) {
      if (url.pathname === '/' && !user) { ctx.html(res, 200, ctx.pages.layout('Welcome', '<h1>Hello</h1>', null)); return true; }
      return false;
    },
  };
}
```

| Hook | When it runs | What it returns |
|---|---|---|
| `page(req, res, url, user)` | Each request to Shed's own address, before Shed's pages. `user` is the signed-in person or null | `true` if it answered |
| `api(req, res, url, user)` | Each signed-in `/api/` request, before the teams API | `true` if it answered |
| `request(req, res, url, { self })` | Each request to Shed's own address, first. For noting things, not answering | nothing |
| `signup(req)` | When someone signs in for the first time | fields to keep with their sign-up |
| `upgrade(user)` | When Shed shows someone on the free plan where to get more room | `{ url, offer }`, or null |
| `adminOverview()` | When an admin opens `/admin` | HTML for the overview |
| `sitemap()` | When `/sitemap.xml` is asked for | more paths to list |
| `assets` | At start | a list of `[path, { body, type, cache }]` files to serve, such as pictures |

The context (`ctx`) gives an extension the server's settings (`cfg`), its database (`store`), `telemetry`, Shed's page helpers (`pages`), and helpers for answering: `html`, `json`, `send`, `redirect`, `readBody`, `readJson`, `cookie`, `readCookie`, `sameSiteOnly`, `limit`, `platformUrl`, `appUrl`, `teamUrl`, `planFor`, `teamFor`, `teamSummary`, `checkTeamSlug` and `HttpError`.

**This isn't a stable API yet.** It's what Shed Cloud's own extension needs, kept small. Pin the Shed version your extension is written for.

## Billing

Shed has plans and limits (see `SHED_FREE_PLAN`, `SHED_TEAM_PLAN` and `SHED_SOLO_PLAN` in [Self-host](self-host.md)), but no prices and no payments. A billing extension sets `ctx.cfg.billing = true` to show Shed's Billing buttons, and answers the routes they call: `POST /api/billing/checkout`, `POST /api/billing/portal` and `POST /api/teams/<team>/billing`. It can set `ctx.cfg.teamPrice` to show a price on team pages.

## Privacy

What an extension does is on you, the operator. If it sets cookies or records anything about visitors, say so in your privacy policy.
