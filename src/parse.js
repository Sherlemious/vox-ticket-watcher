// Pure, dependency-free parsers for the cinema showtime pages.
//
// These run against whatever the Vercel relay returns. In practice VOX is a
// JavaScript-rendered SPA, so the relay's jina.ai reader (which executes the
// page and returns Markdown) is the source that actually carries booking
// links. The raw-HTML anchor path is kept as a best-effort fallback.
//
// Every booking is tagged with the cinema "experience" it sits under (IMAX,
// GOLD, Standard, Premiere, ...) so callers can filter to IMAX specifically.

const DEFAULT_VOX_ORIGIN = "https://egy.voxcinemas.com";

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function originOf(value, fallback) {
  try {
    return new URL(value).origin;
  } catch {
    return fallback;
  }
}

export function isImaxExperience(name) {
  // "IMAX", "IMAX 2D", "IMAX with Laser" all match; the separate "MAX"
  // large-format experience does not contain the substring, so it is excluded.
  return typeof name === "string" && /imax/i.test(name);
}

// Given experience-heading markers sorted ascending by document offset, return
// the name of the nearest heading that appears before `offset`.
function nearestExperience(markers, offset) {
  let current = null;
  for (const marker of markers) {
    if (marker.index < offset) current = marker.name;
    else break;
  }
  return current;
}

function tidyText(value) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

// Parse the VOX showtimes page. Returns every booking with an `experience`
// label and an `isImax` flag; it does NOT filter.
export function parseVoxShowtimes(html, date, origin = DEFAULT_VOX_ORIGIN) {
  const bookingOrigin = String(origin || DEFAULT_VOX_ORIGIN).replace(/\/$/, "");
  const originPattern = escapeRegExp(bookingOrigin);
  const markers = [];

  // Primary source (jina Markdown): the experience is a bold heading such as
  // `**IMAX**`, `**GOLD**` or `**Standard**` immediately above its showtimes.
  for (const match of html.matchAll(/\*\*\s*([^*\n]{1,50}?)\s*\*\*/g)) {
    markers.push({ index: match.index, name: match[1].trim() });
  }

  // Fallback source (raw HTML): the experience rendered as a small heading
  // element. Anchors are intentionally excluded so the nav's IMAX link
  // (`<a ...>IMAX</a>`) is never treated as an experience heading.
  for (const match of html.matchAll(
    /<(h[1-6]|span|strong|b|p)\b[^>]*>\s*(IMAX[^<]{0,20}|GOLD|Standard|MAX|4DX|KIDS|VIP)\s*<\/\1>/gi,
  )) {
    markers.push({ index: match.index, name: tidyText(match[2]) });
  }

  markers.sort((a, b) => a.index - b.index);

  const bookings = [];
  const seen = new Set();
  const add = (index, time, url) => {
    if (seen.has(url)) return;
    seen.add(url);
    const experience = nearestExperience(markers, index);
    bookings.push({
      date,
      time: tidyText(time),
      url,
      experience,
      isImax: isImaxExperience(experience),
    });
  };

  // Markdown booking links: [11:15am](https://egy.voxcinemas.com/booking/…)
  for (const match of html.matchAll(
    new RegExp(
      `\\[([^\\]]+)\\]\\((${originPattern}/booking/[^)\\s]+)\\)`,
      "gi",
    ),
  )) {
    add(match.index, match[1], match[2]);
  }

  // Raw-HTML booking anchors: <a class="action showtime" href="…/booking/…">
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attributes = match[1];
    if (!/class="[^"]*\baction\b[^"']*\bshowtime\b[^"]*"/i.test(attributes)) {
      continue;
    }
    const url = attributes.match(
      new RegExp(`href="(${originPattern}/booking/[^"]+)"`, "i"),
    )?.[1];
    if (!url) continue;
    add(match.index, match[2], url);
  }

  return bookings;
}

// Parse the Scene Cinemas District 5 AJAX fragment. Returns every booking with
// its `experience` label (`Premiere`, `Standard & Deluxe`, and — if it ever
// appears — `IMAX`) and an `isImax` flag; it does NOT filter.
export function parseSceneShowtimes(html, listingUrl, date) {
  const sceneOrigin = originOf(listingUrl, "https://district5.scenecinemas.com");
  const markers = [];

  // Experience heading, e.g. <span class="ex_vip">Premiere</span> or
  // <span class="ex_stand">Standard & Deluxe</span>.
  for (const match of html.matchAll(
    /<span\s+class="ex_[^"]*"[^>]*>\s*([^<]+?)\s*<\/span>/gi,
  )) {
    markers.push({ index: match.index, name: tidyText(match[1]) });
  }

  markers.sort((a, b) => a.index - b.index);

  const bookings = [];
  const seen = new Set();

  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attributes = match[1];
    if (/showtime_soldout/i.test(attributes)) continue;

    const href = attributes.match(/href=["']([^"']+)["']/i)?.[1];
    if (!href) continue;

    let url;
    try {
      url = new URL(href, listingUrl);
    } catch {
      continue;
    }
    if (
      url.origin !== sceneOrigin ||
      !/^\/showtime-[a-z0-9]+$/i.test(url.pathname)
    ) {
      continue;
    }

    const finalUrl = url.toString();
    if (seen.has(finalUrl)) continue;
    seen.add(finalUrl);

    const experience = nearestExperience(markers, match.index);
    bookings.push({
      date,
      time: tidyText(match[2]),
      url: finalUrl,
      experience,
      isImax: isImaxExperience(experience),
    });
  }

  return bookings;
}
