---
title: Security
description: How Shed keeps apps apart and who can do what.
---

- Every app has its own origin and its own database.
- People sign in by email link, Google or passkey. No passwords.
- The server checks roles on every call.
- Nothing you upload runs on the server.
- No analytics or tracking. [Read the code](https://github.com/emergentai/shed).

## Apps are kept apart

- **Data:** each app has its own SQLite file.
- **Sessions:** apps never see Shed's cookie. They get a one-time code that lasts 60 seconds. Cookies use the `__Host-` prefix.
- **Calls:** other sites can't call the data API, frame an app or sign people out.
- **Connected apps:** need the same creator or team, or the owner's consent. People get the lesser of their two roles.
- **Uploads:** only images, audio, video, PDF and plain text open. The rest download. Links from object storage last five minutes.

Can strangers publish on your server? Put apps on their own domain with `SHED_APPS_URL`.

## Who can do what

Viewers read. Editors write. Owners deploy and share. Access comes from being added by email, company domain, [team](teams.md), or link. The highest role wins.

[Rules](sdk.md#only-authors-change-their-records) go further: `author` (change only your own), `private` (see only your own) and `anonymous` (only owners see, no email stored).

Signed-out visitors never see emails. Private and missing apps look the same.

## Sign-in

| Kind | Lasts |
|---|---|
| Email link | 15 minutes, once |
| Passkey | Until removed. Shed keeps only the public key |
| Browser | 30 days |
| Terminal | 365 days. `shed logout` removes it from that machine but doesn't revoke it on the server |
| AI apps | An hour at a time, until 60 days unused or disconnected on `/connect` |

## What Shed sends and keeps

- **Email** goes through [Resend](https://resend.com). **Google** is called only if Google sign-in is on.
- **Usage log:** sign-ins, deploys and shares, for about 13 months. Never app content or IP addresses. [More](operations.md#whats-recorded).
- **Problem reports:** every app page loads `/_shed/watch.js`. It reports script errors, failed files and blank pages to the app's owners, with the page's path and browser name. Never page content, typing or query strings. 200 kept per app.

## What Shed doesn't do

App code runs in the visitor's browser and can call other sites. Open apps from people you trust.

## Report abuse

Use **Report abuse** at the foot of any Shed page.
