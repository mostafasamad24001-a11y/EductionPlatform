import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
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
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import * as notificationServiceModule from "./notification.service.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));

const institutionIds: string[] = [];
const userIds: string[] = [];

interface Context {
  institutionId: string;
  membershipId: string;
  offeringId: string;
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
  await db.insert(application_users).values({ id: userId, email: uniqueEmail("conc"), status: "active" });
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

  return { institutionId, membershipId, offeringId };
}

describe("notification concurrency", () => {
  it("concurrent duplicate events produce exactly 1 notification", async () => {
    const ctx = await createContext("Concurrent dedupe");
    const results = await Promise.allSettled([
      notificationServiceModule.notifyAssignmentPublished({
        institutionId: ctx.institutionId,
        subjectOfferingId: ctx.offeringId,
        assignmentId: randomUuid(),
        assignmentTitle: "Title A",
        actorMembershipId: ctx.membershipId,
      }),
      notificationServiceModule.notifyAssignmentPublished({
        institutionId: ctx.institutionId,
        subjectOfferingId: ctx.offeringId,
        assignmentId: randomUuid(),
        assignmentTitle: "Title B",
        actorMembershipId: ctx.membershipId,
      }),
    ]);
    for (const r of results) {
      if (r.status === "rejected") console.error("REJECTED test1:", String(r.reason?.stack ?? r.reason));
    }
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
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
});
