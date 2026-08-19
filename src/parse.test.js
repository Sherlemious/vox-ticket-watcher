import test from "node:test";
import assert from "node:assert/strict";
import {
  parseVoxShowtimes,
  parseSceneShowtimes,
  isImaxExperience,
} from "./parse.js";

const SCENE_LISTING_URL =
  "https://district5.scenecinemas.com/movie-details/the-odyssey.html";

// Real jina Markdown shape (nav IMAX link + bold experience headings), with a
// synthetic **IMAX** block added on top of the currently-live GOLD/Standard —
// this is the case we cannot observe live because IMAX is not yet on sale.
const VOX_MARKDOWN_WITH_IMAX = `
*   [SENSORY FRIENDLY](http://egy.voxcinemas.com/ways-to-watch/sensory-friendly-screenings)
*   [IMAX](http://egy.voxcinemas.com/ways-to-watch/imax)
*   [GOLD](http://egy.voxcinemas.com/ways-to-watch/gold)

## View Times and Book Sort by

1.   [Today](http://egy.voxcinemas.com/showtimes?c=city-centre-almaza&m=the-odyssey&d=20260812)
7.   Tue 18 Aug

### City Centre Almaza

1.   **IMAX**
    1.   [12:00pm](https://egy.voxcinemas.com/booking/0047-268900)
    2.   [8:00pm](https://egy.voxcinemas.com/booking/0047-268901)

2.   **GOLD**
    1.   [11:15am](https://egy.voxcinemas.com/booking/0047-268821)
    2.   [3:00pm](https://egy.voxcinemas.com/booking/0047-268822)

3.   **Standard**
    1.   [1:30pm](https://egy.voxcinemas.com/booking/0047-268633)

* * *

### Some other movies you might like
`;

// Exactly the current live state: GOLD + Standard only, no IMAX.
const VOX_MARKDOWN_NO_IMAX = `
*   [IMAX](http://egy.voxcinemas.com/ways-to-watch/imax)

### City Centre Almaza

1.   **GOLD**
    1.   [11:15am](https://egy.voxcinemas.com/booking/0047-268821)
    2.   [3:00pm](https://egy.voxcinemas.com/booking/0047-268822)

2.   **Standard**
    1.   [1:30pm](https://egy.voxcinemas.com/booking/0047-268633)
`;

// Raw-HTML fallback shape with an <h3> experience heading and booking anchors.
const VOX_HTML_WITH_IMAX = `
<nav><a href="http://egy.voxcinemas.com/ways-to-watch/imax">IMAX</a></nav>
<section>
  <h3>IMAX with Laser</h3>
  <a class="action showtime" href="https://egy.voxcinemas.com/booking/0047-500001">7:00pm</a>
  <h3>GOLD</h3>
  <a class="action showtime" href="https://egy.voxcinemas.com/booking/0047-500002">9:00pm</a>
</section>
`;

// Real Scene AJAX fragment shape: Premiere (ex_vip) + Standard & Deluxe.
const SCENE_HTML_NO_IMAX = `
<div class="col-12 branch mt-1"> Scene Cinema - District 5 </div>
<div class="ex_vip_content mt-3">
  <span class="ex_vip">Premiere</span>
  <ul>
    <li> <a class="vip" href="https://district5.scenecinemas.com/showtime-6a7b9c651e24902c1206bd67">10:30 AM </a> </li>
    <li> <a class="vip" href="https://district5.scenecinemas.com/showtime-6a7b9c651e24902c1206bd69">02:00 PM </a> </li>
  </ul>
</div>
<div class="ex_stand_content mt-3">
  <span class="ex_stand">Standard &amp; Deluxe</span>
  <ul>
    <li> <a href="https://district5.scenecinemas.com/showtime-6a7b997f1e24902c1206b743">10:30 AM </a> </li>
  </ul>
</div>
`;

// Synthetic Scene IMAX block (in case District 5 ever schedules an IMAX show).
const SCENE_HTML_WITH_IMAX = `
<div class="ex_imax_content mt-3">
  <span class="ex_imax">IMAX</span>
  <ul>
    <li> <a href="https://district5.scenecinemas.com/showtime-imax0001">07:00 PM </a> </li>
  </ul>
</div>
<div class="ex_stand_content mt-3">
  <span class="ex_stand">Standard &amp; Deluxe</span>
  <ul>
    <li> <a href="https://district5.scenecinemas.com/showtime-std0001">10:30 AM </a> </li>
  </ul>
</div>
`;

test("isImaxExperience matches IMAX variants but not the MAX format", () => {
  assert.equal(isImaxExperience("IMAX"), true);
  assert.equal(isImaxExperience("IMAX with Laser"), true);
  assert.equal(isImaxExperience("IMAX 2D"), true);
  assert.equal(isImaxExperience("MAX"), false);
  assert.equal(isImaxExperience("GOLD"), false);
  assert.equal(isImaxExperience("Standard"), false);
  assert.equal(isImaxExperience(null), false);
});

test("VOX markdown: tags IMAX showtimes and excludes GOLD/Standard", () => {
  const all = parseVoxShowtimes(VOX_MARKDOWN_WITH_IMAX, "20260818");
  assert.equal(all.length, 5, "every booking link is parsed");

  const imax = all.filter((booking) => booking.isImax);
  const imaxUrls = imax.map((booking) => booking.url).sort();
  assert.deepEqual(imaxUrls, [
    "https://egy.voxcinemas.com/booking/0047-268900",
    "https://egy.voxcinemas.com/booking/0047-268901",
  ]);
  assert.ok(imax.every((booking) => booking.experience === "IMAX"));

  // GOLD and Standard bookings must not be flagged as IMAX.
  const nonImax = all.filter((booking) => !booking.isImax);
  assert.equal(nonImax.length, 3);
  assert.deepEqual(
    [...new Set(nonImax.map((b) => b.experience))].sort(),
    ["GOLD", "Standard"],
  );
});

test("VOX markdown: the nav IMAX link does not create a false IMAX alert", () => {
  const imax = parseVoxShowtimes(VOX_MARKDOWN_NO_IMAX, "20260818").filter(
    (booking) => booking.isImax,
  );
  assert.equal(imax.length, 0, "GOLD/Standard-only page yields zero IMAX");
});

test("VOX raw HTML fallback: detects IMAX heading, ignores nav anchor", () => {
  const all = parseVoxShowtimes(VOX_HTML_WITH_IMAX, "20260818");
  assert.equal(all.length, 2);

  const imax = all.filter((booking) => booking.isImax);
  assert.equal(imax.length, 1);
  assert.equal(imax[0].url, "https://egy.voxcinemas.com/booking/0047-500001");
  assert.equal(imax[0].experience, "IMAX with Laser");
});

test("Scene: Premiere/Standard produce no IMAX bookings", () => {
  const all = parseSceneShowtimes(
    SCENE_HTML_NO_IMAX,
    SCENE_LISTING_URL,
    "20260818",
  );
  assert.equal(all.length, 3);
  assert.deepEqual(
    [...new Set(all.map((b) => b.experience))].sort(),
    ["Premiere", "Standard & Deluxe"],
  );
  assert.equal(all.filter((booking) => booking.isImax).length, 0);
});

test("Scene: a future IMAX screening is detected", () => {
  const imax = parseSceneShowtimes(
    SCENE_HTML_WITH_IMAX,
    SCENE_LISTING_URL,
    "20260818",
  ).filter((booking) => booking.isImax);
  assert.equal(imax.length, 1);
  assert.equal(imax[0].experience, "IMAX");
  assert.equal(
    imax[0].url,
    "https://district5.scenecinemas.com/showtime-imax0001",
  );
});
