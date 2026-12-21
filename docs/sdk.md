---
title: SDK reference
description: Every call your page can make. Load one script and your app gets the signed-in person, their role, a shared database and live updates.
layout: reference
---

## Setup

### Load the SDK

Every Shed app serves the SDK at `/_shed/sdk.js`, on its own address. Add the script tag before your own code and a global `shed` object is ready to use. There's nothing to install or configure, and no keys: the page already knows which app it's in and who is signed in.

The SDK is MIT-licensed, so your app's code doesn't inherit the server's license.

```html title="index.html"
<script src="/_shed/sdk.js"></script>
<script type="module">
  const { user, role } = await shed.me();
</script>
```

### Sign-in happens before your page

Shed signs people in before it serves a private app, so your code never needs a sign-in screen. On an app shared with anyone who has the link, visitors may not be signed in: `shed.me()` returns `user: null` and you can offer `shed.login()`.

Everything returns a promise. Use `await` inside a `<script type="module">` or an async function.

```html
<script type="module">
  const { user } = await shed.me();
  if (!user) showSignInButton(); // only on public apps
</script>
```

## People and roles

### `shed.me()`

Who is looking at the page, their role in this app, and the app itself.

Fetched once per page and cached, so call it as often as you like.

| Field | Type | |
|---|---|---|
| `user` | `{ email }` or `null` | `null` for visitors who haven't signed in, on public apps. Someone already signed in to Shed is recognised when they open a public app, so `null` means a real stranger: offer `shed.login()`. |
| `role` | string | `viewer`, `editor` or `owner`. |
| `app.slug` | string | The app's name, as in its address. |
| `app.name` | string | Its display name. |
| `app.owner` | string or `null` | The owner's email. Use it to tell people who to ask for access. `null` for visitors who haven't signed in, so a public app never shows them anyone's email. |

```js
const { user, role, app } = await shed.me();
```

```json title="Returns"
{
  "user": { "email": "sam@example.com" },
  "role": "viewer",
  "app": { "slug": "standup", "name": "Standup", "owner": "ana@example.com" }
}
```

### `shed.can(action)`

Whether the person may do something. Returns `true` or `false`.

| `action` | True for |
|---|---|
| `'view'` | viewers, editors and owners |
| `'edit'` | editors and owners (the default) |
| `'own'` | owners |

Use it to hide controls the person can't use. The server checks the role on every write either way.

```js
if (await shed.can('edit')) showForm();
else {
  const { app } = await shed.me();
  showNote(`To add your own, ask ${app.owner} for edit access.`);
}
```

### `shed.login()`

Sends the visitor to sign in, then back to the page they were on. Only needed on apps shared with anyone who has the link.

```js
signInButton.onclick = () => shed.login();
```

### `shed.logout()`

Ends the person's session in this app and goes to the app's home page. On a private app, that passes through sign-in again, and someone still signed in to Shed comes straight back in. To sign out everywhere, sign out of Shed itself.

```js
signOutButton.onclick = () => shed.logout();
```

## Data

### `shed.db(name)`

A collection of JSON records, shared by everyone with access to the app. It exists as soon as you write to it. Calling `shed.db` does no network work, so make one per collection at the top of your script.

Names are 1 to 64 letters, digits, `_` or `-`.

```js
const ideas = shed.db('ideas');
const votes = shed.db('votes');
```

### The record object

Every record you get back has your fields, plus:

| Field | |
|---|---|
| `id` | The record's id: 1 to 128 letters, digits, `_` or `-`. |
| `_meta.created_by` | Email of whoever created it, or `null` if an anonymous visitor did. |
| `_meta.updated_by` | Email of whoever last changed it. |
| `_meta.created_at` | When it was created, in milliseconds since 1970. |
| `_meta.updated_at` | When it last changed. |

Visitors who haven't signed in see a pseudonym such as `person-3f9a1c0e` instead of each email in `_meta`, in records and in live updates. It is the same for the same person, so you can still group by it. Shed can't see inside your fields, so don't store emails in a record of a public app.

Shed maintains `id` and `_meta`; anything you send in them is ignored. A record is at most 256 KB of JSON.

```json title="A record"
{
  "id": "dark-mode",
  "text": "Dark mode",
  "votes": 3,
  "_meta": {
    "created_by": "pam@example.com",
    "updated_by": "lee@example.com",
    "created_at": 1764720000000,
    "updated_at": 1764723600000
  }
}
```

### `collection.add(record)`

Creates a record and returns it. Shed picks a random id unless the record has a valid `id` of its own. Needs edit access.

```js
const idea = await ideas.add({ text: 'Dark mode', votes: 0 });
idea.id; // "3f1c9a2e-…"

await ideas.add({ id: 'dark-mode', text: 'Dark mode' });
```

### `collection.put(id, record)`

Creates the record with this id, or replaces it entirely. Returns the record. Needs edit access.

Because the same id always means the same record, `put` is how you make "one per person" data, like a vote.

```js
await votes.put(`${ideaId}--${userKey}`, { idea: ideaId });
```

### `collection.update(id, fields)`

Changes only the fields you pass and keeps the rest. Returns the whole record. Fails with `404` if there's no such record. Needs edit access.

```js
await ideas.update('dark-mode', { votes: 4 });
```

### `collection.remove(id)`

Deletes a record. Fails with `404` if there's no such record. Needs edit access.

Any editor can remove any record, unless the collection has the `author` rule in `shed.json`: then only the person who added a record (or an owner) can change or remove it, and the server enforces it. See [Only authors change their records](#only-authors-change-their-records). Hiding the button in your page isn't enough on its own, since any editor can call the API.

```js
await ideas.remove('dark-mode');
```

### `collection.get(id)`

One record, or `null` if there's no record with that id.

```js
const idea = await ideas.get('dark-mode');
if (!idea) showMissing();
```

### `collection.list(options)`

Every record in the collection, oldest first. Returns up to 1,000 records; pass `limit` for up to 5,000.

For a list that stays up to date, use `subscribe` instead. For a big collection, or one you filter, use `query`.

```js
const all = await ideas.list();
const more = await ideas.list({ limit: 5000 });
```

### `collection.query(query)`

Filters, sorts and pages on the server, so a page stays fast when a collection holds thousands of records. Returns `{ records, next }`: pass `offset: next` for the following page. `next` is `null` on the last page.

```js
const { records, next } = await ideas.query({
  where: { status: 'open', votes: { gte: 3 }, tags: { contains: 'design' } },
  orderBy: ['-votes', 'title'],   // "-" for newest or largest first
  limit: 50,                      // up to 1,000; 100 if left out
});
```

| In `where` | Matches |
|---|---|
| `{ status: 'open' }` | Equal. `true`, `false` and `null` work too. `null` also matches a missing field. |
| `{ votes: { gt: 3 } }` | `eq`, `ne`, `gt`, `gte`, `lt`, `lte`. Numbers compare as numbers. ISO dates (`'2026-12-31'`) compare as dates. |
| `{ status: { in: ['open', 'blocked'] } }` | One of a list (`nin`: none of them). Up to 100 values. |
| `{ title: { contains: 'sign' } }` | Text that contains it, ignoring case, or a list that contains the value. |
| `{ title: { startsWith: 'Q1' } }` | Text that starts with it. |
| `{ due: { exists: true } }` | The field is set. |
| `{ 'address.city': 'Toronto' }` | Nested fields, with dots. |
| `{ '_meta.created_by': me.user.email }` | Fields of the record's own: `id`, `_meta.created_at`, `_meta.updated_at`, `_meta.created_by`, `_meta.updated_by`. |
| `{ $or: [{ owner: 'sam' }, { owner: 'ana' }] }` | Any of them. Every other condition must hold. |

Queries follow the collection's rules: in a `private` collection a query only ever finds the person's own records, and in an `anonymous` one only owners find any. Someone who isn't signed in can't search by who added a record.

Shed adds an index for each field your queries use once a collection passes 2,000 records. You don't declare anything.

### `collection.count(where)` and `collection.group(field, options)`

Totals, worked out on the server: a poll's results, a dashboard's numbers.

```js
await tasks.count({ done: false });                // 12
await votes.group('choice');                        // [{ value: 'Pizza', count: 9 }, { value: 'Tacos', count: 4 }]
await hours.group('team', { sum: 'hours', where: { week: '2026-51' } });
// [{ value: 'design', count: 14, sum: 61.5 }, ...]
```

`group` takes `sum`, `avg`, `min` and `max`, each naming a field, plus a `where`. It returns up to 500 groups, largest first. The same privacy rules apply as for `query`.

### Changes made in place

`update` can change a value rather than replace it. Use this when several people might act at the same moment: two votes cast together both count.

```js
await polls.update(id, { votes: shed.inc(1) });          // add 1 (or any number, negative too)
await polls.update(id, { voters: shed.push(me.email) }); // add to a list
await polls.update(id, { voters: shed.pull(me.email) }); // take every copy out of a list
await polls.update(id, { note: shed.unset() });           // remove the field
```

### `collection.addMany(records)`

Adds up to 500 records at once: an import, or a list seeded from a spreadsheet. Either all of them are saved or none are, and the app's limits are checked first. Returns the saved records.

```js
await people.addMany(rows.map((r) => ({ name: r.name, email: r.email })));
```

### Connected apps

Two apps can share one set of data, live. A form your clients fill in and the dashboard your team reads. A sign-up page and its check-in screen. Pass the other app's name:

```js
// In the dashboard's page: the intake app's "requests" collection.
const requests = shed.db('requests', { app: 'client-intake' });
requests.subscribe(render, { where: { status: 'new' } });
```

The other app's data stays the other app's, and Shed checks three things on every call:

- **The apps are connected.** Apps by the same person, or in the same team, are connected already. For anyone else's app, its owner adds yours under *Connected apps* in its settings. From a chat, that's `change_app_settings` with `connect_apps`.
- **The person has access to the other app.** What they can do is the lesser of their role in this app and in the other one. A viewer in either can only read.
- **The other app's rules hold.** Private and anonymous collections behave exactly as they do in that app's own page.

Every method works with `{ app }`, including `subscribe`, `query` and `group`. Uploads stay with the app they were made in.

### Only authors change their records

By default any editor can change or delete any record. To let editors add records but change only their own, name the collection in the app's `shed.json` and deploy:

```json title="shed.json"
{ "name": "standup", "rules": { "updates": "author" } }
```

Shed then refuses `put`, `update` and `remove` on an `updates` record from anyone but the person who created it, or an owner, with a 403 ("only the person who added a record can change it"). Other collections are unaffected. A deploy without `rules` keeps the current ones; `"rules": null` removes them. The page sees them in `shed.me()` as `app.rules`, so it can hide buttons people can't use:

```js
const me = await shed.me();
const canChange = (r) => me.role === 'owner' || r._meta.created_by === me.user?.email;
```

## Live updates

### `collection.subscribe(fn)`

Calls `fn(records, change)` straight away with every record, then again after every change by anyone, in any tab. Returns a function that stops it.

`change` is `null` the first time, then describes what happened:

| Field | |
|---|---|
| `op` | `'put'` for a create or change, `'delete'` for a delete. |
| `collection` | The collection's name. |
| `id` | The record's id. |
| `record` | The record after the change. Absent for deletes. |
| `by` | Email of whoever made the change, or `null`. |

Your own changes come back through `subscribe` too, so render from it and you never need to update the screen by hand after a write.

```js
const stop = ideas.subscribe((records, change) => {
  render(records);
  if (change?.op === 'put' && change.by !== myEmail) flash(change.id);
});

// later
stop();
```

### `shed.on(fn)`

Calls `fn(change)` after every change to any collection in the app. Returns a function that stops it. Useful for an activity feed.

```js
shed.on((change) => log(`${change.by} changed ${change.collection}/${change.id}`));
```

## Files

### Uploads

:::note
Uploads are off unless the server turns them on with `SHED_UPLOADS=on` (see [Self-host](self-host.md)). Where they're off, these calls fail with `404`.
:::

`shed.files.upload(file)` saves a file people pick (a photo, a receipt, a PDF) and returns `{ id, name, type, size, url }`. Save that object in a record, and show or link `url`. Anyone who can open the app can open the file; people with "can edit" can upload.

```js title="index.html"
const input = document.querySelector('input[type=file]');
const receipt = await shed.files.upload(input.files[0]);
await shed.db('claims').add({ amount: 42, receipt });
// Later: <a href="${claim.receipt.url}">${claim.receipt.name}</a>, or <img src=…> for a photo.
```

| Call | Does |
|---|---|
| `shed.files.upload(file, { anonymous })` | Saves the file. With `anonymous: true`, no email is kept with it. |
| `shed.files.list()` | Your own uploads; an owner gets everyone's, with `created_by`. |
| `shed.files.remove(id)` | Deletes one. Its uploader or an owner can. |

Images, PDFs, audio, video and plain text open in the browser; anything else, HTML included, downloads. Owners see and remove uploads on the app's page in Shed, and **Download everything** there includes the list. Sizes are in [Limits](limits.md).

## Integrations

### `shed.integrations` (beta)

Hand a message to a service people already use. `shed.integrations.list()` names the ones there are, and each has `open({ … })`: the service opens with the message written, and the person taps send. For example `shed.integrations.whatsapp.open({ to, text })`. See [Integrations](integrations.md).

## Errors

### Error handling

Every call that fails throws an `Error` whose `message` is readable and whose `status` is the HTTP status. `get` returns `null` for a missing record instead of throwing.

| `status` | Meaning | What to do |
|---|---|---|
| `400` | A bad collection name or id, or a record that isn't a JSON object. | Fix the call. |
| `401` | Not signed in. | Call `shed.login()`. |
| `403` | Signed in, but a viewer tried to write. | Hide the control; tell them who to ask. |
| `404` | `update` or `remove` on a record that doesn't exist. | Usually safe to ignore. |
| `413` | The record is over 256 KB, the app has 50,000 records, or an upload is too big. | Store less per record, or clean up. |
| `429` | Too many uploads for now. | Show the message; try again later. |

```js
try {
  await ideas.add({ text });
} catch (e) {
  if (e.status === 403) showNote('You can view but not edit.');
  else showNote(e.message);
}
```

## Without the SDK

### The HTTP API

The SDK is a thin wrapper over a JSON API on the app's own address. Use it directly from any code that runs in the app's pages. Every request needs an `X-Shed` header, which keeps other websites from calling it.

| Request | Does |
|---|---|
| `GET /_shed/me` | `shed.me()` |
| `GET /_shed/db/<collection>?limit=` | `list` → `{ records: [...] }` |
| `GET /_shed/db/<collection>?q=<JSON>` | `query` → `{ records, next }` |
| `GET /_shed/db/<collection>?agg=<JSON>` | `count` → `{ count }`, `group` → `{ groups }` (with `groupBy`) |
| `POST /_shed/db/<collection>?many=1` | `addMany`: a JSON list → `{ records }` |
| `…?app=<other-app>` | On any of these, and on `/_shed/events`: a connected app's data |
| `GET /_shed/db/<collection>/<id>` | `get` |
| `POST /_shed/db/<collection>` | `add` → `201` |
| `PUT /_shed/db/<collection>/<id>` | `put` |
| `PATCH /_shed/db/<collection>/<id>` | `update` |
| `DELETE /_shed/db/<collection>/<id>` | `remove` → `{ deleted: id }` |
| `GET /_shed/events` | Server-sent events, one `data:` line per change |
| `POST /_shed/files` | `shed.files.upload`: the file as the body, its type as `Content-Type`, its name in `X-Shed-Filename` |
| `GET /_shed/files` | `shed.files.list` → `{ files: [...] }` |
| `GET /_shed/files/<id>` | The file itself (no `X-Shed` needed, so it works in `<img>` and links) |
| `DELETE /_shed/files/<id>` | `shed.files.remove` |

Errors come back as `{ "error": "message" }` with the status above.

```js
const r = await fetch('/_shed/db/ideas', {
  method: 'POST',
  headers: { 'X-Shed': '1', 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: 'Dark mode' }),
});
const idea = await r.json();

new EventSource('/_shed/events').onmessage = (m) => {
  const change = JSON.parse(m.data);
};
```
