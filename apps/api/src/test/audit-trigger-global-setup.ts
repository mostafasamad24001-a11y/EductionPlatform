import { config as dotenvConfig } from "dotenv";
import { resolve } from "node:path";
import postgres from "postgres";
import { assertSafeTestDatabaseUrl } from "@education-template/database";

// The API test process is started with cwd = apps/api, so the workspace-root
// .env is two levels up. Process environment still wins over this file.
dotenvConfig({ path: resolve(process.cwd(), "../../.env") });

function getUrl(): string | null {
  return process.env["TEST_DATABASE_URL"] ?? null;
}

export async function setup(): Promise<void> {
  const url = getUrl();
  if (!url) {
    console.warn("[audit-trigger-global-setup] TEST_DATABASE_URL not set; skipping trigger disable");
    return;
  }
  // Fail-closed choke point for the whole API suite: every live-database test
  // inherits these checks before a single query is issued. Names keys only.
  assertSafeTestDatabaseUrl(process.env);
  const sql = postgres(url, { max: 1 });
  try {
    await sql`ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only_trigger`;
  } finally {
    await sql.end();
  }
}

export async function teardown(): Promise<void> {
  const url = getUrl();
  if (!url) return;
  assertSafeTestDatabaseUrl(process.env);
  const sql = postgres(url, { max: 1 });
  try {
    await sql`ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only_trigger`;
  } finally {
    await sql.end();
  }
}
