---
title: Limits and errors
description: What's allowed, and what each error means.
---

## Plans

| | Free | Solo | Team | Self-hosted |
|---|---|---|---|---|
| Apps | 3 | 20 | 20 | No limit |
| Members | | | 10 | No limit |
| Deploy | 5 MB | 25 MB | 25 MB | 50 MB |
| Records per app | 10,000 | 50,000 | 50,000 | 50,000 |
| Data per app | 10 MB | 100 MB | 100 MB | 100 MB |
| Uploads per app | 100 MB | 1 GB | 1 GB | 1 GB |
| Upload size | 10 MB | 25 MB | 25 MB | 25 MB |
| Versions | 5 | 10 | 10 | 20 |

Viewers and editors are never limited. An app has its team's limits, or else its creator's. [Prices](https://shedcloud.dev/pricing).

## Everywhere

| What | Limit |
|---|---|
| Files per deploy | 2,000 |
| Record | 256 KB |
| Collection name | 64 letters, digits, `_`, `-` |
| Record id | 128 of the same |
| `list` | 1,000, up to 5,000 |
| `query` | 100, up to 1,000 a page |
| `addMany` | 500 |
| `group` | 500 groups |
| Live connections | 8 per visitor, 60 per app |
| Sign-in emails | 5 per address every 10 minutes |
| Invites | 50 a day |
| New-entry emails | 24 a day per app |
| Uploads | 120 per visitor every 10 minutes |
| Visitor history | 90 days |

Sign-ins: see [Security](security.md#sign-in).

## Errors

| Message | Status | Fix |
|---|---|---|
| Sign in to use this app | 401 | `shed.login()` |
| You can view this app but not change it | 403 | Ask for edit access |
| Only an owner can change this app | 403 | Ask an owner |
| Only owners can deploy | 403 | Ask an owner, or use `--name` |
| Is taken | 403 | Use `--name` |
| Only the creator can delete an app | 403 | Ask them |
| Invite-only | 403 | Ask the server's admin |
| Missing X-Shed header | 403 | Use the SDK, or [add it](sdk.md#the-http-api) |
| App names are 1-40… | 400 | Lowercase letters, digits, dashes |
| Collections and ids are… | 400 | Replace `@` and `.` with `_` |
| A record is a JSON object | 400 | Don't send a list or text |
| Personal email domain | 400 | Add people by email |
| Nothing to deploy | 400 | The folder is empty |
| Free includes 3 apps | 402 | Delete one, or upgrade |
| Deploy is too large, too many files | 413 | Deploy only the build output |
| Record or data limit | 413 | Delete old records |
| Too many sign-in emails, 50 invites | 429 | Wait |
| Could not send the sign-in email | 502 | Check `RESEND_API_KEY` |
