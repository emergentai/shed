// Integrations (in beta): an app hands a message to a service its people already use. WhatsApp is the first.
// Purely in the page: shed.integrations (sdk/integrations.js) builds the links, and the AIs are told how (GUIDE).
// Nothing on the server: each app shows its integrations in its own page, in its own look.

// The integrations there are. The SDK's registry (sdk/integrations.js) has the same names.
export const INTEGRATIONS = Object.freeze({ whatsapp: { label: 'WhatsApp' } });

// What an AI needs to use integrations in an app. General first, then a part per integration, so no service is assumed.
export const GUIDE = `Integrations (beta): a page can hand a message to a service people already use: ${Object.entries(INTEGRATIONS).map(([k, v]) => `${v.label} ("${k}")`).join(', ')}. Use one only when the user asks for that service; don't assume one.
- Each integration's open() opens the service on the person's phone or computer with the message written, and they tap send. Shed sends nothing. Call it from a click. shed.integrations.list() names them.
- They live in the app's own page. Give the app an "Integrations" section (at the bottom, or behind a small button) with a part per integration the user wants, each with an on/off switch and its few options, saved in the app's data (e.g. collection "integrations", one record per integration, so the whole team sees the same). When one is on, its buttons appear where people use the app: a Remind button on each task, a "Send to <group>" button by a list. Style them like the rest of the app, not like the service's brand. There is nothing to set up in Shed.
- Before building, ask the user, in plain words: who the messages go to, who presses the button (only them, or their team too), and what the message says (draft it from the record: what, when, a link to the app).
- Whatever the service needs (a phone number...) is personal data kept in the app's own data. If only the owner presses the button, keep it in a collection with the "private" rule; if the app is open to anyone with the link, it must be private. Tell the user who will see it.
WhatsApp ("whatsapp"):
  shed.integrations.whatsapp.open({ to: '+91 98765 43210', text })  opens a chat with that person
  shed.integrations.whatsapp.open({ text })                         opens WhatsApp's chat list: use it for a group chat (WhatsApp has no link that opens a group with text in it)
  shed.integrations.whatsapp.link({ to, text, country })            the same as a URL, for <a href target="_blank">
  shed.integrations.whatsapp.number(raw, country)                   a cleaned number (digits with country code), or null
  country is the dialling code for numbers written without one, e.g. '91': ask which country most numbers are in, and make it an option in the WhatsApp part. open() throws on a number it can't use: show the message.
  Ask whether it goes to each person in their own chat, a group chat (ask its name, and make it an option), or "I'll pick each time". Add a phone field to the people the app already has, or a "contacts" collection of name and phone. For "remind everyone", one tap per person (browsers allow one chat opening per tap): mark each one sent.`;
