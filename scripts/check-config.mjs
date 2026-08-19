#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  PLACEHOLDER_RELAY,
  ROOT,
  WRANGLER_PATH,
  isPlaceholderRelay,
  isYyyymmdd,
  readWatcherVars,
  splitDates,
} from "./config-file.mjs";

const requireRelay = process.argv.includes("--require-relay");
const source = readFileSync(WRANGLER_PATH, "utf8");
const vars = readWatcherVars(source);
const errors = [];
const warnings = [];
const ask_user = [];

if (/discord(?:app)?\.com\/api\/webhooks\/\d+/i.test(source)) {
  errors.push(
    "DISCORD_WEBHOOK_URL looks hardcoded in wrangler.jsonc. Remove it and use `npx wrangler secret put DISCORD_WEBHOOK_URL`.",
  );
}

const dates = splitDates(vars.WATCH_DATES);
if (dates.length === 0) {
  errors.push("WATCH_DATES is empty. Set YYYYMMDD dates in wrangler.jsonc.");
  ask_user.push("Which dates should be watched? Format YYYYMMDD, comma-separated.");
} else {
  const invalid = dates.filter((date) => !isYyyymmdd(date));
  if (invalid.length) {
    errors.push(`WATCH_DATES contains invalid dates: ${invalid.join(", ")}`);
  }
}

const priority = splitDates(vars.PRIORITY_DATES);
const missingPriority = priority.filter((date) => !dates.includes(date));
if (missingPriority.length) {
  warnings.push(
    `PRIORITY_DATES not in WATCH_DATES will be ignored: ${missingPriority.join(", ")}`,
  );
}

if (!vars.VOX_MOVIE_SLUG || !vars.VOX_CINEMA_SLUG) {
  errors.push("VOX_MOVIE_SLUG and VOX_CINEMA_SLUG are required.");
}

if (vars.SCENE_ENABLED !== "false" && !vars.SCENE_LISTING_URL) {
  errors.push("SCENE_LISTING_URL is required unless SCENE_ENABLED is false.");
}

if (isPlaceholderRelay(vars.RELAY_URL)) {
  const message = `RELAY_URL is still ${PLACEHOLDER_RELAY}. Deploy vercel-relay first, then set the production URL.`;
  if (requireRelay) errors.push(message);
  else warnings.push(message);
}

const result = {
  ok: errors.length === 0,
  wrangler: WRANGLER_PATH,
  vars: {
    name: vars.name,
    MOVIE_TITLE: vars.MOVIE_TITLE,
    VOX_MOVIE_SLUG: vars.VOX_MOVIE_SLUG,
    VOX_CINEMA_SLUG: vars.VOX_CINEMA_SLUG,
    SCENE_ENABLED: vars.SCENE_ENABLED,
    EXPERIENCE_FILTER: vars.EXPERIENCE_FILTER,
    WATCH_DATES: dates,
    PRIORITY_DATES: priority,
    RELAY_URL: vars.RELAY_URL,
    relayConfigured: !isPlaceholderRelay(vars.RELAY_URL),
  },
  errors,
  warnings,
  ask_user,
  next: errors.length
    ? "Fix wrangler.jsonc, then re-run `npm run check`."
    : requireRelay || !isPlaceholderRelay(vars.RELAY_URL)
      ? "Set DISCORD_WEBHOOK_URL and run `npm run deploy`."
      : "Run `npm run deploy` (it deploys the Vercel relay, writes RELAY_URL, then deploys the Worker).",
};

console.log(JSON.stringify(result, null, 2));
process.exit(errors.length ? 1 : 0);
