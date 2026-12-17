---
title: Deploys and versions
description: A folder in, an address out.
---

## Deploy

```sh
$ npx shedcloud deploy standup
```

The folder needs an `index.html` at its top. Nothing runs on the server. Built with React or Vue? Build first, then deploy the output:

```sh
$ npm run build && npx shedcloud deploy dist --name standup
```

### What gets uploaded

Everything except dotfiles (`.well-known` is kept), `node_modules`, `__pycache__` and `shed.json`. Up to 50 MB and 2,000 files; less on some [plans](limits.md#plans).

## Names

The folder's name becomes the address. Use `--name` to pick another: 1 to 40 lowercase letters, digits or dashes.

On Free, names get a suffix, like `standup-k7f2`. Commands still take `standup`.

`shed.json` remembers the name, team and [rules](sdk.md#only-authors-change-their-records). Commit it if others deploy too.

## Serving

- Paths without a file serve `index.html`, so client-side routers work.
- New versions show on the next load.
- `/_shed/` belongs to Shed.

## Versions

```sh
$ npx shedcloud info standup
$ npx shedcloud rollback standup v2
```

Or choose **Restore** in the dashboard. **Rollback changes code, never data**, so keep old and new versions able to read the same records. How many versions are kept depends on your [plan](limits.md#plans).

## Delete

```sh
$ npx shedcloud rm standup --yes
```

Deletes every version and all data. No undo.
