#!/usr/bin/env node
/* eslint-disable no-undef */
/**
 * Local development bootstrap — prepares a fresh workspace in one command.
 *
 * Usage:
 *   pnpm local:bootstrap
 *
 * Steps (fail-fast; each step is named in the output):
 *   1. build shared and database packages  pnpm run build:packages
 *   2. prepare database  pnpm local:db:prepare
 *                        (env contract check -> dev DB prepare -> migrate ->
 *                         seed system roles/permissions)
 *   3. seed demo         pnpm db:seed:demo
 *                        (deterministic, idempotent demo universe)
 *
 * After it succeeds:
 *   pnpm local:dev       start API + Web dev servers
 *   pnpm local:smoke     read-only smoke checks (another terminal)
 *   pnpm local:verify    full local verification gate (run twice; stable)
 *
 * Local-first only: no cloud services, no new dependencies.
 */
import { log, logError, runPnpm } from "./lib/local-common.mjs";

const STEPS = [
  {
    name: "build shared and database packages",
    args: ["run", "build:packages"],
  },
  {
    name: "prepare development database (env check, migrate, system seed)",
    args: ["local:db:prepare"],
  },
  {
    name: "seed demo universe",
    args: ["db:seed:demo"],
  },
];

async function main() {
  log("local-bootstrap", "starting workspace bootstrap");

  for (const step of STEPS) {
    log("local-bootstrap", `step: ${step.name}`);
    const result = await runPnpm(step.args);
    if (result.code !== 0) {
      logError(
        "local-bootstrap",
        `FAIL: step "${step.name}" exited with code ${result.code}`,
      );
      process.exit(1);
    }
  }

  log("local-bootstrap", "bootstrap complete");
  log("local-bootstrap", "next: pnpm local:dev  (then pnpm local:smoke)");
}

main().catch((error) => {
  logError(
    "local-bootstrap",
    `FAIL: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
