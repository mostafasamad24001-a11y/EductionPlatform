/**
 * System Seed — database integration tests.
 *
 * Verifies seed data integrity and idempotency.
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { getTestDb, closeTestDb } from "./helpers.js";
import { roles } from "../src/schema/roles.js";
import { permissions } from "../src/schema/permissions.js";
import { role_permissions } from "../src/schema/role-permissions.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  await closeTestDb();
});

describe("System Seed Verification", () => {
  it("should have exactly 3 roles", async () => {
    const allRoles = await db.select().from(roles);
    expect(allRoles.length).toBe(3);
  });

  it("should have exactly 31 permissions", async () => {
    const allPerms = await db.select().from(permissions);
    expect(allPerms.length).toBe(31);
  });

  it("should have exactly 58 role-permission mappings", async () => {
    const allMappings = await db.select().from(role_permissions);
    expect(allMappings.length).toBe(58);
  });

  it("student should have exactly 12 permissions including read but not record attendance", async () => {
    const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));
    const perms = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .where(eq(role_permissions.role_id, studentRole.id));
    expect(perms.length).toBe(12);
    expect(perms.map((permission) => permission.key)).toContain("attendance.read");
    expect(perms.map((permission) => permission.key)).not.toContain("attendance.record");
    const permKeys = perms.map((p) => p.key);
    expect(permKeys).not.toContain("academics.read");
    expect(permKeys).not.toContain("academics.manage");
  });

  it("teacher should have exactly 19 permissions", async () => {
    const [teacherRole] = await db.select().from(roles).where(eq(roles.key, "teacher"));
    const perms = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .where(eq(role_permissions.role_id, teacherRole.id));
    expect(perms.length).toBe(19);
    const permKeys = perms.map((p) => p.key);
    expect(permKeys).toContain("academics.read");
    expect(permKeys).not.toContain("academics.manage");
  });

  it("admin should have exactly 27 permissions", async () => {
    const [adminRole] = await db.select().from(roles).where(eq(roles.key, "admin"));
    const perms = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .where(eq(role_permissions.role_id, adminRole.id));
    expect(perms.length).toBe(27);
    const permKeys = perms.map((p) => p.key);
    expect(permKeys).toContain("academics.read");
    expect(permKeys).toContain("academics.manage");
  });

  it("should have no duplicate role keys", async () => {
    const allRoles = await db.select().from(roles);
    const keys = allRoles.map((r) => r.key);
    const uniqueKeys = new Set(keys);
    expect(keys.length).toBe(uniqueKeys.size);
  });

  it("should have no duplicate permission keys", async () => {
    const allPerms = await db.select().from(permissions);
    const keys = allPerms.map((p) => p.key);
    const uniqueKeys = new Set(keys);
    expect(keys.length).toBe(uniqueKeys.size);
  });

  it("should have no duplicate role-permission pairs", async () => {
    const allMappings = await db.select().from(role_permissions);
    const pairs = allMappings.map((m) => `${m.role_id}:${m.permission_id}`);
    const uniquePairs = new Set(pairs);
    expect(pairs.length).toBe(uniquePairs.size);
  });

  it("should be idempotent — running seed again should not change counts", async () => {
    // Count before
    const rolesBefore = (await db.select().from(roles)).length;
    const permsBefore = (await db.select().from(permissions)).length;
    const mappingsBefore = (await db.select().from(role_permissions)).length;

    // Re-run seed (via direct SQL inserts with ON CONFLICT DO NOTHING)
    // This simulates what pnpm db:seed:system does
    const { SYSTEM_ROLES } = await import("../src/seeds/system-roles.js");
    const { SYSTEM_PERMISSIONS } = await import("../src/seeds/system-permissions.js");
    const { ROLE_PERMISSION_MAPPINGS } = await import("../src/seeds/seed-system-data.js");

    // Insert roles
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

    // Insert permissions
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

    // Fetch role and permission IDs
    const allRoles = await db.select().from(roles);
    const allPerms = await db.select().from(permissions);
    const roleMap = new Map(allRoles.map((r) => [r.key, r.id]));
    const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

    // Insert role-permission mappings
    for (const [roleKey, permKeys] of Object.entries(ROLE_PERMISSION_MAPPINGS)) {
      const roleId = roleMap.get(roleKey);
      if (!roleId) continue;

      const values = permKeys
        .map((permKey) => {
          const permId = permMap.get(permKey);
          if (!permId) return null;
          return { role_id: roleId, permission_id: permId };
        })
        .filter((v): v is { role_id: string; permission_id: string } => v !== null);

      await db.insert(role_permissions).values(values).onConflictDoNothing();
    }

    // Count after
    const rolesAfter = (await db.select().from(roles)).length;
    const permsAfter = (await db.select().from(permissions)).length;
    const mappingsAfter = (await db.select().from(role_permissions)).length;

    expect(rolesAfter).toBe(rolesBefore);
    expect(permsAfter).toBe(permsBefore);
    expect(mappingsAfter).toBe(mappingsBefore);
  });
});
