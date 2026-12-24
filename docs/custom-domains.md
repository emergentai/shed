---
title: Custom domains (beta)
description: Open your Shed app at your own address, like example.com or www.example.com, with HTTPS set up for you. Beta, switched on account by account.
---

A custom domain lets people open your app at an address you own, such as `www.example.com`, instead of `my-app.shedcloud.app`. Once it is live it is your app's address: the Shed address sends people there, and search engines treat your domain as the real one. This is a **beta**: it works, but expect rough edges, and tell us what you hit.

Custom domains are switched on account by account while they are rolled out. If you don't see **Custom domain** under your app's **Settings**, it isn't on for your account yet. Only an app's owners can see it and change it.

You need a domain you've already bought, and access to where its DNS is managed (usually the company you bought it from).

## Set one up

1. Open your app in Shed, go to **Settings**, and under **Custom domain** enter your domain. Or from a terminal: `shed domain add my-app www.example.com`.
2. Shed shows the DNS records to add. Add them where you manage your domain's DNS:
   - **A TXT record** called `_shed-verify.<your domain>`. This proves the domain is yours.
   - For a name with something in front, like `www.example.com` or `app.example.com`: **a CNAME** pointing at the address Shed shows.
   - For a bare domain, like `example.com`: **A and AAAA records** with the addresses Shed shows. (Many providers don't allow a CNAME on a bare domain.)
3. Wait. DNS changes can take a few minutes, sometimes a few hours. Shed checks every minute at first. **Check now** (or `shed domain check my-app www.example.com`) looks straight away.
4. The status goes **Waiting for DNS** → **Setting up HTTPS** → **Live**. When it's live, your app opens at the new address over HTTPS. The certificate renews on its own.

If the domain isn't verified within a week, Shed stops trying. Remove it and add it again to start over.

## It becomes your app's address

When a domain is live:

- Your app's `…shedcloud.app` address sends visitors to the same page on your domain, with a permanent redirect (`301`). Search engines move to your domain.
- Each page of your app carries a `<link rel="canonical">` for your domain. If a page already has its own canonical tag, yours is kept.
- Your app's `/llms.txt` and, if you use it, your Google Tag Manager ID work on your domain as they did on the Shed address.
- What stays on the Shed address: the parts the page itself talks to (`/_shed/…`, the SDK, the database and sign-in). Links and embeds that used them keep working.

## One name and its twin

An app can have two domains: a name and its twin, such as `example.com` and `www.example.com`. The one you add first is the main address, and the other one sends people to it.

## Signing in

If your app asks people to sign in, they sign in on your domain and stay signed in there. Signing in at your domain and at the Shed address are separate: someone who signed in at one is asked again at the other. Since the Shed address now sends people to your domain, in practice they only meet your domain.

## Taking it off

**Remove** next to the domain (or `shed domain rm my-app www.example.com`). It stops opening your app right away, the Shed address stops redirecting once no domain is live, and you can delete the DNS records. Deleting the app removes its domains too.

If custom domains are switched off for your account later, domains that are already live keep working and you can still remove them. You can't add new ones, and one still waiting for DNS stops until it's switched on again.

## Good to know

- A domain can belong to one app at a time. If it's already connected to someone else's app, you'll need them to remove it, or to take away their verification record.
- Up to 2 domains per app, and 10 per person.
- If you keep your domain behind a proxy such as Cloudflare, switch the proxy off (DNS only) while Shed sets up HTTPS.
- Not included yet: buying domains, wildcard domains, and making the custom domain the only address (the Shed address always redirects, it isn't removed).

## Running your own Shed

Custom domains need a way to get a certificate for each domain, and the `custom_domains` flag switched on for the people who may use it (admin page, **Flags** tab). Settings are in [Self-host](self-host.md).

**On Fly**, Shed asks Fly for a Let's Encrypt certificate per domain (the Machines API, `…/apps/<app>/certificates`). Create a token for the app, set it as a secret named `FLY_API_TOKEN` with the whole value (`FlyV1 fm2_…`, space included), and redeploy:

```
fly tokens create deploy -a <your-app>
fly secrets set FLY_API_TOKEN="FlyV1 fm2_..." -a <your-app>
fly ips list -a <your-app>      # the addresses for SHED_DOMAIN_IPS
```

Shed sends a token that starts with `FlyV1 ` exactly as it is in the `Authorization` header, and any other token as `Bearer <token>`. If Fly answers 401 or 403, set `FLY_API_AUTH` to `raw` or `bearer` to force the other form. If the deploy token can't manage certificates, create an org token (`fly tokens create org`) instead. Without a token, custom domains stay off, and the settings box says so.

**What customers point their CNAME at** is `SHED_DOMAIN_TARGET`: by default `<your-app>.fly.dev`, but it can be any name that resolves to the app's addresses, such as a dedicated `domains.example.com` you control (itself a CNAME to the `fly.dev` name). Set it in the `[env]` section of your `fly.toml` (it isn't a secret; see `deploy/fly.example.toml`) and redeploy. It is read when Shed starts, and shown to customers in the records they are asked to add.

Why a name of your own: customers' DNS is theirs and you can't change it, but your own record is yours. If you move Shed to another host or provider later, you change that one record and every customer's `www` name follows, with nothing for them to do. Pointing them at `<app>.fly.dev` ties every customer to Fly's name. What you can't move without customers' help: bare domains (`example.com`), because their A and AAAA records hold the addresses themselves (a provider that offers ALIAS or ANAME records can point those at the target name instead), and certificates, which Fly issues per domain, so on another host they are issued again there (Shed's database, including each domain's verification, moves with it). Pick the name once and keep it, and don't make it a name that is ever proxied or moved separately from the app.

**Elsewhere**, put a proxy that gets certificates on demand in front (Caddy's on-demand TLS, for example), and set `SHED_CUSTOM_DOMAINS=on`, `SHED_DOMAIN_TARGET` and `SHED_DOMAIN_IPS`.
