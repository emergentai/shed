---
title: Quickstart
description: Deploy and share an app in two minutes. You need Node 22.13 or later.
steps: true
---

:::tip
**Using a coding agent?** Say this instead:

```text
Put this on Shed so I can share it. Follow https://shedcloud.dev/start.md
```
:::

## Create

```sh
$ npx shedcloud init my-app
```

## Deploy

```sh
$ npx shedcloud deploy my-app
Deployed my-app v1 (1 file)
  https://my-app-k7f2.shedcloud.app/
```

The first time, Shed emails you a link. Check the code matches your terminal, then **Approve terminal**.

## Share

```sh
$ npx shedcloud share my-app --add sam@example.com --invite
$ npx shedcloud share my-app --add sam@example.com:editor
```

Viewers look. Editors add and change things.

## Change

Edit, then deploy again. The address stays the same. To go back:

```sh
$ npx shedcloud rollback my-app v1
```

Your data is kept.

:::cards
- [Build an app](build-an-app.md) With the SDK.
- [Sharing](sharing.md) Companies, links, teams.
:::
