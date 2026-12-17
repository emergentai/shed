---
title: Teams
description: One address, shared apps, up to 10 people.
---

## Start one

[Start a team](https://shedcloud.dev/pricing) and pay by card. You're its admin. It gets 20 apps, on top of everyone's own, at `your-team.shedcloud.dev`. [All limits](limits.md#plans).

## People

```sh
$ npx shedcloud team add acme ann@acme.com --invite
$ npx shedcloud team add acme lead@acme.com:admin
$ npx shedcloud team remove acme ann@acme.com
```

| Role | Can |
|---|---|
| **member** | Open and deploy team apps |
| **admin** | Also manage people, and own every team app |

Someone you remove loses the team's apps at once, unless an app was shared with them directly.

## Apps

```sh
$ npx shedcloud deploy ./standup --team acme
$ npx shedcloud team move standup acme
$ npx shedcloud team move standup --personal
$ npx shedcloud share standup --team viewer
```

The team can edit by default. Use `viewer` or `none` to change that. [Sharing](sharing.md) outside the team still works.

## Billing

Admins change the card or cancel with **Billing** on the team's page. If a payment fails, your apps keep working.

## Self-hosting

No limits and no price. A server admin runs `shed team create acme --name "Acme" --admin lead@acme.com`, or uses `/admin`.
