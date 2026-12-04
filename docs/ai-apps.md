---
title: Use it from Claude or ChatGPT
description: Connect Shed to Claude or ChatGPT once, then say "put this on Shed". The page or app the chat made goes online with a link, sign-in, saved data and sharing. No code or terminal.
---

Most of what people make with AI never leaves the chat: the sign-up sheet, the team tracker, the quiz, the budget calculator. Shed gives it a home. Connect Shed to the chat app you already use, and anything it makes can go online at its own address, with a list of who can open it.

## Connect Claude

Works on every Claude plan, Free included (Free allows one custom connector), on the web, desktop and phone apps.

1. Open [Claude's connector settings](https://claude.ai/customize/connectors): **Customize → Connectors**.
2. Click **+ Add**, then **Add custom connector**. Name it **Shed** and paste this address:

```text
https://shedcloud.dev/mcp
```

3. Click **Add**, then **Connect**. Sign in to Shed with your email or Google, and click **Allow**.
4. In any chat, say **"Put this on Shed."**

:::note
On a Claude Team or Enterprise plan, an owner adds the connector once under **Organization settings → Connectors**. Everyone else then clicks **Connect** under **Customize → Connectors**.
:::

## Connect ChatGPT

ChatGPT lets **Business, Enterprise and Edu** workspaces add apps that can publish. On Free, Plus and Pro, use [Paste it in](#no-connector-paste-it-in) instead.

1. In ChatGPT on the web, open **Settings → Apps** (called **Plugins** or **Connectors** on some accounts). If there's no way to add one, turn on **Advanced settings → Developer mode**. In a Business or Enterprise workspace, an admin may need to allow custom apps first.
2. Choose **Create** (or **Add custom MCP server**). Name it **Shed**, use `https://shedcloud.dev/mcp` as the **Server URL**, and choose **OAuth** for authentication.
3. Tick **I understand**, click **Create**, sign in to Shed and click **Allow**.
4. In a new chat, type **@Shed** and ask it to put something online. ChatGPT asks you to confirm before Shed publishes or shares anything.

## Other AI apps

Anything that can add a remote MCP server works the same way: paste `https://shedcloud.dev/mcp`, sign in, click **Allow**. Coding agents in a terminal have their own setup in [Use it from your agent](agents.md).

## No connector? Paste it in

Open [shedcloud.dev/new](https://shedcloud.dev/new), paste the code the chat wrote (or drop the file it gave you), give it a name, and click **Put it online**. You get the link straight away and choose who can open it.

Where the code is: in **Claude**, open the artifact and use **Copy** or **Download** at the top. In a **ChatGPT** canvas, use **Copy** or **Download** at the top right; in a reply, use **Copy code** on the code block.

## What to say

| You say | What happens |
| --- | --- |
| "Put this on Shed." | It publishes what you just made and gives you the link. Only you can open it at first. |
| "Make a sign-up sheet for Saturday and put it on Shed. Anyone with the link can add their name." | It builds the page so names are saved for everyone, publishes it, and opens it to anyone with the link. |
| "Share it with sam@acme.com. She can edit." | Sam gets an email invite whose link signs her in and opens the app. |
| "Everyone at my company can see it." | Anyone who signs in with an email at your company's domain can open it. |
| "Who has signed up so far?" | It reads what people entered and answers. |
| "Add these 20 names to the sign-up sheet." | It adds them to the app, as if you'd typed them in. Everyone with the app open sees them appear. |
| "Mark Sam as paid." | It changes that one entry and keeps the rest. |
| "Make it green and add a 'no preference' option." | It changes the code and publishes a new version at the same link. The data stays. |
| "Undo that." | It puts the previous version back. |

## What can be on Shed

Anything that runs in a web page: an HTML page, or a React component like a Claude artifact or a ChatGPT canvas. Shed adds React, Tailwind and the libraries the component imports.

- **Saved data works.** Things people type in (votes, names, rows in a tracker) are saved on Shed and everyone with access sees them, live. Claude artifacts that save data with `window.storage` work as they are: shared data is shared by everyone with access.
- **People who can only view can't save.** For a poll, form or sign-up sheet, share it with "can edit".
- **No secret keys and no AI inside the page.** A page can't call paid services that need a key, and artifacts that call Claude from inside the page won't do that on Shed.
- **Claude's built-in components.** Artifacts that import from `@/components/ui` (shadcn/ui) need those parts rewritten as plain elements first. Claude does this when you ask it to put the artifact on Shed.

## What the connection can do

When you click **Allow**, the chat app can, as you: publish and update your apps, share them and change who can open them, restore earlier versions, delete an app you ask it to delete, read your apps' data to answer questions, and add, change or remove entries when you ask. It follows each app's rules: it can't add to an anonymous survey, and it can't change entries you couldn't change yourself. It can't see your email, your password, or apps nobody shared with you.

See and disconnect your connections on [Connect AI apps](https://shedcloud.dev/connect). Disconnecting takes effect at once; the apps it published stay online.

## For developers

The connector is a remote [MCP](https://modelcontextprotocol.io) server at `/mcp` (Streamable HTTP). Shed is its own OAuth 2.1 authorization server: protected-resource and authorization-server metadata under `/.well-known/`, dynamic client registration at `/oauth/register`, client ID metadata documents, PKCE (S256), the `iss` response parameter, and rotating refresh tokens. Access tokens last an hour; refresh tokens sixty days. A self-hosted Shed serves the same connector at its own address.

Tools: `publish_app`, `share_app`, `list_apps`, `get_app`, `get_app_code`, `get_app_data`, `add_entries`, `update_entry`, `remove_entries`, `restore_version`, `delete_app`, `my_account`. Each carries `readOnlyHint` / `destructiveHint` annotations, so chat apps confirm the ones that change things.
