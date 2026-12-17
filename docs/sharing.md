---
title: Sharing and roles
description: New apps are private. Open them up four ways.
---

| Way | Who | Command |
|---|---|---|
| **People** | Emails you add | `--add sam@example.com --invite` |
| **Company** | Your email domain | `--org viewer` |
| **Signed in** | Anyone with the link who signs in | `--signed-in editor` |
| **Link** | Anyone with the link | `--public viewer` |

```sh
$ npx shedcloud share standup --add sam@example.com:editor --invite
$ npx shedcloud share standup --remove sam@example.com
$ npx shedcloud share standup --org none
```

Or choose **Manage** in your dashboard. If several apply, the highest role wins. Changes take effect at once.

## Roles

| Role | View | Change data | Deploy and share |
|---|---|---|---|
| viewer | ✓ | | |
| editor | ✓ | ✓ | |
| owner | ✓ | ✓ | ✓ |

Only the creator can delete the app.

:::warning
An editor can change any record. Give edit access to people, not links. With `--public editor`, strangers can change your data without signing in.
:::

## Invites

`--invite` emails a link that signs them in. It works once, for 7 days. You can send 50 a day. Without it, send the link yourself. They must sign in with the address you added.

## Company

On Shed Cloud, `--org` uses the domain of the app creator's email. Personal domains like gmail.com are refused. On your own Shed, it's `SHED_ORG_DOMAIN`.

## Signed in with the link

Every visitor is known by email. Forwarded links work too, so limit them to a domain if you need to:

```sh
$ npx shedcloud share standup --signed-in editor --domain startup.com
```

`--domain ""` removes the limit.

## Check access

```sh
$ npx shedcloud info standup
```

## In your page

```js
const { app } = await shed.me();
if (await shed.can('edit')) showForm();
else showNote(`Ask ${app.owner} for edit access.`);
```
