---
title: Search, AI and analytics
description: Tell AI assistants what your app is with llms.txt, and measure visits with your own Google Tag Manager.
---

Two settings on your app's **Settings** page help people and AI assistants find your app, and help you see who uses it. Only the app's owners can see or change them.

## llms.txt

`llms.txt` is a short text file at the address of your app, like `https://my-app.shedcloud.app/llms.txt`. AI assistants and search tools read it to learn what the app is, who it is for and what is on it.

It is served only when the app is open to **Anyone with the link** (see [Sharing](sharing.md)). A private app returns the normal sign-in page.

There are two ways to set it:

- **In Shed:** open the app, then **Settings**, then **llms.txt**, write the text and save. It can be up to 20 KB. Clear it and save to remove it.
- **In your app's folder:** deploy a file called `llms.txt` with your app.

If you set it in Settings, that text is served and the file in your folder is ignored. If you clear it, the file in your folder is served again.

### Ask your AI

In Claude or ChatGPT, with Shed connected, say:

```text
Write an llms.txt for my "lunch-poll" app and save it in its settings.
```

A good one is a title, one line on what the app is, then a few lines on who it is for and what it does:

```text
# Lunch poll

> A weekly poll where the team picks where to eat.

Used by the Acme office. Anyone with the link can vote once per week. Results show on the home page.
```

## Google Tag Manager

Put your own [Google Tag Manager](https://tagmanager.google.com/) container on your app, to measure visits, run ads or add other tags you manage there.

:::note
Google Tag Manager is being rolled out step by step. If you don't see the **Google Tag Manager ID** box under Settings, it isn't switched on for your account yet.
:::

Paste your container ID, like `GTM-ABC1234`, into **Settings**, then **Google Tag Manager ID**, and save. Shed adds Google's standard snippet to every page of your app. Clear the box to remove it. It never goes on Shed's own pages.

**You are responsible for asking your visitors for consent** where the law requires it. Shed doesn't show a consent banner. Google Tag Manager's Consent Mode, set up in your own container, is the usual way.
