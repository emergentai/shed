---
title: Integrations
description: Buttons in your app that hand a message to the services your people already use. In beta.
---

**Beta.** This is new, and may change.

An integration is a button in your app that hands a message to a service your people already use, so nobody copies things out of the app and retypes them: send a reminder, share a list, tell a group. The service opens with the message written, and you tap send. Shed doesn't send anything.

| Integration | What it does |
|---|---|
| [WhatsApp](#whatsapp) | Opens WhatsApp with a message written, to a person or a group. |

## Ask your AI

In Claude or ChatGPT, with Shed connected, say what you want and name the service:

```text
Add a button on each task that reminds whoever it's assigned to on WhatsApp.
```

It asks who the messages go to, who presses the button and what they should say. Then it adds an **Integrations** section to your app, where you switch each one on, and buttons that match the rest of your app. There's nothing to set up in Shed.

Whatever an integration needs (a phone number, say) is kept in your app's own data, like any other field.

## WhatsApp

- **To a person:** WhatsApp opens your chat with them, message written.
- **To a group:** WhatsApp opens its chat list with the message ready, and you pick the group. WhatsApp has no link that opens a group with a message in it, so this is one more tap.
- **To several people:** one tap each. Browsers open one chat per tap.

Nothing to set up with WhatsApp or Meta, and no cost.

**Phone numbers** are personal. If only you send reminders, keep them in a collection with the `private` rule, so only you see them. If the app is open to anyone with the link, they must be `private`.

## In code

`shed.integrations` is part of the [SDK](sdk.md).

| Call | What it does |
|---|---|
| `shed.integrations.list()` | The integrations there are: `[{ name: 'whatsapp', label: 'WhatsApp' }]` |
| `shed.integrations.<name>.open({ … })` | Opens the service with the message. Call it from a click. |
| `shed.integrations.<name>.link({ … })` | The same as a link, for `<a href target="_blank">`. |

### WhatsApp

```js
// From a click: opens a chat with this person, message written.
button.onclick = () => shed.integrations.whatsapp.open({
  to: task.phone,                 // '+91 98765 43210', '098765 43210', '919876543210'
  country: '91',                  // for numbers written without a + code
  text: `Hi ${task.owner}, "${task.title}" is due ${task.due}. ${location.href}`,
});

// No one named: WhatsApp's chat list, so you can pick a group.
shed.integrations.whatsapp.open({ text: 'Open orders for today: …' });
```

`open` throws if `to` can't be a phone number, so the page can say so. `shed.integrations.whatsapp.number(raw, country)` gives the number as WhatsApp wants it (digits with the country code), or `null`.
