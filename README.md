# Cinema ticket watcher

Poll [VOX Cinemas](https://egy.voxcinemas.com) and [Scene Cinemas](https://district5.scenecinemas.com) for showtimes, then ping a [Discord webhook](https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks) the moment matching tickets appear.

Defaults are set up for **The Odyssey** IMAX at VOX City Centre Almaza and Scene District 5 (Cairo, August 2026). Every movie, cinema, date, experience filter, and Discord destination is configurable — no keys belong in the repo.

**Repo:** [github.com/Sherlemious/vox-ticket-watcher](https://github.com/Sherlemious/vox-ticket-watcher)

## Deploy with an AI coding agent

Paste this into [Cursor](https://cursor.com), [Claude Code](https://docs.anthropic.com/en/docs/claude-code), Codex, Copilot, or any repo-aware agent:

```text
Read AGENTS.md and deploy this cinema ticket watcher.
Ask me only for a Discord webhook URL (and movie/cinema/dates if I want something other than The Odyssey IMAX in Cairo).
Never commit secrets or .dev.vars.
Run npm test, npm run check, then npm run deploy with DISCORD_WEBHOOK_URL in the environment.
If the script prints JSON with ask_user, show me those questions and stop.
```

Agents should start at [AGENTS.md](AGENTS.md) ([llms.txt](llms.txt) indexes the same files). One-command deploy is `npm run deploy` after `wrangler login` and `vercel login`.

## How it works

VOX's site is a JavaScript app and blocks requests from [Cloudflare Workers](https://developers.cloudflare.com/workers/). The Worker therefore calls a tiny [Vercel](https://vercel.com/docs) relay. The relay fetches the showtime page (via the [Jina reader](https://jina.ai/reader) first, then VOX directly) and returns HTML/Markdown. A [Durable Object](https://developers.cloudflare.com/durable-objects/) keeps the poll schedule and remembers whether it already alerted.

```mermaid
flowchart LR
  DO["Cloudflare Worker\n+ Durable Object"] -->|poll| Relay["Vercel relay"]
  Relay --> Jina["Jina reader"]
  Relay --> VOX["VOX showtimes"]
  Relay --> Scene["Scene AJAX"]
  DO -->|webhook| Discord["Discord channel"]
```

The parser (`src/parse.js`) tags every booking with its experience (IMAX, GOLD, Standard, Premiere, …). Alerts only fire for experiences that match `EXPERIENCE_FILTER` (default: `imax`). GOLD / Standard / Premiere are still parsed so `/status` and the hourly heartbeat can show `N IMAX / M total [experiences]` instead of failing silently.

Priority dates are scanned every `POLL_SECONDS` (default 10s). The remaining dates rotate one per `FULL_SCAN_SECONDS` (default 60s) so the Jina reader is not rate-limited.

## Live demo

The original Cairo Odyssey watcher (read-only status):

- Watcher: [cool-truth-03e5.vox-odyssey-watcher.workers.dev](https://cool-truth-03e5.vox-odyssey-watcher.workers.dev)
- Status: [/status](https://cool-truth-03e5.vox-odyssey-watcher.workers.dev/status)
- Relay: [vercel-relay-mu-sooty.vercel.app](https://vercel-relay-mu-sooty.vercel.app)

That instance is wired to a private Discord channel. Deploy your own (below) if you want alerts in yours.

## Configure

Public settings live in [`wrangler.jsonc`](wrangler.jsonc) `vars` (they are visible in the Cloudflare dashboard — do not put secrets there). Copy [`.dev.vars.example`](.dev.vars.example) to `.dev.vars` for local development. Copy [`vercel-relay/.env.example`](vercel-relay/.env.example) when you deploy the relay.

### Secrets — never commit these

| Secret | Where | Docs |
| --- | --- | --- |
| `DISCORD_WEBHOOK_URL` | `npx wrangler secret put DISCORD_WEBHOOK_URL` | [Wrangler secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Discord webhooks](https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks) |
| `DISCORD_USER_ID` | optional Wrangler secret or var | ping this user only on a real ticket drop. Enable Developer Mode in Discord, right-click your name → Copy User ID |
| `CONTROL_TOKEN` | optional Wrangler secret | if set, `/start`, `/stop`, and `/test` require `?token=...` or `Authorization: Bearer ...` |

Create a webhook in Discord: **Server Settings → Integrations → Webhooks → New Webhook**, then copy the URL. Do not paste it into `wrangler.jsonc` or this README.

### Watcher variables (`wrangler.jsonc`)

| Variable | Default | What it does |
| --- | --- | --- |
| `MOVIE_TITLE` | `The Odyssey` | Name used in Discord messages |
| `WATCHER_INSTANCE` | `the-odyssey-almaza` | Durable Object instance name (change this when you watch a different film so state does not collide) |
| `VOX_ENABLED` | `true` | Set `false` to skip VOX |
| `VOX_ORIGIN` | `https://egy.voxcinemas.com` | VOX country site ([Egypt](https://egy.voxcinemas.com), or another VOX TLD) |
| `VOX_MOVIE_SLUG` | `the-odyssey` | `m=` query on the [showtimes URL](https://egy.voxcinemas.com/showtimes) |
| `VOX_CINEMA_SLUG` | `city-centre-almaza` | `c=` query — City Centre Almaza |
| `VOX_CINEMA_LABEL` | `VOX - City Centre Almaza` | Label in alerts |
| `SCENE_ENABLED` | `true` | Set `false` to skip Scene |
| `SCENE_LISTING_URL` | [District 5 Odyssey page](https://district5.scenecinemas.com/movie-details/the-odyssey.html) | Scene movie-details URL |
| `SCENE_CINEMA_LABEL` | `Scene Cinemas - District 5` | Label in alerts |
| `WATCH_DATES` | `20260814,…,20260820` | YYYYMMDD dates to scan |
| `PRIORITY_DATES` | `20260818,20260819` | Dates polled every tick |
| `EXPERIENCE_FILTER` | `imax` | `imax`, `gold,imax`, or `*` / `all` for every experience |
| `STOP_AFTER_ALERT` | `true` | Stop after the first matching drop |
| `POLL_SECONDS` | `10` | Priority-date interval |
| `FULL_SCAN_SECONDS` | `60` | How often a secondary date is rotated in |
| `HEARTBEAT_SECONDS` | `3600` | Discord “still alive” ping |
| `DISCORD_BOT_NAME` | `Cinema Ticket Watcher` | Webhook username |
| `RELAY_URL` | *(you must set this)* | Production URL of your Vercel relay |

The same movie/cinema values must be set on the relay (next section) or the Worker will ask for a page the relay is not allowed to fetch.

### Relay variables (Vercel env)

Set these in the Vercel project: **Settings → Environment Variables**, or a local `vercel-relay/.env`.

| Variable | Default |
| --- | --- |
| `VOX_ORIGIN` | `https://egy.voxcinemas.com` |
| `VOX_MOVIE` | `the-odyssey` |
| `VOX_CINEMA` | `city-centre-almaza` |
| `SCENE_ORIGIN` | `https://district5.scenecinemas.com` |
| `SCENE_MOVIE_PATH` | `/movie-details/the-odyssey.html` |

The relay only fetches those two listing pages. It is not an open proxy.

## Deploy your own

If an agent is doing this for you, prefer `npm run deploy` (see [AGENTS.md](AGENTS.md)). Manual steps:

You need a [Cloudflare account](https://dash.cloudflare.com/sign-up) (Workers free plan is enough), a [Vercel account](https://vercel.com/signup), and a Discord server you can add a webhook to.

### 1. Clone

```powershell
git clone https://github.com/Sherlemious/vox-ticket-watcher.git
cd vox-ticket-watcher
npm install
```

### 2. Vercel relay

```powershell
cd vercel-relay
npm install
npm exec vercel -- login
npm exec vercel -- env add VOX_MOVIE
npm exec vercel -- env add VOX_CINEMA
npm exec vercel -- deploy --prod --yes
```

Copy the production URL (for example `https://your-project.vercel.app`). Put it in `wrangler.jsonc` as `RELAY_URL`.

### 3. Cloudflare Worker

Edit `wrangler.jsonc`: movie, cinema, dates, `EXPERIENCE_FILTER`, and `RELAY_URL`. Then:

```powershell
cd ..
npx wrangler login
npx wrangler secret put DISCORD_WEBHOOK_URL
npx wrangler deploy
```

Optional:

```powershell
npx wrangler secret put DISCORD_USER_ID
npx wrangler secret put CONTROL_TOKEN
```

### 4. Start watching

Open `https://<your-worker>.workers.dev/start`. You should get a Discord test message. Check `/status` if you do not.

| Route | Purpose |
| --- | --- |
| `/` | Short help text |
| `/start` | Enable monitoring and send a startup ping |
| `/status` | Config (no secrets) + last scan / errors |
| `/test` | Send a Discord test |
| `/stop` | Disable monitoring |

If `CONTROL_TOKEN` is set, call `/start?token=...` (and the same for `/stop` and `/test`).

## Watch a different movie

1. Open the film on [egy.voxcinemas.com](https://egy.voxcinemas.com) and copy the showtimes URL: `/showtimes/<cinema-slug>/<movie-slug>`.
2. Set `VOX_CINEMA_SLUG`, `VOX_MOVIE_SLUG`, `MOVIE_TITLE`, and `WATCH_DATES` in `wrangler.jsonc`.
3. Set the matching `VOX_CINEMA` / `VOX_MOVIE` on the Vercel relay.
4. For Scene, copy the `movie-details/....html` path into `SCENE_LISTING_URL` and `SCENE_MOVIE_PATH`. Set `SCENE_ENABLED` to `false` if you only care about VOX.
5. Change `WATCHER_INSTANCE` so the Durable Object starts clean.
6. Redeploy both sides.

To alert on GOLD as well as IMAX: `"EXPERIENCE_FILTER": "imax,gold"`. To alert on everything: `"EXPERIENCE_FILTER": "*"`.

## Develop locally

```powershell
copy .dev.vars.example .dev.vars
# edit .dev.vars — webhook + relay URL
npm test
cd vercel-relay
npm test
cd ..
npx wrangler dev
```

Parser tests use saved VOX Markdown / Scene HTML fixtures in `src/parse.test.js`. They do not need the network.

## Project layout

| Path | Role |
| --- | --- |
| `AGENTS.md` | Deploy playbook for coding agents |
| `scripts/deploy.mjs` | One-command Vercel + Worker deploy |
| `src/index.js` | Worker + Durable Object |
| `src/config.js` | Env → settings |
| `src/parse.js` | VOX / Scene showtime parsers |
| `vercel-relay/` | Vercel functions that fetch cinema pages |
| `relay/` | Optional Deno fetch relay (VOX only) |

## Links

- [VOX Egypt showtimes](https://egy.voxcinemas.com/showtimes)
- [VOX City Centre Almaza · The Odyssey](https://egy.voxcinemas.com/showtimes/city-centre-almaza/the-odyssey)
- [Scene Cinemas District 5 · The Odyssey](https://district5.scenecinemas.com/movie-details/the-odyssey.html)
- [Cloudflare Workers](https://developers.cloudflare.com/workers/)
- [Durable Objects](https://developers.cloudflare.com/durable-objects/)
- [Wrangler](https://developers.cloudflare.com/workers/wrangler/) · [vars](https://developers.cloudflare.com/workers/wrangler/configuration/#plain-text-bindings) · [secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Vercel deployments](https://vercel.com/docs/deployments/overview) · [environment variables](https://vercel.com/docs/environment-variables)
- [Jina reader](https://jina.ai/reader)
- [Discord intro to webhooks](https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks)

## License

[MIT](LICENSE)
