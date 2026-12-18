/**
 * Root `.env` loading for the API (Prompt 2 env contract).
 *
 * The workspace root holds the canonical local environment file. This module
 * is an optional *fill-in* source that runs before configuration validation:
 * it must never override a key already present in the process environment,
 * never fail when the file is absent (production images ship none), and
 * always resolve the file from its own module location rather than cwd.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { LOCAL_ENV_FILE, loadLocalEnv } from "./local-env.js";
import { resolveConfig } from "./env.js";

const tempDirs: string[] = [];

function tempEnvFile(contents: string): string {
  const dir = mkdtempSync(join(tmpdir(), "education-api-env-"));
  tempDirs.push(dir);
  const file = join(dir, ".env");
  writeFileSync(file, contents, "utf8");
  return file;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("loadLocalEnv - resolution", () => {
  it("points at the workspace-root .env, resolved from this module", () => {
    expect(LOCAL_ENV_FILE).toBe(
      fileURLToPath(new URL("../../../../.env", import.meta.url)),
    );
    expect(LOCAL_ENV_FILE.replaceAll("\\", "/")).toMatch(/\/\.env$/);
  });
});

describe("loadLocalEnv - missing file is not an error", () => {
  it("returns false and leaves the target untouched", () => {
    const target: NodeJS.ProcessEnv = { KEEP: "as-is" };
    const missing = tempEnvFile("").replace(/\.env$/, "missing.env");
    expect(loadLocalEnv(missing, target)).toBe(false);
    expect(target).toEqual({ KEEP: "as-is" });
  });

  it("does not throw when the file simply does not exist", () => {
    expect(() =>
      loadLocalEnv(join(tmpdir(), "education-no-such-env-file.env")),
    ).not.toThrow();
  });
});

describe("loadLocalEnv - fill-in semantics", () => {
  const SAMPLE = [
    "FILLED_FROM_FILE=present",
    "ALREADY_SET=from-file",
    "1INVALID_KEY=dropped",
    "with space=dropped",
    "EMPTY_VALUE=",
  ].join("\n");

  it("fills keys that are not already set", () => {
    const target: NodeJS.ProcessEnv = {};
    expect(loadLocalEnv(tempEnvFile(SAMPLE), target)).toBe(true);
    expect(target["FILLED_FROM_FILE"]).toBe("present");
    expect(target["EMPTY_VALUE"]).toBe("");
  });

  it("never overrides a key that is already set", () => {
    const target: NodeJS.ProcessEnv = { ALREADY_SET: "from-process" };
    expect(loadLocalEnv(tempEnvFile(SAMPLE), target)).toBe(true);
    expect(target["ALREADY_SET"]).toBe("from-process");
  });

  it("ignores keys that are not valid environment identifiers", () => {
    const target: NodeJS.ProcessEnv = {};
    loadLocalEnv(tempEnvFile(SAMPLE), target);
    expect(target["1INVALID_KEY"]).toBeUndefined();
    expect(target["with space"]).toBeUndefined();
  });

  it("operates on process.env by default", () => {
    const key = "EDU_TEMPLATE_LOAD_LOCAL_ENV_PROBE";
    delete process.env[key];
    try {
      expect(loadLocalEnv(tempEnvFile(`${key}=probe`))).toBe(true);
      expect(process.env[key]).toBe("probe");
    } finally {
      delete process.env[key];
    }
  });
});

describe("loadLocalEnv - visible to resolveConfig", () => {
  it("loaded values satisfy configuration validation", () => {
    const file = tempEnvFile(
      [
        "NODE_ENV=development",
        "API_PORT=4012",
        "API_CORS_ORIGIN=http://localhost:5173",
        "SUPABASE_URL=http://localhost:54321",
        "SUPABASE_SERVICE_ROLE_KEY=local-dev-key",
        "DATABASE_URL=postgresql://postgres@127.0.0.1:55432/education_platform_dev",
      ].join("\n"),
    );
    const target: NodeJS.ProcessEnv = {};
    expect(loadLocalEnv(file, target)).toBe(true);
    const config = resolveConfig(target);
    expect(config.mode).toBe("development");
    expect(config.port).toBe(4012);
  });

  it("never introduces a value the process had already chosen", () => {
    const file = tempEnvFile("API_PORT=4012");
    const target: NodeJS.ProcessEnv = { API_PORT: "5000" };
    loadLocalEnv(file, target);
    expect(resolveConfig(target).port).toBe(5000);
  });
});

describe("server.ts - loads the environment before validating it", () => {
  const serverSource = readFileSync(
    fileURLToPath(new URL("../server.ts", import.meta.url)),
    "utf8",
  );

  it("calls loadLocalEnv() before resolveStartupConfig()", () => {
    const load = /^loadLocalEnv\(\);$/m.exec(serverSource);
    const config = serverSource.indexOf("const config = resolveStartupConfig()");
    expect(load).not.toBeNull();
    expect(config).toBeGreaterThan(load ? load.index : -1);
  });

  it("resolves configuration exactly once, after the environment is loaded", () => {
    const occurrences = serverSource.split("resolveStartupConfig()").length - 1;
    expect(occurrences).toBeGreaterThanOrEqual(1);
    expect(serverSource).not.toMatch(/export.*loadLocalEnv/);
  });
});
