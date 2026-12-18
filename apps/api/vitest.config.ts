import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";
import path from "node:path";
import { loadLocalEnv } from "./src/config/local-env.js";

// The workspace root holds the canonical local environment file. Loading it
// here makes TEST_DATABASE_URL / DB_TEST_CONFIRMATION available to the global
// setup and to every worker (which inherits this process environment) before
// any test file runs. process.env always wins: loadLocalEnv only fills keys
// that are missing, and a missing file is not an error.
const ROOT_ENV = path.resolve(__dirname, "../../.env");
if (existsSync(ROOT_ENV)) {
  loadLocalEnv(ROOT_ENV);
}

// The local development identity provider must never leak into the suite: the
// suite exercises the hosted pipeline (with the JWKS override) unless a test
// explicitly opts in with vi.stubEnv("AUTH_MODE", "local"). Pinning the mode
// here also keeps resolveConfig(process.env) from demanding the local signing
// secret or a loopback database during tests.
process.env.AUTH_MODE = "supabase";

// DATABASE_URL is deliberately NOT overridden here. The split-database
// contract (DATABASE_URL = development target, TEST_DATABASE_URL = a different
// disposable target) stays intact in this process so the fail-closed guard in
// globalSetup can validate it; the application pool takes the test target
// through getDb() when the suite runs under Vitest - see
// src/lib/db/database.ts.

export default defineConfig({
  resolve: {
    alias: {
      "@education-template/shared": path.resolve(
        __dirname,
        "../../packages/shared/src",
      ),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
    globalSetup: ["./src/test/audit-trigger-global-setup.ts"],
    // API integration files share one disposable PostgreSQL database. Serial
    // execution avoids cross-file lease races and hook timeouts under load.
    maxWorkers: 1,
    testTimeout: 15000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
    },
  },
});
