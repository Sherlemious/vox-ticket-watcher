import test from "node:test";
import assert from "node:assert/strict";
import {
  isDiscordWebhook,
  isPlaceholderRelay,
  isYyyymmdd,
  setJsoncString,
} from "./config-file.mjs";

test("rejects placeholder relay URLs", () => {
  assert.equal(isPlaceholderRelay("https://your-relay.vercel.app"), true);
  assert.equal(isPlaceholderRelay("https://relay-abc.vercel.app"), false);
});

test("accepts Discord webhook URLs only", () => {
  assert.equal(
    isDiscordWebhook(
      "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyzABCDEFGHIJK0123456789-_",
    ),
    true,
  );
  assert.equal(isDiscordWebhook("https://example.com"), false);
});

test("validates YYYYMMDD", () => {
  assert.equal(isYyyymmdd("20260819"), true);
  assert.equal(isYyyymmdd("20260230"), false);
});

test("rewrites RELAY_URL in jsonc", () => {
  const next = setJsoncString(
    `{ "vars": { "RELAY_URL": "https://your-relay.vercel.app" } }`,
    "RELAY_URL",
    "https://demo.vercel.app",
  );
  assert.match(next, /"RELAY_URL": "https:\/\/demo\.vercel\.app"/);
});
