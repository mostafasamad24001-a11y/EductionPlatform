import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import postgres from "postgres";

const packageDirectory = process.cwd();
const drizzleDirectory = resolve(packageDirectory, "drizzle");
const runnerPath = resolve(packageDirectory, "migrate.mjs");
const suffix = Date.now().toString(36);
const referenceDatabase = `p09_fresh_${suffix}`;
const checkpoints = [
  { name: `p09_prefix_0008_${suffix}`, applied: 9 },
  { name: `p09_prefix_0030_${suffix}`, applied: 31 },
  { name: `p09_prefix_0042_${suffix}`, applied: 42 },
  { name: `p09_prefix_0046_${suffix}`, applied: 46 },
];
const temporaryDirectories: string[] = [];
const allDatabaseNames = [referenceDatabase, ...checkpoints.map((checkpoint) => checkpoint.name)];
const journal = JSON.parse(
  readFileSync(join(drizzleDirectory, "meta", "_journal.json"), "utf8"),
);
const canonicalMigrations = journal.entries.map(
  (entry: { idx: number; tag: string; when: number }) => ({
    ...entry,
    hash: createHash("sha256")
      .update(readFileSync(join(drizzleDirectory, `${entry.tag}.sql`), "utf8"), "utf8")
      .digest("hex"),
  }),
);

type DataTableManifest = {
  schema: string;
  table: string;
  columns: string[];
  primaryKey: string[];
  rows: string[];
};

let testUrl: string;
let admin: ReturnType<typeof postgres>;

function requireSafeTestUrl(): string {
  const url = process.env["TEST_DATABASE_URL"];
  if (!url || process.env["DB_TEST_CONFIRMATION"] !== "development") {
    throw new Error("A guarded local TEST_DATABASE_URL is required for upgrade verification.");
  }
  const parsed = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error("Upgrade verification refuses non-loopback databases.");
  }
  return url;
}

function databaseUrl(databaseName: string): string {
  const parsed = new URL(testUrl);
  parsed.pathname = `/${databaseName}`;
  return parsed.toString();
}

function dbClient(databaseName: string): ReturnType<typeof postgres> {
  return postgres(databaseUrl(databaseName), { max: 1, onnotice: () => {} });
}

async function runRunner(databaseName: string, runner = runnerPath, cwd = packageDirectory) {
  return new Promise<{ code: number; output: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [runner], {
      cwd,
      env: {
        ...process.env,
        DATABASE_MIGRATION_URL: databaseUrl(databaseName),
      },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += String(chunk)));
    child.stderr.on("data", (chunk) => (output += String(chunk)));
    child.on("close", (code) => resolvePromise({ code: code ?? -1, output }));
  });
}

function createPrefixRunner(appliedCount: number): string {
  const directory = mkdtempSync(resolve(packageDirectory, `.tmp-p09-prefix-${appliedCount}-`));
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
  cpSync(drizzleDirectory, join(directory, "drizzle"), { recursive: true });

  const prefix = canonicalMigrations.slice(0, appliedCount);
  const allowedTags = new Set(prefix.map((migration: { tag: string }) => migration.tag));
  const sqlDirectory = join(directory, "drizzle");
  for (const file of readdirSync(sqlDirectory)) {
    if (file.endsWith(".sql") && !allowedTags.has(file.slice(0, -4))) {
      rmSync(join(sqlDirectory, file));
    }
  }
  writeFileSync(
    join(sqlDirectory, "meta", "_journal.json"),
    JSON.stringify(
      {
        ...journal,
        entries: journal.entries.slice(0, appliedCount),
      },
      null,
      2,
    ),
  );
  return directory;
}

async function addSyntheticData(
  connection: ReturnType<typeof postgres>,
  appliedCount: number,
): Promise<{ institutionId: string; yearId: string }> {
  const suffixId = String(appliedCount).padStart(12, "0");
  const institutionId = `10000000-0000-4000-8000-${suffixId}`;
  const authUserId = `20000000-0000-4000-8000-${suffixId}`;
  const userId = `30000000-0000-4000-8000-${suffixId}`;
  const membershipId = `40000000-0000-4000-8000-${suffixId}`;
  const yearId = `50000000-0000-4000-8000-${suffixId}`;

  await connection`
    INSERT INTO public.institutions (id, name, slug)
    VALUES (${institutionId}, ${`P09 Synthetic ${appliedCount}`}, ${`p09-synthetic-${appliedCount}`})
  `;
  await connection`
    INSERT INTO auth.users (id) VALUES (${authUserId})
  `;
  await connection`
    INSERT INTO public.application_users (id, auth_user_id, email, display_name)
    VALUES (
      ${userId},
      ${authUserId},
      ${`p09-${appliedCount}@example.invalid`},
      ${`Synthetic User ${appliedCount}`}
    )
  `;
  await connection`
    INSERT INTO public.institution_memberships (id, user_id, institution_id, status)
    VALUES (${membershipId}, ${userId}, ${institutionId}, 'active')
  `;

  const hasLifecycleStatus = appliedCount > 29;
  if (hasLifecycleStatus) {
    await connection`
      INSERT INTO public.academic_years
        (id, institution_id, name, start_date, end_date, status, lifecycle_status)
      VALUES
        (${yearId}, ${institutionId}, ${`Synthetic ${appliedCount}`}, '2020-01-01', '2020-12-31', 'active', 'closed')
    `;
  } else {
    await connection`
      INSERT INTO public.academic_years
        (id, institution_id, name, start_date, end_date, status)
      VALUES
        (${yearId}, ${institutionId}, ${`Synthetic ${appliedCount}`}, '2020-01-01', '2020-12-31', 'active')
    `;
  }
  return { institutionId, yearId };
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function captureDataManifest(
  connection: ReturnType<typeof postgres>,
): Promise<DataTableManifest[]> {
  const tables = await connection`
    SELECT table_schema, table_name
    FROM information_schema.tables
    WHERE table_schema IN ('public', 'auth') AND table_type = 'BASE TABLE'
    ORDER BY table_schema, table_name
  `;
  const manifest: DataTableManifest[] = [];
  for (const { table_schema: schemaName, table_name: tableName } of tables) {
    const columns = await connection`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = ${schemaName} AND table_name = ${tableName}
      ORDER BY ordinal_position
    `;
    const columnNames = columns.map((column) => String(column.column_name));
    const primaryKeyRows = await connection`
      SELECT kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
       AND tc.table_schema = kcu.table_schema
       AND tc.table_name = kcu.table_name
      WHERE tc.table_schema = ${schemaName}
        AND tc.table_name = ${tableName}
        AND tc.constraint_type = 'PRIMARY KEY'
      ORDER BY kcu.ordinal_position
    `;
    const primaryKey = primaryKeyRows.map((row) => String(row.column_name));
    const projection = columnNames.map(quoteIdentifier).join(", ");
    const rows = await connection.unsafe(
      `SELECT ${projection} FROM ${quoteIdentifier(String(schemaName))}.${quoteIdentifier(String(tableName))}`,
    );
    manifest.push({
      schema: String(schemaName),
      table: String(tableName),
      columns: columnNames,
      primaryKey,
      rows: rows.map((row) => JSON.stringify(columnNames.map((column) => row[column]))).sort(),
    });
  }
  return manifest;
}

function manifestDigest(manifest: DataTableManifest[]): string {
  return createHash("sha256")
    .update(
      JSON.stringify(
        manifest.map(({ schema, table, columns, rows }) => ({
          schema,
          table,
          columns,
          rows,
        })),
      ),
    )
    .digest("hex");
}

async function assertSourceRowsPreserved(
  connection: ReturnType<typeof postgres>,
  before: DataTableManifest[],
): Promise<void> {
  for (const table of before) {
    if (table.rows.length === 0) continue;
    const currentColumns = await connection`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = ${table.schema} AND table_name = ${table.table}
    `;
    const currentColumnNames = new Set(
      currentColumns.map((column) => String(column.column_name)),
    );
    expect(currentColumnNames.size).toBeGreaterThanOrEqual(table.columns.length);
    for (const column of table.columns) {
      expect(currentColumnNames.has(column)).toBe(true);
    }

    const rows = await connection.unsafe(
      `SELECT ${table.columns.map(quoteIdentifier).join(", ")} FROM ${quoteIdentifier(table.schema)}.${quoteIdentifier(table.table)}`,
    );
    const serializedRows = rows
      .map((row) => JSON.stringify(table.columns.map((column) => row[column])))
      .sort();
    const remaining = [...serializedRows];
    for (const original of table.rows) {
      const foundAt = remaining.indexOf(original);
      expect(foundAt, `original row in ${table.table} is preserved`).toBeGreaterThanOrEqual(0);
      remaining.splice(foundAt, 1);
    }
  }
}

function normalizedSchemaDump(databaseName: string): string {
  const result = spawnSync(
    "pg_dump",
    ["--schema-only", "--no-owner", "--no-privileges", databaseUrl(databaseName)],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error("The local schema-only dump failed during migration verification.");
  }
  const normalized = String(result.stdout)
    .split(/\r?\n/)
    .filter(
      (line) =>
        !line.startsWith("\\restrict ") &&
        !line.startsWith("\\unrestrict") &&
        !line.startsWith("-- Dumped from database version:") &&
        !line.startsWith("-- Dumped by pg_dump version:"),
    )
    .join("\n");
  return createHash("sha256").update(normalized).digest("hex");
}

async function verifyFinalLedger(
  connection: ReturnType<typeof postgres>,
): Promise<void> {
  const rows = await connection`
    SELECT hash, created_at
    FROM drizzle.__drizzle_migrations
    ORDER BY id
  `;
  expect(rows).toHaveLength(canonicalMigrations.length);
  expect(new Set(rows.map((row) => row.hash)).size).toBe(canonicalMigrations.length);
  for (let index = 0; index < canonicalMigrations.length; index += 1) {
    expect(rows[index]?.hash).toBe(canonicalMigrations[index]?.hash);
    expect(String(rows[index]?.created_at)).toBe(String(canonicalMigrations[index]?.when));
  }
}

beforeAll(async () => {
  testUrl = requireSafeTestUrl();
  admin = postgres(testUrl, { max: 1, onnotice: () => {} });
  for (const databaseName of allDatabaseNames) {
    await admin.unsafe(`CREATE DATABASE ${databaseName}`);
  }
});

afterAll(async () => {
  for (const directory of temporaryDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
  if (admin) {
    for (const databaseName of allDatabaseNames) {
      await admin.unsafe(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
    }
    await admin.end();
  }
});

describe("canonical fresh install and reconstructed prefix upgrades", () => {
  it("rebuilds four canonical prefixes, preserves source data, converges schemas, and safely repeats", async () => {
    const reference = dbClient(referenceDatabase);
    try {
      await reference.unsafe(`
        CREATE SCHEMA auth;
        CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
      `);
    } finally {
      await reference.end();
    }
    const freshResult = await runRunner(referenceDatabase);
    expect(freshResult.code).toBe(0);
    expect(freshResult.output).toMatch(/64 applied, 0 skipped/);

    const referenceSchemaHash = normalizedSchemaDump(referenceDatabase);
    const summaries: Array<{
      prefix: number;
      startApplied: number;
      pendingApplied: number;
      sourceTablesWithData: number;
      sourceRows: number;
      sourceManifestSha256: string;
      finalSchemaSha256: string;
      repeatedRun: string;
    }> = [];

    for (const checkpoint of checkpoints) {
      const directory = createPrefixRunner(checkpoint.applied);
      const prepped = dbClient(checkpoint.name);
      try {
        await prepped.unsafe(`
          CREATE SCHEMA auth;
          CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
        `);
      } finally {
        await prepped.end();
      }

      const startingRun = await runRunner(
        checkpoint.name,
        join(directory, "migrate.mjs"),
        directory,
      );
      expect(startingRun.code).toBe(0);
      expect(startingRun.output).toMatch(
        new RegExp(`${checkpoint.applied} applied, 0 skipped`),
      );

      const connection = dbClient(checkpoint.name);
      try {
        const { institutionId, yearId } = await addSyntheticData(
          connection,
          checkpoint.applied,
        );
        const before = await captureDataManifest(connection);
        const beforeRows = before.reduce((total, table) => total + table.rows.length, 0);
        const nonemptyTables = before.filter((table) => table.rows.length > 0).length;
        const beforeHash = manifestDigest(before);

        if (checkpoint.applied === 46) {
          const pendingHash = canonicalMigrations[46]?.hash;
          await connection.unsafe(`
            CREATE FUNCTION drizzle.p09_reject_0047_ledger_insert()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
              IF NEW.hash = '${pendingHash}' THEN
                RAISE EXCEPTION 'Prompt 09 synthetic ledger-insert failure'
                  USING ERRCODE = '23514';
              END IF;
              RETURN NEW;
            END;
            $$;
            CREATE TRIGGER p09_reject_0047_ledger_insert
            BEFORE INSERT ON drizzle.__drizzle_migrations
            FOR EACH ROW EXECUTE FUNCTION drizzle.p09_reject_0047_ledger_insert();
          `);
          const rejected = await runRunner(checkpoint.name);
          expect(rejected.code).toBe(1);
          expect(rejected.output).toContain("SQLSTATE 23514");
          expect(rejected.output).toContain("0047_assignment_attachments_rls");
          expect(
            await connection`
              SELECT count(*)::int AS count
              FROM drizzle.__drizzle_migrations
            `,
          ).toEqual([{ count: 46 }]);
          expect(
            await connection`
              SELECT c.relrowsecurity
              FROM pg_class c
              WHERE c.oid = 'public.assignment_attachments'::regclass
            `,
          ).toEqual([{ relrowsecurity: false }]);
          expect(
            await connection`
              SELECT count(*)::int AS count
              FROM pg_policy
              WHERE polrelid = 'public.assignment_attachments'::regclass
            `,
          ).toEqual([{ count: 0 }]);
          await connection.unsafe(`
            DROP TRIGGER p09_reject_0047_ledger_insert ON drizzle.__drizzle_migrations;
            DROP FUNCTION drizzle.p09_reject_0047_ledger_insert();
          `);
        }

        const upgrade = await runRunner(checkpoint.name);
        expect(upgrade.code).toBe(0);
        expect(upgrade.output).toMatch(
          new RegExp(`${canonicalMigrations.length - checkpoint.applied} applied, ${checkpoint.applied} skipped`),
        );

        await assertSourceRowsPreserved(connection, before);
        const institution = await connection`
          SELECT id, name, slug FROM public.institutions WHERE id = ${institutionId}
        `;
        expect(institution).toEqual([
          {
            id: institutionId,
            name: `P09 Synthetic ${checkpoint.applied}`,
            slug: `p09-synthetic-${checkpoint.applied}`,
          },
        ]);
        const year = await connection`
          SELECT id, institution_id, start_date::text AS start_date, end_date::text AS end_date,
                 lifecycle_status::text AS lifecycle_status
          FROM public.academic_years
          WHERE id = ${yearId}
        `;
        expect(year).toHaveLength(1);
        expect(year[0]?.start_date).toBe("2020-01-01");
        expect(year[0]?.end_date).toBe("2020-12-31");
        if (checkpoint.applied === 9) {
          expect(year[0]?.lifecycle_status).toBe("closed");
        }
        await verifyFinalLedger(connection);

        const schemaHash = normalizedSchemaDump(checkpoint.name);
        expect(schemaHash).toBe(referenceSchemaHash);
        const repeat = await runRunner(checkpoint.name);
        expect(repeat.code).toBe(0);
        expect(repeat.output).toMatch(/0 applied, 64 skipped/);
        summaries.push({
          prefix: Number(checkpoint.name.match(/prefix_(\d+)/)?.[1]),
          startApplied: checkpoint.applied,
          pendingApplied: canonicalMigrations.length - checkpoint.applied,
          sourceTablesWithData: nonemptyTables,
          sourceRows: beforeRows,
          sourceManifestSha256: beforeHash,
          finalSchemaSha256: schemaHash,
          repeatedRun: "0 applied, 64 skipped",
        });
      } finally {
        await connection.end();
      }
    }

    console.log(`P09 UPGRADE MANIFESTS ${JSON.stringify(summaries)}`);
    console.log(
      `P09 FRESH SCHEMA SHA256 ${referenceSchemaHash}; ${canonicalMigrations.length} canonical migrations`,
    );
  }, 180000);
});
