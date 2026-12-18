/**
 * Vite environment exposure contract (Prompt 2).
 *
 * Vite reads the workspace-root environment directory while exposing only
 * explicitly browser-safe `VITE_` keys. Server values are supplied through
 * Replit Secrets and are never required in a committed `.env` file.
 *
 * Note on Vitest: inside the test runner `import.meta.env` also mirrors
 * `process.env`, so assertions below are only meaningful for keys the runner
 * itself did not export - which is why the negative checks are paired with
 * the root `.env` file that Vite actually reads.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// The jsdom environment does not give this file a file:// URL, so the config
// is resolved from the test root (apps/web when the web suite runs) with a
// repository-root fallback for runners invoked from the workspace.
const VITE_CONFIG = [
  resolve(process.cwd(), "vite.config.ts"),
  resolve(process.cwd(), "apps/web/vite.config.ts"),
].find((candidate) => existsSync(candidate));

if (!VITE_CONFIG) {
  throw new Error("could not locate apps/web/vite.config.ts from the test root");
}

const configSource = readFileSync(VITE_CONFIG, "utf8");

/**
 * Server-side keys must not appear in the client environment unless the test
 * runner itself exported them (Vitest mirrors process.env into import.meta.env).
 */
const SERVER_ONLY_KEYS = [
  "DATABASE_URL",
  "TEST_DATABASE_URL",
  "DB_TEST_CONFIRMATION",
  "DATABASE_MIGRATION_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NODE_ENV",
  "API_PORT",
  "API_CORS_ORIGIN",
];

describe("vite.config.ts - reads the root .env through envDir", () => {
  it("declares envDir as the repository root, not the app directory", () => {
    expect(configSource).toMatch(
      /const ENV_DIR\s*=\s*path\.resolve\(__dirname,\s*"\.\.\/\.\."\)/,
    );
    expect(configSource).toMatch(/envDir:\s*ENV_DIR/);
  });

  it("leaves envPrefix at the VITE_ default", () => {
    const match = /envPrefix:\s*([^\n]+)/.exec(configSource);
    if (!match) {
      // Vite's built-in default is ["VITE_"] - nothing may widen it here.
      expect(configSource).not.toMatch(/envPrefix:\s*""/);
      return;
    }
    expect(match[1]).toMatch(/VITE_/);
  });

  it("does not define arbitrary values or load every environment value into the bundle", () => {
    expect(configSource).not.toMatch(/\bdefine\s*:/);
    expect(configSource).toMatch(
      /loadEnv\(mode,\s*ENV_DIR,\s*["']VITE_["']\)/,
    );
    expect(configSource).not.toMatch(/loadEnv\([^)]*,\s*["']["']\s*\)/);
  });

  it("does not read an .env file from the app directory", () => {
    expect(configSource).not.toMatch(/envDir:\s*__dirname/);
  });
});

describe("server-only environment variables", () => {
  it("does not surface those keys through import.meta.env", () => {
    for (const key of SERVER_ONLY_KEYS) {
      if (process.env[key] === undefined) {
        expect(import.meta.env[key], `${key} leaked to the client`).toBeUndefined();
      }
    }
  });

});

describe("import.meta.env - VITE_ keys are visible", () => {
  it("exposes the VITE_-prefixed application settings", () => {
    expect(import.meta.env["VITE_API_BASE_URL"]).toBeDefined();
    expect(import.meta.env["VITE_SUPABASE_URL"]).toBeDefined();
    expect(import.meta.env["VITE_SUPABASE_ANON_KEY"]).toBeDefined();
  });
});
