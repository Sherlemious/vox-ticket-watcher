import { DurableObject } from "cloudflare:workers";
import { parseSceneShowtimes, parseVoxShowtimes } from "./parse.js";
import {
  experienceLabel,
  getConfig,
  matchesExperienceFilter,
  publicConfig,
  voxListingUrl,
} from "./config.js";

export default {
  async fetch(request, env) {
    const config = getConfig(env);
    const watcher = env.WATCHER.getByName(config.instanceName);
    const url = new URL(request.url);

    try {
      if (url.pathname === "/start") {
        const denied = requireControlToken(request, config);
        if (denied) return denied;
        return textResponse(await watcher.start());
      }
      if (url.pathname === "/stop") {
        const denied = requireControlToken(request, config);
        if (denied) return denied;
        return textResponse(await watcher.stop());
      }
      if (url.pathname === "/test") {
        const denied = requireControlToken(request, config);
        if (denied) return denied;
        return textResponse(await watcher.sendTest());
      }
      if (url.pathname === "/status") {
        return Response.json(await watcher.status());
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "watcher control request failed",
          path: url.pathname,
          error: String(error?.message ?? error),
        }),
      );
      return Response.json(
        { error: "Watcher request failed" },
        { status: 500 },
      );
    }

    const label = experienceLabel(config.experienceFilter);
    return new Response(
      [
        `${config.movieTitle} ticket watcher`,
        "",
        `Watching ${label} showtimes.`,
        "Open /start to begin monitoring.",
        "Open /status to check it.",
        "Open /test to send a test notification.",
        "Open /stop to stop it.",
      ].join("\n"),
      { headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  },
};

function textResponse(value) {
  return new Response(value, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

function requireControlToken(request, config) {
  if (!config.controlToken) return null;

  const url = new URL(request.url);
  const provided =
    url.searchParams.get("token") ||
    request.headers.get("x-control-token") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (provided !== config.controlToken) {
    return new Response("Unauthorized", { status: 401 });
  }
  return null;
}

export class VoxWatcher extends DurableObject {
  config() {
    return getConfig(this.env);
  }

  async start() {
    const config = this.config();
    const label = experienceLabel(config.experienceFilter);
    const cinemas = [];
    if (config.voxEnabled) cinemas.push(config.voxCinemaLabel);
    if (config.sceneEnabled) cinemas.push(config.sceneCinemaLabel);

    await this.ctx.storage.put({
      enabled: true,
      lastFullScanAt: Date.now(),
      nextSecondaryDateIndex: 1,
      lastHeartbeatAt: 0,
      lastError: null,
      startedAt: new Date().toISOString(),
    });
    await this.ctx.storage.setAlarm(Date.now() + 1_000);
    await this.notify(
      [
        `Watching for ${label} showtimes of ${config.movieTitle} at ${cinemas.join(" and ") || "no cinemas (enable VOX or Scene)"}.`,
        `Dates: ${config.watchDates.join(", ") || "none configured"}.`,
        config.sceneEnabled ? config.sceneListingUrl : "",
      ]
        .filter(Boolean)
        .join("\n"),
      voxListingUrl(config),
      `${config.movieTitle} ${label} watcher started`,
    );
    await this.ctx.storage.put("lastHeartbeatAt", Date.now());
    return "Started. A test notification was sent.";
  }

  async stop() {
    await this.ctx.storage.put("enabled", false);
    await this.ctx.storage.deleteAlarm();
    return "Stopped.";
  }

  async sendTest() {
    const config = this.config();
    await this.notify(
      "If you can read this, ticket alerts are working.",
      voxListingUrl(config),
      `${config.movieTitle} alert test`,
    );
    return "Test notification sent.";
  }

  async status() {
    const state = Object.fromEntries(await this.ctx.storage.list());
    return {
      config: publicConfig(this.config()),
      state,
    };
  }

  async alarm() {
    const enabled = await this.ctx.storage.get("enabled");
    if (!enabled) return;

    const config = this.config();
    const pollMs = config.pollSeconds * 1_000;
    let nextAlarmMs = pollMs;

    try {
      const allDates = config.watchDates;
      const priority = config.priorityDates.length
        ? config.priorityDates
        : [allDates[0]].filter(Boolean);
      const secondaryDates = allDates.filter(
        (value) => !priority.includes(value),
      );

      const now = Date.now();
      const lastFullScanAt =
        (await this.ctx.storage.get("lastFullScanAt")) ?? 0;
      const fullScanMs = config.fullScanSeconds * 1_000;
      let bookings = await this.scanDates(priority);

      if (
        bookings.length === 0 &&
        secondaryDates.length > 0 &&
        now - lastFullScanAt >= fullScanMs
      ) {
        await this.ctx.storage.put("lastFullScanAt", now);
        const storedIndex =
          (await this.ctx.storage.get("nextSecondaryDateIndex")) ?? 0;
        const secondaryIndex = Math.min(
          Math.max(storedIndex, 0),
          secondaryDates.length - 1,
        );
        bookings = await this.scanDates([secondaryDates[secondaryIndex]]);
        const nextIndex =
          secondaryIndex + 1 >= secondaryDates.length ? 0 : secondaryIndex + 1;
        await this.ctx.storage.put("nextSecondaryDateIndex", nextIndex);
      }

      if (bookings.length > 0) {
        const first = bookings[0];
        const details = bookings
          .slice(0, 10)
          .map(
            (booking) =>
              `${booking.cinema}${booking.experience ? ` - ${booking.experience}` : ""}\n${this.formatDate(booking.date)} - ${booking.time}\n${booking.url}`,
          )
          .join("\n\n");
        const extra =
          bookings.length > 10 ? `\n\n+${bookings.length - 10} more` : "";
        const label = experienceLabel(config.experienceFilter);

        await this.notify(
          `${config.movieTitle} ${label} tickets are LIVE!\n\n${details}${extra}`,
          first.url,
          `${config.movieTitle.toUpperCase()} ${label} TICKETS ARE LIVE`,
          true,
        );

        await this.ctx.storage.put({
          enabled: !config.stopAfterAlert,
          alertedAt: new Date().toISOString(),
          bookingCount: bookings.length,
          firstBookingUrl: first.url,
          lastError: null,
        });
        if (config.stopAfterAlert) return;
      }

      await this.ctx.storage.put({
        lastCheckAt: new Date().toISOString(),
        lastError: null,
      });
      await this.sendHeartbeatIfDue(
        `Hourly test: watching for ${experienceLabel(config.experienceFilter)} only; no matching showtime found yet.\n${await this.experienceSummaryLine()}`,
      );
    } catch (error) {
      const errorMessage = String(error?.message ?? error);
      nextAlarmMs = errorMessage.includes("HTTP 429")
        ? 60_000
        : Math.max(pollMs, 20_000);
      console.error(
        JSON.stringify({
          message: "watcher check failed",
          error: errorMessage,
        }),
      );
      await this.ctx.storage.put({
        lastCheckAt: new Date().toISOString(),
        lastError: errorMessage,
      });
      try {
        await this.sendHeartbeatIfDue(
          `Hourly test: the watcher is running, but the latest cinema check failed: ${errorMessage}`,
        );
      } catch (heartbeatError) {
        await this.ctx.storage.put(
          "lastHeartbeatError",
          String(heartbeatError?.message ?? heartbeatError),
        );
      }
    }

    if (await this.ctx.storage.get("enabled")) {
      await this.ctx.storage.setAlarm(Date.now() + nextAlarmMs);
    }
  }

  async scanDates(dates) {
    const config = this.config();
    const requests = dates.flatMap((date) => {
      const items = [];
      if (config.voxEnabled) {
        items.push({
          cinema: config.voxCinemaLabel,
          date,
          run: async () =>
            this.selectMatches(
              "vox",
              date,
              parseVoxShowtimes(
                await this.getVoxHtml(date),
                date,
                config.voxOrigin,
              ),
            ),
        });
      }
      if (config.sceneEnabled) {
        items.push({
          cinema: config.sceneCinemaLabel,
          date,
          run: async () =>
            this.selectMatches(
              "scene",
              date,
              parseSceneShowtimes(
                await this.getSceneHtml(date),
                config.sceneListingUrl,
                date,
              ),
            ),
        });
      }
      return items;
    });

    if (requests.length === 0) {
      throw new Error(
        "No cinemas enabled. Set VOX_ENABLED and/or SCENE_ENABLED to true.",
      );
    }

    const results = await Promise.allSettled(
      requests.map(async (item) =>
        (await item.run()).map((booking) => ({
          ...booking,
          cinema: item.cinema,
        })),
      ),
    );

    const successful = [];
    const failures = [];
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled") {
        successful.push(result);
      } else {
        failures.push({
          cinema: requests[index].cinema,
          date: requests[index].date,
          error: String(result.reason?.message ?? result.reason),
        });
      }
    }

    await this.ctx.storage.put("lastProviderErrors", failures);
    if (failures.length > 0) {
      console.error(
        JSON.stringify({
          message: "dated cinema request failed",
          failures,
        }),
      );
    }
    if (successful.length === 0) {
      throw new Error(
        `Every dated cinema request failed: ${failures.map((failure) => `${failure.cinema}: ${failure.error}`).join("; ")}`,
      );
    }
    return successful.flatMap((result) => result.value);
  }

  async selectMatches(provider, date, allBookings) {
    const config = this.config();
    const matched = allBookings.filter((booking) =>
      matchesExperienceFilter(booking.experience, config.experienceFilter),
    );
    const experiences = [
      ...new Set(
        allBookings.map((booking) => booking.experience).filter(Boolean),
      ),
    ];
    const summary = {
      date,
      at: new Date().toISOString(),
      total: allBookings.length,
      matched: matched.length,
      imax: allBookings.filter((booking) => booking.isImax).length,
      experiences,
    };
    await this.ctx.storage.put(`lastScan:${provider}`, summary);
    if (allBookings.length > 0) {
      await this.ctx.storage.put(`lastFound:${provider}`, summary);
    }
    return matched;
  }

  async experienceSummaryLine() {
    const config = this.config();
    const label = experienceLabel(config.experienceFilter);
    const describe = async (cinemaLabel, provider) => {
      const found = await this.ctx.storage.get(`lastFound:${provider}`);
      if (found) {
        const formats = found.experiences.length
          ? found.experiences.join(", ")
          : "none detected";
        const matched = found.matched ?? found.imax ?? 0;
        return `${cinemaLabel}: ${matched} ${label} / ${found.total} total [${formats}] on ${found.date}`;
      }
      const last = await this.ctx.storage.get(`lastScan:${provider}`);
      if (last)
        return `${cinemaLabel}: no showtimes seen yet (last checked ${last.date})`;
      return `${cinemaLabel}: no scan yet`;
    };

    const lines = [];
    if (config.voxEnabled) {
      lines.push(await describe(config.voxCinemaLabel, "vox"));
    }
    if (config.sceneEnabled) {
      lines.push(await describe(config.sceneCinemaLabel, "scene"));
    }
    return lines.join("\n");
  }

  async getVoxHtml(date) {
    return this.getRelayHtml("vox", date, true);
  }

  async getSceneHtml(date) {
    return this.getRelayHtml("scene", date, false);
  }

  async getRelayHtml(endpoint, date, requireShowtimes) {
    if (!date || !/^\d{8}$/.test(date)) {
      throw new Error("Cinema relay request is missing a valid date");
    }
    const config = this.config();
    if (!config.relayUrl) {
      throw new Error(
        "RELAY_URL is not set. Deploy vercel-relay and put its URL in wrangler.jsonc vars (or .dev.vars).",
      );
    }
    const sourceName = `vercel-${endpoint}-relay-live`;

    try {
      const response = await fetch(
        `${config.relayUrl}/api/${endpoint}?date=${encodeURIComponent(date)}`,
        {
          redirect: "follow",
          signal: AbortSignal.timeout(12_000),
          headers: {
            accept: "text/plain,text/html,application/xhtml+xml",
            "cache-control": "no-cache",
            "user-agent":
              "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/138 Safari/537.36",
          },
        },
      );
      if (!response.ok) {
        throw new Error(`${sourceName}: HTTP ${response.status}`);
      }

      const html = await response.text();
      if (requireShowtimes && !html.toLowerCase().includes("showtimes")) {
        throw new Error(`${sourceName}: unexpected page`);
      }

      await this.ctx.storage.put(`last${endpoint}FetchSource`, sourceName);
      return html;
    } catch (error) {
      throw new Error(
        `${sourceName} failed: ${String(error?.message ?? error)}`,
      );
    }
  }

  async notify(message, clickUrl, title, mentionUser = false) {
    const config = this.config();
    if (!config.discordWebhookUrl) {
      throw new Error(
        "DISCORD_WEBHOOK_URL is not set. Store it as a Wrangler secret: npx wrangler secret put DISCORD_WEBHOOK_URL",
      );
    }

    const mention =
      mentionUser && config.discordUserId ? `<@${config.discordUserId}>\n` : "";
    const content = `${mention}**${title}**\n${message}\n\n${clickUrl}`.slice(
      0,
      2_000,
    );
    const response = await fetch(config.discordWebhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: config.discordBotName,
        content,
        allowed_mentions:
          mentionUser && config.discordUserId
            ? { users: [config.discordUserId] }
            : { parse: [] },
      }),
    });
    if (!response.ok) {
      throw new Error(`Discord returned HTTP ${response.status}`);
    }
  }

  async sendHeartbeatIfDue(message) {
    const config = this.config();
    const heartbeatMs = config.heartbeatSeconds * 1_000;
    const lastHeartbeatAt =
      (await this.ctx.storage.get("lastHeartbeatAt")) ?? 0;

    if (Date.now() - lastHeartbeatAt < heartbeatMs) return;

    await this.notify(
      message,
      voxListingUrl(config),
      `${config.movieTitle} watcher hourly test`,
    );
    await this.ctx.storage.put("lastHeartbeatAt", Date.now());
  }

  formatDate(date) {
    return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
  }
}
