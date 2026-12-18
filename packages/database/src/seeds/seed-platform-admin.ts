/**
 * Platform Administrator bootstrap CLI — establishes/recovers the single
 * Platform Administrator from an operator-supplied application user id.
 *
 * Safe to run multiple times (idempotent: create / no-op / reactivate).
 *
 * Usage:
 *   PLATFORM_ADMIN_APPLICATION_USER_ID=<uuid> pnpm db:seed:platform-admin
 *
 * Requires DATABASE_URL environment variable (root .env, process env wins).
 * Creates nothing except the platform_administrators row �?" no users, no
 * memberships, no roles, no permissions, no audit events.
 */
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "../env/local-env.js";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../schema/index.js";
import {
  PlatformAdminSeedError,
  readPlatformAdminApplicationUserId,
  runPlatformAdminSeed,
} from "./platform-admin-seed.js";

loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));


function getDatabaseUrl(): string {
  const url = process.env["DATABASE_URL"];
  if (!url) {
    console.error("DATABASE_URL environment variable is required.");
    process.exit(1);
  }
  return url;
}

async function bootstrap(): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  const applicationUserId = readPlatformAdminApplicationUserId(process.env);
  console.log("database integration environment detected");

  const client = postgres(databaseUrl);
  const db = drizzle(client, { schema });

  try {
    const result = await runPlatformAdminSeed(db, applicationUserId);

    if (result.outcome === "created") {
      console.log("platform administrator created");
    } else if (result.outcome === "already-active") {
      console.log("platform administrator already active");
    } else {
      console.log("platform administrator reactivated");
    }
  } finally {
    await client.end();
  }
}

bootstrap().catch((err) => {
  if (err instanceof PlatformAdminSeedError) {
    console.error(`${err.code}: ${err.message}`);
  } else {
    console.error("bootstrap failed:", err);
  }
  process.exit(1);
});
