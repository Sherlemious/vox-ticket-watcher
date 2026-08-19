const DEFAULT_ORIGIN = "https://egy.voxcinemas.com";
const DEFAULT_MOVIE = "the-odyssey";
const DEFAULT_CINEMA = "city-centre-almaza";

export function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{8}$/.test(value)) return false;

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

export function getVoxSettings() {
  return {
    origin: (process.env.VOX_ORIGIN || DEFAULT_ORIGIN).replace(/\/$/, ""),
    movie: process.env.VOX_MOVIE || process.env.VOX_MOVIE_SLUG || DEFAULT_MOVIE,
    cinema:
      process.env.VOX_CINEMA || process.env.VOX_CINEMA_SLUG || DEFAULT_CINEMA,
  };
}

export function buildVoxUrl(date, settings = getVoxSettings()) {
  const target = new URL("/showtimes", settings.origin);
  target.searchParams.set("c", settings.cinema);
  target.searchParams.set("d", date);
  target.searchParams.set("m", settings.movie);
  target.searchParams.set("watch", String(Math.floor(Date.now() / 5_000)));
  return target;
}

export function buildReaderUrl(date, settings = getVoxSettings()) {
  const target = buildVoxUrl(date, settings);
  return new URL(
    `/http://${target.hostname}${target.pathname}${target.search}`,
    "https://r.jina.ai/",
  );
}

export async function fetchVox(date) {
  const settings = getVoxSettings();
  const sources = [
    {
      name: "jina-reader-live",
      url: buildReaderUrl(date, settings),
      headers: { "x-cache-tolerance": "5" },
    },
    {
      name: "vox-direct-live",
      url: buildVoxUrl(date, settings),
      headers: {},
    },
  ];

  const attempts = sources.map(async (source) => {
    const response = await fetch(source.url, {
      redirect: "follow",
      signal: AbortSignal.timeout(8_000),
      headers: {
        accept: "text/plain,text/html,application/xhtml+xml",
        "accept-language": "en-EG,en;q=0.9",
        "cache-control": "no-cache",
        "user-agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/138 Safari/537.36",
        ...source.headers,
      },
    });
    const body = await response.text();

    if (!response.ok) {
      throw new Error(`${source.name} returned HTTP ${response.status}`);
    }
    if (!body.toLowerCase().includes("showtimes")) {
      throw new Error(`${source.name} returned an unexpected page`);
    }

    return {
      body,
      contentType: response.headers.get("content-type"),
      source: source.name,
    };
  });

  return Promise.any(attempts);
}
