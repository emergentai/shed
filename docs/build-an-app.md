---
title: Build an app
description: A voting board in one HTML file. No backend.
steps: true
---

## Write it

```html title="ideas/index.html"
<!DOCTYPE html>
<title>Ideas</title>
<link rel="stylesheet" href="/_shed/kit.css">
<script src="/_shed/sdk.js"></script>
<h1>Ideas</h1>
<form id="add" hidden><input name="text" aria-label="Idea" required> <button>Add</button></form>
<ol id="list"></ol>
<script type="module">
  const ideas = shed.db('ideas'), votes = shed.db('votes');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const { user } = await shed.me();
  const canEdit = await shed.can('edit');
  const form = document.getElementById('add'), list = document.getElementById('list');
  let allIdeas = [], allVotes = [];
  form.hidden = !canEdit;

  const count = (id) => allVotes.filter((v) => v.idea === id).length;
  const render = () => {
    list.innerHTML = allIdeas.map((i) => `<li>
      <button data-id="${i.id}" ${canEdit ? '' : 'disabled'}>▲ ${count(i.id)}</button> ${esc(i.text)}</li>`).join('');
  };
  ideas.subscribe((r) => { allIdeas = r; render(); });
  votes.subscribe((r) => { allVotes = r; render(); });

  form.onsubmit = async (e) => {
    e.preventDefault();
    await ideas.add({ text: form.text.value });
    form.reset();
  };
  list.onclick = (e) => {
    const idea = e.target.dataset.id;
    const who = (user?.email || 'guest').replace(/[^A-Za-z0-9_-]/g, '_');
    if (idea) votes.put(`${idea}--${who}`, { idea });
  };
</script>
```

## Know the parts

- **`shed.me()`** says who is here. Shed signs people in before the page loads.
- **`shed.can('edit')`** hides what people can't use. The server checks too.
- **`subscribe`** runs now, and after every change by anyone.
- **`put`** with one id per person means one vote each.
- **`esc`** matters: always escape what people type.

## Ship it

```sh
$ npx shedcloud deploy ideas
$ npx shedcloud share ideas --org editor
```

`--org` is everyone at your company's email domain. For one person, use `--add sam@example.com:editor --invite`.

Any editor can change any record. To stop that, see [author rules](sdk.md#only-authors-change-their-records). A fuller version is in [examples/ideas](examples/ideas/index.html).

:::cards
- [SDK](sdk.md) Every call.
- [Styling](styling.md) The kit.
:::
