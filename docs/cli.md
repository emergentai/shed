---
title: CLI reference
description: Every command. Needs Node 22.13 or later.
layout: reference
---

## Start

### `npx shedcloud <command>`

Or install it and type `shed`.

```sh
$ npm i -g shedcloud
$ shed help
```

### `shed login`

Emails you a link. Approve it if the code matches. Your first deploy does this for you.

| Option | |
|---|---|
| `--email` | Your address |
| `--no-wait` | Return now; the next command finishes it. For agents |
| `--resend` | Send a new email |
| `--server` | Your own Shed. Leave it out for Shed Cloud (`https://shedcloud.dev`) |

### `shed whoami`

Your account, server and plan. [Plans](https://shedcloud.dev/pricing).

### `shed logout`

Forgets the sign-in on this computer.

## Apps

### `shed init [folder]`

Writes a starter app.

### `shed deploy [folder]`

Puts a folder online, or publishes a new version. `--name` picks the address and `--team` the team. [More](deploys.md).

```sh
$ shed deploy my-app
Deployed my-app v1 (1 file)
  https://my-app.shedcloud.app/
```

### `shed ls`

Apps you can open.

### `shed info <app>`

Access, versions and record count.

### `shed share <app>`

Changes who can open it. [More](sharing.md).

| Option | |
|---|---|
| `--add email[:role]` | `viewer`, `editor` or `owner` |
| `--invite` | Email them |
| `--remove email` | Take away access |
| `--org role` | Your company |
| `--signed-in role` | Anyone with the link, signed in |
| `--domain example.com` | Limits `--signed-in` |
| `--public role` | Anyone with the link |
| `--team role` | The app's team |

```sh
$ shed share my-app --add sam@example.com:editor --invite
$ shed share my-app --public none
```

### `shed rollback <app> <version>`

Serves an earlier version. Data stays.

### `shed rm <app> --yes`

Deletes the app and its data. Creator only. No undo.

## Data

### `shed data <app> [collection]`

Prints entries as JSON, or as a spreadsheet with `--csv`.

```sh
$ shed data tracker people --csv > people.csv
```

### `shed data add <app> <collection> <file>`

Adds entries from JSON or CSV. An existing `id` is replaced.

### `shed data update <app> <collection> <id> '<json>'`

Changes some fields.

```sh
$ shed data update tracker people rama '{"stage":"Messaged"}'
```

### `shed data rm <app> <collection> <id...>`

Removes entries. Owners only.

## Teams

| Command | |
|---|---|
| `shed team ls` | Your teams |
| `shed team info <team>` | Members and apps |
| `shed team add <team> <email>[:admin]` | Add people. `--invite` emails them |
| `shed team remove <team> <email>` | Remove people |
| `shed team move <app> <team>` | Move an app. `--personal` moves it back |
| `shed team create <team> --name "Acme" --admin lead@acme.com` | Server admins only |

## More

### `shed feedback "<message>"`

Tells us. `--kind` is `idea`, `problem` or `other`.

### `shed mcp`

Runs the MCP server for [agents](agents.md).

### `shed serve`

Runs a server. Try `--dev` locally. [Settings](self-host.md#settings).

### Configuration

Your sign-in is in `~/.shed/config.json` and lasts a year.

| Variable | |
|---|---|
| `SHED_CONFIG` | Another config file |
| `SHED_SERVER`, `SHED_TOKEN` | Override it, as in CI |
