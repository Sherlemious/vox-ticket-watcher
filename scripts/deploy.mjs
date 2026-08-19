#!/usr/bin/env node
/**
 * LLM-friendly deploy: structured JSON on failure, no secrets in git.
 *
 * Required env:
 *   DISCORD_WEBHOOK_URL
 * Optional env:
 *   DISCORD_USER_ID, CONTROL_TOKEN
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import {
  ROOT,
  WRANGLER_PATH,
  getJsoncString,
  isDiscordWebhook,
  isPlaceholderRelay,
  readWatcherVars,
  sceneFromListing,
  setJsoncString,
} from "./config-file.mjs";

const skipRelay = process.argv.includes("--skip-relay");
const skipWorker = process.argv.includes("--skip-worker");
const dryRun = process.argv.includes("--dry-run");

function fail(payload, code = 2) {
  const body = { ok: false, ...payload };
  console.error(JSON.stringify(body, null, 2));
  process.exit(code);
}

function run(command, { cwd = ROOT, stdin } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
      cwd,
      env: process.env,
      shell: true,
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => {
      stdout += chunk;
      process.stdout.write(chunk);
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
      process.stderr.write(chunk);
    });
    child.on("error", reject);
    if (stdin != null) {
      child.stdin.write(stdin);
      child.stdin.end();
    }
    child.on("close", (exitCode) => {
      resolve({ code: exitCode ?? 1, stdout, stderr });
    });
  });
}

async function loggedIn(command, cwd) {
  const result = await run(command, { cwd });
  return result.code === 0;
}

function lastHttpsUrl(text, hostPart) {
  const matches = String(text).match(new RegExp(`https://${hostPart}`, "gi"));
  return matches?.at(-1)?.replace(/[).,]+$/, "");
}

function redact(value) {
  const webhook = String(value ?? "");
  if (webhook.length < 16) return "(set)";
  return `${webhook.slice(0, 40)}…redacted`;
}

const webhook = String(process.env.DISCORD_WEBHOOK_URL ?? "").trim();
const source = readFileSync(WRANGLER_PATH, "utf8");
const vars = readWatcherVars(source);

const need = [];
const ask_user = [];

if (!webhook) {
  need.push("DISCORD_WEBHOOK_URL");
  ask_user.push(
    "Paste a Discord webhook URL (Server Settings → Integrations → Webhooks). I will store it with wrangler secret put and never commit it.",
  );
} else if (!isDiscordWebhook(webhook)) {
  fail({
    error: "DISCORD_WEBHOOK_URL is not a Discord webhook URL.",
    ask_user: [
      "That value is not https://discord.com/api/webhooks/<id>/<token>. Create a webhook and paste the full URL.",
    ],
  });
}

if (!existsSync(join(ROOT, "node_modules", "wrangler"))) {
  need.push("npm_install");
}
if (!existsSync(join(ROOT, "vercel-relay", "node_modules"))) {
  need.push("vercel_relay_npm_install");
}

if (need.includes("DISCORD_WEBHOOK_URL")) {
  fail({
    error: "Missing deploy inputs.",
    need,
    ask_user,
    commands_after: [
      "Set DISCORD_WEBHOOK_URL in the environment (do not write it into wrangler.jsonc).",
      "Then run: npm run deploy",
    ],
  });
}

if (need.includes("npm_install") || need.includes("vercel_relay_npm_install")) {
  console.log("Installing npm dependencies…");
  if (need.includes("npm_install")) {
    const install = await run("npm install");
    if (install.code !== 0) fail({ error: "npm install failed", need });
  }
  if (need.includes("vercel_relay_npm_install")) {
    const install = await run("npm install", { cwd: join(ROOT, "vercel-relay") });
    if (install.code !== 0) fail({ error: "vercel-relay npm install failed", need });
  }
}

if (dryRun) {
  console.log(
    JSON.stringify(
      {
        ok: true,
        dryRun: true,
        webhook: redact(webhook),
        vars,
        next: "Re-run without --dry-run after wrangler login and vercel login.",
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

const wranglerOk = await loggedIn("npx wrangler whoami");
if (!wranglerOk) {
  fail({
    error: "Not logged in to Cloudflare.",
    need: ["cloudflare_login"],
    ask_user: [
      "Run `npx wrangler login` in this repo (browser login), then tell me to continue deploy.",
    ],
  });
}

if (!skipRelay) {
  const vercelOk = await loggedIn("npx vercel whoami", join(ROOT, "vercel-relay"));
  if (!vercelOk) {
    fail({
      error: "Not logged in to Vercel.",
      need: ["vercel_login"],
      ask_user: [
        "Run `npx vercel login` inside vercel-relay (browser login), then tell me to continue deploy.",
      ],
    });
  }
}

let relayUrl = vars.RELAY_URL;
if (!skipRelay) {
  let scene;
  try {
    scene = sceneFromListing(vars.SCENE_LISTING_URL);
  } catch {
    fail({
      error: "SCENE_LISTING_URL is not a valid URL.",
      ask_user: ["Paste a Scene movie-details URL, or set SCENE_ENABLED to false."],
    });
  }

  const envFlags = [
    `VOX_ORIGIN=${vars.VOX_ORIGIN}`,
    `VOX_MOVIE=${vars.VOX_MOVIE_SLUG}`,
    `VOX_CINEMA=${vars.VOX_CINEMA_SLUG}`,
    `SCENE_ORIGIN=${scene.origin}`,
    `SCENE_MOVIE_PATH=${scene.moviePath}`,
  ]
    .map((pair) => `-e ${pair}`)
    .join(" ");

  console.log("Deploying Vercel relay…");
  const deployRelay = await run(
    `npx vercel deploy --prod --yes ${envFlags}`,
    { cwd: join(ROOT, "vercel-relay") },
  );
  if (deployRelay.code !== 0) {
    fail({ error: "Vercel relay deploy failed." });
  }

  relayUrl = lastHttpsUrl(
    `${deployRelay.stdout}\n${deployRelay.stderr}`,
    "[a-z0-9.-]+\\.vercel\\.app",
  );
  if (!relayUrl) {
    fail({
      error: "Vercel deploy succeeded but no *.vercel.app URL was found in output.",
      ask_user: [
        "Paste the Production URL from the Vercel CLI output (https://….vercel.app).",
      ],
    });
  }

  const updated = setJsoncString(source, "RELAY_URL", relayUrl);
  writeFileSync(WRANGLER_PATH, updated);
  console.log(`Wrote RELAY_URL=${relayUrl} to wrangler.jsonc`);
} else if (isPlaceholderRelay(relayUrl)) {
  fail({
    error: "RELAY_URL is still a placeholder and --skip-relay was set.",
    ask_user: ["Deploy vercel-relay and put its https://….vercel.app URL in wrangler.jsonc RELAY_URL."],
  });
}

if (!skipWorker) {
  const currentRelay = getJsoncString(readFileSync(WRANGLER_PATH, "utf8"), "RELAY_URL");
  console.log("Setting DISCORD_WEBHOOK_URL secret (not written to git)…");
  const secret = await run("npx wrangler secret put DISCORD_WEBHOOK_URL", {
    stdin: `${webhook}\n`,
  });
  if (secret.code !== 0) {
    fail({ error: "wrangler secret put DISCORD_WEBHOOK_URL failed." });
  }

  const userId = String(process.env.DISCORD_USER_ID ?? "").trim();
  if (userId) {
    const userSecret = await run("npx wrangler secret put DISCORD_USER_ID", {
      stdin: `${userId}\n`,
    });
    if (userSecret.code !== 0) {
      fail({ error: "wrangler secret put DISCORD_USER_ID failed." });
    }
  }

  const controlToken = String(process.env.CONTROL_TOKEN ?? "").trim();
  if (controlToken) {
    const tokenSecret = await run("npx wrangler secret put CONTROL_TOKEN", {
      stdin: `${controlToken}\n`,
    });
    if (tokenSecret.code !== 0) {
      fail({ error: "wrangler secret put CONTROL_TOKEN failed." });
    }
  }

  console.log("Deploying Cloudflare Worker…");
  const deployWorker = await run("npx wrangler deploy");
  if (deployWorker.code !== 0) {
    fail({ error: "wrangler deploy failed." });
  }

  const workerUrl = lastHttpsUrl(
    `${deployWorker.stdout}\n${deployWorker.stderr}`,
    "[a-z0-9.-]+\\.workers\\.dev",
  );

  const summary = {
    ok: true,
    relayUrl: currentRelay,
    workerUrl: workerUrl ?? null,
    startUrl: workerUrl ? `${workerUrl.replace(/\/$/, "")}/start` : null,
    statusUrl: workerUrl ? `${workerUrl.replace(/\/$/, "")}/status` : null,
    next: workerUrl
      ? `Open ${workerUrl.replace(/\/$/, "")}/start — Discord should get a startup ping. Then check /status.`
      : "Open the workers.dev URL from wrangler output, then hit /start.",
  };
  console.log(JSON.stringify(summary, null, 2));
}
