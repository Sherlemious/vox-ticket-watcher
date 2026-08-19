import { isValidDate } from "./_vox.js";

const DEFAULT_ORIGIN = "https://district5.scenecinemas.com";
const DEFAULT_MOVIE_PATH = "/movie-details/the-odyssey.html";

export function getSceneSettings() {
  const origin = (
    process.env.SCENE_ORIGIN || DEFAULT_ORIGIN
  ).replace(/\/$/, "");
  let moviePath =
    process.env.SCENE_MOVIE_PATH ||
    process.env.SCENE_LISTING_PATH ||
    DEFAULT_MOVIE_PATH;
  if (!moviePath.startsWith("/")) {
    try {
      moviePath = new URL(moviePath).pathname;
    } catch {
      moviePath = `/${moviePath}`;
    }
  }
  return { origin, moviePath };
}

export function formatSceneDate(date) {
  if (!isValidDate(date)) throw new Error("Invalid YYYYMMDD date");
  return `${date.slice(6, 8)}-${date.slice(4, 6)}-${date.slice(0, 4)}`;
}

export function buildSceneUrl(date, settings = getSceneSettings()) {
  const target = new URL(settings.moviePath, settings.origin);
  target.searchParams.set("business_day", formatSceneDate(date));
  target.searchParams.set("ajax", "1");
  return target;
}

export async function fetchScene(date) {
  const response = await fetch(buildSceneUrl(date), {
    redirect: "follow",
    signal: AbortSignal.timeout(8_000),
    headers: {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en-US,en;q=0.9",
      "cache-control": "no-cache",
      "user-agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/138 Safari/537.36",
      "x-requested-with": "XMLHttpRequest",
    },
  });

  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Scene returned HTTP ${response.status}`);
  }
  return body;
}
