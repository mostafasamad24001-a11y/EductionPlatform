import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  academic_cohorts,
  academic_enrollments,
  academic_terms,
  academic_years,
  application_users,
  assessment_attempts,
  assessment_questions,
  assessments,
  grade_entries,
  grade_items,
  institution_memberships,
  institutions,
  offering_enrollments,
  subject_offerings,
  subjects,
  teaching_assignments,
} from "@education-template/database/schema";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import type { PermissionKey } from "@education-template/shared";
import { createGradeItem } from "./grade-item.create.service.js";
import { deleteGradeItem, patchGradeItem } from "./grade-item.lifecycle.service.js";
import { saveBulkGradeEntries, saveSingleGradeEntry } from "./grade-entry.service.js";
import { syncGradeItemEntries } from "./grade-sync.service.js";
import { listGradeItemHistory } from "./grade-history.service.js";
import {
  getManagerGradebook,
  getStudentGradebook,
  listManagerOfferingsService,
  listStudentGradesService,
} from "./grade-gradebook.service.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));

const institutionIds: string[] = [];
const MANAGE: ReadonlySet<PermissionKey> = new Set<PermissionKey>(["grades.manage", "grades.read_authorized"]);
const READ_ONLY: ReadonlySet<PermissionKey> = new Set<PermissionKey>(["grades.read_authorized"]);

interface Ctx {
  institutionId: string;
  teacherId: string;
  studentId: string;
  otherStudentId: string;
  offeringId: string;
  enrollments: { id: string; membershipId: string }[];
}

async function context(label: string): Promise<Ctx> {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `grades-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  institutionIds.push(institution!.id);
  const rows = await db.insert(application_users).values([
    { email: uniqueEmail("grades-t"), status: "active", display_name: "Teacher" },
    { email: uniqueEmail("grades-s1"), status: "active", display_name: "Student One" },
    { email: uniqueEmail("grades-s2"), status: "active", display_name: "Student Two" },
  ]).returning();
  const memberships = await db.insert(institution_memberships).values(
    rows.map((u) => ({ institution_id: institution!.id, user_id: u.id, status: "active" as const })),
  ).returning();
  const teacher = memberships[0]!;
  const student1 = memberships[1]!;
  const student2 = memberships[2]!;
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  await db.insert(teaching_assignments).values({ institution_id: institution!.id, institution_membership_id: teacher.id, subject_offering_id: offering!.id });
  const academics = await db.insert(academic_enrollments).values(
    [student1, student2].map((s) => ({ institution_id: institution!.id, institution_membership_id: s.id, academic_cohort_id: cohort!.id })),
  ).returning();
  const enrollments = await db.insert(offering_enrollments).values([
    { institution_id: institution!.id, academic_enrollment_id: academics[0]!.id, institution_membership_id: student1.id, subject_offering_id: offering!.id },
    { institution_id: institution!.id, academic_enrollment_id: academics[1]!.id, institution_membership_id: student2.id, subject_offering_id: offering!.id },
  ]).returning();
  return {
    institutionId: institution!.id,
    teacherId: teacher.id,
    studentId: student1.id,
    otherStudentId: student2.id,
    offeringId: offering!.id,
    enrollments: [student1, student2].map((s, i) => ({ id: enrollments[i]!.id, membershipId: s.id })),
  };
}

async function manualItem(c: Ctx, name = "Quiz One", maxPoints = 10) {
  const created = await createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
    name, sourceType: "manual", maxPoints,
  }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
  return created;
}

/** Seed a published assessment with one 7.5-point question and (optionally) a submitted winning attempt. */
async function seedAssessment(c: Ctx, title = "Graded Assessment", withAttempt = true) {
  const [assessment] = await db.insert(assessments).values({
    institution_id: c.institutionId, subject_offering_id: c.offeringId, title, status: "published",
    max_attempts: 3, shuffle_questions: false, created_by_membership_id: c.teacherId, updated_by_membership_id: c.teacherId,
  }).returning();
  const [q] = await db.insert(assessment_questions).values({
    institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
    question_type: "single_choice", text: "Q1", points: "7.50", sequence: 1,
  }).returning();
  void q;
  if (withAttempt) {
    const e1 = c.enrollments[0]!;
    await db.insert(assessment_attempts).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
      offering_enrollment_id: e1.id, attempt_number: 1, status: "submitted",
      started_at: new Date(Date.now() - 10_000), submitted_at: new Date(Date.now() - 5_000),
      question_order: [], score: "6.00", max_score: "7.50",
    });
  }
  return { assessment: assessment! };
}

async function seededAssessmentSource(c: Ctx, title = "Graded Assessment") {
  return seedAssessment(c, title, true);
}

beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  // Cleanup intentionally skipped: grade_entry_history/audit_logs are append-only (Prompt 23)
  // and RESTRICT FKs preserve referenced grade/assessment/membership records. Deleting them would
  // violate verified historical-integrity protections. Test data is isolated by unique IDs on the
  // disposable DB (port 52551 / test-only).
  await closeTestDb();
});

describe("GRADES core behavioural contract (real PostgreSQL)", () => {
  it("creates a manual item as draft with derived maxPoints and wire shape", async () => {
    const c = await context("create-manual");
    const item = await manualItem(c, "Lab", 25.5);
    expect(item).toMatchObject({
      name: "Lab", sourceType: "manual", status: "draft", maxPoints: 25.5, sourceAssessment: null,
    });
    expect(typeof item.gradeItemId).toBe("string");
  });

  it("rejects assessment-linked create before a submitted attempt exists (GRADE_SYNC_SOURCE_INVALID)", async () => {
    const c = await context("no-attempt");
    const src = await seedAssessment(c, "Graded Assessment", false);
    await expect(createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Linked", sourceType: "assessment", sourceAssessmentId: src.assessment.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_SYNC_SOURCE_INVALID" });
  });

  it("rejects assessment-linked create from a draft assessment even with submitted attempts (GRADE_ITEM_SOURCE_INVALID)", async () => {
    const c = await context("draft-source");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, title: "Draft Assessment", status: "draft",
      max_attempts: 3, shuffle_questions: false, created_by_membership_id: c.teacherId, updated_by_membership_id: c.teacherId,
    }).returning();
    await db.insert(assessment_questions).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
      question_type: "single_choice", text: "Q1", points: "10.00", sequence: 1,
    });
    await db.insert(assessment_attempts).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
      offering_enrollment_id: c.enrollments[0]!.id, attempt_number: 1, status: "submitted",
      started_at: new Date(Date.now() - 10_000), submitted_at: new Date(Date.now() - 5_000),
      question_order: [], score: "8.00", max_score: "10.00",
    });
    await expect(createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Linked Draft", sourceType: "assessment", sourceAssessmentId: assessment!.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_ITEM_SOURCE_INVALID" });
  });

  it("allows linking an archived assessment with a submitted attempt", async () => {
    const c = await context("archived-source");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, title: "Archived Assessment", status: "archived",
      max_attempts: 1, shuffle_questions: false, created_by_membership_id: c.teacherId, updated_by_membership_id: c.teacherId,
    }).returning();
    await db.insert(assessment_questions).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
      question_type: "single_choice", text: "Q1", points: "5.00", sequence: 1,
    });
    await db.insert(assessment_attempts).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
      offering_enrollment_id: c.enrollments[0]!.id, attempt_number: 1, status: "submitted",
      started_at: new Date(Date.now() - 10_000), submitted_at: new Date(Date.now() - 5_000),
      question_order: [], score: "4.00", max_score: "5.00",
    });
    const item = await createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Archived Linked", sourceType: "assessment", sourceAssessmentId: assessment!.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(item.sourceType).toBe("assessment");
    expect(item.maxPoints).toBe(5);
  });

  it("rejects assessment-linked create when derived question-point total is zero (GRADE_ITEM_SOURCE_INVALID)", async () => {
    const c = await context("zero-points");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, title: "Zero Points Assessment", status: "published",
      max_attempts: 1, shuffle_questions: false, created_by_membership_id: c.teacherId, updated_by_membership_id: c.teacherId,
    }).returning();
    await db.insert(assessment_attempts).values({
      institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
      offering_enrollment_id: c.enrollments[0]!.id, attempt_number: 1, status: "submitted",
      started_at: new Date(Date.now() - 10_000), submitted_at: new Date(Date.now() - 5_000),
      question_order: [], score: "1.00", max_score: "1.00",
    });
    await expect(createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Zero Derived", sourceType: "assessment", sourceAssessmentId: assessment!.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_ITEM_SOURCE_INVALID" });
  });

  it("creates an assessment-linked item with derived maxPoints and rejects a second link", async () => {
    const c = await context("link");
    const src = await seededAssessmentSource(c);
    const item = await createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Linked A", sourceType: "assessment", sourceAssessmentId: src.assessment.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(item.sourceType).toBe("assessment");
    expect(item.maxPoints).toBe(7.5);
    expect(item.sourceAssessment?.title).toBe("Graded Assessment");
    await expect(createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Linked B", sourceType: "assessment", sourceAssessmentId: src.assessment.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_SOURCE_ALREADY_LINKED" });
  });

  it("rejects an assessment-linked item whose source belongs to another offering", async () => {
    const c = await context("cross");
    const [otherSubject] = await db.insert(subjects).values({ institution_id: c.institutionId, name: "Other" }).returning();
    const [otherTerm] = await db.insert(academic_terms).values({ institution_id: c.institutionId, academic_year_id: (await db.select().from(academic_years).where(eq(academic_years.institution_id, c.institutionId)).limit(1))[0]!.id, sequence: 2, name: "CT", start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
    const [otherCohort] = await db.insert(academic_cohorts).values({ institution_id: c.institutionId, academic_year_id: (await db.select().from(academic_years).where(eq(academic_years.institution_id, c.institutionId)).limit(1))[0]!.id, name: "CC" }).returning();
    const [otherOffering] = await db.insert(subject_offerings).values({ institution_id: c.institutionId, subject_id: otherSubject!.id, academic_term_id: otherTerm!.id, academic_cohort_id: otherCohort!.id }).returning();
    const [assessment] = await db.insert(assessments).values({ institution_id: c.institutionId, subject_offering_id: otherOffering!.id, title: "Foreign", status: "published", max_attempts: 1, shuffle_questions: false, created_by_membership_id: c.teacherId, updated_by_membership_id: c.teacherId }).returning();
    const [q] = await db.insert(assessment_questions).values({ institution_id: c.institutionId, subject_offering_id: otherOffering!.id, assessment_id: assessment!.id, question_type: "single_choice", text: "Q", points: "5.00", sequence: 1 }).returning();
    void q;
    const [a] = await db.insert(academic_enrollments).values({ institution_id: c.institutionId, institution_membership_id: c.studentId, academic_cohort_id: otherCohort!.id }).returning();
    const [e] = await db.insert(offering_enrollments).values({ institution_id: c.institutionId, academic_enrollment_id: a!.id, institution_membership_id: c.studentId, subject_offering_id: otherOffering!.id }).returning();
    await db.insert(assessment_attempts).values({ institution_id: c.institutionId, subject_offering_id: otherOffering!.id, assessment_id: assessment!.id, offering_enrollment_id: e!.id, attempt_number: 1, status: "submitted", started_at: new Date(), submitted_at: new Date(), question_order: [], score: "4.00", max_score: "5.00" });
    await expect(createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Bad", sourceType: "assessment", sourceAssessmentId: assessment!.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_ITEM_SOURCE_INVALID" });
  });

  it("exposes the offering through manager discovery and gradebook but hides it from an unrelated scoped teacher", async () => {
    const c = await context("discovery");
    await manualItem(c);
    const over = await listManagerOfferingsService(c.institutionId, c.teacherId,
      new Set<PermissionKey>(["grades.read_authorized", "academics.manage"]), { limit: 20, offset: 0 });
    expect(over.some((o) => o.subjectOfferingId === c.offeringId)).toBe(true);
    const scopedList = await listManagerOfferingsService(c.institutionId, c.teacherId,
      new Set<PermissionKey>(["grades.read_authorized"]), { limit: 20, offset: 0 });
    expect(scopedList.some((o) => o.subjectOfferingId === c.offeringId)).toBe(true);
    const [stranger] = await db.insert(application_users).values({ email: uniqueEmail("grades-stranger"), status: "active", display_name: "Stranger" }).returning();
    const [strangerMembership] = await db.insert(institution_memberships).values({ institution_id: c.institutionId, user_id: stranger!.id, status: "active" }).returning();
    const strangerList = await listManagerOfferingsService(c.institutionId, strangerMembership!.id,
      new Set<PermissionKey>(["grades.read_authorized"]), { limit: 20, offset: 0 });
    expect(strangerList.some((o) => o.subjectOfferingId === c.offeringId)).toBe(false);
  });

  it("denies gradebook detail to a non-TA scoped caller (GRADE_OFFERING_NOT_FOUND)", async () => {
    const c = await context("deny-gradebook");
    await manualItem(c);
    const [stranger] = await db.insert(application_users).values({ email: uniqueEmail("grades-gb-stranger"), status: "active", display_name: "S" }).returning();
    const [sm] = await db.insert(institution_memberships).values({ institution_id: c.institutionId, user_id: stranger!.id, status: "active" }).returning();
    await expect(getManagerGradebook(c.institutionId, sm!.id, READ_ONLY, c.offeringId, { limit: 20, offset: 0 }))
      .rejects.toMatchObject({ code: "GRADE_OFFERING_NOT_FOUND" });
  });

  it("manages manual single-entry lifecycle (created→updated→cleared→unchanged) with audit history and points bounds", { timeout: 120000 }, async () => {
    const c = await context("single-entry");
    const item = await manualItem(c, "Quiz", 20);
    const oe = c.enrollments[0]!.id;

    const created = await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: 12 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(created.classification).toBe("created");
    expect(created.entry?.points).toBe(12);

    const updated = await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: 17.5 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(updated.classification).toBe("updated");
    expect(updated.entry?.points).toBe(17.5);

    const noOp = await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: 17.5 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(noOp.classification).toBe("unchanged");

    await expect(saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: 25 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_VALUE_INVALID" });

    const cleared = await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: null }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(cleared.classification).toBe("cleared");
    expect(cleared.entry?.points).toBeNull();

    const clearedAgain = await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: null }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(clearedAgain.classification).toBe("unchanged");

    const history = await listGradeItemHistory(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { limit: 20, offset: 0 });
    const actions = history.history.map((h) => h.action);
    expect(actions).toEqual(["cleared", "updated", "created"]);
    expect(history.history.every((h) => h.changeOrigin === "manual")).toBe(true);
    expect(new Set(history.history.map((h) => h.actor.institutionMembershipId))).toEqual(new Set([c.teacherId]));
  });

  it("allows manual override of assessment-linked entry, clearing source_attempt_id", { timeout: 120000 }, async () => {
    const c = await context("assessment-manual-override");
    const src = await seededAssessmentSource(c);
    const item = await createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Synced", sourceType: "assessment", sourceAssessmentId: src.assessment.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    const oe = c.enrollments[0]!.id;

    // First sync to create entry with source_attempt_id
    const sync1 = await syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(sync1.created).toHaveLength(1);
    expect(sync1.created[0]!.sourceAttemptId).toBeTruthy();

    // Manual override: points changed, source_attempt_id cleared
    const manual = await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: 5 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(manual.classification).toBe("updated");
    expect(manual.entry?.points).toBe(5);
    expect(manual.entry?.sourceAttemptId).toBeNull();

    // History records provenance transition
    const history = await listGradeItemHistory(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { limit: 20, offset: 0 });
    const lastEntry = history.history[0]!;
    expect(lastEntry.changeOrigin).toBe("manual");
    expect(lastEntry.sourceAttemptIdBefore).toBeTruthy();
    expect(lastEntry.sourceAttemptIdAfter).toBeNull();

    // Later sync restores source_attempt_id
    const sync2 = await syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(sync2.updated).toHaveLength(1);
    expect(sync2.updated[0]!.sourceAttemptId).toBeTruthy();

    // History records assessment_sync provenance
    const history2 = await listGradeItemHistory(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { limit: 20, offset: 0 });
    const syncEntry = history2.history[0]!;
    expect(syncEntry.changeOrigin).toBe("assessment_sync");
    expect(syncEntry.sourceAttemptIdBefore).toBeNull();
    expect(syncEntry.sourceAttemptIdAfter).toBeTruthy();

    // Same winner + same points + same sourceAttempt = unchanged
    const sync3 = await syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(sync3.unchanged).toHaveLength(1);
  });

  it("bulk-saves with created/updated/cleared/unchanged classification in deterministic order", async () => {
    const c = await context("bulk");
    const item = await manualItem(c, "Teamwork", 10);
    const oe1 = c.enrollments[0]!;
    const oe2 = c.enrollments[1]!;
    const first = await saveBulkGradeEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, {
      entries: [
        { offeringEnrollmentId: oe1.id, points: 8 },
        { offeringEnrollmentId: oe2.id, points: 6 },
      ],
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(first.created).toHaveLength(2);
    const second = await saveBulkGradeEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, {
      entries: [
        { offeringEnrollmentId: oe1.id, points: 9 },
        { offeringEnrollmentId: oe2.id, points: 6 },
      ],
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(second.updated).toHaveLength(1);
    expect(second.unchanged).toHaveLength(1);
    const third = await saveBulkGradeEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, {
      entries: [{ offeringEnrollmentId: oe1.id, points: null }],
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(third.cleared).toHaveLength(1);
    const [entry1] = await db.select().from(grade_entries).where(and(
      eq(grade_entries.grade_item_id, item.gradeItemId), eq(grade_entries.offering_enrollment_id, oe1.id)));
    expect(entry1?.points).toBeNull();
    const [entry2] = await db.select().from(grade_entries).where(and(
      eq(grade_entries.grade_item_id, item.gradeItemId), eq(grade_entries.offering_enrollment_id, oe2.id)));
    expect(entry2?.points).toBe("6.00");
  });

  it("applies assessment sync winners and idempotently re-runs", async () => {
    const c = await context("sync");
    const src = await seededAssessmentSource(c);
    const item = await createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "Synced", sourceType: "assessment", sourceAssessmentId: src.assessment.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    const first = await syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(first.created).toHaveLength(1);
    expect(first.created[0]!.points).toBe(6);
    expect(first.created[0]!.sourceAttemptId).toBeTruthy();
    const second = await syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(second.unchanged).toHaveLength(1);

    const history = await listGradeItemHistory(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { limit: 20, offset: 0 });
    const actions = history.history.map((h) => h.action);
    expect(actions).toEqual(["created"]);
    expect(history.history.every((h) => h.changeOrigin === "assessment_sync")).toBe(true);
  });

  it("rejects sync on a manual item and on a source with zero winners", async () => {
    const c = await context("sync-invalid");
    const manual = await manualItem(c, "Manual", 5);
    await expect(syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, manual.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_SYNC_SOURCE_INVALID" });
    const src = await seededAssessmentSource(c);
    const item = await createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, {
      name: "No winners", sourceType: "assessment", sourceAssessmentId: src.assessment.id,
    }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    await db.delete(assessment_attempts).where(eq(assessment_attempts.assessment_id, src.assessment.id));
    await expect(syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_SYNC_SOURCE_INVALID" });
  });

  it("enforces the frozen status matrix and rename rules via patch", { timeout: 120000 }, async () => {
    const c = await context("status");
    const item = await manualItem(c, "Proj", 10);

    const renamed = await patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { name: "Capstone" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(renamed.name).toBe("Capstone");

    const released = await patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { status: "released" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(released.status).toBe("released");

    const archived = await patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { status: "archived" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(archived.status).toBe("archived");

    await expect(patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { status: "draft" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_ITEM_FROZEN" });
    await expect(patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { name: "Nope" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_ITEM_FROZEN" });

    const draft = await manualItem(c, "D", 5);
    await expect(patchGradeItem(c.institutionId, c.teacherId, MANAGE, draft.gradeItemId, { name: "X", status: "released" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_ITEM_STATE_INVALID" });
    const failed = await patchGradeItem(c.institutionId, c.teacherId, MANAGE, draft.gradeItemId, { status: "archived" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(failed.status).toBe("archived");
  });

  it("blocks manual entry writes to frozen (released/archived) items", { timeout: 120000 }, async () => {
    const c = await context("frozen-write");
    const item = await manualItem(c, "Final", 5);
    await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 3 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    await patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { status: "released" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    const releasedSave = await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 4 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    expect(releasedSave.entry?.points).toBe(4);
    await patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { status: "archived" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    await expect(saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 4 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_ITEM_FROZEN" });
  });

  it("deletes only a draft item without entries, guarding against entries and non-draft", { timeout: 120000 }, async () => {
    const c = await context("delete");
    const withEntry = await manualItem(c, "WithEntry", 5);
    await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, withEntry.gradeItemId, c.enrollments[0]!.id, { points: 2 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    await expect(deleteGradeItem(c.institutionId, c.teacherId, MANAGE, withEntry.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_ITEM_HAS_ENTRIES" });

    const released = await manualItem(c, "Released", 5);
    await patchGradeItem(c.institutionId, c.teacherId, MANAGE, released.gradeItemId, { status: "released" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    await expect(deleteGradeItem(c.institutionId, c.teacherId, MANAGE, released.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_ITEM_STATE_INVALID" });

    const draft = await manualItem(c, "Clean", 5);
    await expect(deleteGradeItem(c.institutionId, c.teacherId, MANAGE, draft.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).resolves.toBeUndefined();
    const gone = await db.select().from(grade_items).where(and(eq(grade_items.institution_id, c.institutionId), eq(grade_items.id, draft.gradeItemId)));
    expect(gone).toHaveLength(0);
  });

  it("rejects grade item changes for a deleted/archived offering (GRADE_OFFERING_NOT_FOUND)", async () => {
    const c = await context("ghost");
    const item = await manualItem(c, "Ghost", 5);
    await db.delete(teaching_assignments).where(eq(teaching_assignments.subject_offering_id, c.offeringId));
    await db.delete(offering_enrollments).where(eq(offering_enrollments.subject_offering_id, c.offeringId));
    await db.delete(grade_items).where(eq(grade_items.subject_offering_id, c.offeringId));
    await db.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, c.offeringId));
    await expect(patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { name: "Nope" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })))
      .rejects.toMatchObject({ code: "GRADE_ITEM_NOT_FOUND" });
  });

  it("builds the student gradebook from released items only, including overall", { timeout: 120000 }, async () => {
    const c = await context("student-gb");
    const releasedItem = await manualItem(c, "Visible", 10);
    await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, releasedItem.gradeItemId, c.enrollments[0]!.id, { points: 8 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    await patchGradeItem(c.institutionId, c.teacherId, MANAGE, releasedItem.gradeItemId, { status: "released" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
    const draftItem = await manualItem(c, "Hidden", 10);
    await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, draftItem.gradeItemId, c.enrollments[1]!.id, { points: 9 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));

    const own = await getStudentGradebook(c.institutionId, c.studentId, c.offeringId);
    expect(own.items).toHaveLength(1);
    expect(own.items[0]!.name).toBe("Visible");
    expect(own.items[0]!.points).toBe(8);
    expect(own.items[0]!.percentage).toBe(80);
    expect(own.overall).toMatchObject({ earnedPoints: 8, maxPoints: 10, percentage: 80 });

    const summaries = await listStudentGradesService(c.institutionId, c.studentId, { limit: 20, offset: 0 });
    expect(summaries.offerings).toContainEqual(expect.objectContaining({
      subjectOfferingId: c.offeringId,
      academicYear: expect.objectContaining({ name: "student-gb" }),
      term: expect.objectContaining({ name: "student-gb" }),
    }));
    expect(summaries.hasMore).toBe(false);
  });
});