import test from "node:test";
import assert from "node:assert/strict";
import {
  experienceLabel,
  getConfig,
  matchesExperienceFilter,
  publicConfig,
  voxListingUrl,
} from "./config.js";

test("defaults to The Odyssey at Almaza without leaking secrets", () => {
  const config = getConfig({});
  assert.equal(config.movieTitle, "The Odyssey");
  assert.equal(config.voxCinemaSlug, "city-centre-almaza");
  assert.equal(config.discordWebhookUrl, "");
  assert.equal(config.relayUrl, "");
  assert.equal(config.discordUserId, "");
  assert.deepEqual(config.watchDates, [
    "20260814",
    "20260815",
    "20260816",
    "20260817",
    "20260818",
    "20260819",
    "20260820",
  ]);
  assert.deepEqual(config.priorityDates, ["20260818", "20260819"]);
});

test("reads movie, cinema, filter and secret flags from env", () => {
  const config = getConfig({
    MOVIE_TITLE: "Dune",
    VOX_MOVIE_SLUG: "dune-part-two",
    VOX_CINEMA_SLUG: "mall-of-egypt",
    VOX_CINEMA_LABEL: "VOX - Mall of Egypt",
    SCENE_ENABLED: "false",
    EXPERIENCE_FILTER: "gold,imax",
    WATCH_DATES: "20260901,20260902",
    PRIORITY_DATES: "20260902,20260999",
    RELAY_URL: "https://example.vercel.app/",
    DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/example",
    DISCORD_USER_ID: "123",
    STOP_AFTER_ALERT: "false",
  });

  assert.equal(config.movieTitle, "Dune");
  assert.equal(config.voxMovieSlug, "dune-part-two");
  assert.equal(config.sceneEnabled, false);
  assert.equal(config.experienceFilter, "gold,imax");
  assert.deepEqual(config.watchDates, ["20260901", "20260902"]);
  assert.deepEqual(config.priorityDates, ["20260902"]);
  assert.equal(config.relayUrl, "https://example.vercel.app");
  assert.equal(config.stopAfterAlert, false);
  assert.equal(
    voxListingUrl(config),
    "https://egy.voxcinemas.com/showtimes/mall-of-egypt/dune-part-two",
  );

  const published = publicConfig(config);
  assert.equal(published.discordConfigured, true);
  assert.equal(published.relayConfigured, true);
  assert.equal("discordWebhookUrl" in published, false);
});

test("experience filter matches IMAX variants, lists, or all", () => {
  assert.equal(matchesExperienceFilter("IMAX with Laser", "imax"), true);
  assert.equal(matchesExperienceFilter("GOLD", "imax"), false);
  assert.equal(matchesExperienceFilter("GOLD", "gold,imax"), true);
  assert.equal(matchesExperienceFilter("Standard", "*"), true);
  assert.equal(experienceLabel("imax"), "IMAX");
  assert.equal(experienceLabel("gold,imax"), "GOLD/IMAX");
  assert.equal(experienceLabel("*"), "showtime");
});
