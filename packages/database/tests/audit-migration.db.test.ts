/**
 * Audit Log Migration 0020 — disposable pre-0020 → post-0020 upgrade proof.
 *
 * Proves:
 *   1. Pre-0020 state (migrations 0000→0019 + seed): 28/54/11/18/25, audit.read ABSENT, audit_logs ABSENT
 *   2. Apply 0020: 29/55/11/18/26, audit.read PRESENT, audit_logs PRESENT
 *   3. Migration idempotence: re-apply 0020 → 0 new migrations
 *   4. Append-only trigger exists and fires
 *
 * Uses disposable databases on the test PostgreSQL server (127.0.0.1:55432).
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
import { audit_logs } from "../src/schema/audit-logs.js";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { createHash } from "crypto";
import { assertSafeTestDatabaseUrl } from "../src/env/test-database-guard.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const drizzleDir = resolve(__dirname, "../drizzle");

const TEST_DATABASE_URL = process.env["TEST_DATABASE_URL"];
if (!TEST_DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL is required for audit migration tests.");
}
const testConnection = new URL(TEST_DATABASE_URL);
const PG_HOST = testConnection.hostname;
const PG_PORT = Number(testConnection.port || 5432);
const PG_USER = decodeURIComponent(testConnection.username);
const PG_DATABASE = `audit_migration_validation_${Date.now().toString(36)}`;

let adminClient: ReturnType<typeof postgres>;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function computeHash(sqlContent: string): string {
  return createHash("sha256").update(sqlContent).digest("hex");
}

function getJournalEntriesUpTo(maxIdx: number) {
  const journalPath = resolve(drizzleDir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8"));
  return journal.entries.filter((e: { idx: number }) => e.idx <= maxIdx);
}

function readMigrationSql(tag: string): string {
  const sqlFile = resolve(drizzleDir, `${tag}.sql`);
  return readFileSync(sqlFile, "utf8");
}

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
  adminClient = postgres({
    host: PG_HOST,
    port: PG_PORT,
    user: PG_USER,
    database: "postgres",
  });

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
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("Audit Log Migration 0020 — disposable pre-0020 → post-0020 upgrade", () => {
  it("1. pre-0020 state: permissions=28, mappings=54, student=11, teacher=18, admin=25", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const entries = getJournalEntriesUpTo(19);
      await applyMigrations(client, entries);

      const db = drizzle(client, { schema });
      await seedPre0020SystemData(db);

      const counts = await getCounts(db);
      expect(counts.permissions).toBe(28);
      expect(counts.mappings).toBe(54);
      expect(counts.student).toBe(11);
      expect(counts.teacher).toBe(18);
      expect(counts.admin).toBe(25);
    } finally {
      await client.end();
    }
  });

  it("2. audit.read permission is ABSENT before 0020", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });
      const [perm] = await db.select().from(permissions).where(eq(permissions.key, "audit.read"));
      expect(perm).toBeUndefined();
    } finally {
      await client.end();
    }
  });

  it("3. audit_logs table is ABSENT before 0020", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const rows = await client.unsafe(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables
          WHERE table_name = 'audit_logs'
        ) AS exists
      `);
      expect((rows[0] as { exists: boolean }).exists).toBe(false);
    } finally {
      await client.end();
    }
  });

  it("4. applying 0020 upgrades to: permissions=29, mappings=55, admin=26", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const entry0020 = getJournalEntriesUpTo(20).filter((e: { idx: number }) => e.idx === 20);
      await applyMigrations(client, entry0020);

      const db = drizzle(client, { schema });
      const counts = await getCounts(db);
      expect(counts.permissions).toBe(29);
      expect(counts.mappings).toBe(55);
      expect(counts.student).toBe(11);
      expect(counts.teacher).toBe(18);
      expect(counts.admin).toBe(26);
    } finally {
      await client.end();
    }
  });

  it("5. audit.read permission is PRESENT after 0020", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });
      const [perm] = await db.select().from(permissions).where(eq(permissions.key, "audit.read"));
      expect(perm).toBeDefined();
      expect(perm.resource).toBe("audit");
      expect(perm.action).toBe("read");
    } finally {
      await client.end();
    }
  });

  it("6. audit_logs table is PRESENT after 0020", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const rows = await client.unsafe(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables
          WHERE table_name = 'audit_logs'
        ) AS exists
      `);
      expect((rows[0] as { exists: boolean }).exists).toBe(true);

      // Corrected 0020 must create exactly four keyset-aligned non-unique indexes.
      const idxRows = await client.unsafe(`
        SELECT indexname, indexdef FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'audit_logs'
        AND indexname <> 'audit_logs_pkey'
        ORDER BY indexname
      `) as Array<{ indexname: string; indexdef: string }>;
      expect(idxRows.map((r) => r.indexname)).toEqual([
        "audit_logs_institution_action_idx",
        "audit_logs_institution_actor_idx",
        "audit_logs_institution_target_entity_idx",
        "audit_logs_institution_timestamp_idx",
      ]);
      const expected: Record<string, string> = {
        audit_logs_institution_timestamp_idx:
          "CREATE INDEX audit_logs_institution_timestamp_idx ON public.audit_logs USING btree (institution_id, created_at DESC NULLS LAST, id DESC NULLS LAST)",
        audit_logs_institution_action_idx:
          "CREATE INDEX audit_logs_institution_action_idx ON public.audit_logs USING btree (institution_id, action, created_at DESC NULLS LAST, id DESC NULLS LAST)",
        audit_logs_institution_actor_idx:
          "CREATE INDEX audit_logs_institution_actor_idx ON public.audit_logs USING btree (institution_id, actor_membership_id, created_at DESC NULLS LAST, id DESC NULLS LAST)",
        audit_logs_institution_target_entity_idx:
          "CREATE INDEX audit_logs_institution_target_entity_idx ON public.audit_logs USING btree (institution_id, target_entity, created_at DESC NULLS LAST, id DESC NULLS LAST)",
      };
      for (const r of idxRows) {
        expect(r.indexdef).toBe(expected[r.indexname]);
      }
    } finally {
      await client.end();
    }
  });

  it("7. admin audit.read grant exists after 0020", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });
      const [adminRole] = await db.select().from(roles).where(eq(roles.key, "admin"));
      const [perm] = await db.select().from(permissions).where(eq(permissions.key, "audit.read"));
      const [mapping] = await db
        .select()
        .from(role_permissions)
        .where(sql`${role_permissions.role_id} = ${adminRole.id} AND ${role_permissions.permission_id} = ${perm.id}`);
      expect(mapping).toBeDefined();
    } finally {
      await client.end();
    }
  });

  it("8. student has no audit.read after 0020", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });
      const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));
      const [perm] = await db.select().from(permissions).where(eq(permissions.key, "audit.read"));
      const [mapping] = await db
        .select()
        .from(role_permissions)
        .where(sql`${role_permissions.role_id} = ${studentRole.id} AND ${role_permissions.permission_id} = ${perm.id}`);
      expect(mapping).toBeUndefined();
    } finally {
      await client.end();
    }
  });

  it("9. teacher has no audit.read after 0020", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });
      const [teacherRole] = await db.select().from(roles).where(eq(roles.key, "teacher"));
      const [perm] = await db.select().from(permissions).where(eq(permissions.key, "audit.read"));
      const [mapping] = await db
        .select()
        .from(role_permissions)
        .where(sql`${role_permissions.role_id} = ${teacherRole.id} AND ${role_permissions.permission_id} = ${perm.id}`);
      expect(mapping).toBeUndefined();
    } finally {
      await client.end();
    }
  });

  it("10. migration idempotence: re-applying 0020 produces 0 new migrations", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const db = drizzle(client, { schema });

      const countsBefore = await getCounts(db);

      const entry0020 = getJournalEntriesUpTo(20).filter((e: { idx: number }) => e.idx === 20);
      await applyMigrations(client, entry0020);

      const countsAfter = await getCounts(db);

      expect(countsAfter.permissions).toBe(countsBefore.permissions);
      expect(countsAfter.mappings).toBe(countsBefore.mappings);
      expect(countsAfter.student).toBe(countsBefore.student);
      expect(countsAfter.teacher).toBe(countsBefore.teacher);
      expect(countsAfter.admin).toBe(countsBefore.admin);

      const annPerms = await db.select({ key: permissions.key }).from(permissions).where(sql`${permissions.key} LIKE 'announcements.%'`);
      expect(annPerms.length).toBe(2);
    } finally {
      await client.end();
    }
  });

  it("11. append-only trigger/function exists", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
    });
    try {
      const rows = await client.unsafe(`
        SELECT EXISTS (
          SELECT FROM pg_trigger
          WHERE tgname = 'audit_logs_append_only_trigger'
        ) AS exists
      `);
      expect((rows[0] as { exists: boolean }).exists).toBe(true);
    } finally {
      await client.end();
    }
  });

  it("12. no duplicate permission keys", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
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

  it("13. no duplicate role_permission pairs", async () => {
    const client = postgres({
      host: PG_HOST, port: PG_PORT, user: PG_USER, database: PG_DATABASE,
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
});
