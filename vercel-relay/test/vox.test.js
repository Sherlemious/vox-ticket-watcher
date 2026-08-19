import test from "node:test";
import assert from "node:assert/strict";
import { buildReaderUrl, buildVoxUrl, isValidDate } from "../api/_vox.js";
import { buildSceneUrl, formatSceneDate } from "../api/_scene.js";

test("validates real YYYYMMDD dates", () => {
  assert.equal(isValidDate("20260806"), true);
  assert.equal(isValidDate("20260230"), false);
  assert.equal(isValidDate("2026-08-06"), false);
});

test("builds only the fixed VOX listing URL", () => {
  const url = buildVoxUrl("20260806");
  assert.equal(url.origin, "https://egy.voxcinemas.com");
  assert.equal(url.pathname, "/showtimes");
  assert.equal(url.searchParams.get("c"), "city-centre-almaza");
  assert.equal(url.searchParams.get("d"), "20260806");
  assert.equal(url.searchParams.get("m"), "the-odyssey");
});

test("builds the fixed Jina reader fallback URL", () => {
  const url = buildReaderUrl("20260806");
  assert.equal(url.origin, "https://r.jina.ai");
  assert.equal(url.pathname, "/http://egy.voxcinemas.com/showtimes");
  assert.equal(url.searchParams.get("d"), "20260806");
});

test("builds the fixed Scene Cinemas AJAX URL", () => {
  assert.equal(formatSceneDate("20260814"), "14-08-2026");
  const url = buildSceneUrl("20260814");
  assert.equal(url.origin, "https://district5.scenecinemas.com");
  assert.equal(url.pathname, "/movie-details/the-odyssey.html");
  assert.equal(url.searchParams.get("business_day"), "14-08-2026");
  assert.equal(url.searchParams.get("ajax"), "1");
});

test("accepts a different VOX cinema and movie", () => {
  const url = buildVoxUrl("20260901", {
    origin: "https://ksa.voxcinemas.com",
    movie: "dune-part-two",
    cinema: "red-sea-mall",
  });
  assert.equal(url.origin, "https://ksa.voxcinemas.com");
  assert.equal(url.searchParams.get("c"), "red-sea-mall");
  assert.equal(url.searchParams.get("m"), "dune-part-two");
});

test("accepts a different Scene listing path", () => {
  const url = buildSceneUrl("20260901", {
    origin: "https://district5.scenecinemas.com",
    moviePath: "/movie-details/dune-part-two.html",
  });
  assert.equal(url.pathname, "/movie-details/dune-part-two.html");
});
