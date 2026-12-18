/**
 * Migration-runner process tests (Release Hardening plan §43/§68).
 *
 * All database work runs against disposable scratch databases created on the
 * TEST server only — never DATABASE_URL, never production. The repository's
 * real drizzle/ directory and journal are read-only for these tests.
 *
 * Cases (plan §75 "Migrate runner + smoke: 7 process-level cases" — process-level cases):
 *   1. fresh apply against a disposable database -> exit 0, all 64 migrations applied
 *   2. idempotent re-run -> exit 0, "0 applied, 64 skipped"
 *   3. injected failing migration (scratch journal copy) -> exit 1, failing tag named,
 *      no further files applied after the failure
 *   4. concurrent runners serialize through the database advisory lock
 *   5. production requires an explicit migration URL rather than runtime credentials
 *   6. repository journal/directory stay consistent (64 entries, latest 0064)
 *
 * P10 (Phase-8 closure) pin refresh: the pins above were stale (32/0031 from
 * the Phase-4 era) and the chain used to abort at 0034_submission_files
 * (FK to a `file_metadata` table that exists in no migration) and at
 * 0036_prompt1_question_bank (1-vs-2 column FK mismatch). Both were repaired
 * during Phase-8 closure — neither had ever been applied to any database.
 * 0045 repairs app_security.ensure_default_year_is_current (unqualified enum
 * under a hardened search_path). The pins now certify a full from-zero
 * replay of the whole chain.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn } from "node:child_process";
import { config as dotenvConfig } from "dotenv";
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
  rmSync,
  readdirSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import postgres from "postgres";
import { LEGACY_MIGRATION_HASHES } from "../migration-hash-aliases.mjs";

dotenvConfig({ path: resolve(process.cwd(), "../../.env") });

const PKG_DIR = process.cwd();
const MIGRATE_PATH = resolve(PKG_DIR, "migrate.mjs");
const DRIZZLE_DIR = resolve(PKG_DIR, "drizzle");

const REQUIRED_CONFIRMATION = "development";
const FRESH_DB = `rh_migrate_fresh_${Date.now().toString(36)}`;
const FAIL_DB = `rh_migrate_fail_${Date.now().toString(36)}`;
const CONCURRENT_DB = `rh_migrate_parallel_${Date.now().toString(36)}`;

let admin: ReturnType<typeof postgres>;
let tempDir: string | null = null;
let testUrl: string;

function requireTestEnv(): string {
  const url = process.env["TEST_DATABASE_URL"];
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is required for migration-runner tests. " +
        "This prevents accidental execution against production databases."
    );
  }
  if (process.env["DB_TEST_CONFIRMATION"] !== REQUIRED_CONFIRMATION) {
    throw new Error("DB_TEST_CONFIRMATION must be set to 'development' to run migration-runner tests.");
  }
  return url;
}

function scratchUrl(url: string, dbName: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${dbName}`;
  return parsed.toString();
}

function runMigrate(scriptPath: string, cwd: string, env: Record<string, string>): Promise<{ code: number; output: string }> {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd,
      env: { ...process.env, ...env },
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

async function scalar(client: ReturnType<typeof postgres>, query: string): Promise<number> {
  const rows = await client.unsafe(query);
  return Number(rows[0]["n"]);
}

function scratchClient(url: string, dbName: string): ReturnType<typeof postgres> {
  return postgres(scratchUrl(url, dbName), { max: 1, onnotice: () => {} });
}

function buildFailureScratch(): string {
  const dir = mkdtempSync(resolve(PKG_DIR, ".tmp-migrate-fail-"));
  copyFileSync(MIGRATE_PATH, join(dir, "migrate.mjs"));
  copyFileSync(
    join(PKG_DIR, "migration-validation.mjs"),
    join(dir, "migration-validation.mjs"),
  );
  writeFileSync(
    join(dir, "migration-hash-aliases.mjs"),
    "export const LEGACY_MIGRATION_HASHES = {};\n",
  );
  mkdirSync(join(dir, "drizzle", "meta"), { recursive: true });
  const when = Date.now();
  const journal = {
    version: "7",
    dialect: "postgresql",
    entries: [
      { idx: 0, version: "7", when, tag: "0000_p4_before_ok", breakpoints: true },
      { idx: 1, version: "7", when: when + 1, tag: "0001_p4_migrate_fail", breakpoints: true },
      { idx: 2, version: "7", when: when + 2, tag: "0002_p4_after_never", breakpoints: true },
    ],
  };
  writeFileSync(join(dir, "drizzle", "meta", "_journal.json"), JSON.stringify(journal, null, 2));
  writeFileSync(join(dir, "drizzle", "0000_p4_before_ok.sql"), "CREATE TABLE p4_before_ok (id integer PRIMARY KEY);");
  writeFileSync(join(dir, "drizzle", "0001_p4_migrate_fail.sql"), "SELECT * FROM table_that_does_not_exist_xyz;");
  writeFileSync(join(dir, "drizzle", "0002_p4_after_never.sql"), "CREATE TABLE p4_after_never (id integer PRIMARY KEY);");
  return dir;
}

beforeAll(async () => {
  testUrl = requireTestEnv();
  admin = postgres(testUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${FRESH_DB}`);
  await admin.unsafe(`CREATE DATABASE ${FAIL_DB}`);
  await admin.unsafe(`CREATE DATABASE ${CONCURRENT_DB}`);
  // Documented environment precondition (same as announcements/audit migration
  // tests): migration 0002 adds a foreign key to the identity provider's
  // auth.users table, which is managed outside this migration set.
  const fresh = scratchClient(testUrl, FRESH_DB);
  await fresh.unsafe(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  `);
  await fresh.end();
  const concurrent = scratchClient(testUrl, CONCURRENT_DB);
  await concurrent.unsafe(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  `);
  await concurrent.end();
  tempDir = buildFailureScratch();
});

afterAll(async () => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
  if (admin) {
    await admin.unsafe(`DROP DATABASE IF EXISTS ${FRESH_DB} WITH (FORCE)`);
    await admin.unsafe(`DROP DATABASE IF EXISTS ${FAIL_DB} WITH (FORCE)`);
    await admin.unsafe(`DROP DATABASE IF EXISTS ${CONCURRENT_DB} WITH (FORCE)`);
    await admin.end();
  }
});

describe("migration runner (migrate.mjs) — plan §43 exit-code contract", () => {
  it("fresh apply against a disposable database exits 0 and applies all 64 migrations", async () => {
    const { code, output } = await runMigrate(MIGRATE_PATH, PKG_DIR, {
      DATABASE_MIGRATION_URL: scratchUrl(testUrl, FRESH_DB),
    });
    expect(output).toContain("Done:");
    expect(code).toBe(0);
    expect(output).toMatch(/64 applied, 0 skipped/);

    const db = scratchClient(testUrl, FRESH_DB);
    try {
      const applied = await scalar(db, "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations");
      expect(applied).toBe(64);
      const tables = await scalar(
        db,
        "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
      );
      expect(tables).toBe(62);
    } finally {
      await db.end();
    }
  }, 60000);

  it("idempotent re-run exits 0 with zero applied", async () => {
    const { code, output } = await runMigrate(MIGRATE_PATH, PKG_DIR, {
      DATABASE_MIGRATION_URL: scratchUrl(testUrl, FRESH_DB),
    });
    expect(code).toBe(0);
    expect(output).toMatch(/0 applied, 64 skipped \(already applied\)/);
  }, 30000);

  it("serializes two fresh migration runners without duplicate or partial history", async () => {
    const migrationUrl = scratchUrl(testUrl, CONCURRENT_DB);
    const runs = await Promise.all([
      runMigrate(MIGRATE_PATH, PKG_DIR, { DATABASE_MIGRATION_URL: migrationUrl }),
      runMigrate(MIGRATE_PATH, PKG_DIR, { DATABASE_MIGRATION_URL: migrationUrl }),
    ]);
    expect(
      runs.map((run) => run.code),
      runs.map((run) => run.output).join("\n"),
    ).toEqual([0, 0]);
    expect(runs.map((run) => run.output).join("\n")).toMatch(/64 applied, 0 skipped/);
    expect(runs.map((run) => run.output).join("\n")).toMatch(/0 applied, 64 skipped/);

    const db = scratchClient(testUrl, CONCURRENT_DB);
    try {
      const applied = await scalar(db, "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations");
      const distinct = await scalar(
        db,
        "SELECT count(DISTINCT hash)::int AS n FROM drizzle.__drizzle_migrations",
      );
      expect(applied).toBe(64);
      expect(distinct).toBe(64);
    } finally {
      await db.end();
    }
  }, 90000);

  it("requires a distinct production migration URL and does not fall back to DATABASE_URL", async () => {
    const runtimeUrl = scratchUrl(testUrl, FRESH_DB);
    const { code, output } = await runMigrate(MIGRATE_PATH, PKG_DIR, {
      NODE_ENV: "production",
      DATABASE_URL: runtimeUrl,
      DATABASE_MIGRATION_URL: "",
    });
    expect(code).toBe(1);
    expect(output).toContain("DATABASE_MIGRATION_URL is required");
    expect(output).not.toContain(runtimeUrl);
  }, 30000);

  it("requires an explicit migration URL when an object role is requested", async () => {
    const { code, output } = await runMigrate(MIGRATE_PATH, PKG_DIR, {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://runtime@127.0.0.1:1/runtime_db",
      DATABASE_MIGRATION_URL: "",
      DATABASE_MIGRATION_OBJECT_ROLE: "education_platform_owner",
    });
    expect(code).toBe(1);
    expect(output).toContain(
      "DATABASE_MIGRATION_OBJECT_ROLE requires an explicit DATABASE_MIGRATION_URL",
    );
    expect(output).not.toContain("127.0.0.1:1");
  }, 30000);

  it("rejects an unsafe migration object-role identifier before connecting", async () => {
    const { code, output } = await runMigrate(MIGRATE_PATH, PKG_DIR, {
      NODE_ENV: "test",
      DATABASE_MIGRATION_URL: "postgresql://migrator@127.0.0.1:1/migration_db",
      DATABASE_MIGRATION_OBJECT_ROLE: 'owner"; DROP SCHEMA public;--',
    });
    expect(code).toBe(1);
    expect(output).toContain(
      "DATABASE_MIGRATION_OBJECT_ROLE must be a lowercase PostgreSQL role identifier",
    );
    expect(output).not.toContain("DROP SCHEMA");
    expect(output).not.toContain("127.0.0.1:1");
  }, 30000);

  it("keeps the 0041 alias scoped without claiming a distinct historical hash", async () => {
    const tag = "0041_notification_retry_scheduling";
    const legacyHash = LEGACY_MIGRATION_HASHES[tag]?.[0];
    expect(legacyHash).toBeDefined();
    const sqlContent = readFileSync(join(DRIZZLE_DIR, `${tag}.sql`), "utf8");
    const currentHash = createHash("sha256").update(sqlContent).digest("hex");
    expect(legacyHash).toBe(currentHash);
    const db = scratchClient(testUrl, FRESH_DB);
    try {
      const rows = await db`
        SELECT count(*)::int AS n
        FROM drizzle.__drizzle_migrations
        WHERE hash = ${currentHash}
      `;
      expect(Number(rows[0]?.n)).toBe(1);
    } finally {
      await db.end();
    }

    const { code, output } = await runMigrate(MIGRATE_PATH, PKG_DIR, {
      DATABASE_MIGRATION_URL: scratchUrl(testUrl, FRESH_DB),
    });
    expect(code).toBe(0);
    expect(output).toMatch(/0 applied, 64 skipped \(already applied\)/);
  }, 30000);

  it("an injected failing migration exits 1, names the failing tag, and applies nothing after it", async () => {
    expect(tempDir).not.toBeNull();
    const { code, output } = await runMigrate(join(tempDir!, "migrate.mjs"), tempDir!, {
      DATABASE_MIGRATION_URL: scratchUrl(testUrl, FAIL_DB),
    });
    expect(code).toBe(1);
    expect(output).toContain("FAIL 0001_p4_migrate_fail");
    expect(output).toContain("Migration aborted at 0001_p4_migrate_fail");
    // Nothing after the failure was applied.
    expect(output).not.toContain("APPLY 0002_p4_after_never");

    const db = scratchClient(testUrl, FAIL_DB);
    try {
      const before = await scalar(
        db,
        "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'p4_before_ok'"
      );
      expect(before).toBe(1);
      const after = await scalar(
        db,
        "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'p4_after_never'"
      );
      expect(after).toBe(0);
    } finally {
      await db.end();
    }
  }, 30000);

  it("the repository journal and migration directory stay consistent (64 entries, latest 0064)", () => {
    const journal = JSON.parse(readFileSync(join(DRIZZLE_DIR, "meta", "_journal.json"), "utf8"));
    expect(journal.entries).toHaveLength(64);
    expect(journal.entries[journal.entries.length - 1].tag).toBe("0064_prompt28_attachment_integrity");

    const sqlFiles = readdirSync(DRIZZLE_DIR).filter((name) => name.endsWith(".sql"));
    expect(sqlFiles).toHaveLength(64);
    expect(sqlFiles.some((name) => name.startsWith("0046"))).toBe(true);
  });
});
