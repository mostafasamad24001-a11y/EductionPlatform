/**
 * Supabase readiness manifest contract (Phase 1, Prompt 8).
 *
 * `infra/supabase/readiness-manifest.json` is the deployment contract for a
 * future hosted Supabase target. It must stay a *pointer* to the migration
 * system and the configuration contract - never a copy of schema SQL and never
 * a place where a credential can hide. This suite validates it against the
 * repository state it claims to describe, so the manifest cannot silently rot.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const MANIFEST_PATH = join(REPO_ROOT, "infra", "supabase", "readiness-manifest.json");
const DRIZZLE_DIR = join(REPO_ROOT, "packages", "database", "drizzle");
const JOURNAL_PATH = join(DRIZZLE_DIR, "meta", "_journal.json");
const ENV_EXAMPLE_PATH = join(REPO_ROOT, ".env.example");

interface Journal {
  entries: { idx: number; tag: string }[];
}

function loadManifest(): Record<string, unknown> {
  expect(existsSync(MANIFEST_PATH)).toBe(true);
  return JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as Record<string, unknown>;
}

function section(manifest: Record<string, unknown>, name: string): Record<string, unknown> {
  const value = manifest[name];
  expect(value, `manifest section "${name}" must exist`).toBeTypeOf("object");
  return value as Record<string, unknown>;
}

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
  return out;
}

function collectKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, out);
  } else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      out.push(key);
      collectKeys(item, out);
    }
  }
  return out;
}

const REQUIRED_SECTIONS = [
  "migrationSystem",
  "securityModel",
  "storage",
  "auth",
  "environment",
  "seeds",
  "deployment",
  "rollback",
  "rules",
];

describe("supabase readiness manifest", () => {
  const manifest = loadManifest();

  it("declares every required section", () => {
    expect(Object.keys(manifest)).toEqual(expect.arrayContaining(REQUIRED_SECTIONS));
    expect(manifest["$schema"]).toBe("education-platform/supabase-readiness-manifest@1");
    expect(manifest["localFirst"]).toBe(true);
    expect(manifest["hostedSupabaseRequired"]).toBe(false);
    expect(manifest["hostedSupabaseRequiredInProduction"]).toBe(true);
  });

  it("references the migration system instead of embedding schema SQL", () => {
    const migrations = section(manifest, "migrationSystem");
    expect(migrations["schemaEmbeddedInManifest"]).toBe(false);
    expect(migrations["directory"]).toBe("packages/database/drizzle");
    expect(existsSync(join(REPO_ROOT, String(migrations["directory"])))).toBe(true);

    const text = JSON.stringify(manifest);
    for (const forbidden of [
      "CREATE TABLE",
      "CREATE POLICY",
      "ALTER TABLE",
      "CREATE ROLE",
      "CREATE FUNCTION",
      "CREATE INDEX",
      "CREATE TRIGGER",
    ]) {
      expect(text.toUpperCase()).not.toContain(forbidden);
    }
  });

  it("matches the migration chain that actually exists on disk", () => {
    const migrations = section(manifest, "migrationSystem");
    const sqlFiles = readdirSync(DRIZZLE_DIR)
      .filter((file) => file.endsWith(".sql"))
      .map((file) => file.replace(/\.sql$/, ""));
    const journal = JSON.parse(readFileSync(JOURNAL_PATH, "utf8")) as Journal;
    const journalTags = journal.entries.map((entry) => entry.tag);

    expect(sqlFiles).toHaveLength(journalTags.length);
    expect(sqlFiles.sort()).toEqual([...journalTags].sort());
    expect(migrations["count"]).toBe(sqlFiles.length);
    expect(migrations["latest"]).toBe(journalTags[journalTags.length - 1]);
    expect(migrations["next"]).toBeNull();

    // Journal order is the apply order and must be strictly ascending.
    expect(journal.entries.map((entry) => entry.idx)).toEqual(
      [...journal.entries.map((entry) => entry.idx)].sort((a, b) => a - b),
    );

    for (const tag of migrations["phase1Migrations"] as string[]) {
      expect(sqlFiles).toContain(tag);
      expect(journalTags).toContain(tag);
    }
    expect(migrations["phase1Migrations"]).toHaveLength(5);
    expect(sqlFiles).toContain(String(migrations["latest"]));
  });

  it("records no connection string, credential or private key", () => {
    const text = JSON.stringify(manifest);

    expect(text).not.toMatch(/postgres(?:ql)?:\/\//i);
    expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{8,}/);
    expect(text).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/);
    expect(text).not.toMatch(/\b(?:sk|pk|key|secret)[_-][A-Za-z0-9]{16,}/);
    expect(text).not.toMatch(/[A-Fa-f0-9]{32,}/);

    const secretShapedKeys = collectKeys(manifest).filter((key) =>
      /(password|passwd|secret|token|credential|apikey|privatekey|signingkey)$/i.test(key),
    );
    expect(secretShapedKeys).toEqual([]);
  });

  it("lists only environment variable names that the repo actually defines", () => {
    const environment = section(manifest, "environment");
    const storage = section(manifest, "storage");
    const supabaseStorage = storage["supabase"] as Record<string, unknown>;
    const envExample = readFileSync(ENV_EXAMPLE_PATH, "utf8");

    const referenced = [
      ...(environment["requiredInProduction"] as string[]),
      ...(environment["storageProviderSelection"] as string[]),
      ...(environment["secretsNeverRecordedHere"] === undefined
        ? []
        : (environment["secretsNeverRecordedHere"] as string[])),
      ...(supabaseStorage["requiredEnv"] as string[]),
      ...(supabaseStorage["optionalEnv"] as string[]),
    ];
    expect(referenced.length).toBeGreaterThan(0);

    for (const name of referenced) {
      expect(envExample, `${name} must be documented in .env.example`).toMatch(
        new RegExp(`^${name}=`, "m"),
      );
    }

    expect(environment["source"]).toBe(".env.example");
    // Every key the API refuses to boot without in production.
    const envSource = readFileSync(
      join(REPO_ROOT, "apps", "api", "src", "config", "env.ts"),
      "utf8",
    );
    const productionRequired = [
      ...envSource.matchAll(/requireInProduction\(\s*mode,\s*env,\s*"([A-Z0-9_]+)"/g),
    ].map((match) => match[1]);
    const declared = environment["requiredInProduction"] as string[];
    for (const key of productionRequired) {
      expect(declared).toContain(key);
    }
    expect(declared).toContain("API_CORS_ORIGIN");
    expect(envSource).toContain("CORS_ORIGIN_REQUIRED");
  });

  it("keeps storage providers and auth modes in sync with the source of truth", () => {
    const storage = section(manifest, "storage");
    expect(storage["providers"]).toEqual(["local", "supabase"]);
    expect(storage["defaultDevelopment"]).toBe("local");
    expect(storage["defaultProduction"]).toBe("supabase");
    expect((storage["local"] as Record<string, unknown>)["productionAllowed"]).toBe(false);
    expect((storage["supabase"] as Record<string, unknown>)["defaultBucket"]).toBe("content");
    expect((storage["supabase"] as Record<string, unknown>)["bucketVisibility"]).toBe("private");
    expect((storage["supabase"] as Record<string, unknown>)["signedWriteTtlSeconds"]).toBe(1800);

    const factorySource = readFileSync(
      join(REPO_ROOT, "packages", "database", "src", "storage", "storage-factory.ts"),
      "utf8",
    );
    expect(factorySource).toContain('STORAGE_PROVIDERS: readonly StorageProviderType[] = ["local", "supabase"]');
    expect(factorySource).not.toContain("STORAGE_ALLOW_LOCAL_IN_PRODUCTION");

    const auth = section(manifest, "auth");
    const envSource = readFileSync(
      join(REPO_ROOT, "apps", "api", "src", "config", "env.ts"),
      "utf8",
    );
    const authModesLine = envSource
      .split("\n")
      .find((line) => line.includes("const AUTH_MODES ="));
    expect(authModesLine).toBeDefined();
    const sourceModes = [...authModesLine!.matchAll(/"([a-z]+)"/g)].map((match) => match[1]);
    expect(auth["modes"]).toEqual(sourceModes);
    expect(auth["productionAllowedModes"]).toEqual(["supabase", "none"]);
  });

  it("wires seed and verification commands to scripts that exist", () => {
    const seeds = section(manifest, "seeds");
    const deployment = section(manifest, "deployment");
    const databasePackage = JSON.parse(
      readFileSync(join(REPO_ROOT, "packages", "database", "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    const rootPackage = JSON.parse(
      readFileSync(join(REPO_ROOT, "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };

    expect(databasePackage.scripts["db:seed:system"]).toBeDefined();
    expect(databasePackage.scripts["db:seed:demo"]).toBeDefined();
    expect(seeds["productionAllowed"]).toEqual(["system"]);
    expect(seeds["productionForbidden"]).toEqual(["demo", "platformAdmin"]);
    expect(seeds["productionAllowed"]).not.toContain("demo");

    for (const command of deployment["verifyCommands"] as string[]) {
      const script = command.replace(/^pnpm\s+/, "");
      expect(rootPackage.scripts[script], `${command} must exist`).toBeDefined();
    }
    expect(deployment["verifyCommands"]).toContain("pnpm test");
    expect(deployment["verifyCommands"]).toContain("pnpm local:verify");
  });

  it("points rollback at documentation that exists", () => {
    const rollback = section(manifest, "rollback");
    for (const key of ["reference", "backupReference"]) {
      const target = String(rollback[key]);
      expect(existsSync(join(REPO_ROOT, target)), `${target} must exist`).toBe(true);
    }
    expect(String(rollback["migrationPolicy"])).toMatch(/forward-only/);
  });

  it("carries the mandated future-hosting rules", () => {
    const rules = manifest["rules"] as { id: string; statement: string }[];
    const ids = rules.map((rule) => rule.id);
    for (const required of [
      "fresh-production-no-demo-data",
      "no-local-auth-users-migrated",
      "migrations-referenced-not-pasted",
      "no-secrets-in-manifest",
      "local-first-no-hosted-dependency",
      "rls-is-defence-in-depth",
    ]) {
      expect(ids).toContain(required);
    }
    for (const rule of rules) {
      expect(rule.statement.length).toBeGreaterThan(20);
    }

    const allText = collectStrings(manifest).join(" ");
    expect(allText).toMatch(/system seed only/);
    expect(allText).toMatch(/never migrated to a hosted Supabase auth store/);
  });
});
