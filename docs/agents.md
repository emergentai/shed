---
title: Use it from your agent
description: Let your coding agent deploy and share.
---

## One sentence

```text
Put this on Shed so I can share it. Follow https://shedcloud.dev/start.md
```

You click one email. Your agent does the rest. Self-hosting? Use your own server's `/start.md`.

## Make it permanent

```sh tab="Claude Code"
$ claude mcp add shed -- npx -y shedcloud@latest mcp
$ mkdir -p ~/.claude/skills/shed && curl -fsSL https://shedcloud.dev/skill.md -o ~/.claude/skills/shed/SKILL.md
```

```json tab="Cursor" title="~/.cursor/mcp.json"
{
  "mcpServers": {
    "shed": { "command": "npx", "args": ["-y", "shedcloud@latest", "mcp"] }
  }
}
```

```json tab="Claude Desktop" title="claude_desktop_config.json"
{
  "mcpServers": {
    "shed": { "command": "npx", "args": ["-y", "shedcloud@latest", "mcp"] }
  }
}
```

```text tab="Other clients"
Command:   npx
Arguments: -y shedcloud@latest mcp
Transport: stdio
```

Restart the agent. On your own Shed, first run `npx shedcloud login --server https://shed.yourcompany.com`.

## Ask

```text
Build a retro board for the design team. Put it on Shed and share it
with everyone at our company as editors.
```

:::tip
Your agent acts as you. Check who it shares with.
:::

## Tools

| Tool | Does | Arguments |
|---|---|---|
| `shed_login` | Emails a sign-in link | `email`, `server` |
| `shed_whoami` | Account, plan and teams | |
| `shed_deploy` | Deploys a folder | `folder` (absolute), `name`, `team` |
| `shed_share` | Changes access | `app`, `add`, `remove`, `invite`, `org_role`, `public_role` |
| `shed_list` | Your apps | |
| `shed_info` | Access and versions | `app` |
| `shed_data` | Reads entries | `app`, `collection` |
| `shed_add_entries` | Adds entries | `app`, `collection`, `records` or `file` |
| `shed_update_entry` | Changes an entry | `app`, `collection`, `id`, `fields` |
| `shed_remove_entries` | Removes entries (owners) | `app`, `collection`, `ids` |
| `shed_init` | Writes a starter app | `folder` |
| `shed_delete` | Deletes an app for good | `app`, `confirm` |

To roll back, use the [CLI](cli.md).

## Stuck?

- **Sign-in is waiting:** choose **Approve terminal** in the email, then tell the agent.
- **No tools:** run `npx shedcloud mcp` and look for errors.
- **"is taken":** pick another `name`.
