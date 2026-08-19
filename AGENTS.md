# Agent instructions

You are deploying **vox-ticket-watcher**: a Cloudflare Worker that polls VOX/Scene showtimes and pings Discord.

Read this file before editing or deploying. Humans: see [README.md](README.md).

## Default user prompt

If the user says “deploy this” and gives no extra config, deploy **The Odyssey IMAX** defaults already in `wrangler.jsonc`. Ask only for secrets.

## Never

- Never write `DISCORD_WEBHOOK_URL`, `DISCORD_USER_ID`, or `CONTROL_TOKEN` into `wrangler.jsonc`, README, git, screenshots, or chat logs.
- Never commit `.dev.vars`, `.env`, `.vercel/`, or `.wrangler/`.
- Never force-push.
- Never change `wrangler.jsonc` `"name"` unless the user wants a new Worker (changing it deploys a *new* workers.dev hostname).
- Never treat the Vercel relay as an open proxy; keep it locked to the configured movie/cinema.

## Ask the user for (only these)

1. **Required:** Discord webhook URL (Server Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL).
2. **Optional:** Discord user ID to mention on a real drop (Developer Mode → Copy User ID).
3. **Optional:** movie / cinema / dates / experience (`imax`, `gold,imax`, or `*`) if they are not watching The Odyssey in Cairo.
4. **If a CLI login fails:** tell them to run the printed `wrangler login` / `vercel login` command in a terminal, then continue.

Do not ask for Cloudflare/Vercel API tokens if `npx wrangler login` and `npx vercel login` work.

## Deploy (preferred)

From the repo root. Windows PowerShell and Unix both work.

```bash
npm install
npm test
npm run check
```

Set the webhook in the environment (shell only, not a file in git):

```bash
# Unix
export DISCORD_WEBHOOK_URL='https://discord.com/api/webhooks/...'

# PowerShell
$env:DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/...'
```

Then:

```bash
npm run deploy
```

`scripts/deploy.mjs` will:

1. Fail with **JSON** (`ok: false`, `need`, `ask_user`) if a login or secret is missing — show `ask_user` to the human and stop.
2. `npm install` if needed.
3. Deploy `vercel-relay/` with movie/cinema env copied from `wrangler.jsonc`.
4. Write the production `*.vercel.app` URL into `wrangler.jsonc` `RELAY_URL` (this URL is public, not a secret).
5. `wrangler secret put DISCORD_WEBHOOK_URL` via stdin.
6. `wrangler deploy`.
7. Print JSON with `workerUrl`, `startUrl`, `statusUrl`.

Then open `startUrl` (or `/start?token=...` if `CONTROL_TOKEN` is set). Confirm Discord got the startup message. Fetch `statusUrl` and check `config.relayConfigured` and `config.discordConfigured` are true.

### If `npm run deploy` JSON-fails

| `need` | What you do |
| --- | --- |
| `DISCORD_WEBHOOK_URL` | Ask the user. Put it in the env var, never in git. |
| `cloudflare_login` | Ask them to run `npx wrangler login`, then re-run `npm run deploy`. |
| `vercel_login` | Ask them to run `npx vercel login` in `vercel-relay`, then re-run. |

Dry-run (no network deploy): `node scripts/deploy.mjs --dry-run`

## Manual deploy (only if the script cannot run)

1. Edit public vars in `wrangler.jsonc` (`MOVIE_TITLE`, slugs, `WATCH_DATES`, `EXPERIENCE_FILTER`, …).
2. `cd vercel-relay && npx vercel login && npx vercel deploy --prod --yes`
3. Put the `*.vercel.app` URL in `wrangler.jsonc` `RELAY_URL`.
4. `npx wrangler login`
5. Pipe the webhook: `npx wrangler secret put DISCORD_WEBHOOK_URL` (stdin = URL + newline).
6. `npx wrangler deploy`
7. Hit `/start` on the workers.dev URL.

Relay env must match the Worker: `VOX_MOVIE` = `VOX_MOVIE_SLUG`, `VOX_CINEMA` = `VOX_CINEMA_SLUG`, `SCENE_MOVIE_PATH` = pathname of `SCENE_LISTING_URL`.

## Config map

| User intent | Files |
| --- | --- |
| Movie, cinema, dates, IMAX vs GOLD | `wrangler.jsonc` `vars` |
| Discord webhook | env `DISCORD_WEBHOOK_URL` → Wrangler **secret** |
| Local Worker dev | copy `.dev.vars.example` → `.dev.vars` (gitignored) |
| Relay-only movie/cinema | `vercel-relay/.env` (gitignored) or Vercel env |

Do not add new cinemas by opening the relay to arbitrary URLs.

## Verify

```bash
npm test
npm run check
```

Parser tests are offline. After deploy, `/status` must not show a placeholder `RELAY_URL`. A Discord test message means the secret worked.

## Layout

- `src/index.js` — Worker + Durable Object
- `src/config.js` — env → settings
- `src/parse.js` — showtime parsers
- `vercel-relay/` — fetch VOX/Scene (VOX blocks Cloudflare)
- `scripts/deploy.mjs` — one-command deploy
- `relay/` — optional Deno relay; do not deploy unless asked
