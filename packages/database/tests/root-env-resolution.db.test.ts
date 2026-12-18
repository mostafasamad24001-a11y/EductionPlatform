/**
 * Root `.env` resolution for the database CLIs (Prompt 2 env contract).
 *
 * Every database CLI must resolve the workspace-root `.env` from its OWN
 * module location, never from `process.cwd()`. These tests prove that by
 * running each CLI from a foreign directory that contains a DECOY `.env`
 * (so a cwd-based lookup cannot succeed unnoticed), with the database keys
 * stripped from the child environment.
 *
 * No assertion depends on a reachable database - only on each CLI resolving
 * its environment before it tries to connect.
 */
import { describe, it, expect, afterAll, afterEach } from "vitest";
import { spawn } from "node:child_process";
import { rmSync, mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadEnvFile } from "../src/env/local-env.js";

const PKG_DIR = process.cwd();
const TSX_CLI = resolve(PKG_DIR, "node_modules/tsx/dist/cli.mjs");
const ENV_CHECK = resolve(PKG_DIR, "scripts/local-env-check.ts");
const SEED_CLI = resolve(PKG_DIR, "src/seeds/seed-cli.ts");

/** Directory whose ./.env is NOT the workspace root. */
const FOREIGN_CWD = mkdtempSync(join(tmpdir(), "education-root-env-"));

const DB_KEYS = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "TEST_DATABASE_URL",
  "DB_TEST_CONFIRMATION",
];

const PROBE_KEY = "EDU_TEMPLATE_LOAD_ENV_PROBE";

function childEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of DB_KEYS) {
    delete env[key];
  }
  delete env[PROBE_KEY];
  return env;
}

function runNode(
  scriptPath: string,
  cwd: string,
  args: string[] = [],
): Promise<{ code: number; output: string }> {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [TSX_CLI, scriptPath, ...args], {
      cwd,
      env: childEnv(),
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    child.on("close", (code) => {
      resolvePromise({ code: code === null ? -1 : code, output });
    });
  });
}

// A decoy file: any cwd-based lookup resolves HERE instead of the workspace
// root, and the guard rejects it because both targets would be identical.
writeFileSync(
  join(FOREIGN_CWD, ".env"),
  [
    "DATABASE_URL=postgresql://decoy.invalid:1/decoy",
    "TEST_DATABASE_URL=postgresql://decoy.invalid:1/decoy",
    "DB_TEST_CONFIRMATION=development",
    `${PROBE_KEY}=from-cwd-decoy`,
  ].join("\n"),
  "utf8",
);

afterAll(() => {
  rmSync(FOREIGN_CWD, { recursive: true, force: true });
});

afterEach(() => {
  delete process.env[PROBE_KEY];
});

describe("loadEnvFile (src/env/local-env.ts)", () => {
  const decoyPath = join(FOREIGN_CWD, ".env");

  it("fills a key that is not already set", () => {
    delete process.env[PROBE_KEY];
    const originalDatabaseUrl = process.env["DATABASE_URL"];
    delete process.env["DATABASE_URL"];
    try {
      expect(loadEnvFile(decoyPath)).toBe(true);
      expect(process.env[PROBE_KEY]).toBe("from-cwd-decoy");
      expect(process.env["DATABASE_URL"]).toBe(
        "postgresql://decoy.invalid:1/decoy",
      );
    } finally {
      if (originalDatabaseUrl === undefined) {
        delete process.env["DATABASE_URL"];
      } else {
        process.env["DATABASE_URL"] = originalDatabaseUrl;
      }
    }
  });

  it("never overrides a key that is already set", () => {
    process.env[PROBE_KEY] = "from-process";
    expect(loadEnvFile(decoyPath)).toBe(true);
    expect(process.env[PROBE_KEY]).toBe("from-process");
  });

  it("returns false for a missing file and leaves the environment alone", () => {
    delete process.env[PROBE_KEY];
    expect(
      loadEnvFile(join(FOREIGN_CWD, "definitely-not-here.env")),
    ).toBe(false);
    expect(process.env[PROBE_KEY]).toBeUndefined();
  });
});

describe("database CLIs resolve the workspace-root .env from their own module", () => {
  it("local-env-check loads the real root .env, not the cwd decoy", async () => {
    const { code, output } = await runNode(ENV_CHECK, FOREIGN_CWD);
    expect(output).not.toContain("decoy.invalid");
    expect(output).toContain("ENV CHECK PASS [env-file]");
    expect(output).toMatch(/ENV CHECK (OK|FAILED)/);
    expect(code).toBe(output.includes("ENV CHECK OK") ? 0 : 1);
  }, 30000);

  it("seed-cli resolves the root .env without connecting to a database", async () => {
    const { code, output } = await runNode(SEED_CLI, FOREIGN_CWD, [
      "--check-env-probe",
    ]);
    expect(output).not.toContain("decoy.invalid");
    expect(output).toContain("ENV PROBE ABSENT");
    expect(code).toBe(0);
  }, 60000);

  it("local-env-check runs identically from the package directory", async () => {
    const { code, output } = await runNode(ENV_CHECK, PKG_DIR);
    expect(output).not.toContain("decoy.invalid");
    expect(output).toMatch(/ENV CHECK (OK|FAILED)/);
    expect(code).toBe(output.includes("ENV CHECK OK") ? 0 : 1);
  }, 30000);
});
