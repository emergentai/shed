---
title: Use it from Claude or ChatGPT
description: Connect once, then say "put this on Shed".
---

## Connect Claude

Works on every plan. On a phone, set it up in the browser first.

1. Open [Shed Cloud in Claude's directory](https://claude.ai/plugins/id/plugin_01Hyfv3NtspGLq3R1UtMN8qf) and click **Add**.
2. Sign in and click **Allow**.
3. Say **"Put this on Shed."**

**Your own Shed, or can't add it?** In [Claude's connectors](https://claude.ai/customize/connectors), choose **+ Add → Add custom connector** and paste:

```text
https://shedcloud.dev/mcp
```

On Team or Enterprise, an owner adds it first under **Organization settings**.

## Connect ChatGPT

1. Open [Shed Cloud in ChatGPT's directory](https://chatgpt.com/plugins/plugin_asdk_app_6b17ad45f8bc8191a2642b9e584f7745) and click **Install plugin**.
2. Sign in and click **Allow**.
3. Say **"@Shed, put this online."**

**By address** (Business, Enterprise and Edu only): turn on **Settings → Apps → Advanced settings → Developer mode**, choose **Create**, paste the address above and pick **OAuth**. An admin may need to allow it.

## Other AI apps

Add `https://shedcloud.dev/mcp` as a remote MCP server.

## What to say

| You say | What happens |
| --- | --- |
| "Put this on Shed." | You get a private link. |
| "Share it with sam@acme.com. They can edit." | Sam gets an invite. |
| "Put this in our team." | Your team can open and edit it. |
| "Who signed up, per team?" | An exact answer from the database. |
| "Add these 20 names." | They appear for everyone, live. |
| "Make it green." | New version, same link, same data. |
| "Undo that." | The last version, or the data, comes back. Data changes are kept 30 days. |
| "Sam says it's broken." | It reads the errors visitors hit, and fixes them. |
| "Copy https://demo.shedcloud.app/lunch/ for me." | Your own copy, without the data. |

## What works

- HTML pages and React components, with Tailwind and shadcn/ui.
- Claude's `window.storage`, shared live.
- Not secret keys, and not `window.claude`.

People need "can edit" to fill in a form or vote.

## Move an app here

Use [Move to Shed](https://shedcloud.dev/migrate). Uploaded files can't come over yet.

## What it can do

As you, it can publish, share and delete apps, and read, add, change or remove their entries. It follows each app's rules. It can't see your inbox, your password or apps you can't open.

[Disconnect](https://shedcloud.dev/connect) any time. Your apps stay online.

## For developers

A remote [MCP](https://modelcontextprotocol.io) server at `/mcp` (Streamable HTTP), with OAuth 2.1, PKCE (S256) and dynamic client registration. Access tokens last an hour, refresh tokens sixty days.

- **Apps:** `publish_app`, `update_app`, `copy_app`, `list_apps`, `get_app`, `get_app_code`, `restore_version`, `delete_app`, `change_app_settings`, `app_problems`
- **Sharing:** `share_app`, `my_account`
- **Data:** `get_app_data`, `query_app_data`, `add_entries`, `update_entry`, `remove_entries`, `app_data_changes`, `undo_data_changes`

Tools that replace or remove anything are marked destructive, so chat apps may ask first.
