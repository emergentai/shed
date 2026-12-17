---
title: Use it from Claude or ChatGPT
description: Connect Shed to Claude or ChatGPT once, then say "put this on Shed". The page or app the chat made goes online with a link, sign-in, saved data and sharing. No code or terminal.
---

Most of what people make with AI never leaves the chat: the sign-up sheet, the team tracker, the quiz, the budget calculator. Shed gives it a home. Connect Shed to Claude, and anything it makes can go online at its own address, with a list of who can open it. Then keep asking Claude for changes, and it updates the same link.

## Connect Claude

Works on every Claude plan, Free included, on the web, desktop and phone apps. On a phone, do this once at claude.ai in the browser; then Shed works in the Claude app too.

### With the Shed Cloud plugin

Shed Cloud is in Claude's directory, so adding it takes one click.

1. Open [Shed Cloud in Claude's directory](https://claude.ai/plugins/id/plugin_01Hyfv3NtspGLq3R1UtMN8qf) and click **Add**.
2. Sign in to Shed Cloud with your email or Google in the window that opens, and click **Allow**.
3. In any chat, say **"Put this on Shed."**

:::note
On a Claude Team or Enterprise plan, an owner makes the Shed Cloud plugin available under **Organization settings → Plugins** and adds its connector under **Organization settings → Connectors**. Everyone then connects with their own account.
:::

### With the connector address

Use this for your own Shed, which isn't in Claude's directory, or if you can't add the plugin.

1. Open [Claude's connector settings](https://claude.ai/customize/connectors): **Customize → Connectors**.
2. Click **+ Add**, then **Add custom connector**. Name it **Shed** and add this address:

```text
https://shedcloud.dev/mcp
```

3. Click **Add**, then **Connect**. Sign in to Shed with your email or Google, and click **Allow**.
4. In any chat, say **"Put this on Shed."**

Claude Free allows one custom connector. On a Team or Enterprise plan, an owner adds it once under **Organization settings → Connectors**, and everyone else clicks **Connect** under **Customize → Connectors**.

## Connect ChatGPT

### With the Shed Cloud plugin

1. Open [Shed Cloud in ChatGPT's directory](https://chatgpt.com/plugins/plugin_asdk_app_6b17ad45f8bc8191a2642b9e584f7745) and click **Install plugin**.
2. Sign in to Shed Cloud with your email or Google in the window that opens, and click **Allow**.
3. In a new chat, type **@Shed** and ask it to put something online. ChatGPT asks you to confirm before Shed publishes or shares anything.

In a Business, Enterprise or Edu workspace, an admin may need to allow the plugin first.

### With the connector address

Use this for your own Shed, which isn't in ChatGPT's directory, or if you can't install the plugin. ChatGPT lets only **Business, Enterprise and Edu** workspaces add a server by its address.

1. In ChatGPT on the web, open **Settings → Apps** (called **Plugins** or **Connectors** on some accounts). If there's no way to add one, turn on **Advanced settings → Developer mode**. In a Business or Enterprise workspace, an admin may need to allow custom apps first.
2. Choose **Create** (or **Add custom MCP server**). Name it **Shed**, use `https://shedcloud.dev/mcp` as the **Server URL**, and choose **OAuth** for authentication.
3. Tick **I understand**, click **Create**, sign in to Shed and click **Allow**.
4. In a new chat, type **@Shed** and ask it to put something online.

## Other AI apps

Anything that can add a remote MCP server works the same way: add `https://shedcloud.dev/mcp`, sign in, click **Allow**. Coding agents in a terminal have their own setup in [Use it from your agent](agents.md).

## What to say

| You say | What happens |
| --- | --- |
| "Put this on Shed." | It publishes what you just made and gives you the link. Only you can open it at first. |
| "Make a sign-up sheet for Saturday and put it on Shed. Anyone with the link can add their name." | It builds the page so names are saved for everyone, publishes it, and opens it to anyone with the link. |
| "Share it with sam@acme.com. She can edit." | Sam gets an email invite whose link signs her in and opens the app. |
| "Put this in our team." | On the Team plan, it publishes the app in your team: everyone on the team can open and edit it, and it counts toward the team's apps, not yours. If you're on a team and don't say, it asks whether the app is for the team or just for you. |
| "Everyone at my company can see it." | Anyone who signs in with an email at your company's domain can open it. |
| "Who has signed up so far?" | It reads what people entered and answers. |
| "Add these 20 names to the sign-up sheet." | It adds them to the app, as if you'd typed them in. Everyone with the app open sees them appear. |
| "Mark Sam as paid." | It changes that one entry and keeps the rest. |
| "Make it green and add a 'no preference' option." | It changes the code and publishes a new version at the same link. The data stays. |
| "Undo that." | It puts the previous version back. If the mistake was in the data ("undo the names you just added"), it puts the entries back as they were. Every change to an app's data is kept for 30 days. |
| "How many signed up for Saturday, per team?" | Shed's database works out the exact answer, even with thousands of entries. |
| "Sam says it's broken." | It checks what went wrong in visitors' browsers (errors, files that didn't load, a blank screen), on which line and for how many people, and fixes it. |
| "Make me a copy of https://demo.shedcloud.app/lunch/." | You get your own copy of that app at your own link, with none of its data. Then change it by asking. Works for any Shed app you can open. |

## What can be on Shed

Anything that runs in a web page: an HTML page, or a React component like a Claude artifact or a ChatGPT canvas. Shed adds React, Tailwind and the libraries the component imports.

- **Saved data works.** Things people type in (votes, names, rows in a tracker) are saved on Shed and everyone with access sees them, live. Claude artifacts that save data with `window.storage` work as they are: shared data is shared by everyone with access.
- **Your apps can share data.** Before it makes an app that keeps customers, jobs or stock, the AI looks at what your other apps already have and asks if you want to use it, so you don't type the same list twice.
- **People who can only view can't save.** For a poll, form or sign-up sheet, share it with "can edit".
- **No secret keys and no AI inside the page.** A page can't call paid services that need a key, and artifacts that call Claude from inside the page (`window.claude`) won't do that on Shed.
- **Claude's built-in components work.** Artifacts that import from `@/components/ui` (shadcn/ui) run as they are.
- **Owners get more on the app's page:** who opened it, an email when someone adds an entry, showing it on your own website, and **Download everything**.

## Move an app from ChatGPT Sites or a Claude artifact

Open **Move to Shed** (`/migrate`) and click **Move it with ChatGPT** or **Move it with Claude**. A new chat opens with the steps written out: it asks which app, publishes the code on Shed, brings over the data you paste (uploaded files can't come over yet), and shares it with the same people. For the best result, click **Copy the prompt** instead and paste it into the chat where you built the app, so the chat already has the code. Connect Shed to that chat app first.

## What the connection can do

When you click **Allow**, the chat app can, as you: publish and update your apps, share them and change who can open them, restore earlier versions, delete an app you ask it to delete, read your apps' data to answer questions, and add, change or remove entries when you ask. It follows each app's rules: it can't add to an anonymous survey, and it can't change entries you couldn't change yourself. It can't see your email, your password, or apps nobody shared with you.

See and disconnect your connections on [Connect AI apps](https://shedcloud.dev/connect). Disconnecting takes effect at once; the apps it published stay online.

## For developers

The connector is a remote [MCP](https://modelcontextprotocol.io) server at `/mcp` (Streamable HTTP). Shed is its own OAuth 2.1 authorization server: protected-resource and authorization-server metadata under `/.well-known/`, dynamic client registration at `/oauth/register`, client ID metadata documents, PKCE (S256), the `iss` response parameter, and rotating refresh tokens. Access tokens last an hour; refresh tokens sixty days. A self-hosted Shed serves the same connector at its own address.

Tools: `publish_app` (a new app), `update_app` (change an existing one), `copy_app`, `share_app`, `list_apps`, `find_data` (what data the person's apps already hold, so a new app can use it), `get_app`, `get_app_code`, `get_app_data`, `query_app_data` (counts, totals and filters worked out by the database), `app_data_changes` and `undo_data_changes` (the last 30 days of changes to an app's data, and putting them back), `app_problems` (errors visitors' browsers hit), `add_entries`, `update_entry`, `remove_entries`, `restore_version`, `delete_app`, `change_app_settings` (new-entry emails, embedding on a website), `my_account`. `publish_app` and `copy_app` take an optional `team` (a team's address or name, as `my_account` lists them) to make the new app in that team, and `share_app` takes `team` (`off`, `view`, `edit`) to set what the team can do with a team app. Each tool carries explicit `readOnlyHint`, `destructiveHint` and `openWorldHint` annotations. Anything that replaces, removes or takes away access is marked destructive, even when it can be undone, so chat apps may ask before doing it.
