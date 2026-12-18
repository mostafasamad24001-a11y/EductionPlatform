/**
 * Demo seed CLI — provisions the deterministic local development universe.
 *
 * Safe to run multiple times (idempotent via ON CONFLICT DO NOTHING).
 * Prints one seed-scoped row count per table so two consecutive runs can be
 * diffed to prove stability.
 *
 * Usage:
 *   pnpm db:seed:demo
 *
 * Requires DATABASE_URL (root .env, process env wins) and the system seed
 * to have run first (`pnpm db:seed:system`).
 */
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "../env/local-env.js";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../schema/index.js";
import { runDemoSeed } from "./demo-seed.js";

loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

function getDatabaseUrl(): string {
  const url = process.env["DATABASE_URL"];
  if (!url) {
    console.error("DATABASE_URL environment variable is required.");
    process.exit(1);
  }
  return url;
}

async function seed(): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  console.log("database integration environment detected");

  const client = postgres(databaseUrl);
  const db = drizzle(client, { schema });

  try {
    const { counts } = await runDemoSeed(db);

    for (const key of Object.keys(counts).sort((a, b) => a.localeCompare(b))) {
      console.log(`${key}: ${counts[key] ?? 0}`);
    }

    console.log("demo seed complete");
  } finally {
    await client.end();
  }
}

seed().catch((err) => {
  console.error("demo seed failed:", err);
  process.exit(1);
});
