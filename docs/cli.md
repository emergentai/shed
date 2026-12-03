# CLI reference

The CLI deploys and shares apps from your terminal. Run any command as `npx shedcloud <command>`, or as `shed <command>` after `npm i -g shedcloud`. It needs Node 22.13 or later.

## Commands

| Command | What it does |
|---|---|
| `shed login [--server URL] [--email you@company.com]` | Sign in. Open the emailed link, check the code matches the one in your terminal, and approve. |
| `shed init [folder]` | Write a starter app: a shared notes list that uses every part of the SDK. |
| `shed deploy [folder] [--name app]` | Deploy a folder with an `index.html` and print the app's address. |
| `shed ls` | The apps you can open. |
| `shed info <app>` | An app's address, sharing, versions and record count. |
| `shed share <app> [options]` | Change who can open an app. See below. |
| `shed rollback <app> <version>` | Serve an earlier version, such as `v2`. Data is kept. |
| `shed rm <app> --yes` | Delete an app, its versions and its data. Only the app's creator can. |
| `shed whoami` | Who you're signed in as, and on which server. |
| `shed logout` | Forget the saved sign-in. |
| `shed mcp` | Run as an MCP server, so agents can deploy and share. |

## Deploying

`shed deploy` uploads every file in the folder except dotfiles, `node_modules`, `.git` and similar folders. The app's name is saved in `shed.json` in the folder, so later deploys update the same app. Every deploy is kept as a new version.

A deploy can be up to 50 MB and 2,000 files. Only the app's owners can deploy to it.

## Sharing

```sh
shed share standup --add sam@example.com         # can view
shed share standup --add lee@example.com:editor  # can edit
shed share standup --remove sam@example.com
shed share standup --org editor                  # your company can edit
shed share standup --public viewer               # anyone with the link can view
```

| Option | Values |
|---|---|
| `--add email[:role]` | `viewer` (the default), `editor` or `owner`. Repeat it to add several people. |
| `--remove email` | Take someone's direct access away. |
| `--org` | `none`, `viewer` or `editor`, for everyone with an email at your company's domain. |
| `--public` | `none`, `viewer` or `editor`, for anyone with the link, signed in or not. |

Shed doesn't email the people you add. Send them the app's address yourself.

## Agents

```sh
claude mcp add shed -- npx shedcloud mcp
```

The MCP server exposes `shed_deploy`, `shed_share`, `shed_list`, `shed_info` and `shed_init`, and its instructions teach the agent the SDK. It uses the same sign-in as the CLI, so run `shed login` first.

## Where the sign-in is kept

`shed login` saves the server and a token in `~/.shed/config.json`, readable only by you. Set `SHED_CONFIG` to keep it elsewhere, or set `SHED_SERVER` and `SHED_TOKEN` to override it, for example in CI.
