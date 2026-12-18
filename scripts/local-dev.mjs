#!/usr/bin/env node
/* eslint-disable no-undef */
/**
 * Local development runtime — starts the API and Web dev servers together.
 *
 * Usage:
 *   pnpm local:dev
 *
 * Behaviour:
 *   - loads the workspace-root .env (process env wins)
 *   - preflights DATABASE_URL (present, parseable, loopback) and AUTH_MODE=local
 *   - starts the API dev server (tsx watch) and the Web dev server (vite)
 *   - waits until both answer HTTP (bounded polling, no fixed sleeps)
 *   - prints the developer-facing URLs
 *   - forwards SIGINT/SIGTERM and tears the whole child process tree down
 *   - exits non-zero if either child dies unexpectedly
 *
 * Exit style: no process.exit() while HTTP sockets may be mid-teardown
 * (that trips a libuv Windows assertion and replaces the exit code with
 * 0xC0000409) - the script sets process.exitCode and unwinds instead.
 *
 * Environment contract (root .env):
 *   DATABASE_URL        loopback development database
 *   AUTH_MODE=local     local development auth mode
 */
import {
  API_ORIGIN,
  API_V1,
  ROOT_DIR,
  WEB_ORIGIN,
  isLoopbackHostname,
  killTree,
  loadRootEnv,
  log,
  logError,
  request,
  spawnCommand,
  waitForHttp,
} from "./lib/local-common.mjs";

const BOOT_TIMEOUT_MS = 45000;

function preflightEnvironment() {
  const databaseUrl = process.env["DATABASE_URL"];
  if (!databaseUrl) {
    logError("local-dev", "FAIL: DATABASE_URL is not set (run: pnpm local:bootstrap)");
    return false;
  }
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    logError("local-dev", "FAIL: DATABASE_URL is not a valid URL");
    return false;
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    logError("local-dev", `FAIL: DATABASE_URL protocol must be postgres, got "${parsed.protocol}"`);
    return false;
  }
  if (!isLoopbackHostname(parsed.hostname)) {
    logError("local-dev", `FAIL: DATABASE_URL host must be loopback, got "${parsed.hostname}"`);
    return false;
  }
  const authMode = process.env["AUTH_MODE"] ?? "supabase";
  if (authMode !== "local") {
    logError("local-dev", `FAIL: AUTH_MODE must be "local" for local development, got "${authMode}"`);
    return false;
  }
  log("local-dev", `preflight OK (DATABASE_URL=${parsed.host}, AUTH_MODE=${authMode})`);
  return true;
}

async function main() {
  loadRootEnv();

  if (!preflightEnvironment()) {
    process.exitCode = 1;
    return;
  }

  const children = [];
  let shuttingDown = false;
  let finalCode = 0;
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });

  /** One-way shutdown: kill the child trees and release the done promise. */
  const shutdown = (code, reason) => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (reason) log("local-dev", reason);
    if (code !== 0 && finalCode === 0) finalCode = code;
    for (const child of children) killTree(child);
    resolveDone();
  };

  process.on("SIGINT", () => shutdown(0, "SIGINT received - shutting down"));
  process.on("SIGTERM", () => shutdown(0, "SIGTERM received - shutting down"));

  const start = (name, args) => {
    const { child } = spawnCommand("pnpm", args, { cwd: ROOT_DIR });
    children.push(child);
    log("local-dev", `${name} started (pid=${child.pid})`);
    return child;
  };

  log("local-dev", "starting API dev server (tsx watch)");
  start("api", ["--filter", "@education-template/api", "run", "dev"]);
  log("local-dev", "starting Web dev server (vite)");
  start("web", ["--filter", "@education-template/web", "run", "dev"]);

  for (const child of children) {
    child.on("exit", (code, signal) => {
      if (shuttingDown) return;
      logError(
        "local-dev",
        `child exited unexpectedly (code=${code}, signal=${signal}) - stopping runtime`,
      );
      shutdown(code === 0 || code === null ? 1 : code, null);
    });
  }

  // --- Readiness ------------------------------------------------------------
  log("local-dev", `waiting for API on ${API_V1}/health`);
  if (!(await waitForHttp(`${API_V1}/health`, BOOT_TIMEOUT_MS))) {
    logError("local-dev", "FAIL: API did not become ready in time");
    shutdown(1, null);
    await done;
    process.exitCode = finalCode;
    return;
  }
  const health = await request(`${API_V1}/health`);
  if (!health.ok || health.json?.status !== "ok") {
    logError("local-dev", "FAIL: API health endpoint did not report status ok");
    shutdown(1, null);
    await done;
    process.exitCode = finalCode;
    return;
  }

  log("local-dev", `waiting for Web on ${WEB_ORIGIN}/`);
  if (!(await waitForHttp(`${WEB_ORIGIN}/`, BOOT_TIMEOUT_MS))) {
    logError("local-dev", "FAIL: Web dev server did not become ready in time");
    shutdown(1, null);
    await done;
    process.exitCode = finalCode;
    return;
  }

  log("local-dev", `API   ${API_ORIGIN}/api/v1`);
  log("local-dev", `Web   ${WEB_ORIGIN}`);
  log("local-dev", "runtime ready - press Ctrl+C to stop");

  // Stay alive until a signal arrives or a child dies.
  await done;
  shutdown(0, null);
  for (const child of children) killTree(child);
  process.exitCode = finalCode;
}

main().catch((error) => {
  logError(
    "local-dev",
    `FAIL: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
