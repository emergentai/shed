---
title: Troubleshooting
description: Common problems and their fixes.
---

## Signing in

**No email?** Check spam. Links last 15 minutes. On your own server, check `RESEND_API_KEY` and that the `SHED_EMAIL_FROM` domain is verified.

**"Invite-only"?** Ask someone to share an app with you, or ask the server's admin.

**Terminal still waiting?** Choose **Approve terminal** on the page, then run any `shed` command.

**Wrong email?** Sign out, then use the address the app was shared with.

## Deploying

**"Is taken"?** Add `--name my-app-2`.

**"Only owners can deploy"?** Ask the owner, or deploy a copy with `--name`.

**Change not showing?** Reload. With a build step, build first and deploy the output.

**File missing?** Paths are case-sensitive, and dotfiles are skipped.

## In the app

**"Sign in to use this app"?** Call `shed.login()`, or reload.

**403 on writes?** The person is a viewer. Make them an editor.

**No live updates?** On your own server, stop your proxy buffering `/_shed/events`.

**`shed` is not defined?** Put `<script src="/_shed/sdk.js"></script>` before your code.

**Works on your computer, not on Shed?** Test with `npx shedcloud serve --dev`.

Still stuck? [Open an issue](https://github.com/emergentai/shed/issues/new). Leave out any tokens.
