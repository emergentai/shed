---
title: Use it from your agent
description: Add Shed to Claude Code, Cursor or any MCP client, and the agent that builds a tool can also deploy it and share it with your team.
---

Shed ships an [MCP](https://modelcontextprotocol.io) server inside the same `shedcloud` package. Once it's added, your agent can deploy a folder, share the app, and check what's live, and it already knows how to write apps that use the SDK.

## Set it up

Sign in once from your terminal, because the MCP server uses the same saved sign-in as the CLI:

```sh
$ npx shedcloud login --server https://shed.example.com
```

Then add the server to your agent:

```sh tab="Claude Code"
$ claude mcp add shed -- npx shedcloud mcp
```

```json tab="Cursor" title="~/.cursor/mcp.json"
{
  "mcpServers": {
    "shed": { "command": "npx", "args": ["shedcloud", "mcp"] }
  }
}
```

```json tab="Claude Desktop" title="claude_desktop_config.json"
{
  "mcpServers": {
    "shed": { "command": "npx", "args": ["shedcloud", "mcp"] }
  }
}
```

```text tab="Other clients"
Command:   npx
Arguments: shedcloud mcp
Transport: stdio
```

Restart the agent if it was already running, and check that it lists the `shed_` tools.

## Ask for a tool

Describe what you want, who it's for, and that it should go on Shed:

```text
Build a retro board for the design team: columns for went well, didn't, and
try next; anyone can add a card and vote. Put it on Shed and share it with
everyone at our company as editors.
```

A typical run looks like this:

1. The agent writes `retro/index.html`, using `shed.me()`, `shed.db()` and `subscribe()` from the SDK. The server's instructions teach it the SDK and the kit.
2. It calls `shed_deploy` with the folder and gets back the address.
3. It calls `shed_share` with `org_role: "editor"`.
4. It tells you the link, and that Shed doesn't email anyone, so you send the link yourself.

Ask for changes the same way. Deploying the same folder again updates the same app as a new version.

:::tip
**Review what it shares.** The agent can only do what your sign-in can do, but it acts as you. Shed warns, in the tool's result, when someone outside your company becomes an owner or an app becomes editable by anyone with the link, and tells the agent to pass that on.
:::

## Tools

| Tool | What it does | Arguments |
|---|---|---|
| `shed_deploy` | Deploy a folder that has an `index.html`. Returns the address and who can open it. | `folder` (absolute path, required), `name` (optional app name) |
| `shed_share` | Change who can open an app. | `app` (required), `add` (list of `{ email, role }`, role defaults to `viewer`), `remove` (list of emails), `org_role`, `public_role` (`none`, `viewer` or `editor`) |
| `shed_list` | The apps you can open, with version, role and address. | none |
| `shed_info` | An app's sharing, versions and record count. | `app` |
| `shed_init` | Write the starter app into a folder. | `folder` |

The MCP server has no tool to roll back or delete. Do those from the [CLI](cli.md) yourself.

## Troubleshooting

- **"Not signed in to a Shed yet" or "Sign in first"**: run `npx shedcloud login --server …` in a terminal, then retry. The agent can't do the sign-in for you, because it needs your email.
- **The tools don't show up**: check that `npx shedcloud mcp` starts without errors in a terminal (it waits silently for input; press Ctrl+C to stop it), and that your agent's config points at it.
- **"is taken"**: someone else already has an app with that name. Ask the agent to deploy with a different `name`.
