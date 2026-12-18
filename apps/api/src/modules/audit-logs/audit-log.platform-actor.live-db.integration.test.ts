import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import {
  getTestDb,
  closeTestDb,
  randomUuid,
} from "@education-template/database/tests/helpers";
import {
  audit_logs,
  institutions,
  application_users,
  institution_memberships,
  platform_administrators,
} from "@education-template/database/schema";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  cleanupDisposableAuthUsersFromDb,
  createTrustedRequestDbProxy,
  insertDisposableAuthUser,
  type TrustedRequestIdentity,
} from "../../test-helpers/live-db.fixture.js";

let db: PostgresJsDatabase<typeof schema>;
let trustedDb: PostgresJsDatabase<typeof schema>;

const { trustedIdentity } = vi.hoisted(() => ({
  trustedIdentity: { current: null as TrustedRequestIdentity | null },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: () => trustedDb,
  closeDb: vi.fn(),
}));

import { appendAuditEvent, listAuditLogs, getAuditLogById } from "./audit-log.service.js";
import { AuditLogNotFoundError } from "./audit-log-errors.js";

const institutionIds: string[] = [];
const userIds: string[] = [];
const membershipIds: string[] = [];
const platformAdminIds: string[] = [];
const authUserIds: string[] = [];
const userAuthSubjects = new Map<string, string>();
const membershipAuthSubjects = new Map<string, string>();

beforeAll(() => {
  db = getTestDb();
  trustedDb = createTrustedRequestDbProxy(
    db,
    () => {
      if (!trustedIdentity.current) {
        throw new Error("Trusted request identity was not established");
      }
      return trustedIdentity.current;
    },
  );
});

afterAll(async () => {
  if (institutionIds.length) {
    await db
      .delete(audit_logs)
      .where(inArray(audit_logs.institution_id, institutionIds));
    await db
      .delete(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    await db
      .delete(platform_administrators)
      .where(inArray(platform_administrators.id, platformAdminIds));
    await db
      .delete(application_users)
      .where(inArray(application_users.id, userIds));
    await db
      .delete(institutions)
      .where(inArray(institutions.id, institutionIds));
  }
  await cleanupDisposableAuthUsersFromDb(
    db as Parameters<typeof cleanupDisposableAuthUsersFromDb>[0],
    authUserIds,
  );
  await closeTestDb();
});

async function createInstitution() {
  const id = randomUuid();
  await db.insert(institutions).values({
    id,
    name: `Platform Audit Inst ${id.slice(0, 8)}`,
    slug: `platform-audit-${id.slice(0, 8)}`,
    timezone: "UTC",
  });
  institutionIds.push(id);
  return id;
}

async function createUser() {
  const id = randomUuid();
  const authSubjectId = await insertDisposableAuthUser(
    db as Parameters<typeof insertDisposableAuthUser>[0],
  );
  await db.insert(application_users).values({
    id,
    auth_user_id: authSubjectId,
    email: `platform-audit-${id.slice(0, 8)}@example.com`,
    first_name: "Audit",
    last_name: "User",
    status: "active",
  });
  userIds.push(id);
  authUserIds.push(authSubjectId);
  userAuthSubjects.set(id, authSubjectId);
  return id;
}

async function createMembership(institutionId: string, userId: string) {
  const id = randomUuid();
  await db.insert(institution_memberships).values({
    id,
    institution_id: institutionId,
    user_id: userId,
    status: "active",
  });
  membershipIds.push(id);
  const authSubjectId = userAuthSubjects.get(userId);
  if (authSubjectId) {
    membershipAuthSubjects.set(id, authSubjectId);
  }
  return id;
}

async function createPlatformAdministrator() {
  const userId = await createUser();
  const adminId = randomUuid();
  await db.insert(platform_administrators).values({
    id: adminId,
    user_id: userId,
    status: "active",
  });
  platformAdminIds.push(adminId);
  return { adminId, userId };
}

function usePlatformAdministrator(userId: string): void {
  const authUserId = userAuthSubjects.get(userId);
  if (!authUserId) throw new Error("No trusted identity for platform administrator");
  trustedIdentity.current = { authUserId };
}

function useTenant(institutionId: string, membershipId: string): void {
  const authUserId = membershipAuthSubjects.get(membershipId);
  if (!authUserId) throw new Error("No trusted identity for tenant membership");
  trustedIdentity.current = {
    authUserId,
    tenant: { institutionId, membershipId },
  };
}

describe("Tenant audit reads hide platform-actor rows (live DB)", () => {
  it("P1: list returns only the tenant row; the platform lifecycle row stays invisible", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);
    const platformAdministrator = await createPlatformAdministrator();

    const tenantAuditId = await appendAuditEvent(
      db,
      {
        institutionId,
        actorMembershipId: membershipId,
        actorDisplayName: "Tenant User",
        actorRoles: ["institution_manager"],
      },
      {
        action: "announcement.create",
        targetEntity: "announcement",
        targetEntityId: randomUuid(),
        targetLabel: "Visible to tenants",
        metadata: null,
      },
    );

    usePlatformAdministrator(platformAdministrator.userId);
    const platformAuditId = await appendAuditEvent(
      trustedDb,
      {
        institutionId,
        platformAdministratorId: platformAdministrator.adminId,
        actorDisplayName: "Platform Admin",
        actorRoles: ["platform_administrator"],
      },
      {
        action: "institution.create",
        targetEntity: "institution",
        targetEntityId: institutionId,
        targetLabel: "Platform Audit Inst",
        metadata: { newStatus: "active" },
      },
    );

    expect(tenantAuditId).not.toBe(platformAuditId);

    const direct = await db
      .select({ id: audit_logs.id })
      .from(audit_logs)
      .where(eq(audit_logs.institution_id, institutionId));
    expect(direct).toHaveLength(2);

    useTenant(institutionId, membershipId);
    const listed = await listAuditLogs(institutionId, { limit: 50 });
    expect(listed.entries).toHaveLength(1);
    expect(listed.entries[0]!.id).toBe(tenantAuditId);
    expect(listed.entries.map((e) => e.id)).not.toContain(platformAuditId);

    const tenantRow = await getAuditLogById(institutionId, tenantAuditId);
    expect(tenantRow.id).toBe(tenantAuditId);
    expect(tenantRow.actorMembershipId).toBe(membershipId);
  });

  it("P2: detail read of the platform row → AUDIT_LOG_NOT_FOUND, list hasMore stays false", async () => {
    const institutionId = await createInstitution();
    const tenantUserId = await createUser();
    const membershipId = await createMembership(institutionId, tenantUserId);
    const platformAdministrator = await createPlatformAdministrator();

    usePlatformAdministrator(platformAdministrator.userId);
    await appendAuditEvent(
      trustedDb,
      {
        institutionId,
        platformAdministratorId: platformAdministrator.adminId,
        actorDisplayName: "Platform Admin",
        actorRoles: ["platform_administrator"],
      },
      {
        action: "institution.suspended",
        targetEntity: "institution",
        targetEntityId: institutionId,
        targetLabel: "Suspended by platform",
        metadata: {
          reason: "Scheduled maintenance window",
          previousStatus: "active",
          newStatus: "suspended",
        },
      },
    );
    const platformRow = await db
      .select({ id: audit_logs.id })
      .from(audit_logs)
      .where(eq(audit_logs.institution_id, institutionId));
    expect(platformRow).toHaveLength(1);

    useTenant(institutionId, membershipId);
    await expect(
      getAuditLogById(institutionId, platformRow[0]!.id),
    ).rejects.toBeInstanceOf(AuditLogNotFoundError);

    const listed = await listAuditLogs(institutionId, { limit: 50 });
    expect(listed.entries).toHaveLength(0);
    expect(listed.nextCursor).toBeNull();
  });

  it("P3: a platform row for another institution never leaks into this tenant's list", async () => {
    const tenantInstitutionId = await createInstitution();
    const tenantUserId = await createUser();
    const membershipId = await createMembership(tenantInstitutionId, tenantUserId);
    const platformInstitutionId = await createInstitution();
    const platformAdministrator = await createPlatformAdministrator();

    usePlatformAdministrator(platformAdministrator.userId);
    await appendAuditEvent(
      trustedDb,
      {
        institutionId: platformInstitutionId,
        platformAdministratorId: platformAdministrator.adminId,
        actorDisplayName: "Platform Admin",
        actorRoles: ["platform_administrator"],
      },
      {
        action: "institution.archived",
        targetEntity: "institution",
        targetEntityId: platformInstitutionId,
        targetLabel: "Other institution",
        metadata: {
          reason: "Closing down",
          previousStatus: "suspended",
          newStatus: "archived",
        },
      },
    );

    useTenant(tenantInstitutionId, membershipId);
    const listed = await listAuditLogs(tenantInstitutionId, { limit: 50 });
    expect(listed.entries).toHaveLength(0);
    expect(listed.nextCursor).toBeNull();
  });
});
