const DEFAULTS = {
  instanceName: "watcher",
  movieTitle: "The Odyssey",
  voxEnabled: true,
  voxOrigin: "https://egy.voxcinemas.com",
  voxMovieSlug: "the-odyssey",
  voxCinemaSlug: "city-centre-almaza",
  voxCinemaLabel: "VOX - City Centre Almaza",
  sceneEnabled: true,
  sceneListingUrl:
    "https://district5.scenecinemas.com/movie-details/the-odyssey.html",
  sceneCinemaLabel: "Scene Cinemas - District 5",
  watchDates:
    "20260814,20260815,20260816,20260817,20260818,20260819,20260820",
  priorityDates: "20260818,20260819",
  experienceFilter: "imax",
  pollSeconds: 10,
  fullScanSeconds: 60,
  heartbeatSeconds: 3600,
  stopAfterAlert: true,
  discordBotName: "Cinema Ticket Watcher",
};

export function splitCsv(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function bool(value, fallback) {
  if (value == null || value === "") return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function number(value, fallback) {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function matchesExperienceFilter(name, filter) {
  const filters = splitCsv(filter).map((item) => item.toLowerCase());
  if (
    filters.length === 0 ||
    filters.includes("*") ||
    filters.includes("all")
  ) {
    return true;
  }
  const haystack = String(name ?? "").toLowerCase();
  if (!haystack) return false;
  return filters.some((item) => haystack.includes(item));
}

export function experienceLabel(filter) {
  const normalized = String(filter ?? "").trim();
  if (!normalized || normalized === "*" || normalized.toLowerCase() === "all") {
    return "showtime";
  }
  return splitCsv(normalized)
    .map((item) => item.toUpperCase())
    .join("/");
}

export function voxListingUrl(config) {
  return `${config.voxOrigin}/showtimes/${config.voxCinemaSlug}/${config.voxMovieSlug}`;
}

export function getConfig(env = {}) {
  const voxOrigin = (env.VOX_ORIGIN || DEFAULTS.voxOrigin).replace(/\/$/, "");
  const sceneListingUrl = env.SCENE_LISTING_URL || DEFAULTS.sceneListingUrl;
  let sceneOrigin = "";
  try {
    sceneOrigin = new URL(sceneListingUrl).origin;
  } catch {
    sceneOrigin = "";
  }

  const watchDates = splitCsv(
    env.WATCH_DATES || env.VOX_DATES || DEFAULTS.watchDates,
  );
  const priorityDates = splitCsv(
    env.PRIORITY_DATES || env.VOX_PRIORITY_DATES || DEFAULTS.priorityDates,
  ).filter((date) => watchDates.includes(date));

  return {
    instanceName: env.WATCHER_INSTANCE || DEFAULTS.instanceName,
    movieTitle: env.MOVIE_TITLE || DEFAULTS.movieTitle,
    voxEnabled: bool(env.VOX_ENABLED, DEFAULTS.voxEnabled),
    voxOrigin,
    voxMovieSlug: env.VOX_MOVIE_SLUG || DEFAULTS.voxMovieSlug,
    voxCinemaSlug: env.VOX_CINEMA_SLUG || DEFAULTS.voxCinemaSlug,
    voxCinemaLabel: env.VOX_CINEMA_LABEL || DEFAULTS.voxCinemaLabel,
    sceneEnabled: bool(env.SCENE_ENABLED, DEFAULTS.sceneEnabled),
    sceneListingUrl,
    sceneOrigin,
    sceneCinemaLabel: env.SCENE_CINEMA_LABEL || DEFAULTS.sceneCinemaLabel,
    watchDates,
    priorityDates,
    experienceFilter: String(
      env.EXPERIENCE_FILTER || DEFAULTS.experienceFilter,
    ).trim(),
    pollSeconds: number(env.POLL_SECONDS, DEFAULTS.pollSeconds),
    fullScanSeconds: number(env.FULL_SCAN_SECONDS, DEFAULTS.fullScanSeconds),
    heartbeatSeconds: number(
      env.HEARTBEAT_SECONDS,
      DEFAULTS.heartbeatSeconds,
    ),
    stopAfterAlert: bool(env.STOP_AFTER_ALERT, DEFAULTS.stopAfterAlert),
    relayUrl: (env.RELAY_URL || env.VOX_RELAY_URL || "").replace(/\/$/, ""),
    discordWebhookUrl: env.DISCORD_WEBHOOK_URL || "",
    discordUserId: env.DISCORD_USER_ID || "",
    discordBotName: env.DISCORD_BOT_NAME || DEFAULTS.discordBotName,
    controlToken: env.CONTROL_TOKEN || "",
  };
}

export function publicConfig(config) {
  return {
    instanceName: config.instanceName,
    movieTitle: config.movieTitle,
    voxEnabled: config.voxEnabled,
    voxCinema: config.voxCinemaLabel,
    voxListingUrl: voxListingUrl(config),
    sceneEnabled: config.sceneEnabled,
    sceneCinema: config.sceneCinemaLabel,
    sceneListingUrl: config.sceneListingUrl,
    watchDates: config.watchDates,
    priorityDates: config.priorityDates,
    experienceFilter: config.experienceFilter,
    pollSeconds: config.pollSeconds,
    fullScanSeconds: config.fullScanSeconds,
    heartbeatSeconds: config.heartbeatSeconds,
    stopAfterAlert: config.stopAfterAlert,
    relayConfigured: Boolean(config.relayUrl),
    discordConfigured: Boolean(config.discordWebhookUrl),
    mentionUserConfigured: Boolean(config.discordUserId),
    controlTokenRequired: Boolean(config.controlToken),
  };
}
