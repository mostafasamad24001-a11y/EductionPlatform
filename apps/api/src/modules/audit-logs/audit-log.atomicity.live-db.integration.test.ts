import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq, and, inArray } from "drizzle-orm";
import {
  getTestDb,
  closeTestDb,
  randomUuid,
} from "@education-template/database/tests/helpers";
import {
  audit_logs,
  academic_years,
  institutions,
  application_users,
  institution_memberships,
  teaching_assignments,
  invitations,
  membership_roles,
  roles,
} from "@education-template/database/schema";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import type { AuthorizationContext } from "../../authorization/authorization-context.js";
import type { PermissionKey } from "@education-template/shared";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({
  getDb: () => db,
  closeDb: vi.fn(),
}));

// Delegating mock: appendAuditEvent becomes spy-able while every other export
// (listAuditLogs, getAuditLogById) stays the real implementation.
vi.mock("./audit-log.service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./audit-log.service.js")>();
  return {
    ...actual,
    appendAuditEvent: vi.fn((
      ...args: Parameters<typeof actual.appendAuditEvent>
    ) => actual.appendAuditEvent(...args)),
  };
});

import {
  appendAuditEvent,
  listAuditLogs,
  getAuditLogById,
} from "./audit-log.service.js";
import { AuditLogNotFoundError } from "./audit-log-errors.js";
import { academicYearService } from "../academic-years/academic-year.service.js";
import { teachingAssignmentService } from "../teaching-assignments/teaching-assignment.service.js";
import { invitationService } from "../invitations/invitation.service.js";

const institutionIds: string[] = [];
const userIds: string[] = [];
const membershipIds: string[] = [];
const invitationIds: string[] = [];

async function createInstitution() {
  const id = randomUuid();
  await db.insert(institutions).values({
    id,
    name: `Atomic Inst ${id.slice(0, 8)}`,
    slug: `atomic-test-${id.slice(0, 8)}`,
    timezone: "UTC",
  });
  institutionIds.push(id);
  return id;
}

async function createUser() {
  const id = randomUuid();
  await db.insert(application_users).values({
    id,
    email: `atomic-${id.slice(0, 8)}@example.com`,
    first_name: "Test",
    last_name: "User",
    status: "active",
  });
  userIds.push(id);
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
  return id;
}

function actor(institutionId: string, membershipId: string) {
  return {
    institutionId,
    actorMembershipId: membershipId,
    actorDisplayName: "Atomic Tester",
    actorRoles: ["institution_manager"],
  };
}

async function createPendingInvitation(membershipId: string) {
  const id = randomUuid();
  await db.insert(invitations).values({
    id,
    membership_id: membershipId,
    token_hash: `atomic-token-${id.slice(0, 8)}`,
    status: "pending",
    expires_at: new Date(Date.now() + 86_400_000),
    created_by_membership_id: membershipId,
  });
  invitationIds.push(id);
  return id;
}

async function grantSystemAdminRole(membershipId: string) {
  const [adminRole] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.key, "admin"), eq(roles.is_system, true)))
    .limit(1);
  expect(adminRole).toBeTruthy();
  await db.insert(membership_roles).values({
    membership_id: membershipId,
    role_id: adminRole!.id,
  });
}

beforeAll(() => {
  db = getTestDb();
});

afterAll(async () => {
  if (institutionIds.length) {
    await db
      .delete(audit_logs)
      .where(inArray(audit_logs.institution_id, institutionIds));
    await db
      .delete(teaching_assignments)
      .where(inArray(teaching_assignments.institution_id, institutionIds));
    await db
      .delete(academic_years)
      .where(inArray(academic_years.institution_id, institutionIds));
    await db.delete(invitations).where(inArray(invitations.id, invitationIds));
    await db
      .delete(membership_roles)
      .where(inArray(membership_roles.membership_id, membershipIds));
    await db
      .delete(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    await db
      .delete(application_users)
      .where(inArray(application_users.id, userIds));
    await db
      .delete(institutions)
      .where(inArray(institutions.id, institutionIds));
  }
  vi.mocked(appendAuditEvent).mockReset();
  await closeTestDb();
});

describe("Audit Log Phase 2 — Transactional atomicity (live DB)", () => {
  it("A1: business write and audit row commit together in one transaction", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);
    const a = actor(institutionId, membershipId);
    const name = `Atomic Year ${randomUuid().slice(0, 8)}`;

    const year = await academicYearService.createAcademicYear(
      { name, start_date: "2026-01-01", end_date: "2026-12-31" },
      institutionId,
      a,
    );

    const yearRows = await db
      .select()
      .from(academic_years)
      .where(eq(academic_years.id, year.id));
    expect(yearRows).toHaveLength(1);

    const auditRows = await db
      .select()
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, institutionId),
          eq(audit_logs.action, "academic_year.create"),
          eq(audit_logs.target_entity_id, year.id),
        ),
      );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]!.actor_membership_id).toBe(membershipId);
    expect(auditRows[0]!.metadata).toMatchObject({ name });
  });

  it("A2: audit write failure rolls back the business write", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);
    const a = actor(institutionId, membershipId);
    const name = `Rollback Year ${randomUuid().slice(0, 8)}`;

    vi.mocked(appendAuditEvent).mockRejectedValueOnce(
      new Error("simulated audit insert failure"),
    );

    await expect(
      academicYearService.createAcademicYear(
        { name, start_date: "2026-01-01", end_date: "2026-12-31" },
        institutionId,
        a,
      ),
    ).rejects.toThrow("simulated audit insert failure");

    const yearRows = await db
      .select()
      .from(academic_years)
      .where(
        and(
          eq(academic_years.institution_id, institutionId),
          eq(academic_years.name, name),
        ),
      );
    expect(yearRows).toHaveLength(0);

    const auditRows = await db
      .select()
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, institutionId),
          eq(audit_logs.action, "academic_year.create"),
        ),
      );
    expect(auditRows).toHaveLength(0);
  });

  it("A3: business rule failure emits no audit row", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);
    const a = actor(institutionId, membershipId);

    // Membership has no teacher role -> business rule ConflictError before
    // any write. Nothing may be audited for a mutation that never happened.
    await expect(
      teachingAssignmentService.createTeachingAssignment(
        {
          institutionMembershipId: membershipId,
          subjectOfferingId: randomUuid(),
        },
        institutionId,
        a,
      ),
    ).rejects.toThrow(/teacher role/i);

    const auditRows = await db
      .select()
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, institutionId),
          eq(audit_logs.action, "teaching_assignment.create"),
        ),
      );
    expect(auditRows).toHaveLength(0);

    const assignmentRows = await db
      .select()
      .from(teaching_assignments)
      .where(eq(teaching_assignments.institution_id, institutionId));
    expect(assignmentRows).toHaveLength(0);
  });

  it("A4: metadata persistence stores allowlisted fields and strips forbidden fields", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);
    const a = actor(institutionId, membershipId);
    const targetId = randomUuid();

    await appendAuditEvent(db, a, {
      action: "announcement.create",
      targetEntity: "announcement",
      targetEntityId: targetId,
      targetLabel: "Metadata Allowlist Probe",
      metadata: {
        title: "Allowed title",
        questionText: "forbidden raw content",
        choiceText: "forbidden choice",
        password: "forbidden secret",
        score: 100,
        body: "forbidden raw body",
        unknownField: "not in allowlist",
      },
    });

    const [row] = await db
      .select()
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, institutionId),
          eq(audit_logs.target_entity_id, targetId),
        ),
      );
    expect(row).toBeTruthy();
    expect(row!.metadata).toEqual({ title: "Allowed title" });
  });

  it("A4b: tenant audit list and detail safely project legacy metadata", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);
    const auditId = randomUuid();
    await db.insert(audit_logs).values({
      id: auditId,
      institution_id: institutionId,
      actor_membership_id: membershipId,
      actor_display_name: "Legacy Metadata Tester",
      actor_roles: ["institution_manager"],
      action: "support_case.create",
      target_entity: "support_case",
      target_entity_id: randomUuid(),
      target_label: "SC-000042",
      metadata: {
        caseNumber: "SC-000042",
        subject: "legacy private subject",
        attachmentCount: 1,
        authorization: "Bearer never-return-this",
        nested: { privateNote: "never-return-this" },
      },
    });

    const listed = await listAuditLogs(institutionId, { limit: 20 });
    const listEntry = listed.entries.find((entry) => entry.id === auditId);
    expect(listEntry?.metadata).toEqual({
      caseNumber: "SC-000042",
      attachmentCount: 1,
    });

    const detail = await getAuditLogById(institutionId, auditId);
    expect(detail.metadata).toEqual({
      caseNumber: "SC-000042",
      attachmentCount: 1,
    });
  });

  it("A5: keyset pagination is deterministic across identical created_at ties — no skipped or duplicated rows", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);

    const sharedCreatedAt = new Date("2025-06-01T12:00:00.000Z");
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const id = randomUuid();
      ids.push(id);
      await db.insert(audit_logs).values({
        id,
        institution_id: institutionId,
        actor_membership_id: membershipId,
        actor_display_name: "Tie Tester",
        actor_roles: ["institution_manager"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
        target_label: `Tie ${i}`,
        metadata: null,
        created_at: sharedCreatedAt,
      });
    }

    // ORDER BY created_at DESC, id DESC — identical timestamps fall back to id.
    const expectedOrder = [...ids].sort().reverse();

    const page1 = await listAuditLogs(institutionId, { limit: 2 });
    expect(page1.entries).toHaveLength(2);
    expect(page1.nextCursor).toBeTruthy();

    const cursorPayload = JSON.parse(
      Buffer.from(page1.nextCursor!, "base64").toString("utf-8"),
    ) as { createdAt: string; id: string };
    expect(cursorPayload.createdAt).toBe(sharedCreatedAt.toISOString());
    expect(cursorPayload.id).toBe(page1.entries[1]!.id);

    const page2 = await listAuditLogs(institutionId, {
      limit: 2,
      cursor: page1.nextCursor!,
    });
    expect(page2.entries).toHaveLength(2);
    expect(page2.nextCursor).toBeTruthy();

    const page3 = await listAuditLogs(institutionId, {
      limit: 2,
      cursor: page2.nextCursor!,
    });
    expect(page3.entries).toHaveLength(1);
    expect(page3.nextCursor).toBeNull();

    const seen = [
      ...page1.entries,
      ...page2.entries,
      ...page3.entries,
    ].map((e) => e.id);
    expect(seen).toEqual(expectedOrder);
    expect(new Set(seen).size).toBe(5);
  });

  it("A6: nextCursor encodes the last row of the page and the final page returns null", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);

    const rows = [
      { id: randomUuid(), createdAt: new Date("2025-07-01T10:00:00.000Z") },
      { id: randomUuid(), createdAt: new Date("2025-07-02T10:00:00.000Z") },
      { id: randomUuid(), createdAt: new Date("2025-07-03T10:00:00.000Z") },
    ];
    for (const row of rows) {
      await db.insert(audit_logs).values({
        id: row.id,
        institution_id: institutionId,
        actor_membership_id: membershipId,
        actor_display_name: "Cursor Tester",
        actor_roles: ["institution_manager"],
        action: "announcement.create",
        target_entity: "announcement",
        target_entity_id: randomUuid(),
        target_label: "Cursor",
        metadata: null,
        created_at: row.createdAt,
      });
    }

    const page1 = await listAuditLogs(institutionId, { limit: 2 });
    expect(page1.entries.map((e) => e.id)).toEqual([rows[2]!.id, rows[1]!.id]);
    expect(page1.nextCursor).toBeTruthy();
    const payload = JSON.parse(
      Buffer.from(page1.nextCursor!, "base64").toString("utf-8"),
    ) as { createdAt: string; id: string };
    expect(payload).toEqual({
      createdAt: rows[1]!.createdAt.toISOString(),
      id: rows[1]!.id,
    });

    const page2 = await listAuditLogs(institutionId, {
      limit: 2,
      cursor: page1.nextCursor!,
    });
    expect(page2.entries.map((e) => e.id)).toEqual([rows[0]!.id]);
    expect(page2.nextCursor).toBeNull();
  });

  it("A7: cross-tenant detail lookup behaves like not-found (anti-enumeration)", async () => {
    const instA = await createInstitution();
    const userA = await createUser();
    const membershipA = await createMembership(instA, userA);
    const instB = await createInstitution();

    const eventId = await appendAuditEvent(db, actor(instA, membershipA), {
      action: "academic_year.create",
      targetEntity: "academic_year",
      targetEntityId: randomUuid(),
      targetLabel: "Cross-Tenant Probe",
      metadata: null,
    });

    // Control: the owning tenant reads its own event.
    const own = await getAuditLogById(instA, eventId);
    expect(own.id).toBe(eventId);

    // Another tenant gets exactly the unknown-ID response — no existence leak.
    await expect(getAuditLogById(instB, eventId)).rejects.toThrow(
      AuditLogNotFoundError,
    );

    // List stays institution-scoped too: the row never appears under tenant B.
    const crossList = await listAuditLogs(instB, { limit: 50 });
    expect(crossList.entries.some((e) => e.id === eventId)).toBe(false);
  });

  it("A8: invitation provisioning rolls back user + membership + roles + invitation when the audit insert fails", async () => {
    const institutionId = await createInstitution();
    const actorUserId = await createUser();
    const actorMembershipId = await createMembership(institutionId, actorUserId);
    await grantSystemAdminRole(actorMembershipId);

    const targetEmail = `atomic-provision-${randomUuid().slice(0, 8)}@example.com`;
    const authorization: AuthorizationContext = {
      roles: ["admin"],
      permissions: new Set<PermissionKey>(["users.manage", "memberships.manage"]),
    };

    vi.mocked(appendAuditEvent).mockRejectedValueOnce(
      new Error("simulated audit insert failure"),
    );

    // The 7 provisioning statements and the audit INSERT share one transaction,
    // so a rejected audit INSERT must discard every one of them.
    await expect(
      invitationService.provisionUser(
        { email: targetEmail, roleKeys: ["student"] },
        {
          applicationUserId: actorUserId,
          membershipId: actorMembershipId,
          institutionId,
        },
        authorization,
        actor(institutionId, actorMembershipId),
      ),
    ).rejects.toThrow("simulated audit insert failure");

    const userRows = await db
      .select()
      .from(application_users)
      .where(eq(application_users.email, targetEmail));
    expect(userRows).toHaveLength(0);

    const membershipRows = await db
      .select()
      .from(institution_memberships)
      .where(
        and(
          eq(institution_memberships.institution_id, institutionId),
          eq(institution_memberships.status, "invited"),
        ),
      );
    expect(membershipRows).toHaveLength(0);

    const invitationRows = await db
      .select()
      .from(invitations)
      .where(eq(invitations.created_by_membership_id, actorMembershipId));
    expect(invitationRows).toHaveLength(0);

    const auditRows = await db
      .select()
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, institutionId),
          eq(audit_logs.action, "invitation.create"),
        ),
      );
    expect(auditRows).toHaveLength(0);
  });

  it("A9: invitation revocation rolls back the status change when the audit insert fails", async () => {
    const institutionId = await createInstitution();
    const userId = await createUser();
    const membershipId = await createMembership(institutionId, userId);
    const invitationId = await createPendingInvitation(membershipId);

    vi.mocked(appendAuditEvent).mockRejectedValueOnce(
      new Error("simulated audit insert failure"),
    );

    await expect(
      invitationService.revokeInvitation(
        invitationId,
        institutionId,
        actor(institutionId, membershipId),
      ),
    ).rejects.toThrow("simulated audit insert failure");

    const rows = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, invitationId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("pending");

    const auditRows = await db
      .select()
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, institutionId),
          eq(audit_logs.action, "invitation.revoke"),
        ),
      );
    expect(auditRows).toHaveLength(0);
  });
});
