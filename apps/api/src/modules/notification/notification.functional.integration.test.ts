import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  institutions,
  application_users,
  institution_memberships,
  offering_enrollments,
  academic_enrollments,
  academic_cohorts,
  academic_terms,
  academic_years,
  subjects,
  subject_offerings,
  notifications,
  notification_recipients,
} from "@education-template/database/schema";
import {
  closeTestDb,
  getTestDb,
  randomUuid,
  uniqueEmail,
} from "@education-template/database/tests/helpers";
import * as notificationServiceModule from "./notification.service.js";
import * as notificationRepository from "./notification.repository.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));

const institutionIds: string[] = [];
const userIds: string[] = [];

interface Context {
  institutionId: string;
  membershipId: string;
  offeringId: string;
  cohortId: string;
}

beforeAll(() => { db = getTestDb(); });

afterAll(async () => {
  if (institutionIds.length) {
    await db.delete(notification_recipients).where(inArray(notification_recipients.institution_id, institutionIds));
    await db.delete(notifications).where(inArray(notifications.institution_id, institutionIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
    const { audit_logs: _al } = await import("@education-template/database/schema");
    await db.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(_al).where(inArray(_al.institution_id, institutionIds));
    });
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  if (userIds.length) {
    await db.delete(application_users).where(inArray(application_users.id, userIds));
  }
  await closeTestDb();
});

async function createContext(label: string): Promise<Context> {
  const institutionId = randomUuid();
  await db.insert(institutions).values({ id: institutionId, name: label, slug: `test-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${randomUuid().slice(0, 8)}` });
  institutionIds.push(institutionId);

  const userId = randomUuid();
  await db.insert(application_users).values({ id: userId, email: uniqueEmail("func"), status: "active" });
  userIds.push(userId);

  const membershipId = randomUuid();
  await db.insert(institution_memberships).values({ id: membershipId, institution_id: institutionId, user_id: userId, status: "active" });
  const yearId = randomUuid();
  await db.insert(academic_years).values({ id: yearId, institution_id: institutionId, name: "2026", start_date: "2026-01-01", end_date: "2026-12-31", status: "active" });
  const termId = randomUuid();
  await db.insert(academic_terms).values({ id: termId, institution_id: institutionId, academic_year_id: yearId, sequence: 1, name: "T1", start_date: "2026-01-01", end_date: "2026-06-30", status: "active" });
  const cohortId = randomUuid();
  await db.insert(academic_cohorts).values({ id: cohortId, institution_id: institutionId, academic_year_id: yearId, name: "C1", status: "active" });
  const subjectId = randomUuid();
  await db.insert(subjects).values({ id: subjectId, institution_id: institutionId, name: "Math", code: "M1", status: "active" });
  const offeringId = randomUuid();
  await db.insert(subject_offerings).values({ id: offeringId, institution_id: institutionId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId, status: "active" });

  const enrollmentId = randomUuid();
  await db.insert(academic_enrollments).values({ id: enrollmentId, institution_id: institutionId, institution_membership_id: membershipId, academic_cohort_id: cohortId, status: "active" });
  await db.insert(offering_enrollments).values({ id: randomUuid(), institution_id: institutionId, academic_enrollment_id: enrollmentId, institution_membership_id: membershipId, subject_offering_id: offeringId, status: "active" });

  return { institutionId, membershipId, offeringId, cohortId };
}

describe("notification functional integration", () => {
  it("concurrent duplicate events produce exactly 1 notification (same assignmentId)", async () => {
    const ctx = await createContext("Concurrent dedupe");
    const sameAssId = randomUuid();
    const results = await Promise.allSettled([
      notificationServiceModule.notifyAssignmentPublished({
        institutionId: ctx.institutionId,
        subjectOfferingId: ctx.offeringId,
        assignmentId: sameAssId,
        assignmentTitle: "Title A",
        actorMembershipId: ctx.membershipId,
      }),
      notificationServiceModule.notifyAssignmentPublished({
        institutionId: ctx.institutionId,
        subjectOfferingId: ctx.offeringId,
        assignmentId: sameAssId,
        assignmentTitle: "Title B",
        actorMembershipId: ctx.membershipId,
      }),
    ]);
    for (const r of results) {
      if (r.status === "rejected") console.error("REJECTED test1:", String(r.reason?.stack ?? r.reason));
    }
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
  });

  it("concurrent mark-read on same notification is idempotent", async () => {
    const ctx = await createContext("Concurrent mark-read");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    const results = await Promise.allSettled([
      notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
      notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const rows = await db.select().from(notification_recipients).where(
      eq(notification_recipients.notification_id, notifId),
    );
    expect(rows.length).toBe(1);
    expect(rows[0]!.read_at).not.toBeNull();
  });

  it("concurrent mark-all-read does not produce duplicate writes", async () => {
    const ctx = await createContext("Concurrent mark-all");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    const results = await Promise.allSettled([
      notificationServiceModule.markAllRead(ctx.institutionId, ctx.membershipId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
      notificationServiceModule.markAllRead(ctx.institutionId, ctx.membershipId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const rows = await db.select().from(notification_recipients).where(
      eq(notification_recipients.notification_id, notifId),
    );
    expect(rows.length).toBe(1);
    expect(rows[0]!.read_at).not.toBeNull();
  });

  it("concurrent event creation and mark-read coexist safely", async () => {
    const ctx = await createContext("Concurrent create+read");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Existing", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    const results = await Promise.allSettled([
      notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
      notificationServiceModule.notifyAssignmentPublished({
        institutionId: ctx.institutionId,
        subjectOfferingId: ctx.offeringId,
        assignmentId: randomUuid(),
        assignmentTitle: "New",
        actorMembershipId: ctx.membershipId,
      }),
    ]);
    for (const r of results) {
      if (r.status === "rejected") console.error("REJECTED test4:", String(r.reason?.stack ?? r.reason));
    }
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
  });

  it("notifyAssignmentPublished fans out to all eligible recipients", async () => {
    const ctx = await createContext("Fan-out assignment");
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    const actualNotifId = notifs[0]!.id;
    const rows = await db.select().from(notification_recipients).where(
      eq(notification_recipients.notification_id, actualNotifId),
    );
    expect(rows.length).toBeGreaterThan(0);
    // Also verify the recipient has correct data
    expect(rows[0]!.institution_id).toBe(ctx.institutionId);
    expect(rows[0]!.membership_id).toBe(ctx.membershipId);
  });

  it("assignment recipients must have an active membership and account", async () => {
    const ctx = await createContext("Active recipients only");
    const suspendedUserId = randomUuid();
    const suspendedMembershipId = randomUuid();
    const disabledUserId = randomUuid();
    const disabledMembershipId = randomUuid();
    userIds.push(suspendedUserId, disabledUserId);
    await db.insert(application_users).values([
      { id: suspendedUserId, email: uniqueEmail("notif-suspended-member"), status: "active" },
      { id: disabledUserId, email: uniqueEmail("notif-disabled-user"), status: "suspended" },
    ]);
    await db.insert(institution_memberships).values([
      { id: suspendedMembershipId, institution_id: ctx.institutionId, user_id: suspendedUserId, status: "suspended" },
      { id: disabledMembershipId, institution_id: ctx.institutionId, user_id: disabledUserId, status: "active" },
    ]);
    const suspendedEnrollmentId = randomUuid();
    const disabledEnrollmentId = randomUuid();
    await db.insert(academic_enrollments).values([
      { id: suspendedEnrollmentId, institution_id: ctx.institutionId, institution_membership_id: suspendedMembershipId, academic_cohort_id: ctx.cohortId, status: "active" },
      { id: disabledEnrollmentId, institution_id: ctx.institutionId, institution_membership_id: disabledMembershipId, academic_cohort_id: ctx.cohortId, status: "active" },
    ]);
    await db.insert(offering_enrollments).values([
      { id: randomUuid(), institution_id: ctx.institutionId, academic_enrollment_id: suspendedEnrollmentId, institution_membership_id: suspendedMembershipId, subject_offering_id: ctx.offeringId, status: "active" },
      { id: randomUuid(), institution_id: ctx.institutionId, academic_enrollment_id: disabledEnrollmentId, institution_membership_id: disabledMembershipId, subject_offering_id: ctx.offeringId, status: "active" },
    ]);

    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "Active accounts only",
      actorMembershipId: ctx.membershipId,
    });

    const notification = (await db.select().from(notifications).where(
      eq(notifications.institution_id, ctx.institutionId),
    ))[0]!;
    const recipients = await db
      .select({ membershipId: notification_recipients.membership_id })
      .from(notification_recipients)
      .where(eq(notification_recipients.notification_id, notification.id));
    expect(recipients.map((row) => row.membershipId)).toEqual([ctx.membershipId]);
  });

  it("notifyAssessmentPublished creates notification with assessment event type", async () => {
    const ctx = await createContext("Assessment publish");
    await notificationServiceModule.notifyAssessmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assessmentId: randomUuid(),
      assessmentTitle: "Assessment 1",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    expect(notifs[0]!.event_type).toBe("assessment_published");
  });

  it("notifyGradeReleased creates notification with grade_released event type", async () => {
    const ctx = await createContext("Grade release");
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      gradeItemId: randomUuid(),
      gradeItemName: "Final Exam",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    expect(notifs[0]!.event_type).toBe("grade_released");
  });

  it("notifyContentPublished creates notification with content_published event type", async () => {
    const ctx = await createContext("Content publish");
    await notificationServiceModule.notifyContentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      contentItemId: randomUuid(),
      contentTitle: "New Material",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    expect(notifs[0]!.event_type).toBe("content_published");
  });

  it("markOneRead throws NotificationNotFoundError for non-existent notification", async () => {
    const ctx = await createContext("Not found mark-one");
    await expect(
      notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, randomUuid(), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Notification not found");
  });

  it("markAllRead returns updated count", async () => {
    const ctx = await createContext("Mark-all count");
    const notifId1 = randomUuid();
    const notifId2 = randomUuid();
    await db.insert(notifications).values({
      id: notifId1, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notifications).values({
      id: notifId2, institution_id: ctx.institutionId, event_type: "assessment_published",
      title: "Test 2", body: "Body 2", target_path: "/test2",
      source_entity_type: "assessment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId1, membership_id: ctx.membershipId,
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId2, membership_id: ctx.membershipId,
    });
    const result = await notificationServiceModule.markAllRead(ctx.institutionId, ctx.membershipId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(result.updatedCount).toBe(2);
  });

  it("list notifications returns items with correct shape", async () => {
    const ctx = await createContext("List shape");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    const result = await notificationServiceModule.list(ctx.institutionId, ctx.membershipId, { limit: 10, offset: 0, unreadOnly: false });
    expect(result.notifications).toHaveLength(1);
    expect(result.notifications[0]).toHaveProperty("id");
    expect(result.notifications[0]).toHaveProperty("eventType");
    expect(result.notifications[0]).toHaveProperty("title");
    expect(result.notifications[0]).toHaveProperty("body");
    expect(result.notifications[0]).toHaveProperty("targetPath");
    expect(result.notifications[0]).toHaveProperty("createdAt");
    expect(result.notifications[0]).toHaveProperty("readAt");
  });

  it("unreadCount returns correct count", async () => {
    const ctx = await createContext("Unread count");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    const result = await notificationServiceModule.unreadCount(ctx.institutionId, ctx.membershipId);
    expect(result.count).toBe(1);
  });

  it("markOneRead is idempotent when called twice on same recipient", async () => {
    const ctx = await createContext("Idempotent mark-one");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    const r1 = await notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    const r2 = await notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(r1).toEqual(r2);
    expect(Object.keys(r1).sort()).toEqual(["readAt"]);
    const { audit_logs } = await import("@education-template/database/schema");
    const auditRows = await db.select().from(audit_logs).where(
      and(
        eq(audit_logs.institution_id, ctx.institutionId),
        eq(audit_logs.action, "notification.mark_read"),
        eq(audit_logs.target_entity_id, notifId),
      ),
    );
    expect(auditRows).toHaveLength(1);
  });

  it("markAllRead is idempotent when called twice (no error, state preserved)", async () => {
    const ctx = await createContext("Idempotent mark-all");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    const r1 = await notificationServiceModule.markAllRead(ctx.institutionId, ctx.membershipId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    const r2 = await notificationServiceModule.markAllRead(ctx.institutionId, ctx.membershipId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    // Second call should succeed (no error) and return 0 since all already read
    expect(r1.updatedCount).toBeGreaterThan(0);
    expect(r2.updatedCount).toBe(0);
    const { audit_logs } = await import("@education-template/database/schema");
    const auditRows = await db.select().from(audit_logs).where(
      and(
        eq(audit_logs.institution_id, ctx.institutionId),
        eq(audit_logs.actor_membership_id, ctx.membershipId),
        eq(audit_logs.action, "notification.mark_all_read"),
      ),
    );
    expect(auditRows).toHaveLength(1);
    // State should still be idempotent - all recipients marked read
    const rows = await db.select().from(notification_recipients).where(
      eq(notification_recipients.notification_id, notifId),
    );
    expect(rows.length).toBe(1);
    expect(rows[0]!.read_at).not.toBeNull();
  });

  it("two recipients on same notification have independent read-at status", async () => {
    const ctx = await createContext("Two recipients");
    const notifId = randomUuid();
    const otherMembershipId = randomUuid();
    // Insert the "other" application user first, then membership
    const otherUserId = randomUuid();
    await db.insert(application_users).values({ id: otherUserId, email: uniqueEmail("func"), status: "active" });
    await db.insert(institution_memberships).values({ id: otherMembershipId, institution_id: ctx.institutionId, user_id: otherUserId, status: "active" });
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: otherMembershipId,
    });
    await notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    const rows = await db.select().from(notification_recipients).where(
      eq(notification_recipients.notification_id, notifId),
    );
    const unread = rows.filter(r => r.read_at === null);
    const read = rows.filter(r => r.read_at !== null);
    expect(unread.length).toBe(1);
    expect(read.length).toBe(1);
  });

  it("cross-tenant access returns 404 (notification not found for other tenant)", async () => {
    const ctx1 = await createContext("Tenant A");
    const ctx2 = await createContext("Tenant B");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx1.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx1.institutionId, notification_id: notifId, membership_id: ctx1.membershipId,
    });
    await expect(
      notificationServiceModule.markOneRead(ctx2.institutionId, ctx2.membershipId, notifId, createTestActor({ institutionId: ctx2.institutionId, actorMembershipId: ctx2.membershipId })),
    ).rejects.toThrow("Notification not found");
  });

  it("deduplication: inserting same source_entity_type+entity_id+event_type does not create duplicate", async () => {
    const ctx = await createContext("Dedup");
    const assId = randomUuid();
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: assId,
      assignmentTitle: "Dedup Title",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: assId,
      assignmentTitle: "Dedup Title 2",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
  });

  it("target_path is correctly set for each event type", async () => {
    const ctx = await createContext("Target paths");
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyAssessmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assessmentId: randomUuid(),
      assessmentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      gradeItemId: randomUuid(),
      gradeItemName: "Title",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyContentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      contentItemId: randomUuid(),
      contentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(4);
    const byType = Object.fromEntries(notifs.map(n => [n.event_type, n.target_path]));
    expect(byType["assignment_published"]).toContain("/assignments/");
    expect(byType["assessment_published"]).toContain("/assessments/");
    expect(byType["grade_released"]).toContain("/grades/");
    expect(byType["content_published"]).toContain("/academic/content/");
  });

  it("notification has correct source_entity_type and source_entity_id", async () => {
    const ctx = await createContext("Source IDs");
    const assId = randomUuid();
    const assmId = randomUuid();
    // Insert the actor application user first, then membership
    const assUserId = randomUuid();
    await db.insert(application_users).values({ id: assUserId, email: uniqueEmail("func"), status: "active" });
    await db.insert(institution_memberships).values({ id: assmId, institution_id: ctx.institutionId, user_id: assUserId, status: "active" });
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: assId,
      assignmentTitle: "Source Test",
      actorMembershipId: assmId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    expect(notifs[0]!.source_entity_type).toBe("assignment");
    expect(notifs[0]!.source_entity_id).toBe(assId);
  });

  it("notification title includes assignment title", async () => {
    const ctx = await createContext("Title format");
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "My Assignment Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs[0]!.title).toContain("New assignment: My Assignment Title");
  });

  it("notification title includes assessment title", async () => {
    const ctx = await createContext("Assessment title");
    await notificationServiceModule.notifyAssessmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assessmentId: randomUuid(),
      assessmentTitle: "My Assessment Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs[0]!.title).toContain("New assessment: My Assessment Title");
  });

  it("notification title includes grade item name", async () => {
    const ctx = await createContext("Grade title");
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      gradeItemId: randomUuid(),
      gradeItemName: "My Grade Item",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs[0]!.title).toContain("Grade released: My Grade Item");
  });

  it("notification title includes content title", async () => {
    const ctx = await createContext("Content title");
    await notificationServiceModule.notifyContentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      contentItemId: randomUuid(),
      contentTitle: "My Content Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs[0]!.title).toContain("New learning material: My Content Title");
  });

  it("body is consistent across all four event types", async () => {
    const ctx = await createContext("Body consistency");
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyAssessmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assessmentId: randomUuid(),
      assessmentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      gradeItemId: randomUuid(),
      gradeItemName: "Title",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyContentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      contentItemId: randomUuid(),
      contentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(4);
    const byType = Object.fromEntries(notifs.map(n => [n.event_type, n.body]));
    expect(byType["assignment_published"]).toBe("A new assignment has been published.");
    expect(byType["assessment_published"]).toBe("A new assessment has been published.");
    expect(byType["grade_released"]).toBe("Your grade is now available.");
    expect(byType["content_published"]).toBe("New learning material is available.");
  });

  it("actorMembershipId is stored correctly", async () => {
    const ctx = await createContext("Actor membership");
    const amId = randomUuid();
    // Insert the actor application user first, then membership
    const assUserId = randomUuid();
    await db.insert(application_users).values({ id: assUserId, email: uniqueEmail("func"), status: "active" });
    await db.insert(institution_memberships).values({ id: amId, institution_id: ctx.institutionId, user_id: assUserId, status: "active" });
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "Title",
      actorMembershipId: amId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs[0]!.actor_membership_id).toBe(amId);
  });

  it("sourceEntityType is stored correctly for assessment event", async () => {
    const ctx = await createContext("Source type assessment");
    await notificationServiceModule.notifyAssessmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assessmentId: randomUuid(),
      assessmentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs[0]!.source_entity_type).toBe("assessment");
  });

  it("sourceEntityType is stored correctly for grade event", async () => {
    const ctx = await createContext("Source type grade");
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      gradeItemId: randomUuid(),
      gradeItemName: "Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs[0]!.source_entity_type).toBe("grade_item");
  });

  it("sourceEntityType is stored correctly for content event", async () => {
    const ctx = await createContext("Source type content");
    await notificationServiceModule.notifyContentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      contentItemId: randomUuid(),
      contentTitle: "Title",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs[0]!.source_entity_type).toBe("content");
  });

  it("multiple events accumulate notifications chronologically", async () => {
    const ctx = await createContext("Accumulate");
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "First",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyAssessmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assessmentId: randomUuid(),
      assessmentTitle: "Second",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      gradeItemId: randomUuid(),
      gradeItemName: "Third",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId)).orderBy(notifications.id);
    expect(notifs.length).toBe(3);
  });

  it("list with unreadOnly=true only returns unread items", async () => {
    const ctx = await createContext("Unread only");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    await notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    const result = await notificationServiceModule.list(ctx.institutionId, ctx.membershipId, { limit: 10, offset: 0, unreadOnly: true });
    expect(result.notifications).toHaveLength(0);
  });

  it("list with unreadOnly=false returns all items including read", async () => {
    const ctx = await createContext("All items");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    const result = await notificationServiceModule.list(ctx.institutionId, ctx.membershipId, { limit: 10, offset: 0, unreadOnly: false });
    expect(result.notifications).toHaveLength(1);
  });

  it("unreadCount returns zero when no unread notifications exist", async () => {
    const ctx = await createContext("Unread zero");
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    await notificationServiceModule.markOneRead(ctx.institutionId, ctx.membershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    const result = await notificationServiceModule.unreadCount(ctx.institutionId, ctx.membershipId);
    expect(result.count).toBe(0);
  });

  it("cross-recipient access returns 404 (same institution, different membership)", async () => {
    const ctx = await createContext("Cross-recipient");
    const otherMembershipId = randomUuid();
    const otherUserId = randomUuid();
    await db.insert(application_users).values({ id: otherUserId, email: uniqueEmail("func"), status: "active" });
    await db.insert(institution_memberships).values({ id: otherMembershipId, institution_id: ctx.institutionId, user_id: otherUserId, status: "active" });
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    await expect(
      notificationServiceModule.markOneRead(ctx.institutionId, otherMembershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Notification not found");
  });

  it("pagination: limit=1 with 3 items returns hasMore=true and correct items", async () => {
    const ctx = await createContext("Pagination limit");
    for (let i = 0; i < 3; i++) {
      const nid = randomUuid();
      await db.insert(notifications).values({
        id: nid, institution_id: ctx.institutionId, event_type: "assignment_published",
        title: `Item ${i}`, body: "Body", target_path: `/test/${i}`,
        source_entity_type: "assignment", source_entity_id: randomUuid(),
      });
      await db.insert(notification_recipients).values({
        institution_id: ctx.institutionId, notification_id: nid, membership_id: ctx.membershipId,
      });
    }
    const page1 = await notificationServiceModule.list(ctx.institutionId, ctx.membershipId, { limit: 1, offset: 0, unreadOnly: false });
    expect(page1.notifications).toHaveLength(1);
    expect(page1.hasMore).toBe(true);
    expect(page1.limit).toBe(1);
    expect(page1.offset).toBe(0);
    const page2 = await notificationServiceModule.list(ctx.institutionId, ctx.membershipId, { limit: 1, offset: 1, unreadOnly: false });
    expect(page2.notifications).toHaveLength(1);
    expect(page2.hasMore).toBe(true);
    const page3 = await notificationServiceModule.list(ctx.institutionId, ctx.membershipId, { limit: 1, offset: 2, unreadOnly: false });
    expect(page3.notifications).toHaveLength(1);
    expect(page3.hasMore).toBe(false);
  });

  it("zero eligible recipients produces no notification and no recipient rows", async () => {
    const ctx = await createContext("Zero recipients");
    const nonExistentOfferingId = randomUuid();
    const assId = randomUuid();
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: nonExistentOfferingId,
      assignmentId: assId,
      assignmentTitle: "No Recipients",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(0);
    const recipients = await db.select().from(notification_recipients).where(
      eq(notification_recipients.institution_id, ctx.institutionId),
    );
    expect(recipients.length).toBe(0);
  });

  it("grade notification body contains no score, points, or maxPoints", async () => {
    const ctx = await createContext("Grade privacy");
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      gradeItemId: randomUuid(),
      gradeItemName: "Final Exam",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    const body = notifs[0]!.body.toLowerCase();
    expect(body).not.toContain("score");
    expect(body).not.toContain("points");
    expect(body).not.toContain("maxpoints");
    expect(body).not.toContain("max_points");
    expect(body).toBe("your grade is now available.");
  });

  it("withdrawn enrollment excluded from recipients", async () => {
    const ctx = await createContext("Withdrawn excluded");
    const withdrawnMembershipId = randomUuid();
    const withdrawnUserId = randomUuid();
    await db.insert(application_users).values({ id: withdrawnUserId, email: uniqueEmail("func"), status: "active" });
    await db.insert(institution_memberships).values({ id: withdrawnMembershipId, institution_id: ctx.institutionId, user_id: withdrawnUserId, status: "active" });
    const cohortResult = await db.execute<{ id: string }>(sql`SELECT id FROM academic_cohorts WHERE institution_id = ${ctx.institutionId} LIMIT 1`);
    const cohortId = cohortResult[0]!.id;
    const withdrawnEnrollmentId = randomUuid();
    await db.insert(academic_enrollments).values({ id: withdrawnEnrollmentId, institution_id: ctx.institutionId, institution_membership_id: withdrawnMembershipId, academic_cohort_id: cohortId, status: "active" });
    await db.insert(offering_enrollments).values({ id: randomUuid(), institution_id: ctx.institutionId, academic_enrollment_id: withdrawnEnrollmentId, institution_membership_id: withdrawnMembershipId, subject_offering_id: ctx.offeringId, status: "withdrawn" });
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(),
      assignmentTitle: "Withdrawn Test",
      actorMembershipId: ctx.membershipId,
    });
    const recipients = await db.select().from(notification_recipients).where(
      eq(notification_recipients.institution_id, ctx.institutionId),
    );
    const withdrawnRecipient = recipients.find(r => r.membership_id === withdrawnMembershipId);
    expect(withdrawnRecipient).toBeUndefined();
    const activeRecipient = recipients.find(r => r.membership_id === ctx.membershipId);
    expect(activeRecipient).toBeDefined();
  });

  it("actor membership propagated for all four event types", async () => {
    const ctx = await createContext("Actor propagation");
    const actorId = randomUuid();
    const actorUserId = randomUuid();
    await db.insert(application_users).values({ id: actorUserId, email: uniqueEmail("func"), status: "active" });
    await db.insert(institution_memberships).values({ id: actorId, institution_id: ctx.institutionId, user_id: actorUserId, status: "active" });
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId, subjectOfferingId: ctx.offeringId,
      assignmentId: randomUuid(), assignmentTitle: "T", actorMembershipId: actorId,
    });
    await notificationServiceModule.notifyAssessmentPublished({
      institutionId: ctx.institutionId, subjectOfferingId: ctx.offeringId,
      assessmentId: randomUuid(), assessmentTitle: "T", actorMembershipId: actorId,
    });
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId, subjectOfferingId: ctx.offeringId,
      gradeItemId: randomUuid(), gradeItemName: "T", actorMembershipId: actorId,
    });
    await notificationServiceModule.notifyContentPublished({
      institutionId: ctx.institutionId, subjectOfferingId: ctx.offeringId,
      contentItemId: randomUuid(), contentTitle: "T", actorMembershipId: actorId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(4);
    for (const n of notifs) {
      expect(n.actor_membership_id).toBe(actorId);
    }
  });

  it("non-recipient user gets 404 for existing notification in same institution", async () => {
    const ctx = await createContext("Non-recipient 404");
    const otherMembershipId = randomUuid();
    const otherUserId = randomUuid();
    await db.insert(application_users).values({ id: otherUserId, email: uniqueEmail("func"), status: "active" });
    await db.insert(institution_memberships).values({ id: otherMembershipId, institution_id: ctx.institutionId, user_id: otherUserId, status: "active" });
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    await expect(
      notificationServiceModule.markOneRead(ctx.institutionId, otherMembershipId, notifId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Notification not found");
  });

  it("mark-all only affects calling membership, not other memberships in same institution", async () => {
    const ctx = await createContext("Mark-all scoped");
    const otherMembershipId = randomUuid();
    const otherUserId = randomUuid();
    await db.insert(application_users).values({ id: otherUserId, email: uniqueEmail("func"), status: "active" });
    await db.insert(institution_memberships).values({ id: otherMembershipId, institution_id: ctx.institutionId, user_id: otherUserId, status: "active" });
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: ctx.institutionId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: ctx.membershipId,
    });
    await db.insert(notification_recipients).values({
      institution_id: ctx.institutionId, notification_id: notifId, membership_id: otherMembershipId,
    });
    const result = await notificationServiceModule.markAllRead(ctx.institutionId, ctx.membershipId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(result.updatedCount).toBe(1);
    const rows = await db.select().from(notification_recipients).where(
      eq(notification_recipients.notification_id, notifId),
    );
    const callerRecipient = rows.find(r => r.membership_id === ctx.membershipId);
    const otherRecipient = rows.find(r => r.membership_id === otherMembershipId);
    expect(callerRecipient!.read_at).not.toBeNull();
    expect(otherRecipient!.read_at).toBeNull();
  });

  it("sequential duplicate event produces exactly 1 notification and no additional fan-out", async () => {
    const ctx = await createContext("Sequential dedupe");
    const assId = randomUuid();
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: assId,
      assignmentTitle: "Seq Title 1",
      actorMembershipId: ctx.membershipId,
    });
    await notificationServiceModule.notifyAssignmentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      assignmentId: assId,
      assignmentTitle: "Seq Title 2",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    const recipients = await db.select().from(notification_recipients).where(
      eq(notification_recipients.notification_id, notifs[0]!.id),
    );
    expect(recipients.length).toBe(1);
    expect(recipients[0]!.membership_id).toBe(ctx.membershipId);
  });

  it("notifyGradeReleased exact persisted fields: event_type, source_entity_type, title, body, target_path", async () => {
    const ctx = await createContext("Grade exact fields");
    const gradeItemId = randomUuid();
    const subjectOfferingId = ctx.offeringId;
    await notificationServiceModule.notifyGradeReleased({
      institutionId: ctx.institutionId,
      subjectOfferingId,
      gradeItemId,
      gradeItemName: "Midterm",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    expect(notifs[0]!.event_type).toBe("grade_released");
    expect(notifs[0]!.source_entity_type).toBe("grade_item");
    expect(notifs[0]!.source_entity_id).toBe(gradeItemId);
    expect(notifs[0]!.title).toBe("Grade released: Midterm");
    expect(notifs[0]!.body).toBe("Your grade is now available.");
    expect(notifs[0]!.target_path).toBe(`/grades/${encodeURIComponent(subjectOfferingId)}`);
    expect(notifs[0]!.actor_membership_id).toBe(ctx.membershipId);
  });

  it("notifyContentPublished exact persisted fields: event_type, source_entity_type, title, body, target_path", async () => {
    const ctx = await createContext("Content exact fields");
    const contentItemId = randomUuid();
    await notificationServiceModule.notifyContentPublished({
      institutionId: ctx.institutionId,
      subjectOfferingId: ctx.offeringId,
      contentItemId,
      contentTitle: "Lecture Notes",
      actorMembershipId: ctx.membershipId,
    });
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(1);
    expect(notifs[0]!.event_type).toBe("content_published");
    expect(notifs[0]!.source_entity_type).toBe("content");
    expect(notifs[0]!.source_entity_id).toBe(contentItemId);
    expect(notifs[0]!.title).toBe("New learning material: Lecture Notes");
    expect(notifs[0]!.body).toBe("New learning material is available.");
    expect(notifs[0]!.target_path).toBe(`/academic/content/${encodeURIComponent(contentItemId)}`);
    expect(notifs[0]!.actor_membership_id).toBe(ctx.membershipId);
  });

  it("#22 + #23: notification tx failure propagates error and rolls back all rows (zero partial)", async () => {
    const ctx = await createContext("Tx failure rollback");
    const spy = vi.spyOn(notificationRepository, "insertRecipients").mockRejectedValueOnce(new Error("simulated tx failure"));
    await expect(
      notificationServiceModule.notifyAssignmentPublished({
        institutionId: ctx.institutionId,
        subjectOfferingId: ctx.offeringId,
        assignmentId: randomUuid(),
        assignmentTitle: "Tx Fail",
        actorMembershipId: ctx.membershipId,
      }),
    ).rejects.toThrow("simulated tx failure");
    const notifs = await db.select().from(notifications).where(eq(notifications.institution_id, ctx.institutionId));
    expect(notifs.length).toBe(0);
    const recipients = await db.select().from(notification_recipients).where(
      eq(notification_recipients.institution_id, ctx.institutionId),
    );
    expect(recipients.length).toBe(0);
    spy.mockRestore();
  });
});
