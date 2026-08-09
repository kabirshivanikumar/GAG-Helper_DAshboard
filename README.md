# Dashboard (deploy this on Vercel)

This is just a static site (HTML/CSS/JS) — no build step. It talks to your
bot over the internet, so the bot can keep running wherever it's hosted
(Katabump, etc.) and stay live/updating while this UI lives on Vercel.

## Setup (2 steps)

### 1. Point it at your bot
Open `config.js` and paste your bot's public URL:

```js
window.API_BASE = "https://your-bot-host.example.com";
```

### 2. Point your bot at this dashboard
In the **bot's** `.env`, set `DASHBOARD_URL` to whatever URL Vercel gives
this project (e.g. `https://your-dashboard.vercel.app`). That's it — one
variable on each side, pointing at the other.

## Deploy

- Push this `dashboard` folder to a GitHub repo (or just this folder as its
  own repo) and import it in [Vercel](https://vercel.com/new) — it auto-detects
  a static site, no framework/build settings needed.
- Or install the Vercel CLI and run `vercel` from inside this folder.

After deploying, update `config.js` with the real bot URL (if you didn't
already know it) and redeploy — or just edit it before your first deploy.

## Notes
- Login still goes through your bot's `DASHBOARD_PASSWORD` — this site has
  no logic of its own beyond calling the bot's API.
- If login seems to "not stick" (you get logged out immediately), double
  check `DASHBOARD_URL` on the bot matches this site's URL exactly (protocol
  + domain, no trailing slash), and that your bot host serves HTTPS —
  cross-site cookies require it.
