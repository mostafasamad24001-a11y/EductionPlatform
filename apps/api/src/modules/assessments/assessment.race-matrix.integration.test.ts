import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  assessment_attempt_answer_choices,
  assessment_attempt_answers,
  assessment_attempts,
  assessment_question_choices,
  assessment_questions,
  assessments,
  academic_cohorts,
  academic_enrollments,
  academic_terms,
  academic_years,
  application_users,
  institution_memberships,
  institutions,
  offering_enrollments,
  subject_offerings,
  subjects,
  teaching_assignments,
} from "@education-template/database/schema";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import {
  AssessmentAttemptInProgressError,
  AssessmentNotEligibleError,
  AssessmentNotFoundError,
} from "./assessment-errors.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
const { attemptService } = await import("./assessment-attempt.service.js");
const { assessmentManagementService } = await import("./assessment-management.service.js");
const { questionManagementService } = await import("./assessment-question.service.js");

const cleanupIds: string[] = [];
const managerPerms = new Set<"assessments.manage" | "academics.manage" | "academics.read">(["assessments.manage"]);

beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  if (cleanupIds.length) {
    await db.delete(assessment_attempt_answer_choices).where(inArray(assessment_attempt_answer_choices.institution_id, cleanupIds));
    await db.delete(assessment_attempt_answers).where(inArray(assessment_attempt_answers.institution_id, cleanupIds));
    await db.delete(assessment_attempts).where(inArray(assessment_attempts.institution_id, cleanupIds));
    await db.delete(assessment_question_choices).where(inArray(assessment_question_choices.institution_id, cleanupIds));
    await db.delete(assessment_questions).where(inArray(assessment_questions.institution_id, cleanupIds));
    await db.delete(assessments).where(inArray(assessments.institution_id, cleanupIds));
    await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, cleanupIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, cleanupIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, cleanupIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, cleanupIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, cleanupIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, cleanupIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, cleanupIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, cleanupIds));
    const users = await db.select({ id: institution_memberships.user_id }).from(institution_memberships).where(inArray(institution_memberships.institution_id, cleanupIds));
    const { audit_logs: _al } = await import("@education-template/database/schema");
    await db.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(_al).where(inArray(_al.institution_id, cleanupIds));
    });
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, cleanupIds));
    if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((r) => r.id)));
    await db.delete(institutions).where(inArray(institutions.id, cleanupIds));
  }
  await closeTestDb();
});

/**
 * Build a full institutional context with a teacher and N students.
 */
async function context(label: string, opts: { students?: number } = {}) {
  const studentCount = opts.students ?? 1;
  const [institution] = await db.insert(institutions).values({ name: label, slug: `race-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  cleanupIds.push(institution!.id);
  const rows = await db.insert(application_users).values(
    Array.from({ length: studentCount + 1 }, (_, i) => ({
      email: i === 0 ? uniqueEmail(`${label}-t`) : uniqueEmail(`${label}-s${i}`),
      status: "active" as const,
      display_name: i === 0 ? "Teacher" : `Student ${i}`,
    })),
  ).returning();
  const memberships = await db.insert(institution_memberships).values(
    rows.map((u) => ({ institution_id: institution!.id, user_id: u.id, status: "active" as const })),
  ).returning();
  const teacher = memberships[0]!;
  const students = memberships.slice(1);
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  await db.insert(teaching_assignments).values({ institution_id: institution!.id, institution_membership_id: teacher.id, subject_offering_id: offering!.id });
  const academics = await db.insert(academic_enrollments).values(
    students.map((s) => ({ institution_id: institution!.id, institution_membership_id: s.id, academic_cohort_id: cohort!.id })),
  ).returning();
  const enrollments = await db.insert(offering_enrollments).values(
    students.map((s, i) => ({
      institution_id: institution!.id,
      academic_enrollment_id: academics[i]!.id,
      institution_membership_id: s.id,
      subject_offering_id: offering!.id,
    })),
  ).returning();
  return { institution: institution!, teacher, students, offering: offering!, enrollments };
}

async function seedPublishedAssessment(
  c: Awaited<ReturnType<typeof context>>,
  opts: { maxAttempts?: number; timeLimitMinutes?: number | null; title?: string; status?: "draft" | "published" | "archived" } = {},
) {
  const [assessment] = await db.insert(assessments).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    title: opts.title ?? "Race Assessment",
    status: opts.status ?? "published",
    max_attempts: opts.maxAttempts ?? 3,
    time_limit_minutes: opts.timeLimitMinutes !== undefined ? opts.timeLimitMinutes : null,
    shuffle_questions: false,
    created_by_membership_id: c.teacher.id,
    updated_by_membership_id: c.teacher.id,
  }).returning();
  return assessment!;
}

async function seedQuestion(c: Awaited<ReturnType<typeof context>>, assessmentId: string, seq = 1, points = "1.00") {
  const [q] = await db.insert(assessment_questions).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    assessment_id: assessmentId,
    question_type: "single_choice",
    text: `Q${seq}`,
    points,
    sequence: seq,
  }).returning();
  const [corr] = await db.insert(assessment_question_choices).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    assessment_id: assessmentId,
    question_id: q!.id,
    text: "Correct",
    sequence: 1,
    is_correct: true,
  }).returning();
  const [wrong] = await db.insert(assessment_question_choices).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    assessment_id: assessmentId,
    question_id: q!.id,
    text: "Wrong",
    sequence: 2,
    is_correct: false,
  }).returning();
  return { question: q!, correct: corr!, wrong: wrong! };
}

const readBack = {
  attemptRow: async (attemptId: string) => {
    const rows = await db
      .select({
        status: assessment_attempts.status,
        score: assessment_attempts.score,
        max_score: assessment_attempts.max_score,
        submitted_at: assessment_attempts.submitted_at,
        expires_at: assessment_attempts.expires_at,
      })
      .from(assessment_attempts)
      .where(eq(assessment_attempts.id, attemptId));
    return rows[0];
  },
  assessmentStatus: async (c: Awaited<ReturnType<typeof context>>, assessmentId: string) => {
    const rows = await db.select({ status: assessments.status }).from(assessments).where(and(eq(assessments.institution_id, c.institution.id), eq(assessments.id, assessmentId)));
    return rows[0]?.status;
  },
};

describe("ASSESSMENT FROZEN RACE MATRIX (real PostgreSQL)", () => {
  describe("R1. same-student concurrent START", () => {
    it("R1 one succeeds; the other serializes on offering_enrollments FOR UPDATE and returns ASSESSMENT_ATTEMPT_IN_PROGRESS", async () => {
      const c = await context("r1");
      const assessment = await seedPublishedAssessment(c, { maxAttempts: 2 });
      await seedQuestion(c, assessment.id, 1);

      const [a, b] = await Promise.allSettled([
        attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
        attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ]);

      const statuses = [a, b].map((r) =>
        r.status === "fulfilled"
          ? `ok:${(r as PromiseFulfilledResult<{ attempt: { attemptNumber: number; status: string }; questions: unknown[] }>).value.attempt.attemptNumber}:${(r as PromiseFulfilledResult<{ attempt: { attemptNumber: number; status: string } }>).value.attempt.status}:${(r as PromiseFulfilledResult<{ questions: unknown[] }>).value.questions.length}`
          : `rej:${(r as PromiseRejectedResult).reason instanceof AssessmentAttemptInProgressError}`,
      );
      const okInProgress = statuses.filter((s) => s.startsWith("ok:1:in_progress:"));
      expect(okInProgress).toHaveLength(1);
      expect(Number(okInProgress[0]!.split(":")[3])).toBeGreaterThan(0);
      expect(statuses.filter((s) => s === "rej:true")).toHaveLength(1);
    });
  });

  describe("R2. different-student concurrent START", () => {
    it("R2 both succeed independently, both attemptNumber 1 on two distinct attempts", async () => {
      const c = await context("r2", { students: 2 });
      const assessment = await seedPublishedAssessment(c, { maxAttempts: 2 });
      await seedQuestion(c, assessment.id, 1);
      const [a, b] = await Promise.all([
        attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
        attemptService.start(c.institution.id, c.students[1]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ]);
      expect(a.attempt.status).toBe("in_progress");
      expect(b.attempt.status).toBe("in_progress");
      expect(a.attempt.attemptNumber).toBe(1);
      expect(b.attempt.attemptNumber).toBe(1);
      expect(a.attempt.id).not.toBe(b.attempt.id);
    });
  });

  describe("R3. question mutation vs first START", () => {
    it("R3a mutation first -> START sees committed final question state", async () => {
      const c = await context("r3");
      const assessment = await seedPublishedAssessment(c);
      await seedQuestion(c, assessment.id, 1);
      await questionManagementService.createQuestion(c.institution.id, c.teacher.id, managerPerms, assessment.id, {
        questionType: "single_choice",
        text: "Added late",
        points: 2,
        choices: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }],
      }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      const start = await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(start.questions.map((q) => q.text)).toEqual(expect.arrayContaining(["Q1", "Added late"]));
      expect(start.questions).toHaveLength(2);
    });

    it("R3b START first -> late question mutation rejects ASSESSMENT_HAS_ATTEMPTS", async () => {
      const c = await context("r3b");
      const assessment = await seedPublishedAssessment(c);
      await seedQuestion(c, assessment.id, 1);
      const start = await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(start.attempt.status).toBe("in_progress");
      await expect(
        questionManagementService.createQuestion(c.institution.id, c.teacher.id, managerPerms, assessment.id, {
          questionType: "single_choice",
          text: "Cannot add",
          points: 1,
          choices: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }],
        }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
    });
  });

  describe("R4. answer-key mutation vs first START", () => {
    it("R4a answer-key mutation first -> START sees committed answer key", async () => {
      const c = await context("r4");
      const assessment = await seedPublishedAssessment(c);
      const q = await seedQuestion(c, assessment.id, 1);
      await questionManagementService.createChoice(c.institution.id, c.teacher.id, managerPerms, assessment.id, q.question.id, { text: "NewC" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      const all = await db.select().from(assessment_question_choices).where(eq(assessment_question_choices.question_id, q.question.id));
      const start = await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(start.questions[0]!.choices).toHaveLength(all.length);
    });

    it("R4b START first -> late answer-key mutation rejects ASSESSMENT_HAS_ATTEMPTS", async () => {
      const c = await context("r4b");
      const assessment = await seedPublishedAssessment(c);
      const q = await seedQuestion(c, assessment.id, 1);
      await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      await expect(
        questionManagementService.createChoice(c.institution.id, c.teacher.id, managerPerms, assessment.id, q.question.id, { text: "Late" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
    });
  });

  describe("R5. concurrent SAVE answers vs final SUBMIT", () => {
    it("R5 attempt FOR UPDATE serializes; no answer write commits after submitted state", async () => {
      const c = await context("r5");
      const assessment = await seedPublishedAssessment(c);
      const q = await seedQuestion(c, assessment.id, 1);
      const start = await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));

      const [saveOut, submitOut] = await Promise.allSettled([
        attemptService.saveAnswers(c.institution.id, c.students[0]!.id, start.attempt.id, {
          answers: [{ questionId: q.question.id, selectedChoiceIds: [q.correct.id], booleanAnswer: null }],
        }, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
        attemptService.submit(c.institution.id, c.students[0]!.id, start.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ]);

      const submitSettled = submitOut.status === "fulfilled";
      const saveRejectedCode = saveOut.status === "rejected" ? (saveOut.reason as { code?: string }).code : null;
      if (submitSettled) {
        expect((submitOut as PromiseFulfilledResult<{ status: string }>).value.status).toBe("submitted");
        if (saveRejectedCode) expect(saveRejectedCode).toBe("ASSESSMENT_ATTEMPT_ALREADY_SUBMITTED");
      } else {
        const saveFulfilled = saveOut.status === "fulfilled";
        expect(saveFulfilled).toBe(true);
      }
      const row = await readBack.attemptRow(start.attempt.id);
      expect(row!.status).toBe("submitted");
    });
  });

  describe("R6. SAVE at expiry with commit-after-error finalization", () => {
    it("R6 finalization commits, THEN SAVE rejects ASSESSMENT_ATTEMPT_EXPIRED after commit; row persists with frozen expiresAt; no answer write; repeated reads are stable", async () => {
      const c = await context("r6");
      const assessment = await seedPublishedAssessment(c, { maxAttempts: 3, timeLimitMinutes: 1 });
      const q = await seedQuestion(c, assessment.id, 1);
      const pastStart = new Date(Date.now() - 120_000);
      const pastExpiry = new Date(Date.now() - 60_000);
      const start = await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, pastStart, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      await db.update(assessment_attempts).set({ started_at: pastStart, expires_at: pastExpiry }).where(inArray(assessment_attempts.id, [start.attempt.id]));

      await expect(
        attemptService.saveAnswers(c.institution.id, c.students[0]!.id, start.attempt.id, {
          answers: [{ questionId: q.question.id, selectedChoiceIds: [q.correct.id], booleanAnswer: null }],
        }, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "ASSESSMENT_ATTEMPT_EXPIRED" });

      const row = await readBack.attemptRow(start.attempt.id);
      expect(row!.status).toBe("submitted");
      expect(Number(row!.score)).toBe(0);
      expect(Number(row!.max_score)).toBe(1);
      expect(new Date(row!.submitted_at!).getTime()).toBe(pastExpiry.getTime());
      expect(new Date(row!.expires_at!).getTime()).toBe(pastExpiry.getTime());

      const persistedAnswers = await db.select({ id: assessment_attempt_answers.id }).from(assessment_attempt_answers)
        .where(eq(assessment_attempt_answers.attempt_id, start.attempt.id));
      expect(persistedAnswers).toHaveLength(0);

      await expect(
        attemptService.submit(c.institution.id, c.students[0]!.id, start.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "ASSESSMENT_ATTEMPT_ALREADY_SUBMITTED" });

      const again = await attemptService.get(c.institution.id, c.students[0]!.id, start.attempt.id, new Date());
      expect("submitted" in again && again.submitted).toBe(true);
      if ("result" in again) {
        expect(again.result.status).toBe("submitted");
        expect(Number(again.result.score)).toBe(0);
      }
      const rowAgain = await readBack.attemptRow(start.attempt.id);
      expect(rowAgain!.status).toBe("submitted");
      expect(Number(rowAgain!.score)).toBe(0);
    });
  });

  describe("R7. SUBMIT at expiry", () => {
    it("R7 finalizes using saved answers; submittedAt equals frozen expiresAt; returns scored result", async () => {
      const c = await context("r7");
      const assessment = await seedPublishedAssessment(c, { maxAttempts: 3, timeLimitMinutes: 1 });
      const q = await seedQuestion(c, assessment.id, 1);
      const pastStart = new Date(Date.now() - 180_000);
      const pastExpiry = new Date(Date.now() - 120_000);
      const start = await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, pastStart, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      const saved = await attemptService.saveAnswers(c.institution.id, c.students[0]!.id, start.attempt.id, {
        answers: [{ questionId: q.question.id, selectedChoiceIds: [q.wrong.id], booleanAnswer: null }],
      }, new Date(Date.now() - 130_000), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(saved).not.toHaveProperty("expired");
      await db.update(assessment_attempts).set({ started_at: pastStart, expires_at: pastExpiry }).where(inArray(assessment_attempts.id, [start.attempt.id]));
      const result = await attemptService.submit(c.institution.id, c.students[0]!.id, start.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect((result as { status: string }).status).toBe("submitted");
      expect(new Date((result as { submittedAt: string }).submittedAt).getTime()).toBe(pastExpiry.getTime());
      expect(Number((result as { score: number }).score)).toBe(0);
    });
  });

  describe("R8. START vs OfferingEnrollment DELETE", () => {
    it("R8a START first -> delete blocked by OFFERING_ENROLLMENT_HAS_ASSESSMENT_ATTEMPTS", async () => {
      const c = await context("r8");
      const assessment = await seedPublishedAssessment(c, { maxAttempts: 3 });
      await seedQuestion(c, assessment.id, 1);
      const start = await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(start.attempt.status).toBe("in_progress");
      const { offeringEnrollmentService } = await import("../offering-enrollments/offering-enrollment.service.js");
      await expect(
        offeringEnrollmentService.deleteOfferingEnrollment(c.enrollments[0]!.id, c.institution.id, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "OFFERING_ENROLLMENT_HAS_ASSESSMENT_ATTEMPTS" });
    });

    it("R8b DELETE first -> START fails safely with ASSESSMENT_NOT_ELIGIBLE", async () => {
      const c = await context("r8b");
      const assessment = await seedPublishedAssessment(c, { maxAttempts: 3 });
      await seedQuestion(c, assessment.id, 1);
      const { offeringEnrollmentService } = await import("../offering-enrollments/offering-enrollment.service.js");
      await offeringEnrollmentService.deleteOfferingEnrollment(c.enrollments[0]!.id, c.institution.id, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      await expect(
        attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toBeInstanceOf(AssessmentNotEligibleError);
    });
  });

  describe("R9. Assessment CREATE vs SubjectOffering DELETE", () => {
    it("R9a CREATE first -> delete blocked by SUBJECT_OFFERING_HAS_ASSESSMENTS", async () => {
      const c = await context("r9");
      await seedPublishedAssessment(c, { maxAttempts: 3 });
      const { subjectOfferingService } = await import("../subject-offerings/subject-offering.service.js");
      await expect(
        subjectOfferingService.delete(c.offering.id, c.institution.id, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "SUBJECT_OFFERING_HAS_ASSESSMENTS" });
    });

    it("R9b DELETE first -> CREATE fails safely with ASSESSMENT_NOT_FOUND, no orphan row", async () => {
      const c = await context("r9b");
      await db.delete(teaching_assignments).where(eq(teaching_assignments.subject_offering_id, c.offering.id));
      await db.delete(offering_enrollments).where(eq(offering_enrollments.subject_offering_id, c.offering.id));
      const { subjectOfferingService } = await import("../subject-offerings/subject-offering.service.js");
      await subjectOfferingService.delete(c.offering.id, c.institution.id, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      const orphans = await db.select({ id: assessments.id }).from(assessments)
        .where(and(eq(assessments.institution_id, c.institution.id), eq(assessments.subject_offering_id, c.offering.id)));
      expect(orphans).toHaveLength(0);
      await expect(
        assessmentManagementService.create(c.institution.id, c.teacher.id, managerPerms, {
          subjectOfferingId: c.offering.id,
          title: "Orphan",
        }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "ASSESSMENT_NOT_FOUND" });
    });
  });

  describe("R10. scoped manager material mutation vs TeachingAssignment DELETE", () => {
    it("R10 scoped management requires the frozen current TeachingAssignment lock; after TA deletion the scoped teacher cannot manage but a broad (academics.manage) manager still can", { timeout: 30000 }, async () => {
      const c = await context("r10");
      const ta = (await db.select({ id: teaching_assignments.id }).from(teaching_assignments)
        .where(and(eq(teaching_assignments.subject_offering_id, c.offering.id), eq(teaching_assignments.institution_membership_id, c.teacher.id)))
        .limit(1))[0]!;

      const assessment = await seedPublishedAssessment(c, { maxAttempts: 3 });
      const before = await assessmentManagementService.patch(c.institution.id, c.teacher.id, managerPerms, assessment.id, { title: "Renamed before TA delete" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(before.row.title).toBe("Renamed before TA delete");

      const { teachingAssignmentService } = await import("../teaching-assignments/teaching-assignment.service.js");
      await teachingAssignmentService.deleteTeachingAssignment(ta.id, c.institution.id, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      const remaining = await db.select({ id: teaching_assignments.id }).from(teaching_assignments).where(eq(teaching_assignments.id, ta.id));
      expect(remaining).toHaveLength(0);

      await expect(
        assessmentManagementService.patch(c.institution.id, c.teacher.id, managerPerms, assessment.id, { title: "Should fail" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "ASSESSMENT_NOT_FOUND" });
      const status = await readBack.assessmentStatus(c, assessment.id);
      expect(status).toBe("published");

      const broadPerms = new Set<"assessments.manage" | "academics.manage" | "academics.read">(["assessments.manage", "academics.manage", "academics.read"]);
      const after = await assessmentManagementService.patch(c.institution.id, c.teacher.id, broadPerms, assessment.id, { title: "Broad still ok" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(after.row.title).toBe("Broad still ok");
      expect(await readBack.assessmentStatus(c, assessment.id)).toBe("published");
    });
  });

  describe("R11. full archive chain with an active in-progress attempt", () => {
    it("R11 7-step proof: START ok -> archive ok while in-progress -> RESUME ok -> SAVE ok -> SUBMIT scored ok -> DELETE blocked (archived) -> new START blocked (not found)", { timeout: 30000 }, async () => {
      const c = await context("r11");
      const assessment = await seedPublishedAssessment(c, { maxAttempts: 3 });
      const q = await seedQuestion(c, assessment.id, 1);

      const start = await attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(start.attempt.status).toBe("in_progress");

      await assessmentManagementService.patch(c.institution.id, c.teacher.id, managerPerms, assessment.id, { status: "archived" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(await readBack.assessmentStatus(c, assessment.id)).toBe("archived");

      const resumed = await attemptService.get(c.institution.id, c.students[0]!.id, start.attempt.id, new Date());
      expect(resumed).toHaveProperty("attempt");
      if ("attempt" in resumed) expect(resumed.attempt.status).toBe("in_progress");

      const saved = await attemptService.saveAnswers(c.institution.id, c.students[0]!.id, start.attempt.id, {
        answers: [{ questionId: q.question.id, selectedChoiceIds: [q.correct.id], booleanAnswer: null }],
      }, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect(saved).not.toHaveProperty("expired");
      expect((saved as { savedQuestionIds: string[] }).savedQuestionIds).toEqual([q.question.id]);

      const submitted = await attemptService.submit(c.institution.id, c.students[0]!.id, start.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
      expect((submitted as { status: string }).status).toBe("submitted");
      expect(Number((submitted as { score: number }).score)).toBe(1);

      await expect(
        assessmentManagementService.delete(c.institution.id, c.teacher.id, managerPerms, assessment.id, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toMatchObject({ code: "ASSESSMENT_NOT_DELETABLE" });

      await expect(
        attemptService.start(c.institution.id, c.students[0]!.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
      ).rejects.toBeInstanceOf(AssessmentNotFoundError);
    });
  });
});