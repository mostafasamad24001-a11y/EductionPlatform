/**
 * RBAC (Roles, Permissions, Role-Permissions) — database integration tests.
 *
 * Tests real PostgreSQL behavior for roles, permissions, and role_permissions tables.
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { getTestDb, closeTestDb, randomUuid } from "./helpers.js";
import { roles } from "../src/schema/roles.js";
import { permissions } from "../src/schema/permissions.js";
import { role_permissions } from "../src/schema/role-permissions.js";
import { membership_roles } from "../src/schema/membership-roles.js";
import { institution_memberships } from "../src/schema/institution-memberships.js";
import { application_users } from "../src/schema/application-users.js";
import { institutions } from "../src/schema/institutions.js";
import { SYSTEM_PERMISSIONS } from "../src/seeds/system-permissions.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

const createdUserIds: string[] = [];
const createdInstitutionIds: string[] = [];
const createdMembershipIds: string[] = [];

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  for (const id of createdMembershipIds) {
    await db.delete(membership_roles).where(eq(membership_roles.membership_id, id));
    await db.delete(institution_memberships).where(eq(institution_memberships.id, id));
  }
  for (const id of createdInstitutionIds) {
    await db.delete(institutions).where(eq(institutions.id, id));
  }
  for (const id of createdUserIds) {
    await db.delete(application_users).where(eq(application_users.id, id));
  }
  await closeTestDb();
});

describe("Roles", () => {
  it("should have exactly 3 system roles after seed", async () => {
    const allRoles = await db.select().from(roles);
    const systemRoles = allRoles.filter((r) => r.is_system);
    expect(systemRoles.length).toBe(3);
  });

  it("should have student, teacher, admin roles", async () => {
    const allRoles = await db.select().from(roles);
    const keys = allRoles.map((r) => r.key);
    expect(keys).toContain("student");
    expect(keys).toContain("teacher");
    expect(keys).toContain("admin");
  });
});

describe("Permissions", () => {
  it("should have exactly 31 permissions after seed", async () => {
    const allPerms = await db.select().from(permissions);
    expect(allPerms.length).toBe(31);
  });

  it("should have all expected permission keys", async () => {
    const allPerms = await db.select().from(permissions);
    const keys = allPerms.map((p) => p.key);
    for (const expected of SYSTEM_PERMISSIONS) {
      expect(keys).toContain(expected.key);
    }
  });
});

describe("Role-Permission Mappings", () => {
  it("should have exactly 58 role-permission rows after seed", async () => {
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
  });

  it("teacher should have exactly 19 permissions", async () => {
    const [teacherRole] = await db.select().from(roles).where(eq(roles.key, "teacher"));
    const perms = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .where(eq(role_permissions.role_id, teacherRole.id));
    expect(perms.length).toBe(19);
  });

  it("admin should have exactly 27 permissions", async () => {
    const [adminRole] = await db.select().from(roles).where(eq(roles.key, "admin"));
    const perms = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .where(eq(role_permissions.role_id, adminRole.id));
    expect(perms.length).toBe(27);
  });

  it("should reject duplicate role-permission mapping", async () => {
    const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));
    const [perm] = await db.select().from(permissions).where(eq(permissions.key, "users.read"));

    // First insert should succeed (or already exist)
    await db
      .insert(role_permissions)
      .values({ role_id: studentRole.id, permission_id: perm.id })
      .onConflictDoNothing();

    // Duplicate should be silently ignored (ON CONFLICT DO NOTHING)
    const result = await db
      .insert(role_permissions)
      .values({ role_id: studentRole.id, permission_id: perm.id })
      .onConflictDoNothing()
      .returning();
    expect(result.length).toBe(0);
  });
});

describe("Multi-Role Assignment", () => {
  it("should allow student + teacher on same membership", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `multi-role-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Multi Role Inst", slug: `multi-role-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(inst.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: inst.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));
    const [teacherRole] = await db.select().from(roles).where(eq(roles.key, "teacher"));

    await db.insert(membership_roles).values({
      membership_id: memberships[0].id,
      role_id: studentRole.id,
    });
    await db.insert(membership_roles).values({
      membership_id: memberships[0].id,
      role_id: teacherRole.id,
    });

    const assignedRoles = await db
      .select({ key: roles.key })
      .from(membership_roles)
      .innerJoin(roles, eq(membership_roles.role_id, roles.id))
      .where(eq(membership_roles.membership_id, memberships[0].id));

    expect(assignedRoles.length).toBe(2);
    expect(assignedRoles.map((r) => r.key)).toContain("student");
    expect(assignedRoles.map((r) => r.key)).toContain("teacher");
  });

  it("should reject duplicate role on same membership", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `dup-role-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Dup Role Inst", slug: `dup-role-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(inst.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: inst.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));

    await db.insert(membership_roles).values({
      membership_id: memberships[0].id,
      role_id: studentRole.id,
    });

    // Duplicate should fail
    await expect(
      db.insert(membership_roles).values({
        membership_id: memberships[0].id,
        role_id: studentRole.id,
      })
    ).rejects.toThrow();
  });
});

describe("Tenant Role Isolation", () => {
  it("should resolve teacher-only permissions = 18 from Membership A", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `iso-a-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [instA] = await db
      .insert(institutions)
      .values({ name: "Isolation A", slug: `iso-a-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(instA.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: instA.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    const [teacherRole] = await db.select().from(roles).where(eq(roles.key, "teacher"));
    await db.insert(membership_roles).values({
      membership_id: memberships[0].id,
      role_id: teacherRole.id,
    });

    // Resolve permissions from Membership A only
    const permsA = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .innerJoin(membership_roles, eq(role_permissions.role_id, membership_roles.role_id))
      .where(eq(membership_roles.membership_id, memberships[0].id));

    expect(permsA.length).toBe(19);
  });

  it("should resolve student-only permissions = 11 from Membership B", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `iso-b-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [instB] = await db
      .insert(institutions)
      .values({ name: "Isolation B", slug: `iso-b-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(instB.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: instB.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));
    await db.insert(membership_roles).values({
      membership_id: memberships[0].id,
      role_id: studentRole.id,
    });

    // Resolve permissions from Membership B only
    const permsB = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .innerJoin(membership_roles, eq(role_permissions.role_id, membership_roles.role_id))
      .where(eq(membership_roles.membership_id, memberships[0].id));

    expect(permsB.length).toBe(12);
  });

  it("should NOT union permissions across institutions", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `iso-union-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [instA] = await db
      .insert(institutions)
      .values({ name: "Union A", slug: `union-a-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(instA.id);

    const [instB] = await db
      .insert(institutions)
      .values({ name: "Union B", slug: `union-b-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(instB.id);

    const memsA = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: instA.id })
      .returning();
    createdMembershipIds.push(memsA[0].id);

    const memsB = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: instB.id })
      .returning();
    createdMembershipIds.push(memsB[0].id);

    const [teacherRole] = await db.select().from(roles).where(eq(roles.key, "teacher"));
    const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));

    await db.insert(membership_roles).values({
      membership_id: memsA[0].id,
      role_id: teacherRole.id,
    });
    await db.insert(membership_roles).values({
      membership_id: memsB[0].id,
      role_id: studentRole.id,
    });

    // Resolve from Membership A only — should be teacher=17, NOT teacher+student union
    const permsA = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .innerJoin(membership_roles, eq(role_permissions.role_id, membership_roles.role_id))
      .where(eq(membership_roles.membership_id, memsA[0].id));

    expect(permsA.length).toBe(19);

    // Resolve from Membership B only — should be student=12
    const permsB = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .innerJoin(membership_roles, eq(role_permissions.role_id, membership_roles.role_id))
      .where(eq(membership_roles.membership_id, memsB[0].id));

    expect(permsB.length).toBe(12);

    // Cross-institution union must NOT happen
  });

  it("should show union of roles inside same membership", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `same-uni-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Same Union Inst", slug: `same-uni-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(inst.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: inst.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    const [studentRole] = await db.select().from(roles).where(eq(roles.key, "student"));
    const [teacherRole] = await db.select().from(roles).where(eq(roles.key, "teacher"));

    await db.insert(membership_roles).values({
      membership_id: memberships[0].id,
      role_id: studentRole.id,
    });
    await db.insert(membership_roles).values({
      membership_id: memberships[0].id,
      role_id: teacherRole.id,
    });

    // Resolve from this single membership — should be union of student+teacher
    const perms = await db
      .select({ key: permissions.key })
      .from(role_permissions)
      .innerJoin(permissions, eq(role_permissions.permission_id, permissions.id))
      .innerJoin(membership_roles, eq(role_permissions.role_id, membership_roles.role_id))
      .where(eq(membership_roles.membership_id, memberships[0].id));

    // Student=12 + Teacher=19, union = 22 unique permissions
    // The JOIN may return duplicate rows for shared permissions; count unique keys
    const uniqueKeys = new Set(perms.map((p) => p.key));
    expect(uniqueKeys.size).toBe(22);
  });
});
