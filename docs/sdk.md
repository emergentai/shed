# Shed SDK reference

Every Shed app can load the SDK from its own address. It needs no build step and no keys:

```html
<script src="/_shed/sdk.js"></script>
```

That gives the page a global `shed` with sign-in, shared data and live updates.

## Start from nothing

```sh
npx shedcloud login --server https://your-shed.example.com
npx shedcloud init my-app        # writes my-app/index.html, a shared notes list
npx shedcloud deploy my-app      # prints the app's address
npx shedcloud share my-app --add sam@example.com
```

Open `my-app/index.html` to see every call below in use.

## Who is using the app

```js
const { user, role, app } = await shed.me();
// user: { email } or null for a signed-out visitor of a public app
// role: 'viewer' | 'editor' | 'owner'
// app:  { slug, name, owner }
```

| Role | Can |
|---|---|
| `viewer` | Open the app and read its data. |
| `editor` | Everything a viewer can, plus add, change and delete data. |
| `owner` | Everything an editor can, plus deploy new versions, share and roll back. |

Writes from a viewer fail with status 403, so hide controls people can't use, and tell them who to ask:

```js
const { app } = await shed.me();                  // app.owner is the owner's email
if (await shed.can('edit')) showForm();           // 'view' | 'edit' | 'own'
else showNote(`To add your own, ask ${app.owner} for edit access.`);
```

`shed.me()` is fetched once per page and cached, so calling it (or `shed.can`) often is free. The starter app from `shed init` does exactly this.

`shed.login()` sends the visitor to sign in and back. `shed.logout()` signs them out of this app.

## Shared data

Data lives in **collections** of JSON **records**. A collection is created the first time you write to it. Everyone with access to the app sees the same records.

```js
const ideas = shed.db('ideas');

const rec = await ideas.add({ text: 'Dark mode', votes: 0 });  // new record, id chosen by Shed
await ideas.add({ id: 'dark-mode', text: 'Dark mode' });        // or pick the id yourself
await ideas.put('dark-mode', { text: 'Dark mode', votes: 0 });  // create or replace by id
await ideas.update('dark-mode', { votes: 3 });                  // change only these fields
await ideas.remove('dark-mode');                                // delete

await ideas.get('dark-mode');      // one record, or null
await ideas.list();                // all records, oldest first (up to 1000; { limit: 5000 } for more)
```

Every record comes back with its `id` and a `_meta` object Shed maintains:

```js
{
  id: 'dark-mode',
  text: 'Dark mode',
  votes: 3,
  _meta: { created_by: 'pam@acme.com', updated_by: 'lee@acme.com', created_at: 1764720000000, updated_at: 1764723600000 }
}
```

Use `_meta.created_by` to show who wrote something, or to let people delete only their own entries in your interface. Shed itself checks only the role: any editor can change any record.

Limits: collection names and ids are 1 to 64 (ids: 128) letters, digits, `_` or `-`; a record is at most 256 KB; an app holds up to 50,000 records.

## Live updates

```js
const stop = ideas.subscribe((records, change) => render(records));
```

`subscribe` calls your function once with all records, then again after every change by anyone, in every open tab. `change` is `null` the first time, then `{ op: 'put' | 'delete', collection, id, record, by }`. Call `stop()` to unsubscribe.

`shed.on((change) => …)` hears changes to every collection.

## Errors

Every call returns a promise. A failed call throws an `Error` with a `status`:

| Status | Meaning |
|---|---|
| 401 | Not signed in. Call `shed.login()`. |
| 403 | Signed in, but a viewer tried to write. |
| 404 | `get` returns `null` instead of throwing. |
| 413 | Record too large, or the app is full. |

## Look

Add `<link rel="stylesheet" href="/_shed/kit.css">` for Shed's own styling: paper and ink colours, square controls, dark mode, and the classes `.sh-label`, `.sh-tape`, `.sh-cmd`, `.sh-note` and `table.sh-ledger`. It's optional; delete the line to start from a blank page.
