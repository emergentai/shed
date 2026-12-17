---
title: SDK reference
description: Sign-in, roles, shared data and live updates from one script.
layout: reference
---

## Setup

### Load the SDK

No install, no keys. Every call returns a promise.

```html title="index.html"
<script src="/_shed/sdk.js"></script>
<script type="module">
  const { user, role } = await shed.me();
</script>
```

## People

### `shed.me()`

Who's here. On public apps, `user` and `app.owner` are `null` for signed-out visitors.

```json title="Returns"
{
  "user": { "email": "sam@example.com" },
  "role": "viewer",
  "app": { "slug": "standup", "name": "Standup", "owner": "ana@example.com" }
}
```

### `shed.can(action)`

`'view'`, `'edit'` or `'own'`. Use it to hide controls. The server checks too.

```js
if (await shed.can('edit')) showForm();
```

### `shed.login()` and `shed.logout()`

Only public apps need `login`. Private ones sign people in first.

## Data

### `shed.db(name)`

A shared collection of JSON records. It exists once you write to it. Writing needs edit access.

```js
const ideas = shed.db('ideas');

await ideas.add({ text: 'Dark mode', votes: 0 });  // random id, or pass your own
await ideas.put('dark', { text: 'Dark mode' });    // create or replace
await ideas.update('dark', { votes: 4 });          // change some fields
await ideas.remove('dark');
await ideas.get('dark');                           // null if missing
await ideas.list({ limit: 5000 });                 // oldest first, 1,000 by default
await ideas.addMany([{ text: 'A' }, { text: 'B' }]); // up to 500, all or none
```

For one per person, `put` with an id made from their email.

### The record object

Your fields plus `id` and `_meta`. Signed-out visitors see a pseudonym instead of emails in `_meta`. Don't store emails in a public app's records.

```json title="A record"
{
  "id": "dark",
  "text": "Dark mode",
  "_meta": {
    "created_by": "pam@example.com",
    "updated_by": "lee@example.com",
    "created_at": 1764720000000,
    "updated_at": 1764723600000
  }
}
```

### `collection.query(query)`

Filters and sorts on the server. For the next page, pass `offset: next`.

```js
const { records, next } = await ideas.query({
  where: { status: 'open', votes: { gte: 3 } },
  orderBy: ['-votes', 'title'],
  limit: 50,
});
```

| In `where` | Matches |
|---|---|
| `{ status: 'open' }` | Equal. `null` also matches missing |
| `{ votes: { gt: 3 } }` | `eq`, `ne`, `gt`, `gte`, `lt`, `lte` |
| `{ status: { in: ['a', 'b'] } }` | One of. `nin` for none of |
| `{ title: { contains: 'sign' } }` | Text or list contains |
| `{ title: { startsWith: 'Q1' } }` | Text starts with |
| `{ due: { exists: true } }` | Field is set |
| `{ 'address.city': 'Toronto' }` | Nested, or `_meta.created_by` |
| `{ $or: [{ a: 1 }, { b: 2 }] }` | Any of |

### `collection.count(where)` and `collection.group(field, options)`

```js
await tasks.count({ done: false });               // 12
await votes.group('choice');                      // [{ value: 'Pizza', count: 9 }]
await hours.group('team', { sum: 'hours' });      // also avg, min, max, where
```

### Changes made in place

Safe when two people act at once.

```js
await polls.update(id, { votes: shed.inc(1) });
await polls.update(id, { voters: shed.push(email) });
await polls.update(id, { voters: shed.pull(email) });
await polls.update(id, { note: shed.unset() });
```

### Connected apps

Use another app's data, live. Apps with the same creator or team are connected. For others, the owner connects them in settings. People need access to both, and get the lesser role. The other app's rules apply.

```js
shed.db('requests', { app: 'client-intake' }).subscribe(render);
```

### Only authors change their records

By default, any editor can change any record. Set rules in `shed.json`:

```json title="shed.json"
{ "name": "standup", "rules": { "updates": "author" } }
```

| Rule | |
|---|---|
| `author` | Only the author or an owner can change it |
| `private` | People see only their own |
| `anonymous` | Only owners see, no email kept |

Leaving `rules` out keeps them. `null` removes them. Pages can read them from `shed.me()` as `app.rules`.

## Live updates

### `collection.subscribe(fn)`

Runs now, and after every change by anyone, you included. `change` is `null` the first time.

```js
const stop = ideas.subscribe((records, change) => render(records));
// change: { op: 'put' | 'delete', collection, id, record, by }
```

### `shed.on(fn)`

Every change in the app.

## Files

### Uploads

Anyone who can open the app can open its files. Editors can upload.

```js
const receipt = await shed.files.upload(input.files[0]); // { id, name, type, size, url }
await shed.db('claims').add({ amount: 42, receipt });
await shed.files.list();        // yours; owners get all
await shed.files.remove(receipt.id);
```

Pass `{ anonymous: true }` to keep no email. [Sizes](limits.md#plans).

## Errors

### Error handling

Failed calls throw an `Error` with a readable `message` and a `status`.

| `status` | Meaning |
|---|---|
| `400` | Bad name, id or record |
| `401` | Not signed in |
| `403` | Viewer tried to write |
| `404` | No such record |
| `413` | Too big, or app full |
| `429` | Too many uploads |

## Without the SDK

### The HTTP API

On the app's own address. Send an `X-Shed: 1` header.

| Request | Does |
|---|---|
| `GET /_shed/me` | `me` |
| `GET /_shed/db/<collection>` | `list`. `?q=<JSON>` for `query`, `?agg=<JSON>` for `count` and `group` |
| `GET /_shed/db/<collection>/<id>` | `get` |
| `POST /_shed/db/<collection>` | `add`. `?many=1` for `addMany` |
| `PUT`, `PATCH`, `DELETE /_shed/db/<collection>/<id>` | `put`, `update`, `remove` |
| `GET /_shed/events` | Live changes, as server-sent events |
| `GET`, `POST /_shed/files` | List, upload (name in `X-Shed-Filename`) |
| `GET`, `DELETE /_shed/files/<id>` | Open, remove |

Add `?app=<other-app>` for a connected app's data.
