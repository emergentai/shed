---
title: Security
description: How Shed keeps apps apart, who can do what, and how sign-in works. For whoever reviews Shed before a team adopts it.
---

Shed assumes an app's author is not a security engineer. The server enforces the rules, whatever an app's code does.

## In short

- Every app has its own origin, so apps can't read each other's sign-ins or data.
- People sign in with an email link, Google or a passkey. No passwords.
- The server checks each person's role on every call.
- Nothing you upload runs on the server. Apps are static files plus Shed's data API.
- No analytics or tracking. Shed is open source: [read every line](https://github.com/emergentai/shed).

## Apps are kept apart

Shed is one Node process. Accounts and sharing live in one SQLite file, and **each app's data lives in a database file of its own** (`apps/<app>/data.db`). No query in one app's database can reach another app's records, because they aren't there. The platform (`shedcloud.dev`) handles sign-in, the dashboard and the API. Each app gets its own subdomain (`standup.shedcloud.app`).

- **One origin per app.** The browser keeps each app's cookies, storage and pages apart from every other app and from the platform.
- **Sessions are handed over, never shared.** The platform's session cookie never reaches an app. To sign you in to an app, the platform issues a code that works once, for that one app, within 60 seconds.
- **No planted sessions.** Every cookie uses the `__Host-` prefix, so no app can set one for another app or for the platform.
- **No cross-site calls.** The data API needs an `X-Shed` header and never answers CORS preflights, so no other site, and no other app, can call it.
- **No framing or drive-by sign-outs.** Other sites can't frame an app or sign people out of it.
- **Connected apps only by consent.** A page can use another app's data only if the two apps have the same creator or team, or the other app's owner named it. The person also needs access to the other app, and gets the lesser of their two roles.
- **Uploads can't run code.** Files open only as images, audio, video, PDF or plain text; anything else downloads. On a server with object storage, a file opens through a signed link that lasts five minutes, from the storage's own address.
- **Reserved names.** No app can take an address like `login`, `docs` or `security` to pose as Shed.

Self-hosting where strangers can publish? Put apps on a domain of their own (`SHED_APPS_URL`). See [Self-host](self-host.md).

## Who can do what

A person's role in an app (viewer, editor or owner) is the highest one any of these gives them:

| Grant | Who it covers |
|---|---|
| Creator | Whoever made the app owns it. |
| People | Emails added as viewer, editor or owner. |
| Company | Everyone at the company's email domain. |
| Signed in | Anyone who signs in with the link, optionally only from listed domains. |
| Team | Members of the app's [team](teams.md). Team admins own every team app. |
| Link | Anyone with the link, signed in or not. |

Viewers read, editors write, and owners deploy and share. A viewer's write fails with a 403, whatever the page's code does. An email counts only once it's verified.

**Rules per collection** go further: `author` (only whoever added a record can change it), `private` (people see only their own records) and `anonymous` (only owners see records, and no email is stored). See [Only authors change their records](sdk.md#only-authors-change-their-records).

**Public apps don't leak people.** Visitors who aren't signed in never see an email: the owner is hidden and record authors become pseudonyms. A private app and a missing one look the same, so names can't be probed.

## Sign-in and tokens

| Kind | How it works | Lasts |
|---|---|---|
| Email link | Opens a confirm button, so mail scanners can't use it up. Rate-limited. | 15 minutes, once |
| Passkey | Face ID, Touch ID, Windows Hello or a security key. Shed keeps only the public key. | Until removed |
| Browser session | One per site, `HttpOnly`, HTTPS-only. Signing out of Shed ends app sessions too. | 30 days |
| Terminal | `shed login` shows a code; you approve the page that shows the same one. | 365 days. `shed logout` removes it from that machine but doesn't revoke it on the server. |
| AI apps (MCP) | OAuth with PKCE. Disconnect on `/connect` to revoke. | An hour at a time, until 60 days unused |

## Where people came from

On a first visit Shed may keep one word in a cookie for 30 days, such as `chatgpt` or `direct`, and save it with the person's sign-up so the admin can see which channels bring people. It is the same word for everyone from that channel, so it identifies no one. Alongside it, Shed may keep the page they first landed on and the `utm_campaign` word from the link, so the admin can see which page and campaign a sign-up came from. The referring address, the query string and the visitor's network address are never stored with a person. Visits to Shed's own public pages are counted on the server, as one browser on one day under a pseudonym that changes daily, plus the website that sent them and the page they landed on; search and AI crawlers are counted by the name they give. None of it carries an address, a full user agent or an email, and it is deleted after 13 months. Anonymous visitors to an app are counted per day under a pseudonym that changes daily and is never kept: only the daily count is.

## Services Shed calls

Depending on its settings, Shed calls an email provider ([Resend](https://resend.com)) for sign-in and invite emails, and Google if "Continue with Google" is on. Nothing goes to analytics or tracking services.

The usage log keeps actions (sign-ins, deploys, shares) with the account and app name, never app content or IP addresses, for about 13 months. See [Operations](operations.md#whats-recorded).

## Problem reports from visitors' browsers

Every HTML page an app serves starts with a small script, `/_shed/watch.js`, so the app's owner (and their AI) can see what went wrong for the people using it. It sends Shed the message of a script error with its file, line and stack; the address of a file that failed to load; unhandled promise errors and console errors; and a note when a page is still blank four seconds after it loads. With each, it sends the page's path (never its query string) and the browser's name. It never sends what's on the page or what people type. Only people who can open the app can report into it, only its owners can read the reports, and each app keeps at most 200.

## What Shed doesn't do

An app's code runs in the visitor's browser like any web page, so it can call other sites. Without a rule, any editor can change any record. Treat an app like a shared doc from its author: open the ones you trust, and give edit access to people, not links.

## Report abuse

Anyone can report an app, signed in or not: **Report it** on an app's sign-in page, or **Report abuse** at the foot of every Shed page. Reports reach the server's admins, who can take an app down.
