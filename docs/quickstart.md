---
title: Quickstart
description: Deploy an app and share it with a teammate in about five minutes. You need Node 22.13 or later and your Shed's address.
steps: true
---

You'll sign in from your terminal, create a starter app, deploy it, open it, and share it with someone. Every command runs with `npx`, so there's nothing to install first.

:::note
**Your Shed's address** is the site you sign in to, such as `https://shed.example.com`. If you use EmergentAI's, it's `https://shed.emergentai.ca`. Running your own? See [Self-host](self-host.md).
:::

## Sign in

```sh
$ npx shedcloud login --server https://shed.example.com --email you@example.com
Check you@example.com for a sign-in link.
The page will show this code. Approve only if it matches:  WQKL-U9UN
Waiting…
```

Open the email and click the link. Check that the page shows the same code as your terminal, then choose **Approve terminal**. The terminal finishes on its own:

```sh
Signed in to https://shed.example.com as you@example.com.
```

The sign-in is saved in `~/.shed/config.json`, so you do this once per computer.

## Create an app

```sh
$ npx shedcloud init my-app
Wrote my-app/index.html. Deploy it with: npx shedcloud deploy my-app
```

That's a complete app in one file: a shared list of notes with sign-in and live updates. Any folder with an `index.html` at its top works the same way, including one your agent just built.

## Deploy it

```sh
$ npx shedcloud deploy my-app
Deployed my-app v1 (1 file)
  https://my-app.shed.example.com/
  Access: people you add
```

The folder's name becomes the app's name and its subdomain. Open the address. You're the owner, so it lets you straight in. Add a note.

## Share it

```sh
$ npx shedcloud share my-app --add sam@example.com
https://my-app.shed.example.com/
  access: people you add
  sam@example.com (viewer)

Shed doesn't email anyone. Send them this:
  I've shared "my-app" with you: https://my-app.shed.example.com/  (sign in with the email address I used: sam@example.com)
```

Send Sam that message. When Sam opens the link, Shed asks for their email, sends a sign-in link, and opens the app. As a viewer, Sam sees your notes but no Add box. To let Sam add notes too, make them an editor:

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
