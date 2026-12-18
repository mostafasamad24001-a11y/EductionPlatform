/**
 * Safely prepare the disposable test database before running the canonical
 * workspace test command. This provisions only TEST_DATABASE_URL, applies the
 * repository migration journal, and seeds system roles/permissions.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { loadEnvFile } from "../src/env/local-env.js";
import {
  assertLocalDevelopmentDatabaseUrl,
  assertSafeTestDatabaseUrl,
  TestDatabaseGuardError,
} from "../src/env/test-database-guard.js";

const ROOT_DIRECTORY = fileURLToPath(new URL("../../../", import.meta.url));
const ROOT_ENV_FILE = resolve(ROOT_DIRECTORY, ".env");
const SAFE_ENV_KEYS = [
  "PATH",
  "HOME",
  "TMPDIR",
  "CI",
  "NODE_ENV",
  "COREPACK_HOME",
  "COREPACK_ENABLE_PROJECT_SPEC",
  "COREPACK_ENABLE_DOWNLOAD_PROMPT",
  "PNPM_HOME",
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_MIGRATION_OBJECT_ROLE",
  "TEST_DATABASE_URL",
  "DB_TEST_CONFIRMATION",
] as const;

function safeChildEnvironment(
  overrides: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const key of SAFE_ENV_KEYS) {
    const value = process.env[key];
    if (value !== undefined) environment[key] = value;
  }
  return { ...environment, ...overrides };
}

function runPnpm(
  step: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<void> {
  return new Promise((resolveStep, rejectStep) => {
    const child = spawn("pnpm", args, {
      cwd: ROOT_DIRECTORY,
      env,
      stdio: "inherit",
    });
    child.once("error", () => {
      rejectStep(new Error(`Could not start the package manager for ${step}.`));
    });
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolveStep();
      } else {
        rejectStep(
          new Error(
            `${step} failed (${signal ? `signal ${signal}` : `exit ${code ?? "unknown"}`}).`,
          ),
        );
      }
    });
  });
}

async function main(): Promise<void> {
  if (!loadEnvFile(ROOT_ENV_FILE)) {
    console.error("LOCAL TEST DB FAIL [env-file]: root .env is required.");
    process.exitCode = 1;
    return;
  }

  try {
    assertLocalDevelopmentDatabaseUrl(process.env);
    assertSafeTestDatabaseUrl(process.env);
  } catch (error) {
    const check =
      error instanceof TestDatabaseGuardError ? error.check : "local-contract";
    console.error(
      `LOCAL TEST DB FAIL [${check}]: run pnpm local:env:check for a safe diagnostic.`,
    );
    process.exitCode = 1;
    return;
  }

  const testDatabaseUrl = process.env["TEST_DATABASE_URL"];
  if (testDatabaseUrl === undefined || testDatabaseUrl.trim() === "") {
    console.error("LOCAL TEST DB FAIL [env]: TEST_DATABASE_URL is required.");
    process.exitCode = 1;
    return;
  }

  try {
    console.log("LOCAL TEST DB: provisioning the isolated test target.");
    await runPnpm(
      "test database provisioning",
      [
        "--filter",
        "@education-template/database",
        "run",
        "local:db:prepare",
        "--",
        "--database=TEST_DATABASE_URL",
      ],
      safeChildEnvironment(),
    );

    const testDatabaseEnvironment = safeChildEnvironment({
      DATABASE_URL: testDatabaseUrl,
      DATABASE_MIGRATION_URL: testDatabaseUrl,
    });
    await runPnpm("test database migrations", ["run", "db:migrate"], testDatabaseEnvironment);
    await runPnpm(
      "test database restricted and request role grants",
      ["--filter", "@education-template/database", "run", "local:db:prepare-rls-role", "--", "--database=TEST_DATABASE_URL"],
      safeChildEnvironment(),
    );
    await runPnpm("test system seed", ["run", "db:seed:system"], testDatabaseEnvironment);
    console.log(
      "LOCAL TEST DB READY: migrations applied and system roles/permissions seeded; demo tenant data was not seeded.",
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "unexpected preparation failure";
    console.error(`LOCAL TEST DB FAIL: ${message}`);
    process.exitCode = 1;
  }
}

void main();
