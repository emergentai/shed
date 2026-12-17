---
title: Shed docs
nav: Overview
description: Put apps you make with AI online.
---

```sh
$ npx shedcloud deploy my-app
  https://my-app.shedcloud.app/
```

An app is a folder with an `index.html`. One script gives it sign-in and live data:

```html
<script src="/_shed/sdk.js"></script>
<script>
  shed.db('notes').subscribe(render);
</script>
```

:::cards
- [Quickstart](quickstart.md) Two minutes.
- [Claude and ChatGPT](ai-apps.md) No code.
- [Coding agents](agents.md) One sentence.
- [Build an app](build-an-app.md) A voting board.
- [SDK](sdk.md) Every call.
- [CLI](cli.md) Every command.
- [Security](security.md) For reviewers.
- [Self-host](self-host.md) Your own server.
:::
