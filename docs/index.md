---
title: Shed documentation
nav: Overview
description: Shed puts the small apps you make with AI online, behind a link you share like a doc. Team tools, client demos, or something you made in a chat. Sign-in, a shared database, live updates and versions are built in.
---

:::cards
- [Quickstart](quickstart.md) Deploy and share your first app in two minutes, free.
- [Build an app](build-an-app.md) Write a team voting board with sign-in, roles and live data.
- [Use it from your agent](agents.md) Let Claude Code, Cursor or any MCP client deploy and share for you.
:::

## How Shed works

An app is a folder with an `index.html`. You deploy it with one command, and it gets its own address, like `standup.shedcloud.app`. Only the people you share it with can open it, and they sign in with their email. No passwords, no accounts to create.

Inside the page, one script tag gives your code the signed-in person, their role and a shared database that updates live in every open tab. There is no backend to write.

```html title="index.html"
<script src="/_shed/sdk.js"></script>
<script>
  const notes = shed.db('notes');
  notes.subscribe((all) => render(all));        // live, for everyone with access
  form.onsubmit = () => notes.add({ text: input.value });
</script>
```

```sh
$ npx shedcloud deploy my-app
Deployed my-app v1 (1 file)
  https://my-app.shedcloud.app/
$ npx shedcloud share my-app --add sam@example.com
```

## Guides

:::cards
- [Sharing and roles](sharing.md) People, your whole company or anyone with the link, as viewers, editors or owners.
- [Deploys and versions](deploys.md) What gets uploaded, how names work, and rolling back.
- [Styling with the kit](styling.md) Shed's own look in one stylesheet, light and dark.
:::

## Reference

:::cards
- [SDK](sdk.md) Every call your page can make: `shed.me`, `shed.can`, `shed.db` and live updates.
- [CLI](cli.md) Every command and flag of `npx shedcloud`.
- [Limits and errors](limits.md) Sizes, rates, timeouts, and what each error means.
:::

## Run Shed

:::cards
- [Security](security.md) How apps are isolated and who can do what. For whoever reviews Shed.
- [Self-host](self-host.md) Run Shed for your company: DNS, TLS, email, backups and upgrades.
- [Troubleshooting](troubleshooting.md) The problems people hit, and the fix for each.
:::
