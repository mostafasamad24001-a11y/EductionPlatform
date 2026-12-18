import { existsSync } from "fs";
import { config as dotenvConfig } from "dotenv";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "drizzle-kit";

// The workspace root holds the canonical local environment file. Prefer this
// module's own location so it is found regardless of the caller's cwd, and
// keep the historical cwd-relative lookups as a fallback (drizzle-kit itself
// resolves `schema`/`out` from the package directory). process.env always
// wins: dotenv never overrides an already-set key. Never load a local `.env`
// into a production migration/configuration process.
const MODULE_ENV = resolve(dirname(fileURLToPath(import.meta.url)), "../../.env");
if (process.env["NODE_ENV"] !== "production") {
  for (const candidate of [
    MODULE_ENV,
    resolve(process.cwd(), "../../.env"),
    resolve(process.cwd(), ".env"),
  ]) {
    if (existsSync(candidate)) {
      dotenvConfig({ path: candidate });
      break;
    }
  }
}

function getDatabaseUrl(): string {
  const production = process.env["NODE_ENV"] === "production";
  const url = production
    ? process.env["DATABASE_MIGRATION_URL"]
    : process.env["DATABASE_MIGRATION_URL"] ?? process.env["DATABASE_URL"];
  if (!url) {
    throw new Error(
      production
        ? "DATABASE_MIGRATION_URL is required for production Drizzle Kit operations."
        : "DATABASE_URL or DATABASE_MIGRATION_URL is required for local Drizzle Kit operations.",
    );
  }
  if (production) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error("DATABASE_MIGRATION_URL must be a valid PostgreSQL URL.");
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "::1" ||
      host === "[::1]" ||
      /^127(?:\.\d{1,3}){3}$/.test(host)
    ) {
      throw new Error("DATABASE_MIGRATION_URL must point to a remote production database.");
    }
    if (
      (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") ||
      !parsed.hostname ||
      !parsed.pathname.replace(/^\//, "") ||
      parsed.searchParams.get("sslmode")?.toLowerCase() === "disable"
    ) {
      throw new Error("DATABASE_MIGRATION_URL must be a TLS-enabled PostgreSQL URL.");
    }
    // Drizzle Kit uses node-postgres rather than the runtime postgres.js
    // client, so make its production TLS requirement explicit in the URL too.
    parsed.searchParams.set("sslmode", "verify-full");
    return parsed.toString();
  }
  return url;
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema",
  out: "./drizzle",
  dbCredentials: {
    url: getDatabaseUrl(),
  },
});
