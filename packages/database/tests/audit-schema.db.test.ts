/**
 * Audit Log Schema — database integration tests.
 *
 * Tests schema behavior: FK constraints, column types, CHECK constraints, append-only enforcement.
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, sql, desc } from "drizzle-orm";
import {
  closeTestDb,
  getPostgresDriverError,
  getTestDb,
  randomUuid,
} from "./helpers.js";
import { audit_logs } from "../src/schema/audit-logs.js";
import { institutions } from "../src/schema/institutions.js";
import { institution_memberships } from "../src/schema/institution-memberships.js";
import { application_users } from "../src/schema/application-users.js";
import { platform_administrators } from "../src/schema/platform-administrators.js";
import { roles } from "../src/schema/roles.js";
import { membership_roles } from "../src/schema/membership-roles.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

const createdUserIds: string[] = [];
const createdInstitutionIds: string[] = [];
const createdMembershipIds: string[] = [];
const createdAuditLogIds: string[] = [];
const createdPlatformAdminIds: string[] = [];

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  // audit_logs is append-only by product/DB design (Prompt 23). Do not TRUNCATE/DELETE.
  // Rows inserted by this test are isolated by unique IDs and cleaned only via cascade-safe parents.
  // audit_logs are append-only (Prompt 23) and their FKs to memberships/institutions
  // are RESTRICT; cleanup of referenced parents is intentionally skipped to preserve history.
  // Test rows are isolated by unique IDs on disposable DB.
  await closeTestDb();
});

async function createTestInfrastructure() {
  const [user] = await db
    .insert(application_users)
    .values({ email: `audit-test-${randomUuid().slice(0, 8)}@test.example.com` })
    .returning();
  createdUserIds.push(user.id);

  const [inst] = await db
    .insert(institutions)
    .values({ name: "Audit Test Inst", slug: `audit-test-${randomUuid().slice(0, 8)}` })
    .returning();
  createdInstitutionIds.push(inst.id);

  const [membership] = await db
    .insert(institution_memberships)
    .values({ user_id: user.id, institution_id: inst.id })
    .returning();
  createdMembershipIds.push(membership.id);

  // Assign admin role
  const [adminRole] = await db.select().from(roles).where(eq(roles.key, "admin"));
  await db.insert(membership_roles).values({
    membership_id: membership.id,
    role_id: adminRole.id,
  });

  return { user, inst, membership };
}

/** Creates an application user with an active platform_administrators row. */
async function createPlatformAdministrator(): Promise<string> {
  const [user] = await db
    .insert(application_users)
    .values({ email: `audit-platform-${randomUuid().slice(0, 8)}@test.example.com` })
    .returning();
  createdUserIds.push(user.id);

  const [admin] = await db
    .insert(platform_administrators)
    .values({ user_id: user.id })
    .returning();
  createdPlatformAdminIds.push(admin.id);
  return admin.id;
}

describe("Audit Log Schema Behavior", () => {
  it("composite same-tenant actor FK accepted", async () => {
    const { inst, membership } = await createTestInfrastructure();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      })
      .returning();
    createdAuditLogIds.push(row.id);

    expect(row.id).toBeDefined();
    expect(row.institution_id).toBe(inst.id);
    expect(row.actor_membership_id).toBe(membership.id);
  });

  it("cross-tenant actor FK rejected", async () => {
    const { inst: instA, membership: memA } = await createTestInfrastructure();
    const { inst: instB } = await createTestInfrastructure();

    // Try to insert with instA's membership_id but instB's institution_id — should fail
    await expect(
      db.insert(audit_logs).values({
        institution_id: instB.id,
        actor_membership_id: memA.id, // belongs to instA, not instB
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("required fields enforced (institution_id, action, actor_membership_id, actor_roles)", async () => {
    const { inst, membership } = await createTestInfrastructure();

    // Missing institution_id
    await expect(
      db.insert(audit_logs).values({
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();

    // Missing action
    await expect(
      db.insert(audit_logs).values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();

    // Missing actor identity entirely — membership omitted AND no platform
    // administrator id. Rejected by audit_logs_actor_present_check (0028):
    // at least one actor id must be present.
    await expect(
      db.insert(audit_logs).values({
        institution_id: inst.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();

    // Missing actor_roles
    await expect(
      db.insert(audit_logs).values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("action CHECK constraint validates allowed values", async () => {
    const { inst, membership } = await createTestInfrastructure();

    // Valid action — should succeed
    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      })
      .returning();
    createdAuditLogIds.push(row.id);

    // Invalid action — should fail (not in V1 catalog)
    await expect(
      db.insert(audit_logs).values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "nonexistent.action",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("append INSERT succeeds", async () => {
    const { inst, membership } = await createTestInfrastructure();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      })
      .returning();
    createdAuditLogIds.push(row.id);

    expect(row.id).toBeDefined();
  });

  it("UPDATE on audit_logs row rejected", async () => {
    const { inst, membership } = await createTestInfrastructure();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      })
      .returning();
    createdAuditLogIds.push(row.id);

    await expect(
      db
        .update(audit_logs)
        .set({ action: "announcement.update" })
        .where(eq(audit_logs.id, row.id)),
    ).rejects.toThrow();
  });

  it("DELETE on audit_logs row rejected", async () => {
    const { inst, membership } = await createTestInfrastructure();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      })
      .returning();
    createdAuditLogIds.push(row.id);

    await expect(
      db.delete(audit_logs).where(eq(audit_logs.id, row.id)),
    ).rejects.toThrow();
  });

  it("metadata JSON stored and retrieved correctly", async () => {
    const { inst, membership } = await createTestInfrastructure();
    const testMetadata = { title: "Test", targetAudience: "students" };

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
        metadata: testMetadata,
      })
      .returning();
    createdAuditLogIds.push(row.id);

    const [fetched] = await db
      .select()
      .from(audit_logs)
      .where(eq(audit_logs.id, row.id));

    expect(fetched.metadata).toEqual(testMetadata);
  });

  it("target_label stored and retrieved correctly", async () => {
    const { inst, membership } = await createTestInfrastructure();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
        target_label: "Test Announcement",
      })
      .returning();
    createdAuditLogIds.push(row.id);

    const [fetched] = await db
      .select()
      .from(audit_logs)
      .where(eq(audit_logs.id, row.id));

    expect(fetched.target_label).toBe("Test Announcement");
  });

  it("keyset pagination returns deterministic order", async () => {
    const { inst, membership } = await createTestInfrastructure();

    const rows = await db
      .insert(audit_logs)
      .values([
        {
          institution_id: inst.id,
          actor_membership_id: membership.id,
          actor_roles: ["admin"],
          action: "announcement.create",
          target_entity: "announcement",
          target_entity_id: randomUuid(),
        },
        {
          institution_id: inst.id,
          actor_membership_id: membership.id,
          actor_roles: ["admin"],
          action: "announcement.update",
          target_entity: "announcement",
          target_entity_id: randomUuid(),
        },
      ])
      .returning();
    for (const r of rows) createdAuditLogIds.push(r.id);

    const page1 = await db
      .select()
      .from(audit_logs)
      .where(eq(audit_logs.institution_id, inst.id))
      .orderBy(desc(audit_logs.created_at), desc(audit_logs.id))
      .limit(2);

    expect(page1.length).toBe(2);
    expect(page1[0].id).not.toBe(page1[1].id);

    const allRows = await db
      .select()
      .from(audit_logs)
      .where(eq(audit_logs.institution_id, inst.id))
      .orderBy(desc(audit_logs.created_at), desc(audit_logs.id));

    expect(allRows.length).toBeGreaterThanOrEqual(2);
    expect(allRows[0].id).toBe(page1[0].id);
  });

  it("composite index supports filtered queries", async () => {
    const rows = await db.execute<{ indexname: string; indexdef: string }>(sql`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'audit_logs'
      AND indexname <> 'audit_logs_pkey'
      ORDER BY indexname
    `);

    // Expected non-unique indexes; audit_logs_institution_id_id_unique is a tenant-composite
    // UNIQUE added by Prompt 22 (0058) to support composite FKs — intentional, not speculative.
    expect(rows.map((r) => r.indexname)).toEqual([
      "audit_logs_institution_action_idx",
      "audit_logs_institution_actor_idx",
      "audit_logs_institution_id_id_unique",
      "audit_logs_institution_target_entity_idx",
      "audit_logs_institution_timestamp_idx",
    ]);

    // Exact ordered column composition from pg_get_indexdef (catalog inspection).
    // Fails if created_at/id are missing from the action/actor indexes, if the
    // filter prefix/order is wrong, or if DESC ordering is missing anywhere required.
    const expected: Record<string, string> = {
      audit_logs_institution_id_id_unique:
        "CREATE UNIQUE INDEX audit_logs_institution_id_id_unique ON public.audit_logs USING btree (institution_id, id)",
      audit_logs_institution_timestamp_idx:
        "CREATE INDEX audit_logs_institution_timestamp_idx ON public.audit_logs USING btree (institution_id, created_at DESC NULLS LAST, id DESC NULLS LAST)",
      audit_logs_institution_action_idx:
        "CREATE INDEX audit_logs_institution_action_idx ON public.audit_logs USING btree (institution_id, action, created_at DESC NULLS LAST, id DESC NULLS LAST)",
      audit_logs_institution_actor_idx:
        "CREATE INDEX audit_logs_institution_actor_idx ON public.audit_logs USING btree (institution_id, actor_membership_id, created_at DESC NULLS LAST, id DESC NULLS LAST)",
      audit_logs_institution_target_entity_idx:
        "CREATE INDEX audit_logs_institution_target_entity_idx ON public.audit_logs USING btree (institution_id, target_entity, created_at DESC NULLS LAST, id DESC NULLS LAST)",
    };
    for (const row of rows) {
      expect(row.indexdef).toBe(expected[row.indexname]);
    }
  });

  it("bulk event notification.mark_all_read accepts NULL target_entity_id", async () => {
    const { inst, membership } = await createTestInfrastructure();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "notification.mark_all_read",
        target_entity: "notification",
        target_entity_id: null,
      })
      .returning();
    createdAuditLogIds.push(row.id);

    expect(row.target_entity_id).toBeNull();
    expect(row.action).toBe("notification.mark_all_read");
  });

  it("singular event rejects NULL target_entity_id", async () => {
    const { inst, membership } = await createTestInfrastructure();

    await expect(
      db.insert(audit_logs).values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: null,
      }),
    ).rejects.toThrow();
  });

  it("normal UUID target_entity_id remains accepted", async () => {
    const { inst, membership } = await createTestInfrastructure();
    const targetId = randomUuid();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: targetId,
      })
      .returning();
    createdAuditLogIds.push(row.id);

    expect(row.target_entity_id).toBe(targetId);
  });
});

describe("Platform actor support (migration 0028)", () => {
  it("platform-actor row (NULL membership + platform administrator id) is accepted", async () => {
    const { inst } = await createTestInfrastructure();
    const platformAdministratorId = await createPlatformAdministrator();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: null,
        actor_platform_administrator_id: platformAdministratorId,
        actor_display_name: "Platform Admin",
        actor_roles: ["platform_administrator"],
        action: "institution.suspended",
        target_entity: "institution",
        target_entity_id: inst.id,
        metadata: { reason: "test", previousStatus: "active", newStatus: "suspended" },
      })
      .returning();
    createdAuditLogIds.push(row.id);

    expect(row.actor_membership_id).toBeNull();
    expect(row.actor_platform_administrator_id).toBe(platformAdministratorId);
    expect(row.action).toBe("institution.suspended");
    expect(row.target_entity).toBe("institution");
  });

  it("tenant row keeps actor_platform_administrator_id NULL", async () => {
    const { inst, membership } = await createTestInfrastructure();

    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: inst.id,
        actor_membership_id: membership.id,
        actor_roles: ["admin"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
      })
      .returning();
    createdAuditLogIds.push(row.id);

    expect(row.actor_membership_id).toBe(membership.id);
    expect(row.actor_platform_administrator_id).toBeNull();
  });

  it("audit_logs_actor_present_check rejects rows with neither actor", async () => {
    const { inst } = await createTestInfrastructure();

    const err = await (async () => {
      try {
        await db.insert(audit_logs).values({
          institution_id: inst.id,
          actor_membership_id: null,
          actor_platform_administrator_id: null,
          actor_roles: ["platform_administrator"],
          action: "institution.create",
          target_entity: "institution",
          target_entity_id: randomUuid(),
        });
        return undefined;
      } catch (e) {
        return e;
      }
    })();

    expect(err).toBeInstanceOf(Error);
    expect(
      String((getPostgresDriverError(err) as { code?: unknown }).code),
    ).toBe("23514");
  });

  it("actor_platform_administrator_id FK rejects an unknown platform administrator", async () => {
    const { inst } = await createTestInfrastructure();

    const err = await (async () => {
      try {
        await db.insert(audit_logs).values({
          institution_id: inst.id,
          actor_membership_id: null,
          actor_platform_administrator_id: randomUuid(),
          actor_roles: ["platform_administrator"],
          action: "institution.archived",
          target_entity: "institution",
          target_entity_id: randomUuid(),
        });
        return undefined;
      } catch (e) {
        return e;
      }
    })();

    expect(err).toBeInstanceOf(Error);
    expect(
      String((getPostgresDriverError(err) as { code?: unknown }).code),
    ).toBe("23503");
  });

  it("all four institution lifecycle actions pass the action CHECK", async () => {
    const { inst } = await createTestInfrastructure();
    const platformAdministratorId = await createPlatformAdministrator();

    const actions = [
      "institution.create",
      "institution.suspended",
      "institution.reactivated",
      "institution.archived",
    ] as const;

    for (const action of actions) {
      const [row] = await db
        .insert(audit_logs)
        .values({
          institution_id: inst.id,
          actor_membership_id: null,
          actor_platform_administrator_id: platformAdministratorId,
          actor_roles: ["platform_administrator"],
          action,
          target_entity: "institution",
          target_entity_id: inst.id,
        })
        .returning();
      createdAuditLogIds.push(row.id);
      expect(row.action).toBe(action);
    }

    // A lifecycle-looking action outside the catalog is still rejected.
    await expect(
      db.insert(audit_logs).values({
        institution_id: inst.id,
        actor_membership_id: null,
        actor_platform_administrator_id: platformAdministratorId,
        actor_roles: ["platform_administrator"],
        action: "institution.paused",
        target_entity: "institution",
        target_entity_id: inst.id,
      }),
    ).rejects.toThrow();
  });
});
