---
title: Quickstart
description: Deploy an app and share it with a teammate or a client in about two minutes, free. You need Node 22.13 or later.
steps: true
---

You'll deploy a starter app, open it, and share it with someone. Every command runs with `npx`, so there's nothing to install first. On Shed Cloud it's free: no card, no trial clock.

:::tip
**Using a coding agent?** Skip this page. Say this to Claude Code, Cursor, Codex or any agent, in the project you want online:

```text
Put this on Shed so I can share it. Follow https://shedcloud.dev/start.md
```

It asks for your email, you click one link, and it hands you back the address. [More on agents](agents.md).
:::

## Create an app

```sh
$ npx shedcloud init my-app
Wrote my-app/index.html. Deploy it with: npx shedcloud deploy my-app
```

That's a complete app in one file: a shared list of notes with sign-in and live updates. Any folder with an `index.html` at its top works the same way, including one your agent just built.

## Deploy it

```sh
$ npx shedcloud deploy my-app
First, sign in to Shed (free, no password). This happens once per computer.
Email [you@example.com]:
Sent a sign-in link to you@example.com. Open the email "Sign in to Shed" and click the link.
Approve the terminal only if the page shows this code:  WQKL-U9UN
Waiting…
Deployed my-app v1 (1 file)
  https://my-app-k7f2.shedcloud.app/
  Access: people you add
```

The first deploy signs you in: open the email, check the page shows the same code as your terminal, and choose **Approve terminal**. The sign-in is saved in `~/.shed/config.json`, so later deploys go straight through.

The folder's name becomes the app's name and its subdomain. On Shed Cloud's Free plan it gets a short suffix, like `my-app-k7f2`; commands still take `my-app`. Open the address. You're the owner, so it lets you straight in. Add a note.

:::note
**Running your own Shed?** Sign in to it first with `npx shedcloud login --server https://shed.example.com`. Every command after that uses it.
:::

## Share it

```sh
$ npx shedcloud share my-app --add sam@example.com --invite
https://my-app-k7f2.shedcloud.app/
  access: only people you add
  sam@example.com (viewer)

Emailed an invite to sam@example.com. Its link signs them in and opens the app.
```

Sam gets an email from Shed saying you shared the app. One click signs Sam in and opens it. (Leave out `--invite` to send the link yourself: the command prints a message to send.) As a viewer, Sam sees your notes but no Add box. To let Sam add notes too, make them an editor:

```sh
$ npx shedcloud share my-app --add sam@example.com:editor
```

Open the app in two windows, add a note in one, and watch it appear in the other.

## Change it and roll back

Edit `my-app/index.html`, for example its `<h1>`, and deploy again. Every deploy is a new version at the same address:

```sh
$ npx shedcloud deploy my-app
Deployed my-app v2 (1 file)
$ npx shedcloud rollback my-app v1
my-app now serves v1 (was v2). Data is unchanged.
Undo with: npx shedcloud rollback my-app 2
```

Rolling back changes the code people see. The notes stay.

## Next steps

:::cards
- [Build an app](build-an-app.md) Write your own app with the SDK, step by step.
- [Use it from your agent](agents.md) Have your agent deploy and share what it builds.
- [Sharing and roles](sharing.md) Share with your whole company, or anyone with the link.
:::
