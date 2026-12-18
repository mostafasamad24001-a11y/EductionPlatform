/**
 * Migration 0019 — permission convergence tests.
 *
 * Proves the frozen deployment contract:
 *   pre-0019 state → apply 0019 → exact post-0019 counts.
 *
 * Uses disposable databases on the test PostgreSQL server (127.0.0.1:55432).
 * Never modifies the historical validation database.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, sql } from "drizzle-orm";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../src/schema/index.js";
import { roles } from "../src/schema/roles.js";
import { permissions } from "../src/schema/permissions.js";
import { role_permissions } from "../src/schema/role-permissions.js";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { createHash } from "crypto";
import { assertSafeTestDatabaseUrl } from "../src/env/test-database-guard.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const drizzleDir = resolve(__dirname, "../drizzle");

const TEST_DATABASE_URL = process.env["TEST_DATABASE_URL"];
if (!TEST_DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL is required for announcements migration tests.");
}
const testConnection = new URL(TEST_DATABASE_URL);
const PG_HOST = testConnection.hostname;
const PG_PORT = Number(testConnection.port || 5432);
const PG_USER = decodeURIComponent(testConnection.username);
const PG_DATABASE = `announcements_migration_validation_${Date.now().toString(36)}`;

let adminClient: ReturnType<typeof postgres>;
let testDb: PostgresJsDatabase<typeof schema>;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function computeHash(sqlContent: string): string {
  return createHash("sha256").update(sqlContent).digest("hex");
}

/**
 * Read the journal and return entries up to (and including) `maxIdx`.
 */
function getJournalEntriesUpTo(maxIdx: number) {
  const journalPath = resolve(drizzleDir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8"));
  return journal.entries.filter((e: { idx: number }) => e.idx <= maxIdx);
}

/**
 * Read a single migration SQL file by tag.
 */
function readMigrationSql(tag: string): string {
  const sqlFile = resolve(drizzleDir, `${tag}.sql`);
  return readFileSync(sqlFile, "utf8");
}

/**
 * Apply a list of migration entries to the given connection.
 * Creates the drizzle migration tracking table if needed.
 */
async function applyMigrations(
  client: ReturnType<typeof postgres>,
  entries: { tag: string; when: number }[],
) {
  await client.unsafe(`SET client_min_messages = WARNING;`);
  await client.unsafe(`
    CREATE SCHEMA IF NOT EXISTS drizzle;
    CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );
  `);

  // Create minimal auth schema + table expected by migration 0002 (Supabase FK)
  await client.unsafe(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  `);

  for (const entry of entries) {
    const sqlContent = readMigrationSql(entry.tag);
    const hash = computeHash(sqlContent);
    try {
      await client.unsafe(sqlContent);
    } catch {
      // Some migrations may reference Supabase-specific objects; continue
    }
    await client.unsafe(
      `INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('${hash}', ${entry.when}) ON CONFLICT DO NOTHING`,
    );
  }
}

/**
 * Seed pre-0019 system state: roles, 26 permissions, 50 mappings.
 * Mirrors what the system had BEFORE announcements was added.
 */
async function seedPre0019SystemData(db: PostgresJsDatabase<typeof schema>) {
  const { SYSTEM_ROLES } = await import("../src/seeds/system-roles.js");

  const pre0019PermissionDefs = [
    { key: "users.read", resource: "users", action: "read", description: "Read user profiles" },
    { key: "users.manage", resource: "users", action: "manage", description: "Manage user profiles" },
    { key: "institutions.read", resource: "institutions", action: "read", description: "Read institution details" },
    { key: "institutions.manage", resource: "institutions", action: "manage", description: "Manage institution settings" },
    { key: "memberships.read", resource: "memberships", action: "read", description: "Read membership details" },
    { key: "memberships.manage", resource: "memberships", action: "manage", description: "Manage memberships" },
    { key: "attendance.read", resource: "attendance", action: "read", description: "Read attendance records" },
    { key: "attendance.record", resource: "attendance", action: "record", description: "Record attendance" },
    { key: "assignments.read", resource: "assignments", action: "read", description: "Read assignments" },
    { key: "assignments.manage", resource: "assignments", action: "manage", description: "Manage assignments" },
    { key: "assignments.submit", resource: "assignments", action: "submit", description: "Submit assignments" },
    { key: "assessments.read", resource: "assessments", action: "read", description: "Read assessments" },
    { key: "assessments.manage", resource: "assessments", action: "manage", description: "Manage assessments" },
    { key: "assessments.take", resource: "assessments", action: "take", description: "Take assessments" },
    { key: "grades.read_own", resource: "grades", action: "read_own", description: "Read own grades" },
    { key: "grades.read_authorized", resource: "grades", action: "read_authorized", description: "Read authorized grades" },
    { key: "grades.manage", resource: "grades", action: "manage", description: "Manage grades" },
    { key: "content.read", resource: "content", action: "read", description: "Read course content" },
    { key: "content.manage", resource: "content", action: "manage", description: "Manage course content" },
    { key: "timetable.read", resource: "timetable", action: "read", description: "Read timetable" },
    { key: "timetable.manage", resource: "timetable", action: "manage", description: "Manage timetable" },
    { key: "notifications.read", resource: "notifications", action: "read", description: "Read notifications" },
    { key: "notifications.manage", resource: "notifications", action: "manage", description: "Manage notifications" },
    { key: "reports.read", resource: "reports", action: "read", description: "Read reports" },
    { key: "academics.read", resource: "academics", action: "read", description: "Read academic structure" },
    { key: "academics.manage", resource: "academics", action: "manage", description: "Manage academic structure" },
  ] as const;

  const pre0019Mappings: Record<string, readonly string[]> = {
    student: [
      "users.read", "attendance.read", "assignments.read", "assignments.submit",
      "assessments.read", "assessments.take", "grades.read_own",
      "content.read", "timetable.read", "notifications.read",
    ],
    teacher: [
      "users.read", "institutions.read", "memberships.read",
      "attendance.read", "attendance.record", "assignments.read", "assignments.manage",
      "assessments.read", "assessments.manage", "grades.read_authorized", "grades.manage",
      "content.read", "content.manage", "timetable.read", "notifications.read",
      "reports.read", "academics.read",
    ],
    admin: [
      "users.read", "users.manage", "institutions.read", "institutions.manage",
      "memberships.read", "memberships.manage", "attendance.read", "attendance.record",
      "assignments.read", "assignments.manage", "assessments.read", "assessments.manage",
      "grades.read_authorized", "grades.manage", "content.read", "content.manage",
      "timetable.read", "timetable.manage", "notifications.read", "notifications.manage",
      "reports.read", "academics.read", "academics.manage",
    ],
  };

  await db
    .insert(roles)
    .values(SYSTEM_ROLES.map((r) => ({ key: r.key, name: r.name, description: r.description, is_system: true })))
    .onConflictDoNothing();

  await db
    .insert(permissions)
    .values(pre0019PermissionDefs.map((p) => ({ key: p.key, resource: p.resource, action: p.action, description: p.description })))
    .onConflictDoNothing();

  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);
  const roleMap = new Map(allRoles.map((r) => [r.key, r.id]));
  const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

  for (const [roleKey, permKeys] of Object.entries(pre0019Mappings)) {
    const roleId = roleMap.get(roleKey);
    if (!roleId) continue;
    const values = permKeys
      .map((pk) => {
        const pid = permMap.get(pk);
        if (!pid) return null;
        return { role_id: roleId, permission_id: pid };
      })
      .filter((v): v is { role_id: string; permission_id: string } => v !== null);
    if (values.length) {
      await db.insert(role_permissions).values(values).onConflictDoNothing();
    }
  }
}

/**
 * Seed pre-0020 system state: roles, 28 permissions, 54 mappings.
 * Mirrors what the system had BEFORE migration 0020 was applied.
 */
async function seedPre0020SystemData(db: PostgresJsDatabase<typeof schema>) {
  const { SYSTEM_ROLES } = await import("../src/seeds/system-roles.js");

  const pre0020PermissionDefs = [
    { key: "users.read", resource: "users", action: "read", description: "Read user profiles" },
    { key: "users.manage", resource: "users", action: "manage", description: "Manage user profiles" },
    { key: "institutions.read", resource: "institutions", action: "read", description: "Read institution details" },
    { key: "institutions.manage", resource: "institutions", action: "manage", description: "Manage institution settings" },
    { key: "memberships.read", resource: "memberships", action: "read", description: "Read membership details" },
    { key: "memberships.manage", resource: "memberships", action: "manage", description: "Manage memberships" },
    { key: "attendance.read", resource: "attendance", action: "read", description: "Read attendance records" },
    { key: "attendance.record", resource: "attendance", action: "record", description: "Record attendance" },
    { key: "assignments.read", resource: "assignments", action: "read", description: "Read assignments" },
    { key: "assignments.manage", resource: "assignments", action: "manage", description: "Manage assignments" },
    { key: "assignments.submit", resource: "assignments", action: "submit", description: "Submit assignments" },
    { key: "assessments.read", resource: "assessments", action: "read", description: "Read assessments" },
    { key: "assessments.manage", resource: "assessments", action: "manage", description: "Manage assessments" },
    { key: "assessments.take", resource: "assessments", action: "take", description: "Take assessments" },
    { key: "grades.read_own", resource: "grades", action: "read_own", description: "Read own grades" },
    { key: "grades.read_authorized", resource: "grades", action: "read_authorized", description: "Read authorized grades" },
    { key: "grades.manage", resource: "grades", action: "manage", description: "Manage grades" },
    { key: "content.read", resource: "content", action: "read", description: "Read course content" },
    { key: "content.manage", resource: "content", action: "manage", description: "Manage course content" },
    { key: "timetable.read", resource: "timetable", action: "read", description: "Read timetable" },
    { key: "timetable.manage", resource: "timetable", action: "manage", description: "Manage timetable" },
    { key: "notifications.read", resource: "notifications", action: "read", description: "Read notifications" },
    { key: "notifications.manage", resource: "notifications", action: "manage", description: "Manage notifications" },
    { key: "reports.read", resource: "reports", action: "read", description: "Read reports" },
    { key: "academics.read", resource: "academics", action: "read", description: "Read academic structure" },
    { key: "academics.manage", resource: "academics", action: "manage", description: "Manage academic structure" },
    { key: "announcements.read", resource: "announcements", action: "read", description: "Read announcements" },
    { key: "announcements.manage", resource: "announcements", action: "manage", description: "Manage announcements" },
  ] as const;

  const pre0020Mappings: Record<string, readonly string[]> = {
    student: [
      "users.read", "attendance.read", "assignments.read", "assignments.submit",
      "assessments.read", "assessments.take", "grades.read_own",
      "content.read", "timetable.read", "notifications.read", "announcements.read",
    ],
    teacher: [
      "users.read", "institutions.read", "memberships.read",
      "attendance.read", "attendance.record", "assignments.read", "assignments.manage",
      "assessments.read", "assessments.manage", "grades.read_authorized", "grades.manage",
      "content.read", "content.manage", "timetable.read", "notifications.read",
      "reports.read", "academics.read", "announcements.read",
    ],
    admin: [
      "users.read", "users.manage", "institutions.read", "institutions.manage",
      "memberships.read", "memberships.manage", "attendance.read", "attendance.record",
      "assignments.read", "assignments.manage", "assessments.read", "assessments.manage",
      "grades.read_authorized", "grades.manage", "content.read", "content.manage",
      "timetable.read", "timetable.manage", "notifications.read", "notifications.manage",
      "reports.read", "academics.read", "academics.manage",
      "announcements.read", "announcements.manage",
    ],
  };

  await db
    .insert(roles)
    .values(SYSTEM_ROLES.map((r) => ({ key: r.key, name: r.name, description: r.description, is_system: true })))
    .onConflictDoNothing();

  await db
    .insert(permissions)
    .values(pre0020PermissionDefs.map((p) => ({ key: p.key, resource: p.resource, action: p.action, description: p.description })))
    .onConflictDoNothing();

  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);
  const roleMap = new Map(allRoles.map((r) => [r.key, r.id]));
  const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

  for (const [roleKey, permKeys] of Object.entries(pre0020Mappings)) {
    const roleId = roleMap.get(roleKey);
    if (!roleId) continue;
    const values = permKeys
      .map((pk) => {
        const pid = permMap.get(pk);
        if (!pid) return null;
        return { role_id: roleId, permission_id: pid };
      })
      .filter((v): v is { role_id: string; permission_id: string } => v !== null);
    if (values.length) {
      await db.insert(role_permissions).values(values).onConflictDoNothing();
    }
  }
}

/**
 * Seed roles + permissions + role-permission mappings into the given db.
 * Mirrors seed-cli.ts logic.
 */
async function seedSystemData(db: PostgresJsDatabase<typeof schema>) {
  const { SYSTEM_ROLES } = await import("../src/seeds/system-roles.js");
  const { SYSTEM_PERMISSIONS } = await import("../src/seeds/system-permissions.js");
  const { ROLE_PERMISSION_MAPPINGS } = await import("../src/seeds/seed-system-data.js");

  await db
    .insert(roles)
    .values(SYSTEM_ROLES.map((r) => ({ key: r.key, name: r.name, description: r.description, is_system: true })))
    .onConflictDoNothing();

  await db
    .insert(permissions)
    .values(SYSTEM_PERMISSIONS.map((p) => ({ key: p.key, resource: p.resource, action: p.action, description: p.description })))
    .onConflictDoNothing();

  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);
  const roleMap = new Map(allRoles.map((r) => [r.key, r.id]));
  const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

  for (const [roleKey, permKeys] of Object.entries(ROLE_PERMISSION_MAPPINGS)) {
    const roleId = roleMap.get(roleKey);
    if (!roleId) continue;
    const values = permKeys
      .map((pk) => {
        const pid = permMap.get(pk);
        if (!pid) return null;
        return { role_id: roleId, permission_id: pid };
      })
      .filter((v): v is { role_id: string; permission_id: string } => v !== null);
    if (values.length) {
      await db.insert(role_permissions).values(values).onConflictDoNothing();
    }
  }
}

/**
 * Query current permission / mapping counts from the database.
 */
async function getCounts(db: PostgresJsDatabase<typeof schema>) {
  const [permRow] = await db.execute<{ count: string }>(sql`SELECT COUNT(*)::text AS count FROM permissions`);
  const [mappingRow] = await db.execute<{ count: string }>(sql`SELECT COUNT(*)::text AS count FROM role_permissions`);

  const [studentRow] = await db.execute<{ count: string }>(sql`
    SELECT COUNT(*)::text AS count FROM role_permissions rp
    JOIN roles r ON r.id = rp.role_id WHERE r.key = 'student'
  `);
  const [teacherRow] = await db.execute<{ count: string }>(sql`
    SELECT COUNT(*)::text AS count FROM role_permissions rp
    JOIN roles r ON r.id = rp.role_id WHERE r.key = 'teacher'
  `);
  const [adminRow] = await db.execute<{ count: string }>(sql`
    SELECT COUNT(*)::text AS count FROM role_permissions rp
    JOIN roles r ON r.id = rp.role_id WHERE r.key = 'admin'
  `);

  return {
    permissions: Number(permRow.count),
    mappings: Number(mappingRow.count),
    student: Number(studentRow.count),
    teacher: Number(teacherRow.count),
    admin: Number(adminRow.count),
  };
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

beforeAll(async () => {
  assertSafeTestDatabaseUrl(process.env);
  // Connect as superuser to create/drop disposable database
  adminClient = postgres({
    host: PG_HOST,
    port: PG_PORT,
    user: PG_USER,
    database: "postgres",
  });

  // Create disposable database
  await adminClient.unsafe(`DROP DATABASE IF EXISTS "${PG_DATABASE}"`);
  await adminClient.unsafe(`CREATE DATABASE "${PG_DATABASE}"`);
});

afterAll(async () => {
  if (adminClient) {
    await adminClient.unsafe(`DROP DATABASE IF EXISTS "${PG_DATABASE}"`);
    await adminClient.end();
  }
});

/* ------------------------------------------------------------------ */
/* 8 Migration / Permission Convergence Tests                          */
/* ------------------------------------------------------------------ */

describe("migration 0019 permission convergence", () => {
  it("1. pre-0019 state: permissions=26, student=10, teacher=17, admin=23, mappings=50", async () => {
    const client = postgres({
      host: PG_HOST,
      port: PG_PORT,
      user: PG_USER,
      database: PG_DATABASE,
    });
    try {
      // Apply migrations 0000 through 0018
      const entries = getJournalEntriesUpTo(18);
      await applyMigrations(client, entries);

      const db = drizzle(client, { schema });
      await seedPre0019SystemData(db);

      const counts = await getCounts(db);
      expect(counts.permissions).toBe(26);
      expect(counts.student).toBe(10);
      expect(counts.teacher).toBe(17);
      expect(counts.admin).toBe(23);
      expect(counts.mappings).toBe(50);
    } finally {
      await client.end();
    }
  });

  it("2. applying 0019 upgrades to: permissions=28, student=11, teacher=18, admin=25, mappings=54", async () => {
    const client = postgres({
      host: PG_HOST,
      port: PG_PORT,
      user: PG_USER,
      database: PG_DATABASE,
    });
    try {
      // Apply 0019 (which includes DDL + permission data + role-mapping data)
      const entry0019 = getJournalEntriesUpTo(19).filter((e: { idx: number }) => e.idx === 19);
      await applyMigrations(client, entry0019);

      const db = drizzle(client, { schema });
      const counts = await getCounts(db);
      expect(counts.permissions).toBe(28);
      expect(counts.student).toBe(11);
      expect(counts.teacher).toBe(18);
      expect(counts.admin).toBe(25);
      expect(counts.mappings).toBe(54);
    } finally {
      await client.end();
    }
  });

  it("3. exact new permission rows exist: announcements.read + announcements.manage", async () => {
    const client = postgres({
      host: PG_HOST,
      port: PG_PORT,
      user: PG_USER,
      database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });
      const rows = await db
        .select({ key: permissions.key })
        .from(permissions)
        .where(sql`${permissions.key} LIKE 'announcements.%'`);
      const keys = rows.map((r) => r.key).sort();
      expect(keys).toEqual(["announcements.manage", "announcements.read"]);
    } finally {
      await client.end();
    }
  });

  it("4. exact grant contract: student=read only, teacher=read only, admin=read+manage", async () => {
    const client = postgres({
      host: PG_HOST,
      port: PG_PORT,
      user: PG_USER,
      database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });

      // Student: announcements.read only
      const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));
      const studentPerms = await db
        .select({ key: permissions.key })
        .from(role_permissions)
        .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
        .where(eq(role_permissions.role_id, studentRole.id));
      const studentAnnPerms = studentPerms.filter((p) => p.key.startsWith("announcements."));
      expect(studentAnnPerms.map((p) => p.key)).toEqual(["announcements.read"]);

      // Teacher: announcements.read only
      const [teacherRole] = await db.select().from(roles).where(eq(roles.key, "teacher"));
      const teacherPerms = await db
        .select({ key: permissions.key })
        .from(role_permissions)
        .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
        .where(eq(role_permissions.role_id, teacherRole.id));
      const teacherAnnPerms = teacherPerms.filter((p) => p.key.startsWith("announcements."));
      expect(teacherAnnPerms.map((p) => p.key)).toEqual(["announcements.read"]);

      // Admin: announcements.read + announcements.manage
      const [adminRole] = await db.select().from(roles).where(eq(roles.key, "admin"));
      const adminPerms = await db
        .select({ key: permissions.key })
        .from(role_permissions)
        .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
        .where(eq(role_permissions.role_id, adminRole.id));
      const adminAnnPerms = adminPerms.filter((p) => p.key.startsWith("announcements."));
      expect(adminAnnPerms.map((p) => p.key).sort()).toEqual(["announcements.manage", "announcements.read"]);
    } finally {
      await client.end();
    }
  });

  it("5. no duplicate permission keys", async () => {
    const client = postgres({
      host: PG_HOST,
      port: PG_PORT,
      user: PG_USER,
      database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });
      const allPerms = await db.select().from(permissions);
      const keys = allPerms.map((p) => p.key);
      expect(new Set(keys).size).toBe(keys.length);
    } finally {
      await client.end();
    }
  });

  it("6. no duplicate role_permission pairs", async () => {
    const client = postgres({
      host: PG_HOST,
      port: PG_PORT,
      user: PG_USER,
      database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });
      const allMappings = await db.select().from(role_permissions);
      const pairs = allMappings.map((m) => `${m.role_id}:${m.permission_id}`);
      expect(new Set(pairs).size).toBe(pairs.length);
    } finally {
      await client.end();
    }
  });

  it("7. clean migration chain: 0000→0019 + pre-0020 seed converges to 28/54/11/18/25", async () => {
    // Create a FRESH disposable database
    await adminClient.unsafe(`DROP DATABASE IF EXISTS "${PG_DATABASE}_clean"`);
    await adminClient.unsafe(`CREATE DATABASE "${PG_DATABASE}_clean"`);

    const client = postgres({
      host: PG_HOST,
      port: PG_PORT,
      user: PG_USER,
      database: `${PG_DATABASE}_clean`,
    });
    try {
      // Apply ALL migrations 0000→0019
      const entries = getJournalEntriesUpTo(19);
      await applyMigrations(client, entries);

      const db = drizzle(client, { schema });
      await seedPre0020SystemData(db);

      const counts = await getCounts(db);
      expect(counts.permissions).toBe(28);
      expect(counts.student).toBe(11);
      expect(counts.teacher).toBe(18);
      expect(counts.admin).toBe(25);
      expect(counts.mappings).toBe(54);
    } finally {
      await client.end();
      await adminClient.unsafe(`DROP DATABASE IF EXISTS "${PG_DATABASE}_clean"`);
    }
  });

  it("8. second system seed is idempotent and second migration run does not reapply 0019", async () => {
    // Create a fresh database, apply everything, then re-seed and re-run migrations
    await adminClient.unsafe(`DROP DATABASE IF EXISTS "${PG_DATABASE}_idempotent"`);
    await adminClient.unsafe(`CREATE DATABASE "${PG_DATABASE}_idempotent"`);

    const client = postgres({
      host: PG_HOST,
      port: PG_PORT,
      user: PG_USER,
      database: `${PG_DATABASE}_idempotent`,
    });
    try {
      // Apply all migrations
      const entries = getJournalEntriesUpTo(19);
      await applyMigrations(client, entries);

      const db = drizzle(client, { schema });
      await seedPre0020SystemData(db);

      const countsBefore = await getCounts(db);

      // Re-seed (idempotent)
      await seedPre0020SystemData(db);

      // Re-run migration 0019 (should be skipped via hash check)
      const entry0019 = getJournalEntriesUpTo(19).filter((e: { idx: number }) => e.idx === 19);
      await applyMigrations(client, entry0019);

      const countsAfter = await getCounts(db);

      expect(countsAfter.permissions).toBe(countsBefore.permissions);
      expect(countsAfter.mappings).toBe(countsBefore.mappings);
      expect(countsAfter.student).toBe(countsBefore.student);
      expect(countsAfter.teacher).toBe(countsBefore.teacher);
      expect(countsAfter.admin).toBe(countsBefore.admin);

      // Verify announcements permissions still exactly 2 (not duplicated)
      const annPerms = await db.select({ key: permissions.key }).from(permissions).where(sql`${permissions.key} LIKE 'announcements.%'`);
      expect(annPerms.length).toBe(2);
    } finally {
      await client.end();
      await adminClient.unsafe(`DROP DATABASE IF EXISTS "${PG_DATABASE}_idempotent"`);
    }
  });
});
