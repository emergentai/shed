---
title: Styling with the kit
description: One optional stylesheet. Plain HTML looks finished, in light and dark.
---

```html
<link rel="stylesheet" href="/_shed/kit.css">
```

## Classes

| Class | For |
|---|---|
| `.sh-label` | Small uppercase labels |
| `.sh-tape` | Statuses. Add `.is-signal` or `.is-ghost` |
| `button.is-quiet` | Secondary buttons |
| `button.is-small` | Compact buttons |
| `table.sh-ledger` | Ruled tables. `.num` aligns numbers |
| `.sh-cmd` | Commands |
| `.sh-note` | Notices. `.is-bad` for errors |
| `.sh-mono`, `.sh-mute` | Monospace, quieter text |
| `.sh-rule`, `.sh-hair` | Heavy and thin rules |

```html
<label>Today <input name="today" required></label>
<button>Post</button>
<span class="sh-tape is-signal">Blocked</span>
```

## Colours

Use these in your own CSS. Each has a dark value.

| Token | For |
|---|---|
| `--paper`, `--paper-2` | Backgrounds |
| `--ink`, `--ink-2` | Text |
| `--mute`, `--hair` | Labels, borders |
| `--signal` | The one thing that matters |
| `--stop`, `--go` | Errors, success |
| `--sans`, `--mono` | Fonts |

Your rules win when they come after the kit:

```html
<style>:root { --signal: #6ad1ff }</style>
```

## Dark mode

It follows the system. To pin one:

```html
<html lang="en" data-theme="dark">
```
