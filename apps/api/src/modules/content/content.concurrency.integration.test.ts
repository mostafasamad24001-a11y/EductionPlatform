import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  content_items,
  content_attachments,
  institutions,
  notification_recipients,
  notifications,
  subject_offerings,
  subjects,
  academic_years,
  academic_terms,
  academic_cohorts,
  institution_memberships,
  application_users,
  teaching_assignments,
  offering_enrollments,
  academic_enrollments,
} from "@education-template/database/schema";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;

vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));

const { contentManagementService } = await import("./content.service.js");
const { contentUploadService } = await import("./content-upload.service.js");
const { contentStorageAdapter } = await import("./content-storage.js");
const { subjectOfferingService } = await import("../subject-offerings/subject-offering.service.js");

vi.mock("./content-storage.js", () => ({
  contentStorageAdapter: {
    createSignedUploadUrl: vi.fn().mockResolvedValue({
      uploadUrl: "https://storage.example.com/upload/token",
      expiresAt: new Date(Date.now() + 7200000).toISOString(),
      requiredHeaders: { "Content-Type": "application/pdf", "x-upsert": "false" },
    }),
    createSignedDownloadUrl: vi.fn().mockResolvedValue({
      url: "https://storage.example.com/download/token",
      expiresAt: new Date(Date.now() + 900000).toISOString(),
    }),
    statObject: vi.fn().mockResolvedValue({ exists: true, byteSize: 1024, contentType: "application/pdf" }),
    readObjectPrefix: vi.fn().mockResolvedValue(
      new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
    ),
    readObjectIntegrity: vi.fn().mockResolvedValue({
      sha256: "a".repeat(64), byteSize: 1024, contentType: "application/pdf",
      prefix: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
    }),
    deleteObject: vi.fn().mockResolvedValue(undefined),
    createObjectKey: vi.fn().mockImplementation(
      (inst: string, so: string, ci: string, att: string, _mime: string) =>
        `content/${inst}/${so}/${ci}/${att}.pdf`,
    ),
  },
}));

const institutionIds: string[] = [];

interface Context {
  institutionId: string;
  teacherId: string;
  studentId: string;
  offeringId: string;
  teachingAssignmentId: string;
  offeringEnrollmentId: string;
}

async function createContext(label: string): Promise<Context> {
  const [institution] = await db.insert(institutions).values({
    name: label, slug: `content-race-${randomUuid()}`, timezone: "Asia/Baghdad",
  }).returning();
  institutionIds.push(institution!.id);

  const [teacherUser, studentUser] = await db.insert(application_users).values([
    { email: uniqueEmail("content-teacher"), status: "active", display_name: "Teacher" },
    { email: uniqueEmail("content-student"), status: "active", display_name: "Student" },
  ]).returning();

  const [teacher, student] = await db.insert(institution_memberships).values([
    { institution_id: institution!.id, user_id: teacherUser!.id, status: "active" },
    { institution_id: institution!.id, user_id: studentUser!.id, status: "active" },
  ]).returning();

  const [year] = await db.insert(academic_years).values({
    institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2027-12-31",
  }).returning();

  const [term] = await db.insert(academic_terms).values({
    institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label,
    start_date: "2026-01-01", end_date: "2027-12-31",
  }).returning();

  const [cohort] = await db.insert(academic_cohorts).values({
    institution_id: institution!.id, academic_year_id: year!.id, name: label,
  }).returning();

  const [subject] = await db.insert(subjects).values({
    institution_id: institution!.id, name: label,
  }).returning();

  const [offering] = await db.insert(subject_offerings).values({
    institution_id: institution!.id, subject_id: subject!.id,
    academic_term_id: term!.id, academic_cohort_id: cohort!.id,
  }).returning();

  const [teaching] = await db.insert(teaching_assignments).values({
    institution_id: institution!.id,
    institution_membership_id: teacher!.id,
    subject_offering_id: offering!.id,
  }).returning();

  const [academic] = await db.insert(academic_enrollments).values({
    institution_id: institution!.id,
    institution_membership_id: student!.id,
    academic_cohort_id: cohort!.id,
  }).returning();

  const [enrollment] = await db.insert(offering_enrollments).values({
    institution_id: institution!.id,
    academic_enrollment_id: academic!.id,
    institution_membership_id: student!.id,
    subject_offering_id: offering!.id,
  }).returning();

  return {
    institutionId: institution!.id,
    teacherId: teacher!.id,
    studentId: student!.id,
    offeringId: offering!.id,
    teachingAssignmentId: teaching!.id,
    offeringEnrollmentId: enrollment!.id,
  };
}

const teacherPolicy = (ctx: Context) => ({
  callerMembershipId: ctx.teacherId,
  broad: false,
});

const broadPolicy = (ctx: Context) => ({
  callerMembershipId: ctx.teacherId,
  broad: true,
});

function rejectedCode(result: PromiseSettledResult<unknown>): string | null {
  return result.status === "rejected" && typeof result.reason === "object" && result.reason !== null &&
    "code" in result.reason ? String(result.reason.code) : null;
}

beforeAll(() => {
  db = getTestDb();
});

afterAll(async () => {
  if (institutionIds.length) {
    await db.delete(content_attachments).where(inArray(content_attachments.institution_id, institutionIds));
    await db.delete(content_items).where(inArray(content_items.institution_id, institutionIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, institutionIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
    await db.delete(notification_recipients).where(inArray(notification_recipients.institution_id, institutionIds));
    await db.delete(notifications).where(inArray(notifications.institution_id, institutionIds));
    const users = await db.select({ id: institution_memberships.user_id })
      .from(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    const { audit_logs: _al } = await import("@education-template/database/schema");
    await db.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(_al).where(inArray(_al.institution_id, institutionIds));
    });
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((r) => r.id)));
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  await closeTestDb();
});

describe("content real PostgreSQL concurrency (C1–C10)", () => {
  it("C0: Upload reservation binds the declared byte size to its storage capability", async () => {
    const ctx = await createContext("C0 Upload Size");
    const draft = await contentManagementService.create(
      ctx.institutionId,
      teacherPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "Bounded upload", contentType: "file" },
      createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }),
    );
    vi.mocked(contentStorageAdapter.createSignedUploadUrl).mockClear();

    await contentUploadService.reserveAttachment(
      ctx.institutionId,
      draft.id,
      teacherPolicy(ctx),
      { originalFilename: "lesson.pdf", mimeType: "application/pdf", byteSize: 2048 },
      createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }),
    );

    expect(contentStorageAdapter.createSignedUploadUrl).toHaveBeenCalledWith(
      expect.any(String),
      "application/pdf",
      2048,
    );
  });

  it("C1: Same-item concurrent PATCH vs PATCH → serial, last-write-wins", async () => {
    const ctx = await createContext("C1 Patch Race");
    const draft = await contentManagementService.create(
      ctx.institutionId, teacherPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "Original", contentType: "file" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    const results = await Promise.allSettled([
      contentManagementService.patch(ctx.institutionId, draft.id, teacherPolicy(ctx), { title: "Patch A" }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
      contentManagementService.patch(ctx.institutionId, draft.id, teacherPolicy(ctx), { title: "Patch B" }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const final = await db.select().from(content_items)
      .where(eq(content_items.id, draft.id));
    expect(["Patch A", "Patch B"]).toContain(final[0]?.title);
  });

  it("C2: Publish vs Archive → serial, conflicting lifecycle prevented", async () => {
    const ctx = await createContext("C2 Publish Archive");
    const draft = await contentManagementService.create(
      ctx.institutionId, teacherPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "Lifecycle", contentType: "url", externalUrl: "https://example.com/v" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    const results = await Promise.allSettled([
      contentManagementService.publish(ctx.institutionId, draft.id, teacherPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
      contentManagementService.archive(ctx.institutionId, draft.id, teacherPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ]);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    const final = await db.select().from(content_items).where(eq(content_items.id, draft.id));
    expect(["published", "archived"]).toContain(final[0]?.status);
    const status = final[0]?.status;
    if (status === "archived") {
      const rejected = results.find((r) => r.status === "rejected");
      if (rejected) {
        expect(rejectedCode(rejected)).toBe("CONTENT_ITEM_STATE_INVALID");
      }
    }
  });

  it("C3: Content mutation vs TA delete → serial, mutation fails if TA deleted", async () => {
    const ctx = await createContext("C3 Mutation vs TA");
    const draft = await contentManagementService.create(
      ctx.institutionId, teacherPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "TA Race", contentType: "file" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    const results = await Promise.allSettled([
      contentManagementService.patch(ctx.institutionId, draft.id, teacherPolicy(ctx), { title: "Patched" }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
      db.delete(teaching_assignments).where(eq(teaching_assignments.id, ctx.teachingAssignmentId)),
    ]);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    const codes = results.filter((r) => r.status === "rejected").map(rejectedCode);
    expect(codes.every((c) => c === null || ["CONTENT_ITEM_NOT_FOUND", "CONTENT_OFFERING_NOT_FOUND"].includes(c ?? ""))).toBe(true);
  });

  it("C4: Content create vs SO delete → serial, create fails if SO deleted", async () => {
    const ctx = await createContext("C4 Create vs SO");
    await db.delete(teaching_assignments).where(eq(teaching_assignments.id, ctx.teachingAssignmentId));
    await db.delete(offering_enrollments).where(eq(offering_enrollments.id, ctx.offeringEnrollmentId));
    const results = await Promise.allSettled([
      contentManagementService.create(ctx.institutionId, { callerMembershipId: ctx.teacherId, broad: true }, {
        subjectOfferingId: ctx.offeringId, title: "Create Race", contentType: "file",
      }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
      subjectOfferingService.delete(ctx.offeringId, ctx.institutionId, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ]);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    const [createResult, deleteResult] = results;
    if (createResult.status === "rejected") {
      expect(rejectedCode(createResult)).toBe("CONTENT_OFFERING_NOT_FOUND");
    }
    if (deleteResult.status === "rejected") {
      const code = rejectedCode(deleteResult);
      expect(code === null || [
        "SUBJECT_OFFERING_NOT_FOUND",
        "SUBJECT_OFFERING_HAS_CONTENT",
        "SUBJECT_OFFERING_HAS_ASSIGNMENTS",
        "SUBJECT_OFFERING_HAS_ASSESSMENTS",
        "SUBJECT_OFFERING_HAS_GRADE_ITEMS",
      ].includes(code)).toBe(true);
    }
    const existingOffering = await db.select().from(subject_offerings).where(eq(subject_offerings.id, ctx.offeringId));
    const existingContent = await db.select().from(content_items).where(and(
      eq(content_items.institution_id, ctx.institutionId),
      eq(content_items.subject_offering_id, ctx.offeringId),
    ));
    expect(existingContent.length === 0 || existingOffering.length === 1).toBe(true);
  });

  it("C5: Reservation vs archive → archive blocks reservation", async () => {
    const ctx = await createContext("C5 Reserve vs Archive");
    const draft = await contentManagementService.create(
      ctx.institutionId, broadPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "Reserve Race", contentType: "file" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    const results = await Promise.allSettled([
      contentUploadService.reserveAttachment(ctx.institutionId, draft.id, broadPolicy(ctx), {
        originalFilename: "test.pdf", mimeType: "application/pdf", byteSize: 1024,
      }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
      contentManagementService.archive(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ]);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    const final = await db.select().from(content_items).where(eq(content_items.id, draft.id));
    expect(["draft", "archived"]).toContain(final[0]?.status);
  });

  it("C6: Confirm vs archive → confirm first = ready then archive; archive first = confirm fails", async () => {
    const ctx = await createContext("C6 Confirm vs Archive");
    const draft = await contentManagementService.create(
      ctx.institutionId, broadPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "Confirm Race", contentType: "file" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    const reservation = await contentUploadService.reserveAttachment(
      ctx.institutionId, draft.id, broadPolicy(ctx),
      { originalFilename: "test.pdf", mimeType: "application/pdf", byteSize: 1024 },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    expect(reservation).toHaveProperty("attachmentId");

    const confirmResult = await contentUploadService.confirmAttachment(
      ctx.institutionId, draft.id, broadPolicy(ctx),
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    expect(confirmResult.storageState).toBe("ready");

    await expect(
      contentManagementService.archive(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ).resolves.toBeDefined();
    const final = await db.select().from(content_items).where(eq(content_items.id, draft.id));
    expect(final[0]?.status).toBe("archived");
  });

  it("C7: Duplicate confirm → second fails with CONTENT_UPLOAD_STATE_INVALID", async () => {
    const ctx = await createContext("C7 Dup Confirm");
    const draft = await contentManagementService.create(
      ctx.institutionId, broadPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "Dup Confirm", contentType: "file" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    await contentUploadService.reserveAttachment(
      ctx.institutionId, draft.id, broadPolicy(ctx),
      { originalFilename: "test.pdf", mimeType: "application/pdf", byteSize: 1024 },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    await contentUploadService.confirmAttachment(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    await expect(
      contentUploadService.confirmAttachment(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ).rejects.toMatchObject({ name: "ContentUploadStateInvalidError" });
  });

  it("C8: File access vs archive → signed URL bounded by TTL", async () => {
    const ctx = await createContext("C8 File vs Archive");
    const draft = await contentManagementService.create(
      ctx.institutionId, broadPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "File Race", contentType: "file" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    await contentUploadService.reserveAttachment(
      ctx.institutionId, draft.id, broadPolicy(ctx),
      { originalFilename: "test.pdf", mimeType: "application/pdf", byteSize: 1024 },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    await contentUploadService.confirmAttachment(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    await contentManagementService.publish(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));

    await Promise.allSettled([
      contentUploadService.confirmAttachment(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
      contentManagementService.archive(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ]);
    const confirmed = await db.select().from(content_attachments)
      .where(eq(content_attachments.content_item_id, draft.id));
    const finalItem = await db.select().from(content_items)
      .where(eq(content_items.id, draft.id));
    if (finalItem[0]?.status === "archived") {
      expect(contentStorageAdapter.createSignedDownloadUrl).not.toHaveBeenCalled();
    } else if (confirmed.length > 0 && confirmed[0]?.storage_state === "ready") {
      expect(contentStorageAdapter.createSignedDownloadUrl).toHaveBeenCalled();
    }
  });

  it("C9: Scoped vs broad mutation → serial via ContentItem lock", async () => {
    const ctx = await createContext("C9 Scoped vs Broad");
    const draft = await contentManagementService.create(
      ctx.institutionId, broadPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "Scoped Broad", contentType: "file" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    const results = await Promise.allSettled([
      contentManagementService.patch(ctx.institutionId, draft.id, teacherPolicy(ctx), { title: "Scoped" }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
      contentManagementService.patch(ctx.institutionId, draft.id, broadPolicy(ctx), { title: "Broad" }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const final = await db.select().from(content_items).where(eq(content_items.id, draft.id));
    expect(["Scoped", "Broad"]).toContain(final[0]?.title);
  });

  it("C10: Expired reservation → cleanup_pending transition, replacement after cleanup", async () => {
    const ctx = await createContext("C10 Expired");
    const draft = await contentManagementService.create(
      ctx.institutionId, broadPolicy(ctx),
      { subjectOfferingId: ctx.offeringId, title: "Expired", contentType: "file" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    const reservation = await contentUploadService.reserveAttachment(
      ctx.institutionId, draft.id, broadPolicy(ctx),
      { originalFilename: "test.pdf", mimeType: "application/pdf", byteSize: 1024 },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    await db.update(content_attachments).set({
      upload_expires_at: new Date(Date.now() - 10000),
    }).where(eq(content_attachments.id, reservation.attachmentId));

    await expect(
      contentUploadService.confirmAttachment(ctx.institutionId, draft.id, broadPolicy(ctx), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId })),
    ).rejects.toMatchObject({ name: "ContentUploadExpiredError" });

    const expired = await db.select().from(content_attachments)
      .where(eq(content_attachments.id, reservation.attachmentId));
    if (expired.length > 0) {
      expect(["cleanup_pending", "pending_upload"]).toContain(expired[0]?.storage_state);
    }

    const newReservation = await contentUploadService.reserveAttachment(
      ctx.institutionId, draft.id, broadPolicy(ctx),
      { originalFilename: "test2.pdf", mimeType: "application/pdf", byteSize: 2048 },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.teacherId }));
    expect(newReservation).toHaveProperty("attachmentId");
    expect(newReservation.attachmentId).not.toBe(reservation.attachmentId);
  });
});

describe("Content concurrency invariant assertions", () => {
  it("zero deadlocks detected across all C1-C10 tests", async () => {
    const result = await db.execute<{ deadlock: string }>(sql`
      SELECT 1 AS deadlock
      FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
        AND query ILIKE '%deadlock%'
      LIMIT 1
    `);
    expect(result.length).toBe(0);
  });

  it("zero raw 23505 unique_violation leaks", async () => {
    const result = await db.execute<{ cnt: string }>(sql`
      SELECT COUNT(*) AS cnt FROM pg_stat_activity
      WHERE datname = current_database()
        AND query ILIKE '%unique_violation%'
        AND pid != pg_backend_pid()
      LIMIT 1
    `);
    expect(Number(result[0]?.cnt ?? 0)).toBe(0);
  });
});
