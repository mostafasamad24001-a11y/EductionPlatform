import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import {
  cpSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import postgres from "postgres";

const packageDirectory = process.cwd();
const runnerPath = resolve(packageDirectory, "migrate.mjs");
const sourceDirectory = resolve(packageDirectory, "drizzle");
const suffix = Date.now().toString(36);
const databaseNames = {
  unknown: `p09_unknown_${suffix}`,
  duplicate: `p09_duplicate_${suffix}`,
  nonPrefix: `p09_nonprefix_${suffix}`,
  noLedger: `p09_nole dger_${suffix}`.replace(" ", ""),
  malformedLedger: `p09_badledger_${suffix}`,
  lockWait: `p09_lockwait_${suffix}`,
  interrupted: `p09_interrupt_${suffix}`,
};
const temporaryDirectories: string[] = [];
const sourceJournal = JSON.parse(
  readFileSync(join(sourceDirectory, "meta", "_journal.json"), "utf8"),
);
const migrations = sourceJournal.entries.map(
  (entry: { idx: number; tag: string; when: number }) => ({
    ...entry,
    hash: createHash("sha256")
      .update(readFileSync(join(sourceDirectory, `${entry.tag}.sql`), "utf8"), "utf8")
      .digest("hex"),
  }),
);

let testUrl: string;
let admin: ReturnType<typeof postgres>;

function requireTestUrl(): string {
  const url = process.env["TEST_DATABASE_URL"];
  if (!url || process.env["DB_TEST_CONFIRMATION"] !== "development") {
    throw new Error("A guarded local TEST_DATABASE_URL is required for migration safety tests.");
  }
  const parsed = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error("Migration safety tests refuse non-loopback databases.");
  }
  return url;
}

function databaseUrl(databaseName: string): string {
  const parsed = new URL(testUrl);
  parsed.pathname = `/${databaseName}`;
  return parsed.toString();
}

function client(databaseName: string): ReturnType<typeof postgres> {
  return postgres(databaseUrl(databaseName), { max: 1, onnotice: () => {} });
}

async function scalar(
  connection: ReturnType<typeof postgres>,
  query: string,
): Promise<number> {
  const rows = await connection.unsafe(query);
  return Number(rows[0]?.n);
}

async function seedLedger(
  connection: ReturnType<typeof postgres>,
  applied: typeof migrations,
): Promise<void> {
  await connection.unsafe(`
    CREATE SCHEMA drizzle;
    CREATE TABLE drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE public.p09_safety_sentinel (value text PRIMARY KEY);
    INSERT INTO public.p09_safety_sentinel (value) VALUES ('unchanged');
  `);
  for (const migration of applied) {
    await connection`
      INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
      VALUES (${migration.hash}, ${migration.when})
    `;
  }
}

async function runMigration(
  databaseName: string,
  extraEnvironment: Record<string, string> = {},
): Promise<{ code: number; output: string }> {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [runnerPath], {
      cwd: packageDirectory,
      env: {
        ...process.env,
        DATABASE_MIGRATION_URL: databaseUrl(databaseName),
        ...extraEnvironment,
      },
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

function copyRunnerFixture(prefix: string): string {
  const directory = mkdtempSync(resolve(packageDirectory, prefix));
  temporaryDirectories.push(directory);
  copyFileSync(runnerPath, join(directory, "migrate.mjs"));
  copyFileSync(
    join(packageDirectory, "migration-validation.mjs"),
    join(directory, "migration-validation.mjs"),
  );
  copyFileSync(
    join(packageDirectory, "migration-hash-aliases.mjs"),
    join(directory, "migration-hash-aliases.mjs"),
  );
  cpSync(sourceDirectory, join(directory, "drizzle"), { recursive: true });
  return directory;
}

async function waitForActiveMigrationQuery(
  databaseName: string,
  fragment: string,
  timeoutMs = 8000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = await admin`
      SELECT EXISTS (
        SELECT 1
        FROM pg_stat_activity
        WHERE datname = ${databaseName}
          AND state = 'active'
          AND query LIKE ${`%${fragment}%`}
      ) AS active
    `;
    if (rows[0]?.active === true) return;
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 25));
  }
  throw new Error("The controlled migration query did not become active.");
}

beforeAll(async () => {
  testUrl = requireTestUrl();
  admin = postgres(testUrl, { max: 1, onnotice: () => {} });
  for (const databaseName of Object.values(databaseNames)) {
    await admin.unsafe(`CREATE DATABASE ${databaseName}`);
  }
});

afterAll(async () => {
  for (const directory of temporaryDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
  if (admin) {
    for (const databaseName of Object.values(databaseNames)) {
      await admin.unsafe(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
    }
    await admin.end();
  }
});

describe("migration runner fail-closed database preflight", () => {
  it("rejects an unknown fingerprint before applying pending SQL or changing history", async () => {
    const connection = client(databaseNames.unknown);
    try {
      await seedLedger(connection, migrations.slice(0, 46));
      await connection`
        INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
        VALUES (${"f".repeat(64)}, ${migrations[46]?.when})
      `;
      const before = await connection`
        SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id
      `;
      const result = await runMigration(databaseNames.unknown);

      expect(result.code).toBe(1);
      expect(result.output).toContain("[UNKNOWN_MIGRATION_HASH]");
      expect(result.output).not.toContain("APPLY 0047_assignment_attachments_rls");
      expect(result.output).not.toContain("ffffffffffffffffffffffffffffffff");
      expect(
        await connection`
          SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id
        `,
      ).toEqual(before);
      expect(
        await connection`SELECT value FROM public.p09_safety_sentinel`,
      ).toEqual([{ value: "unchanged" }]);
    } finally {
      await connection.end();
    }
  }, 30000);

  it("rejects a duplicate canonical identity without changing the ledger", async () => {
    const connection = client(databaseNames.duplicate);
    try {
      await seedLedger(connection, migrations);
      const last = migrations.at(-1);
      await connection`
        INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
        VALUES (${last?.hash}, ${last?.when})
      `;
      const before = await connection`
        SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id
      `;
      const result = await runMigration(databaseNames.duplicate);

      expect(result.code).toBe(1);
      expect(result.output).toContain("duplicate, out-of-order, or incomplete history");
      expect(result.output).not.toContain("APPLY ");
      expect(
        await connection`
          SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id
        `,
      ).toEqual(before);
    } finally {
      await connection.end();
    }
  }, 30000);

  it("rejects a missing earlier migration before replaying later history", async () => {
    const connection = client(databaseNames.nonPrefix);
    try {
      const skippedMiddle = migrations.filter(
        (migration: { idx: number }) => migration.idx !== 42,
      );
      await seedLedger(connection, skippedMiddle);
      const before = await connection`
        SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id
      `;
      const result = await runMigration(databaseNames.nonPrefix);

      expect(result.code).toBe(1);
      expect(result.output).toContain("duplicate, out-of-order, or incomplete history");
      expect(result.output).not.toContain("APPLY ");
      expect(
        await connection`
          SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id
        `,
      ).toEqual(before);
      expect(
        await connection`SELECT value FROM public.p09_safety_sentinel`,
      ).toEqual([{ value: "unchanged" }]);
    } finally {
      await connection.end();
    }
  }, 30000);

  it("does not initialize a ledger over an existing application schema", async () => {
    const connection = client(databaseNames.noLedger);
    try {
      await connection.unsafe(`
        CREATE TABLE public.p09_existing_schema (id integer PRIMARY KEY);
        INSERT INTO public.p09_existing_schema (id) VALUES (7);
      `);
      const result = await runMigration(databaseNames.noLedger);

      expect(result.code).toBe(1);
      expect(result.output).toContain("without a trustworthy migration ledger");
      expect(
        await scalar(
          connection,
          "SELECT count(*)::int AS n FROM pg_namespace WHERE nspname = 'drizzle'",
        ),
      ).toBe(0);
      expect(
        await connection`SELECT id FROM public.p09_existing_schema`,
      ).toEqual([{ id: 7 }]);
    } finally {
      await connection.end();
    }
  }, 30000);

  it("refuses a malformed ledger without rebuilding or modifying it", async () => {
    const connection = client(databaseNames.malformedLedger);
    try {
      await connection.unsafe(`
        CREATE SCHEMA drizzle;
        CREATE TABLE drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash TEXT NOT NULL);
        INSERT INTO drizzle.__drizzle_migrations (hash) VALUES ('kept');
      `);
      const before = await connection`
        SELECT id, hash FROM drizzle.__drizzle_migrations ORDER BY id
      `;
      const result = await runMigration(databaseNames.malformedLedger);

      expect(result.code).toBe(1);
      expect(result.output).toContain("existing migration ledger structure is unsupported");
      expect(
        await connection`SELECT id, hash FROM drizzle.__drizzle_migrations ORDER BY id`,
      ).toEqual(before);
      expect(
        await scalar(
          connection,
          "SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = 'drizzle' AND table_name = '__drizzle_migrations'",
        ),
      ).toBe(2);
    } finally {
      await connection.end();
    }
  }, 30000);

  it("rejects malformed journal metadata before connecting to the configured database", async () => {
    const directory = copyRunnerFixture(".tmp-p09-invalid-journal-");
    const journalPath = join(directory, "drizzle", "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    journal.entries[1].idx = journal.entries[0].idx;
    writeFileSync(journalPath, JSON.stringify(journal, null, 2));

    const child = spawn(process.execPath, [join(directory, "migrate.mjs")], {
      cwd: directory,
      env: {
        ...process.env,
        DATABASE_MIGRATION_URL: "postgresql://runner@127.0.0.1:1/p09_not_connected",
      },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += String(chunk)));
    child.stderr.on("data", (chunk) => (output += String(chunk)));
    const code = await new Promise<number>((resolvePromise) => {
      child.on("close", (exitCode) => resolvePromise(exitCode ?? -1));
    });

    expect(code).toBe(1);
    expect(output).toContain("[MIGRATION_SOURCE_INVALID]");
    expect(output).toContain("entry at position 1 is invalid");
    expect(output).not.toContain("ECONNREFUSED");
  }, 30000);

  it("times out advisory-lock acquisition without creating the ledger", async () => {
    const holder = client(databaseNames.lockWait);
    try {
      await holder`SELECT pg_advisory_lock(hashtextextended('education-template:drizzle-migrations', 0))`;
      const result = await runMigration(databaseNames.lockWait, {
        MIGRATION_LOCK_TIMEOUT_MS: "250",
      });

      expect(result.code).toBe(1);
      expect(result.output).toContain("[MIGRATION_LOCK_TIMEOUT]");
      expect(result.output).toContain("no migration SQL was executed");
      expect(
        await scalar(
          holder,
          "SELECT count(*)::int AS n FROM pg_namespace WHERE nspname = 'drizzle'",
        ),
      ).toBe(0);
    } finally {
      await holder`SELECT pg_advisory_unlock(hashtextextended('education-template:drizzle-migrations', 0))`;
      await holder.end();
    }
  }, 30000);
});

describe("migration runner interruption and retry", () => {
  it("rolls back a terminated migration transaction and permits retry after reconciliation", async () => {
    const directory = mkdtempSync(resolve(packageDirectory, ".tmp-p09-interruption-"));
    temporaryDirectories.push(directory);
    copyFileSync(runnerPath, join(directory, "migrate.mjs"));
    copyFileSync(
      join(packageDirectory, "migration-validation.mjs"),
      join(directory, "migration-validation.mjs"),
    );
    writeFileSync(
      join(directory, "migration-hash-aliases.mjs"),
      "export const LEGACY_MIGRATION_HASHES = {};\n",
    );
    mkdirSync(join(directory, "drizzle", "meta"), { recursive: true });
    writeFileSync(
      join(directory, "drizzle", "meta", "_journal.json"),
      JSON.stringify({
        version: "7",
        dialect: "postgresql",
        entries: [
          {
            idx: 0,
            version: "7",
            when: 1796000000000,
            tag: "0000_slow_migration",
            breakpoints: true,
          },
        ],
      }),
    );
    writeFileSync(
      join(directory, "drizzle", "0000_slow_migration.sql"),
      "SELECT pg_sleep(5); CREATE TABLE interrupted_commit_marker (id integer PRIMARY KEY);",
    );

    const child = spawn(process.execPath, [join(directory, "migrate.mjs")], {
      cwd: directory,
      env: {
        ...process.env,
        DATABASE_MIGRATION_URL: databaseUrl(databaseNames.interrupted),
      },
    });
    child.stdout.on("data", () => {});
    child.stderr.on("data", () => {});
    const closed = new Promise<{ code: number; signal: NodeJS.Signals | null }>(
      (resolvePromise) => {
        child.on("close", (code, signal) => {
          resolvePromise({ code: code ?? -1, signal });
        });
      },
    );

    await waitForActiveMigrationQuery(databaseNames.interrupted, "pg_sleep(5)");
    child.kill("SIGTERM");
    const stopped = await closed;
    expect(stopped.signal).toBe("SIGTERM");

    const connection = client(databaseNames.interrupted);
    try {
      expect(
        await scalar(
          connection,
          "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations",
        ),
      ).toBe(0);
      expect(
        await scalar(
          connection,
          "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'interrupted_commit_marker'",
        ),
      ).toBe(0);

      const retry = await new Promise<{ code: number; output: string }>((resolvePromise) => {
        const retryChild = spawn(process.execPath, [join(directory, "migrate.mjs")], {
          cwd: directory,
          env: {
            ...process.env,
            DATABASE_MIGRATION_URL: databaseUrl(databaseNames.interrupted),
          },
        });
        let output = "";
        retryChild.stdout.on("data", (chunk) => (output += String(chunk)));
        retryChild.stderr.on("data", (chunk) => (output += String(chunk)));
        retryChild.on("close", (code) => {
          resolvePromise({ code: code ?? -1, output });
        });
      });
      expect(retry.code).toBe(0);
      expect(retry.output).toMatch(/1 applied, 0 skipped/);
      expect(
        await scalar(
          connection,
          "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations",
        ),
      ).toBe(1);
    } finally {
      await connection.end();
    }
  }, 30000);
});

