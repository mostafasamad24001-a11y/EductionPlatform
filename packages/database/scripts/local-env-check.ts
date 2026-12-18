/**
 * Local environment contract check.
 *
 * Run from the repository root:  pnpm local:env:check
 * (also the first step of       pnpm local:db:prepare)
 *
 * Validates that the workspace-root .env describes a safe LOCAL split
 * between the development database and the test database:
 *
 *   1. env-file    root .env exists
 *   2. dev-target  DATABASE_URL is present, parseable, loopback, non-production
 *   3. test-target TEST_DATABASE_URL is present, parseable, loopback,
 *                  non-production, DB_TEST_CONFIRMATION=development, and
 *                  resolves to a *different* database than DATABASE_URL /
 *                  DATABASE_MIGRATION_URL
 *
 * VITE_* keys are reported for information only; they do not affect the
 * exit code. Required keys depend on VITE_AUTH_MODE: "local" needs only
 * VITE_API_BASE_URL (no Supabase keys - the persona picker boots without
 * them); the default "supabase" mode needs all three keys, otherwise the
 * web app will not boot.
 *
 * Exit contract: every check passes -> 0; any failure -> 1 with the check
 * named. Output never contains a value, a connection string or a credential.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "../src/env/local-env.js";
import {
  assertLocalDevelopmentDatabaseUrl,
  assertSafeTestDatabaseUrl,
} from "../src/env/test-database-guard.js";

const ROOT_ENV_FILE = fileURLToPath(
  new URL("../../../.env", import.meta.url),
);

const WEB_BASE_KEYS = ["VITE_API_BASE_URL"] as const;
const WEB_SUPABASE_KEYS = [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_ANON_KEY",
] as const;

type CheckOutcome = "pass" | "fail";

function pass(name: string, detail: string): CheckOutcome {
  console.log(`ENV CHECK PASS [${name}]: ${detail}`);
  return "pass";
}

function fail(name: string, detail: string): CheckOutcome {
  console.error(`ENV CHECK FAIL [${name}]: ${detail}`);
  return "fail";
}

function isSet(key: string): boolean {
  const value = process.env[key];
  return value !== undefined && value.trim() !== "";
}

function main(): void {
  const outcomes: CheckOutcome[] = [];
  let loaded = false;

  if (!existsSync(ROOT_ENV_FILE)) {
    outcomes.push(
      fail("env-file", "root .env not found - run: cp .env.example .env"),
    );
  } else {
    outcomes.push(pass("env-file", "root .env found"));
    loaded = loadEnvFile(ROOT_ENV_FILE);
    if (!loaded) {
      outcomes.push(fail("env-file", "root .env could not be read"));
    }
  }

  if (loaded) {
    try {
      assertLocalDevelopmentDatabaseUrl(process.env);
      outcomes.push(
        pass("dev-target", "DATABASE_URL is local and non-production"),
      );
    } catch (error) {
      outcomes.push(fail("dev-target", error instanceof Error ? error.message : "invalid"));
    }

    try {
      assertSafeTestDatabaseUrl(process.env);
      outcomes.push(
        pass("test-target", "TEST_DATABASE_URL is local, non-production and distinct from DATABASE_URL"),
      );
    } catch (error) {
      outcomes.push(fail("test-target", error instanceof Error ? error.message : "invalid"));
    }
  }

  // Informational only: in local auth mode the web app boots with
  // VITE_API_BASE_URL alone - missing Supabase keys are expected, not a
  // problem, so they are not reported as absent.
  const webAuthMode = (process.env["VITE_AUTH_MODE"] ?? "supabase").trim();
  const requiredWebKeys =
    webAuthMode === "local"
      ? WEB_BASE_KEYS
      : [...WEB_BASE_KEYS, ...WEB_SUPABASE_KEYS];
  const missingWebKeys = requiredWebKeys.filter((key) => !isSet(key));
  if (missingWebKeys.length === 0) {
    console.log(
      `ENV CHECK INFO [web-env]: all VITE_ keys required by VITE_AUTH_MODE=${webAuthMode} are present`,
    );
  } else if (webAuthMode === "local") {
    console.log(
      `ENV CHECK INFO [web-env]: ${missingWebKeys.join(", ")} absent - set it for the web app (Supabase keys are not required in local mode)`,
    );
  } else {
    console.log(
      `ENV CHECK INFO [web-env]: ${missingWebKeys.length}/${requiredWebKeys.length} VITE_ keys absent - the web app will not boot until they are set`,
    );
  }

  const failures = outcomes.filter((outcome) => outcome === "fail").length;
  if (failures > 0) {
    console.error(`ENV CHECK FAILED: ${failures} of ${outcomes.length} checks failed`);
    process.exitCode = 1;
    return;
  }
  console.log(`ENV CHECK OK: ${outcomes.length} checks passed`);
}

main();
