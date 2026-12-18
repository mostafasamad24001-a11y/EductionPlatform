import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  academic_cohorts,
  academic_enrollments,
  academic_terms,
  academic_years,
  application_users,
  assessment_attempts,
  assessment_question_choices,
  assessment_questions,
  assessments,
  grade_entries,
  grade_entry_history,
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
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));

const institutionIds: string[] = [];
const MANAGE: ReadonlySet<PermissionKey> = new Set<PermissionKey>(["grades.manage", "grades.read_authorized"]);
const BROAD: ReadonlySet<PermissionKey> = new Set<PermissionKey>(["grades.manage", "grades.read_authorized", "academics.manage"]);
const ASSESS_MANAGE: ReadonlySet<"assessments.manage" | "academics.read" | "academics.manage"> = new Set(["assessments.manage"]);

interface Ctx {
  institutionId: string;
  teacherId: string;
  studentId: string;
  otherStudentId: string;
  offeringId: string;
  enrollments: { id: string; membershipId: string }[];
}

async function context(label: string, opts: { withTeachingAssignment?: boolean; withEnrollments?: boolean } = {}): Promise<Ctx> {
  const withTa = opts.withTeachingAssignment ?? true;
  const withEnrollments = opts.withEnrollments ?? true;
  const [institution] = await db.insert(institutions).values({ name: label, slug: `grades-race-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  institutionIds.push(institution!.id);
  const rows = await db.insert(application_users).values([
    { email: uniqueEmail("grt"), status: "active", display_name: "Teacher" },
    { email: uniqueEmail("grs1"), status: "active", display_name: "Student One" },
    { email: uniqueEmail("grs2"), status: "active", display_name: "Student Two" },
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
  if (withTa) {
    await db.insert(teaching_assignments).values({ institution_id: institution!.id, institution_membership_id: teacher.id, subject_offering_id: offering!.id });
  }
  let enrollments: { id: string; membershipId: string }[] = [];
  if (withEnrollments) {
    const academics = await db.insert(academic_enrollments).values(
      [student1, student2].map((s) => ({ institution_id: institution!.id, institution_membership_id: s.id, academic_cohort_id: cohort!.id })),
    ).returning();
    const oes = await db.insert(offering_enrollments).values([
      { institution_id: institution!.id, academic_enrollment_id: academics[0]!.id, institution_membership_id: student1.id, subject_offering_id: offering!.id },
      { institution_id: institution!.id, academic_enrollment_id: academics[1]!.id, institution_membership_id: student2.id, subject_offering_id: offering!.id },
    ]).returning();
    enrollments = [student1, student2].map((s, i) => ({ id: oes[i]!.id, membershipId: s.id }));
  }
  return {
    institutionId: institution!.id,
    teacherId: teacher.id,
    studentId: student1.id,
    otherStudentId: student2.id,
    offeringId: offering!.id,
    enrollments,
  };
}

async function manualItem(c: Ctx, name = "Quiz One", maxPoints = 10, perms: ReadonlySet<PermissionKey> = MANAGE) {
  return createGradeItem(c.institutionId, c.teacherId, perms, c.offeringId, { name, sourceType: "manual", maxPoints }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
}

/** Published assessment + one 7.50-point single-choice question with a correct/wrong key. */
async function seedAssessmentWithChoices(c: Ctx, title = "Graded Assessment") {
  const [assessment] = await db.insert(assessments).values({
    institution_id: c.institutionId, subject_offering_id: c.offeringId, title, status: "published",
    max_attempts: 3, shuffle_questions: false, created_by_membership_id: c.teacherId, updated_by_membership_id: c.teacherId,
  }).returning();
  const [q] = await db.insert(assessment_questions).values({
    institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
    question_type: "single_choice", text: "Q1", points: "7.50", sequence: 1,
  }).returning();
  const [correct] = await db.insert(assessment_question_choices).values({
    institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
    question_id: q!.id, text: "Correct", sequence: 1, is_correct: true,
  }).returning();
  await db.insert(assessment_question_choices).values({
    institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessment!.id,
    question_id: q!.id, text: "Wrong", sequence: 2, is_correct: false,
  }).returning();
  return { assessment: assessment!, question: q!, correct: correct! };
}

/** Insert a submitted attempt with attempt_number 1, score 6.00 / max 7.50 for enrollment 0. */
async function seedSubmittedAttempt(c: Ctx, assessmentId: string) {
  const e1 = c.enrollments[0]!;
  const [attempt] = await db.insert(assessment_attempts).values({
    institution_id: c.institutionId, subject_offering_id: c.offeringId, assessment_id: assessmentId,
    offering_enrollment_id: e1.id, attempt_number: 1, status: "submitted",
    started_at: new Date(Date.now() - 10_000), submitted_at: new Date(Date.now() - 5_000),
    question_order: [], score: "6.00", max_score: "7.50",
  }).returning();
  return attempt!;
}

async function linkedItem(c: Ctx, assessmentId: string, name = "Synced", perms: ReadonlySet<PermissionKey> = MANAGE) {
  return createGradeItem(c.institutionId, c.teacherId, perms, c.offeringId, { name, sourceType: "assessment", sourceAssessmentId: assessmentId }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
}

type ItemRow = schema.GradeEntry;

async function readEntry(c: Ctx, itemId: string, oeId: string): Promise<ItemRow | undefined> {
  const rows = await db.select().from(grade_entries).where(and(
    eq(grade_entries.institution_id, c.institutionId),
    eq(grade_entries.grade_item_id, itemId),
    eq(grade_entries.offering_enrollment_id, oeId),
  ));
  return rows[0] as unknown as ItemRow | undefined;
}

function readEntries(c: Ctx, itemId: string) {
  return db.select().from(grade_entries).where(and(eq(grade_entries.institution_id, c.institutionId), eq(grade_entries.grade_item_id, itemId)));
}

type Settled = PromiseSettledResult<unknown>;

function codeOf(r: Settled): string | null {
  if (r.status === "fulfilled") return null;
  const reason = r.reason as { code?: string; message?: string };
  return reason.code ?? reason.message ?? String(r.reason);
}

/** The 9 zero conditions: no deadlock, no raw 23505/23503, no session/connection exhaustion. */
function expectClean(outs: Settled[]): void {
  for (const o of outs) {
    expect(["EMAXCONNSESSION", "53300", "23505", "23503", "40P01"]).not.toContain(codeOf(o));
  }
}

beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  // Cleanup intentionally skipped: grade_entry_history/audit_logs are append-only (Prompt 23)
  // and RESTRICT FKs preserve referenced records. Test data is isolated by unique IDs on disposable DB.
  await closeTestDb();
});

describe("GRADES FROZEN RACE MATRIX (real PostgreSQL)", () => {
  describe("R1. same GradeEntry concurrent create/update", () => {
    it("R1 both saves serialize on the offering lock: exactly one entry, one created + one updated, no raw 23505, no deadlock", { timeout: 120000 }, async () => {
      const c = await context("r1");
      const item = await manualItem(c, "R1", 10);
      const oe = c.enrollments[0]!.id;

      const [a, b] = await Promise.allSettled([
        saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: 3 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe, { points: 5 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([a, b]);
      expect(a.status).toBe("fulfilled");
      expect(b.status).toBe("fulfilled");

      const entries = await readEntries(c, item.gradeItemId);
      expect(entries).toHaveLength(1);

      const history = await db.select().from(grade_entry_history).where(and(
        eq(grade_entry_history.institution_id, c.institutionId),
        eq(grade_entry_history.grade_item_id, item.gradeItemId),
      )).orderBy(grade_entry_history.occurred_at, grade_entry_history.id);
      expect(history.map((h) => h.action)).toEqual(["created", "updated"]);

      const created = history[0]!;
      const updated = history[1]!;
      const final = entries[0]!;
      expect(final.points).toBe(updated.points_after);
      expect([created.points_after, updated.points_after]).toEqual(expect.arrayContaining(["3.00", "5.00"]));
      expect(created.points_before).toBeNull();
      expect(updated.points_before).toBe(created.points_after);
      expect(updated.points_after).not.toBe(updated.points_before);
    });
  });

  describe("R2. bulk grade save vs Assessment sync", () => {
    it("R2 bulk manual save and assessment sync on the same offering both commit, per-item entries consistent, no deadlock", { timeout: 120000 }, async () => {
      const c = await context("r2");
      const manual = await manualItem(c, "Bulk", 10);
      const src = await seedAssessmentWithChoices(c);
      await seedSubmittedAttempt(c, src.assessment.id);
      const linked = await linkedItem(c, src.assessment.id, "Synced R2");

      const [bulkOut, syncOut] = await Promise.allSettled([
        saveBulkGradeEntries(c.institutionId, c.teacherId, MANAGE, manual.gradeItemId, {
          entries: [{ offeringEnrollmentId: c.enrollments[0]!.id, points: 8 }],
        }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([bulkOut, syncOut]);
      expect(bulkOut.status).toBe("fulfilled");
      expect(syncOut.status).toBe("fulfilled");

      const manualEntry = await readEntry(c, manual.gradeItemId, c.enrollments[0]!.id);
      expect(manualEntry?.points).toBe("8.00");
      expect(manualEntry?.source_attempt_id).toBeNull();

      const syncEntry = await readEntry(c, linked.gradeItemId, c.enrollments[0]!.id);
      expect(syncEntry?.points).toBe("6.00");
      expect(syncEntry?.source_attempt_id).toBeTruthy();
    });
  });

  describe("R3. item lifecycle vs GradeEntry save", () => {
    it("R3a concurrent release vs save: both fulfil; entry present; item released", { timeout: 120000 }, async () => {
      const c = await context("r3a");
      const item = await manualItem(c, "R3a", 10);
      const [patchOut, saveOut] = await Promise.allSettled([
        patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { status: "released" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 4 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([patchOut, saveOut]);
      expect(patchOut.status).toBe("fulfilled");
      expect(saveOut.status).toBe("fulfilled");
      expect((await readEntry(c, item.gradeItemId, c.enrollments[0]!.id))?.points).toBe("4.00");
      const [current] = await db.select({ status: grade_items.status }).from(grade_items).where(eq(grade_items.id, item.gradeItemId));
      expect(current?.status).toBe("released");
    });

    it("R3b concurrent archive vs save: save either commits while draft (then archive) or rejects GRADE_ITEM_FROZEN; item archived, no straddle", { timeout: 120000 }, async () => {
      const c = await context("r3b");
      const item = await manualItem(c, "R3b", 10);
      const [patchOut, saveOut] = await Promise.allSettled([
        patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { status: "archived" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 7 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([patchOut, saveOut]);
      expect(patchOut.status).toBe("fulfilled");
      const [current] = await db.select({ status: grade_items.status }).from(grade_items).where(eq(grade_items.id, item.gradeItemId));
      expect(current?.status).toBe("archived");
      if (saveOut.status === "fulfilled") {
        expect((await readEntry(c, item.gradeItemId, c.enrollments[0]!.id))?.points).toBe("7.00");
      } else {
        expect(codeOf(saveOut)).toBe("GRADE_ITEM_FROZEN");
        expect(await readEntry(c, item.gradeItemId, c.enrollments[0]!.id)).toBeUndefined();
      }
    });
  });

  describe("R4. GradeItem delete vs GradeEntry save", () => {
    it("R4 concurrent delete of an empty draft item vs save: delete -> save rejects GRADE_ITEM_NOT_FOUND (zero entries) OR save -> delete blocked by GRADE_ITEM_HAS_ENTRIES; no deadlock, no orphan", { timeout: 120000 }, async () => {
      const c = await context("r4");
      const item = await manualItem(c, "R4", 10);
      const [delOut, saveOut] = await Promise.allSettled([
        deleteGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 9 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([delOut, saveOut]);

      const [deletedRow] = await db.select({ id: grade_items.id }).from(grade_items).where(eq(grade_items.id, item.gradeItemId));
      if (delOut.status === "fulfilled") {
        expect(saveOut.status).toBe("rejected");
        expect(codeOf(saveOut)).toBe("GRADE_ITEM_NOT_FOUND");
        expect(deletedRow).toBeUndefined();
        expect(await readEntries(c, item.gradeItemId)).toHaveLength(0);
      } else {
        expect(codeOf(delOut)).toBe("GRADE_ITEM_HAS_ENTRIES");
        expect(saveOut.status).toBe("fulfilled");
        expect(deletedRow).toBeDefined();
        expect((await readEntry(c, item.gradeItemId, c.enrollments[0]!.id))?.points).toBe("9.00");
      }
    });
  });

  describe("R5. GradeItem create vs SubjectOffering delete", () => {
    it("R5a manual create vs delete: delete -> create rejects GRADE_OFFERING_NOT_FOUND (offering gone, zero items) OR create -> delete blocked by SUBJECT_OFFERING_HAS_GRADE_ITEMS; no deadlock, no orphan", { timeout: 120000 }, async () => {
      const c = await context("r5a", { withTeachingAssignment: false, withEnrollments: false });
      const { subjectOfferingService } = await import("../subject-offerings/subject-offering.service.js");
      const [createOut, deleteOut] = await Promise.allSettled([
        createGradeItem(c.institutionId, c.teacherId, BROAD, c.offeringId, { name: "R5a", sourceType: "manual", maxPoints: 10 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        subjectOfferingService.delete(c.offeringId, c.institutionId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([createOut, deleteOut]);

      const [offering] = await db.select({ id: subject_offerings.id }).from(subject_offerings).where(eq(subject_offerings.id, c.offeringId));
      if (createOut.status === "fulfilled") {
        expect(deleteOut.status).toBe("rejected");
        expect(codeOf(deleteOut)).toBe("SUBJECT_OFFERING_HAS_GRADE_ITEMS");
        expect(offering).toBeDefined();
      } else {
        expect(codeOf(createOut)).toBe("GRADE_OFFERING_NOT_FOUND");
        expect(deleteOut.status).toBe("fulfilled");
        expect(offering).toBeUndefined();
        const orphans = await db.select({ id: grade_items.id }).from(grade_items).where(eq(grade_items.subject_offering_id, c.offeringId));
        expect(orphans).toHaveLength(0);
      }
    });

    it("R5b assessment-linked create vs delete: the pre-existing source assessment always blocks delete first with SUBJECT_OFFERING_HAS_ASSESSMENTS; create commits, no orphan", { timeout: 120000 }, async () => {
      const c = await context("r5b", { withTeachingAssignment: false });
      const { subjectOfferingService } = await import("../subject-offerings/subject-offering.service.js");
      const src = await seedAssessmentWithChoices(c);
      await seedSubmittedAttempt(c, src.assessment.id);
      const [createOut, deleteOut] = await Promise.allSettled([
        createGradeItem(c.institutionId, c.teacherId, BROAD, c.offeringId, { name: "R5b", sourceType: "assessment", sourceAssessmentId: src.assessment.id }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        subjectOfferingService.delete(c.offeringId, c.institutionId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([createOut, deleteOut]);
      expect(createOut.status).toBe("fulfilled");
      expect(deleteOut.status).toBe("rejected");
      expect(codeOf(deleteOut)).toBe("SUBJECT_OFFERING_HAS_ASSESSMENTS");
      const [offering] = await db.select({ id: subject_offerings.id }).from(subject_offerings).where(eq(subject_offerings.id, c.offeringId));
      expect(offering).toBeDefined();
      const items = await db.select({ id: grade_items.id }).from(grade_items).where(and(
        eq(grade_items.institution_id, c.institutionId),
        eq(grade_items.source_assessment_id, src.assessment.id),
      ));
      expect(items).toHaveLength(1);
    });
  });

  describe("R6. GradeEntry write vs OfferingEnrollment delete", () => {
    it("R6a manual save vs delete: delete -> save rejects GRADE_OFFERING_NOT_FOUND (zero entries) OR save -> delete blocked by OFFERING_ENROLLMENT_HAS_GRADE_ENTRIES; no deadlock, no orphan", { timeout: 120000 }, async () => {
      const c = await context("r6a");
      const { offeringEnrollmentService } = await import("../offering-enrollments/offering-enrollment.service.js");
      const item = await manualItem(c, "R6a", 10);
      const oe = c.enrollments[0]!;
      const [saveOut, deleteOut] = await Promise.allSettled([
        saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, oe.id, { points: 6 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        offeringEnrollmentService.deleteOfferingEnrollment(oe.id, c.institutionId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([saveOut, deleteOut]);

      const [oeRow] = await db.select({ id: offering_enrollments.id }).from(offering_enrollments).where(eq(offering_enrollments.id, oe.id));
      if (deleteOut.status === "fulfilled") {
        expect(saveOut.status).toBe("rejected");
        expect(codeOf(saveOut)).toBe("GRADE_OFFERING_NOT_FOUND");
        expect(oeRow).toBeUndefined();
        expect(await readEntries(c, item.gradeItemId)).toHaveLength(0);
      } else {
        expect(codeOf(deleteOut)).toBe("OFFERING_ENROLLMENT_HAS_GRADE_ENTRIES");
        expect(saveOut.status).toBe("fulfilled");
        expect(oeRow).toBeDefined();
        expect((await readEntry(c, item.gradeItemId, oe.id))?.points).toBe("6.00");
      }
    });

    it("R6b assessment sync vs delete: the submitted attempt always blocks delete first with OFFERING_ENROLLMENT_HAS_ASSESSMENT_ATTEMPTS; sync commits the winner, zero orphans", { timeout: 120000 }, async () => {
      const c = await context("r6b");
      const { offeringEnrollmentService } = await import("../offering-enrollments/offering-enrollment.service.js");
      const src = await seedAssessmentWithChoices(c);
      await seedSubmittedAttempt(c, src.assessment.id);
      const linked = await linkedItem(c, src.assessment.id, "R6b");
      const oe = c.enrollments[0]!;
      const [syncOut, deleteOut] = await Promise.allSettled([
        syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        offeringEnrollmentService.deleteOfferingEnrollment(oe.id, c.institutionId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([syncOut, deleteOut]);
      expect(syncOut.status).toBe("fulfilled");
      expect(deleteOut.status).toBe("rejected");
      expect(codeOf(deleteOut)).toBe("OFFERING_ENROLLMENT_HAS_ASSESSMENT_ATTEMPTS");
      const [oeRow] = await db.select({ id: offering_enrollments.id }).from(offering_enrollments).where(eq(offering_enrollments.id, oe.id));
      expect(oeRow).toBeDefined();
      const entry = await readEntry(c, linked.gradeItemId, oe.id);
      expect(entry?.source_attempt_id).toBeTruthy();
      expect(entry?.points).toBe("6.00");
    });
  });

  describe("R7. transactional TA authorization vs TeachingAssignment delete (scoped vs broad)", () => {
    it("R7a item PATCH vs TA delete: scoped write is authorized inside the txn; no write persists after the delete; broad academics.manage still writes after", { timeout: 120000 }, async () => {
      const c = await context("r7a");
      const { teachingAssignmentService } = await import("../teaching-assignments/teaching-assignment.service.js");
      const item = await manualItem(c, "R7a", 10);
      const taId = (await db.select({ id: teaching_assignments.id }).from(teaching_assignments)
        .where(and(eq(teaching_assignments.subject_offering_id, c.offeringId), eq(teaching_assignments.institution_membership_id, c.teacherId)))
        .limit(1))[0]!.id;

      const [patchOut, deleteOut] = await Promise.allSettled([
        patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { name: "Renamed" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        teachingAssignmentService.deleteTeachingAssignment(taId, c.institutionId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([patchOut, deleteOut]);
      expect(deleteOut.status).toBe("fulfilled");
      const [current] = await db.select({ name: grade_items.name }).from(grade_items).where(eq(grade_items.id, item.gradeItemId));
      if (patchOut.status === "fulfilled") {
        expect(current?.name).toBe("Renamed");
      } else {
        expect(codeOf(patchOut)).toBe("GRADE_OFFERING_NOT_FOUND");
        expect(current?.name).toBe("R7a");
      }

      await expect(
        patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { name: "Scoped after delete" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_OFFERING_NOT_FOUND" });
      const after = await patchGradeItem(c.institutionId, c.teacherId, BROAD, item.gradeItemId, { name: "Broad after delete" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      expect(after.name).toBe("Broad after delete");
    });

    it("R7b entry save vs TA delete: no scoped entry write persists after the delete; broad still saves", { timeout: 120000 }, async () => {
      const c = await context("r7b");
      const { teachingAssignmentService } = await import("../teaching-assignments/teaching-assignment.service.js");
      const item = await manualItem(c, "R7b", 10);
      await saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 3 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      const taId = (await db.select({ id: teaching_assignments.id }).from(teaching_assignments)
        .where(and(eq(teaching_assignments.subject_offering_id, c.offeringId), eq(teaching_assignments.institution_membership_id, c.teacherId)))
        .limit(1))[0]!.id;

      const [saveOut, deleteOut] = await Promise.allSettled([
        saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 7 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        teachingAssignmentService.deleteTeachingAssignment(taId, c.institutionId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([saveOut, deleteOut]);
      expect(deleteOut.status).toBe("fulfilled");
      const entry = await readEntry(c, item.gradeItemId, c.enrollments[0]!.id);
      if (saveOut.status === "fulfilled") {
        expect(entry?.points).toBe("7.00");
      } else {
        expect(codeOf(saveOut)).toBe("GRADE_OFFERING_NOT_FOUND");
        expect(entry?.points).toBe("3.00");
      }

      await expect(
        saveSingleGradeEntry(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, c.enrollments[0]!.id, { points: 8 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_OFFERING_NOT_FOUND" });
      const broad = await saveSingleGradeEntry(c.institutionId, c.teacherId, BROAD, item.gradeItemId, c.enrollments[0]!.id, { points: 9 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      expect(broad.entry?.points).toBe(9);
    });

    it("R7c assessment sync vs TA delete: no scoped sync persists after the delete; broad sync still idempotent", { timeout: 120000 }, async () => {
      const c = await context("r7c");
      const { teachingAssignmentService } = await import("../teaching-assignments/teaching-assignment.service.js");
      const src = await seedAssessmentWithChoices(c);
      await seedSubmittedAttempt(c, src.assessment.id);
      const linked = await linkedItem(c, src.assessment.id, "R7c");
      await syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      const taId = (await db.select({ id: teaching_assignments.id }).from(teaching_assignments)
        .where(and(eq(teaching_assignments.subject_offering_id, c.offeringId), eq(teaching_assignments.institution_membership_id, c.teacherId)))
        .limit(1))[0]!.id;

      const [syncOut, deleteOut] = await Promise.allSettled([
        syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        teachingAssignmentService.deleteTeachingAssignment(taId, c.institutionId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([syncOut, deleteOut]);
      expect(deleteOut.status).toBe("fulfilled");
      const entry = await readEntry(c, linked.gradeItemId, c.enrollments[0]!.id);
      expect(entry?.points).toBe("6.00");
      expect(entry?.source_attempt_id).toBeTruthy();

      await expect(
        syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_OFFERING_NOT_FOUND" });
      const broad = await syncGradeItemEntries(c.institutionId, c.teacherId, BROAD, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      expect(broad.unchanged).toHaveLength(1);
    });
  });

  describe("R8. concurrent double Assessment link", () => {
    it("R8 exactly one link commits; the other rejects GRADE_SOURCE_ALREADY_LINKED; exactly one item; no raw 23505, no deadlock", { timeout: 120000 }, async () => {
      const c = await context("r8");
      const src = await seedAssessmentWithChoices(c);
      await seedSubmittedAttempt(c, src.assessment.id);

      const [a, b] = await Promise.allSettled([
        createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, { name: "Link A", sourceType: "assessment", sourceAssessmentId: src.assessment.id }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, { name: "Link B", sourceType: "assessment", sourceAssessmentId: src.assessment.id }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([a, b]);
      const fulfilled = [a, b].filter((r) => r.status === "fulfilled");
      const rejected = [a, b].filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(codeOf(rejected[0]!)).toBe("GRADE_SOURCE_ALREADY_LINKED");
      const items = await db.select({ id: grade_items.id }).from(grade_items).where(and(
        eq(grade_items.institution_id, c.institutionId),
        eq(grade_items.source_assessment_id, src.assessment.id),
      ));
      expect(items).toHaveLength(1);
    });
  });

  describe("R9. Assessment sync vs new Assessment submission", () => {
    it("R9 sync and a concurrent higher-scoring submit both commit; the materialized entry always converges to the committed winner; no deadlock, no 23505", { timeout: 120000 }, async () => {
      const c = await context("r9");
      const { attemptService } = await import("../assessments/assessment-attempt.service.js");
      const src = await seedAssessmentWithChoices(c);
      await seedSubmittedAttempt(c, src.assessment.id);
      const linked = await linkedItem(c, src.assessment.id, "R9");
      await syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      expect((await readEntry(c, linked.gradeItemId, c.enrollments[0]!.id))?.points).toBe("6.00");

      const start2 = await attemptService.start(c.institutionId, c.studentId, src.assessment.id, new Date(), createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      expect(start2.attempt.attemptNumber).toBe(2);
      const saved = await attemptService.saveAnswers(c.institutionId, c.studentId, start2.attempt.id, {
        answers: [{ questionId: src.question.id, selectedChoiceIds: [src.correct.id], booleanAnswer: null }],
      }, new Date(), createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      expect(saved).not.toHaveProperty("expired");

      const [syncOut, submitOut] = await Promise.allSettled([
        syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        attemptService.submit(c.institutionId, c.studentId, start2.attempt.id, new Date(), createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([syncOut, submitOut]);
      expect(submitOut.status).toBe("fulfilled");
      expect((submitOut as PromiseFulfilledResult<{ status: string }>).value.status).toBe("submitted");

      // Convergence: the next sync must materialize the committed winner (7.50, attempt 2)
      // regardless of which of the concurrent paths committed last.
      const converge = await syncGradeItemEntries(c.institutionId, c.teacherId, MANAGE, linked.gradeItemId, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      expect(converge.created).toHaveLength(0);
      expect(converge.updated.length + converge.unchanged.length).toBe(1);

      const entry = await readEntry(c, linked.gradeItemId, c.enrollments[0]!.id);
      expect(entry?.points).toBe("7.50");
      expect(entry?.source_attempt_id).toBe(start2.attempt.id);
    });
  });

  describe("R10. concurrent GradeItem creation at the 100-item maximum", () => {
    it("R10 at 99/100 exactly one of two concurrent creates commits as the 100th; the other rejects GRADE_ITEM_LIMIT_REACHED; count never exceeds 100, no deadlock", { timeout: 120000 }, async () => {
      const c = await context("r10");
      await db.insert(grade_items).values(
        Array.from({ length: 99 }, (_, i) => ({
          institution_id: c.institutionId,
          subject_offering_id: c.offeringId,
          name: `Seed ${i}`,
          source_type: "manual" as const,
          source_assessment_id: null,
          max_points: "1.00",
          status: "draft" as const,
          created_by_membership_id: c.teacherId,
          updated_by_membership_id: c.teacherId,
        })),
      );

      const [a, b] = await Promise.allSettled([
        createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, { name: "Cap A", sourceType: "manual", maxPoints: 1 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, { name: "Cap B", sourceType: "manual", maxPoints: 1 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([a, b]);
      const fulfilled = [a, b].filter((r) => r.status === "fulfilled");
      const rejected = [a, b].filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(codeOf(rejected[0]!)).toBe("GRADE_ITEM_LIMIT_REACHED");

      const countRow = await db.execute<{ count: string }>(sql`SELECT COUNT(*)::text AS count FROM grade_items WHERE institution_id = ${c.institutionId} AND subject_offering_id = ${c.offeringId}`);
      expect(Number(countRow[0]?.count ?? 0)).toBe(100);
    });
  });

  describe("R11. Assessment-linked GradeItem create vs Assessment material mutation", () => {
    it("R11 lock order SO->Assessment->TA (never TA->Assessment): concurrent link create and assessment title patch both commit without deadlock; a second link rejects GRADE_SOURCE_ALREADY_LINKED", { timeout: 120000 }, async () => {
      const c = await context("r11");
      const { assessmentManagementService } = await import("../assessments/assessment-management.service.js");
      const src = await seedAssessmentWithChoices(c);
      await seedSubmittedAttempt(c, src.assessment.id);

      const [createOut, patchOut] = await Promise.allSettled([
        createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, { name: "R11 Link", sourceType: "assessment", sourceAssessmentId: src.assessment.id }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        assessmentManagementService.patch(c.institutionId, c.teacherId, ASSESS_MANAGE, src.assessment.id, { title: "Renamed R11" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([createOut, patchOut]);
      expect(createOut.status).toBe("fulfilled");
      expect(patchOut.status).toBe("fulfilled");
      const [assessment] = await db.select({ title: assessments.title }).from(assessments).where(eq(assessments.id, src.assessment.id));
      expect(assessment?.title).toBe("Renamed R11");

      await expect(
        createGradeItem(c.institutionId, c.teacherId, MANAGE, c.offeringId, { name: "R11 Dupe", sourceType: "assessment", sourceAssessmentId: src.assessment.id }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_SOURCE_ALREADY_LINKED" });
      const items = await db.select({ id: grade_items.id }).from(grade_items).where(and(
        eq(grade_items.institution_id, c.institutionId),
        eq(grade_items.source_assessment_id, src.assessment.id),
      ));
      expect(items).toHaveLength(1);
    });
  });

  describe("R12. Grades material mutation vs SubjectOffering active->archived", () => {
    it("R12 archive-first blocks writes with GRADE_OFFERING_NOT_FOUND; write-first commits then archive proceeds; concurrent run never leaves a stale write after archive", { timeout: 120000 }, async () => {
      const c = await context("r12");
      const { subjectOfferingService } = await import("../subject-offerings/subject-offering.service.js");
      const item = await manualItem(c, "Base", 10);

      // Direction A: archive first -> every scoped/broad material write rejects.
      await subjectOfferingService.update(c.offeringId, c.institutionId, { status: "archived" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      await expect(
        patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { name: "After archive" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_OFFERING_NOT_FOUND" });
      await expect(
        createGradeItem(c.institutionId, c.teacherId, BROAD, c.offeringId, { name: "New", sourceType: "manual", maxPoints: 5 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_OFFERING_NOT_FOUND" });
      const [nameA] = await db.select({ name: grade_items.name }).from(grade_items).where(eq(grade_items.id, item.gradeItemId));
      expect(nameA?.name).toBe("Base");

      // Direction B: write first (still active) commits, then archive proceeds.
      await subjectOfferingService.update(c.offeringId, c.institutionId, { status: "active" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      const renamed = await patchGradeItem(c.institutionId, c.teacherId, BROAD, item.gradeItemId, { name: "Renamed Before Archive" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      expect(renamed.name).toBe("Renamed Before Archive");
      await subjectOfferingService.update(c.offeringId, c.institutionId, { status: "archived" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));

      // Concurrent run: archive vs a concurrent material write on a freshly re-activated offering.
      await subjectOfferingService.update(c.offeringId, c.institutionId, { status: "active" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }));
      const [patchOut, archiveOut] = await Promise.allSettled([
        patchGradeItem(c.institutionId, c.teacherId, MANAGE, item.gradeItemId, { name: "Concurrent Write" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
        subjectOfferingService.update(c.offeringId, c.institutionId, { status: "archived" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId })),
      ]);
      expectClean([patchOut, archiveOut]);
      expect(archiveOut.status).toBe("fulfilled");
      const [nameNow] = await db.select({ name: grade_items.name }).from(grade_items).where(eq(grade_items.id, item.gradeItemId));
      if (patchOut.status === "fulfilled") {
        expect(nameNow?.name).toBe("Concurrent Write");
      } else {
        expect(codeOf(patchOut)).toBe("GRADE_OFFERING_NOT_FOUND");
        expect(nameNow?.name).toBe("Renamed Before Archive");
      }

      const rows = await db.execute<{ status: string }>(sql`SELECT status FROM subject_offerings WHERE id = ${c.offeringId}`);
      expect(rows[0]?.status).toBe("archived");

      // Deterministically: no stale Grades write can land after the archive commit.
      await expect(
        patchGradeItem(c.institutionId, c.teacherId, BROAD, item.gradeItemId, { name: "Stale" }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_OFFERING_NOT_FOUND" });
      await expect(
        saveSingleGradeEntry(c.institutionId, c.teacherId, BROAD, item.gradeItemId, c.enrollments[0]!.id, { points: 5 }, createTestActor({ institutionId: c.institutionId, actorMembershipId: c.teacherId }))).rejects.toMatchObject({ code: "GRADE_OFFERING_NOT_FOUND" });
      expect(await readEntries(c, item.gradeItemId)).toHaveLength(0);
    });
  });
});