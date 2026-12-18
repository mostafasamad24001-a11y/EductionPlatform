import { spawnSync } from "node:child_process";
import process from "node:process";

const domain = process.env.REPLIT_DEV_DOMAIN?.trim();
if (!domain) {
  throw new Error(
    "REPLIT_DEV_DOMAIN is required to build a native app for Replit development.",
  );
}

let origin;
try {
  const parsed = new URL(`https://${domain}`);
  if (
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("Invalid development host.");
  }
  parsed.port = "5000";
  origin = parsed.origin;
} catch {
  throw new Error("REPLIT_DEV_DOMAIN must be a valid development hostname.");
}

const env = {
  ...process.env,
  VITE_AUTH_MODE: "local",
  VITE_BUILD_TARGET: "development",
  VITE_API_BASE_URL: `${origin}/api/v1`,
  CAPACITOR_BUILD_TARGET: "development",
};

function run(args) {
  const result = spawnSync("pnpm", args, {
    cwd: new URL("..", import.meta.url),
    env,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`pnpm ${args.join(" ")} failed (${result.status}).`);
  }
}

console.log("Building native development assets against the Replit dev API.");
run(["run", "build"]);
run(["exec", "cap", "sync"]);
