---
title: Teams (Cloud Team)
description: Give a group its own address, its own 20 apps and one place to find them, with Google sign-in. $25 a month per team, switched on by Shed for your organization.
---

A **team** is a group of people who share their tools. On Shed Cloud a team gets:

| | Cloud Team |
|---|---|
| Price | $25 a month per team, flat, invoiced |
| Apps | 20 per team, on top of each member's own Cloud Free apps |
| Team address | `your-team.shedcloud.dev`: every team app, in one list, for members only |
| Who can open team apps | Everyone on the team (editors by default; each app's owner can make the team viewers, or turn it off) |
| Sign-in | Email link, a passkey, or **Continue with Google** |
| Members | Up to 10 (more on request), plus unlimited people you share single apps with |
| Deploy size | 25 MB |
| Data per app | 100 MB, 50,000 records |
| Versions kept | The last 10, with one-click rollback |

Custom domains (`tools.yourcompany.com`) and longer version history aren't part of Cloud Team yet.

## Getting a team

On Shed Cloud, Cloud Team is switched on per organization: ask for it on the [pricing page](https://shedcloud.dev/pricing) with the team's name, the address you'd like (`acme` for `acme.shedcloud.dev`) and who should run it. That person becomes the team's **admin** and adds everyone else. On your own Shed, see [Self-hosting](#self-hosting).

## People

Admins add and remove people on the team's page (**Your apps → Your teams → the team**) or from a terminal:

```sh
npx shedcloud team add acme ann@acme.com bob@acme.com --invite   # --invite emails each a sign-in link
npx shedcloud team add acme lead2@acme.com:admin
npx shedcloud team remove acme bob@acme.com
```

| Role | Can |
|---|---|
| **member** | Open the team's apps (as the app allows), deploy new apps into the team, see the team page. |
| **admin** | Everything a member can, plus add and remove people, and own every team app: deploy, share, restore and delete them. |

A team always keeps at least one admin. Someone removed from the team loses its apps at once, even ones they made, unless an app was also shared with them by email.

## Apps

Deploy into a team with `--team`; the team is remembered in `shed.json`, so later deploys stay there:

```sh
npx shedcloud deploy ./standup --team acme
```

Agents pass `team` to `shed_deploy`; `shed_whoami` lists the teams the person is on.

Move an app you made into a team, or back to your own apps:

```sh
npx shedcloud team move standup acme
npx shedcloud team move standup --personal
```

A team app counts against the team's 20, not against anyone's own apps. Moving one out needs room in its creator's own plan. Who on the team can do what is set per app:

```sh
npx shedcloud share standup --team viewer   # the team can view; editor (the default) lets them change data; none hides it
```

Everything else in [Sharing](sharing.md) still works on a team app: add people outside the team, open it to your company, or make it public.

## Continue with Google

The sign-in page offers **Continue with Google** next to the email link. Google confirms the address; you land signed in as that address, the same account the email link would give you. Shed asks Google only for your name and email, and keeps no Google tokens.

Terminals and agents still sign in with the email link (`shed login`).

## Self-hosting

Teams work on a self-hosted Shed too, without limits. A server admin (`SHED_ADMIN_EMAILS`) creates them at `/admin` or with `shed team create acme --name "Acme" --admin lead@acme.com`. For Google sign-in, see [Self-hosting](self-host.md#settings).
