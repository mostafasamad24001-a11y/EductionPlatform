/**
 * System seed CLI — inserts roles, permissions, and role-permission mappings.
 *
 * Safe to run multiple times (idempotent via ON CONFLICT DO NOTHING).
 *
 * Usage:
 *   pnpm db:seed:system
 *
 * Requires DATABASE_URL environment variable (root .env, process env wins).
 */
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "../env/local-env.js";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { roles } from "../schema/roles.js";
import { permissions } from "../schema/permissions.js";
import { role_permissions } from "../schema/role-permissions.js";
import { SYSTEM_ROLES } from "./system-roles.js";
import { SYSTEM_PERMISSIONS } from "./system-permissions.js";
import { ROLE_PERMISSION_MAPPINGS } from "./seed-system-data.js";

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
  const db = drizzle(client);

  try {
    // 1. Seed roles
    await db
      .insert(roles)
      .values(
        SYSTEM_ROLES.map((r) => ({
          key: r.key,
          name: r.name,
          description: r.description,
          is_system: true,
        }))
      )
      .onConflictDoNothing();

    // Fetch all roles (including previously seeded)
    const allRoles = await db.select().from(roles);
    const roleMap = new Map(allRoles.map((r) => [r.key, r.id]));

    console.log(`roles: ${allRoles.length}`);

    // 2. Seed permissions
    await db
      .insert(permissions)
      .values(
        SYSTEM_PERMISSIONS.map((p) => ({
          key: p.key,
          resource: p.resource,
          action: p.action,
          description: p.description,
        }))
      )
      .onConflictDoNothing();

    // Fetch all permissions (including previously seeded)
    const allPerms = await db.select().from(permissions);
    const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

    console.log(`permissions: ${allPerms.length}`);

    // 3. Seed role-permission mappings
    for (const [roleKey, permKeys] of Object.entries(ROLE_PERMISSION_MAPPINGS)) {
      const roleId = roleMap.get(roleKey);
      if (!roleId) {
        console.error(`role not found: ${roleKey}`);
        process.exit(1);
      }

      const values = permKeys
        .map((permKey) => {
          const permId = permMap.get(permKey);
          if (!permId) {
            console.error(`permission not found: ${permKey}`);
            process.exit(1);
          }
          return { role_id: roleId, permission_id: permId };
        });

      await db
        .insert(role_permissions)
        .values(values)
        .onConflictDoNothing();
    }

    // Count total role_permissions rows
    const allMappings = await db.select().from(role_permissions);
    console.log(`role_permissions: ${allMappings.length}`);

    console.log("seed complete");
  } finally {
    await client.end();
  }
}

if (process.argv.includes("--check-env-probe")) {
  if (process.env["EDU_TEMPLATE_LOAD_ENV_PROBE"] === undefined) {
    console.log("ENV PROBE ABSENT");
  } else {
    console.log("ENV PROBE PRESENT");
    process.exitCode = 1;
  }
} else {
  seed().catch((err) => {
    console.error("seed failed:", err);
    process.exit(1);
  });
}
