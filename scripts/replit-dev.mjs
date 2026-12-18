/* eslint-disable no-undef */
import "./replit-env.mjs";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const data = path.join(root, "pgdata-replit");
const socket = path.join(data, "socket");
const startupLock = path.join(data, ".startup.lock");

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (${result.status})`);
}

// The existing local setup tools require the canonical file to exist.
if (!existsSync(".env")) writeFileSync(".env", "# Replit demo settings are supplied by scripts/replit-env.mjs\n", { mode: 0o600 });
if (!existsSync(path.join(data, "PG_VERSION"))) {
  run("initdb", ["-D", data, "--username=runner", "--auth-local=trust", "--auth-host=trust", "--encoding=UTF8", "--no-locale"]);
}
mkdirSync(socket, { recursive: true, mode: 0o700 });
// Serialize concurrent workflow starts around the status check and start.
// Without this lock, two launches can both see no postmaster.pid and race
// while PostgreSQL creates it, leaving an empty lock file and an unavailable API.
const postgresStart = spawnSync(
  "flock",
  [
    "-x",
    startupLock,
    "bash",
    "-c",
    'pg_ctl -D "$1" status >/dev/null 2>&1 || exec pg_ctl -D "$1" -l "$2" -o "$3" -w start',
    "--",
    data,
    path.join(data, "server.log"),
    `-h 127.0.0.1 -p 55432 -k ${socket}`,
  ],
  { stdio: "inherit", env: process.env },
);
if (postgresStart.error) throw postgresStart.error;
if (postgresStart.status !== 0) throw new Error(`PostgreSQL startup failed (${postgresStart.status})`);
run("corepack", ["pnpm", "--filter", "@education-template/shared", "run", "build"]);
run("corepack", ["pnpm", "--filter", "@education-template/database", "run", "build"]);
if (!existsSync(path.join(data, ".demo-ready"))) {
  run("corepack", ["pnpm", "local:bootstrap"]);
  writeFileSync(path.join(data, ".demo-ready"), "ready\n");
}
await import("./local-dev.mjs");
