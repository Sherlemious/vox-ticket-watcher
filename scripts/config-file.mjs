import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const WRANGLER_PATH = join(ROOT, "wrangler.jsonc");

export const PLACEHOLDER_RELAY = "https://your-relay.vercel.app";

export function readWranglerSource(path = WRANGLER_PATH) {
  return readFileSync(path, "utf8");
}

export function getJsoncString(source, key) {
  const match = source.match(new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`));
  return match?.[1];
}

export function setJsoncString(source, key, value) {
  const pattern = new RegExp(`("${key}"\\s*:\\s*")[^"]*(")`);
  if (!pattern.test(source)) {
    throw new Error(`wrangler.jsonc is missing "${key}"`);
  }
  return source.replace(pattern, `$1${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}$2`);
}

export function readWatcherVars(source = readWranglerSource()) {
  const keys = [
    "POLL_SECONDS",
    "FULL_SCAN_SECONDS",
    "HEARTBEAT_SECONDS",
    "MOVIE_TITLE",
    "WATCHER_INSTANCE",
    "VOX_ENABLED",
    "VOX_ORIGIN",
    "VOX_MOVIE_SLUG",
    "VOX_CINEMA_SLUG",
    "VOX_CINEMA_LABEL",
    "SCENE_ENABLED",
    "SCENE_LISTING_URL",
    "SCENE_CINEMA_LABEL",
    "WATCH_DATES",
    "PRIORITY_DATES",
    "EXPERIENCE_FILTER",
    "STOP_AFTER_ALERT",
    "DISCORD_BOT_NAME",
    "RELAY_URL",
  ];
  const vars = { name: getJsoncString(source, "name") };
  for (const key of keys) vars[key] = getJsoncString(source, key);
  return vars;
}

export function sceneFromListing(listingUrl) {
  const url = new URL(listingUrl);
  return { origin: url.origin, moviePath: url.pathname };
}

export function isPlaceholderRelay(url) {
  return !url || /your-relay|example\.vercel\.app|localhost/i.test(url);
}

export function isDiscordWebhook(url) {
  return /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/i.test(
    String(url ?? "").trim(),
  );
}

export function splitDates(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isYyyymmdd(value) {
  if (!/^\d{8}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}
