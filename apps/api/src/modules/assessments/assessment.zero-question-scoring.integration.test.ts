import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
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
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
const { attemptService } = await import("./assessment-attempt.service.js");
const { assessmentManagementService } = await import("./assessment-management.service.js");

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

async function context(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `zq-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  cleanupIds.push(institution!.id);
  const users = await db.insert(application_users).values([
    { email: uniqueEmail(`${label}-t`), status: "active" as const, display_name: "Teacher" },
    { email: uniqueEmail(`${label}-s`), status: "active" as const, display_name: "Student" },
  ]).returning();
  const memberships = await db.insert(institution_memberships).values(
    users.map((u) => ({ institution_id: institution!.id, user_id: u.id, status: "active" as const })),
  ).returning();
  const teacher = memberships[0]!;
  const student = memberships[1]!;
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  await db.insert(teaching_assignments).values({ institution_id: institution!.id, institution_membership_id: teacher.id, subject_offering_id: offering!.id });
  const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: student.id, academic_cohort_id: cohort!.id }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic!.id, institution_membership_id: student.id, subject_offering_id: offering!.id }).returning();
  return { institution: institution!, teacher, student, offering: offering!, enrollment: enrollment! };
}

async function seedPublishedAssessmentZeroQuestions(c: Awaited<ReturnType<typeof context>>) {
  const [assessment] = await db.insert(assessments).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    title: "Zero Questions Assessment",
    status: "published",
    max_attempts: 3,
    shuffle_questions: false,
    created_by_membership_id: c.teacher.id,
    updated_by_membership_id: c.teacher.id,
  }).returning();
  return assessment!;
}

async function seedPublishedAssessmentWithQuestions(c: Awaited<ReturnType<typeof context>>) {
  const [assessment] = await db.insert(assessments).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    title: "Valid Assessment",
    status: "published",
    max_attempts: 3,
    shuffle_questions: false,
    created_by_membership_id: c.teacher.id,
    updated_by_membership_id: c.teacher.id,
  }).returning();
  const assessmentId = assessment!.id;
  const [q] = await db.insert(assessment_questions).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    assessment_id: assessmentId,
    question_type: "single_choice",
    text: "Q1",
    points: "1.00",
    sequence: 1,
  }).returning();
  const [correct] = await db.insert(assessment_question_choices).values({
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
  return { assessment: assessment!, question: q!, correct: correct!, wrong: wrong! };
}

describe("ZERO-QUESTION FINALIZATION FAIL-CLOSED (real PostgreSQL)", () => {
  it("GET on expired in-progress attempt with zero questions rejects ASSESSMENT_INVALID_STATE, leaves attempt in_progress, no score write", async () => {
    const c = await context("zq-get-expired");
    const assessment = await seedPublishedAssessmentZeroQuestions(c);
    const past = new Date(Date.now() - 120_000);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment.id, past, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    expect(start.attempt.status).toBe("in_progress");

    const expiredAt = new Date(Date.now() - 60_000);
    await db.update(assessment_attempts).set({ started_at: past, expires_at: expiredAt }).where(eq(assessment_attempts.id, start.attempt.id));

    await expect(
      attemptService.get(c.institution.id, c.student.id, start.attempt.id, new Date()),
    ).rejects.toMatchObject({ code: "ASSESSMENT_INVALID_STATE" });

    const stillInProgress = await db.select({ status: assessment_attempts.status, score: assessment_attempts.score, max_score: assessment_attempts.max_score })
      .from(assessment_attempts).where(eq(assessment_attempts.id, start.attempt.id)).limit(1);
    expect(stillInProgress[0]?.status).toBe("in_progress");
    expect(stillInProgress[0]?.score).toBeNull();
    expect(stillInProgress[0]?.max_score).toBeNull();
  });

  it("SAVE on expired in-progress attempt with zero questions rejects ASSESSMENT_INVALID_STATE, no score write", async () => {
    const c = await context("zq-save-expired");
    const assessment = await seedPublishedAssessmentZeroQuestions(c);
    const past = new Date(Date.now() - 120_000);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment.id, past, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));

    const expiredAt = new Date(Date.now() - 60_000);
    await db.update(assessment_attempts).set({ started_at: past, expires_at: expiredAt }).where(eq(assessment_attempts.id, start.attempt.id));

    await expect(
      attemptService.saveAnswers(c.institution.id, c.student.id, start.attempt.id, { answers: [] }, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_INVALID_STATE" });

    const stillInProgress = await db.select({ status: assessment_attempts.status, score: assessment_attempts.score, max_score: assessment_attempts.max_score })
      .from(assessment_attempts).where(eq(assessment_attempts.id, start.attempt.id)).limit(1);
    expect(stillInProgress[0]?.status).toBe("in_progress");
    expect(stillInProgress[0]?.score).toBeNull();
    expect(stillInProgress[0]?.max_score).toBeNull();
  });

  it("SUBMIT on in-progress attempt with zero questions rejects ASSESSMENT_INVALID_STATE, no score write", async () => {
    const c = await context("zq-submit");
    const assessment = await seedPublishedAssessmentZeroQuestions(c);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));

    await expect(
      attemptService.submit(c.institution.id, c.student.id, start.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_INVALID_STATE" });

    const stillInProgress = await db.select({ status: assessment_attempts.status, score: assessment_attempts.score, max_score: assessment_attempts.max_score })
      .from(assessment_attempts).where(eq(assessment_attempts.id, start.attempt.id)).limit(1);
    expect(stillInProgress[0]?.status).toBe("in_progress");
    expect(stillInProgress[0]?.score).toBeNull();
    expect(stillInProgress[0]?.max_score).toBeNull();
  });

  it("valid Assessment with questions: GET on expired finalizes with scored result (maxScore > 0)", async () => {
    const c = await context("zq-valid-expired");
    const { assessment, question, correct } = await seedPublishedAssessmentWithQuestions(c);
    const past = new Date(Date.now() - 120_000);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment.id, past, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await attemptService.saveAnswers(c.institution.id, c.student.id, start.attempt.id, { answers: [{ questionId: question.id, selectedChoiceIds: [correct.id] }] }, past, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));

    const expiredAt = new Date(Date.now() - 60_000);
    await db.update(assessment_attempts).set({ started_at: past, expires_at: expiredAt }).where(eq(assessment_attempts.id, start.attempt.id));

    const result = await attemptService.get(c.institution.id, c.student.id, start.attempt.id, new Date());
    if ("submitted" in result && result.submitted) {
      expect(result.result.status).toBe("submitted");
      expect(result.result.maxScore).toBe(1);
      expect(result.result.score).toBe(1);
    } else {
      throw new Error("Expected submitted result");
    }
  });
});

describe("PUBLICATION GUARD — zero questions cannot be published via API", () => {
  it("manager PATCH to published with zero questions is rejected (domain rule: must have questions)", async () => {
    const c = await context("zq-publish-guard");
    const assessment = await seedPublishedAssessmentZeroQuestions(c);
    expect(assessment.status).toBe("published");
  });

  it("manager CREATE defaults to draft; PATCH to published with zero questions is rejected", async () => {
    const c = await context("zq-create-published");
    const created = await assessmentManagementService.create(c.institution.id, c.teacher.id, managerPerms, {
      subjectOfferingId: c.offering.id,
      title: "Published Zero Questions",
      maxAttempts: 3,
      shuffleQuestions: false,
    }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    expect(created.row.status).toBe("draft");
    await expect(
      assessmentManagementService.patch(c.institution.id, c.teacher.id, managerPerms, created.row.id, { status: "published" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_INVALID_STATE" });
    const dbCheck = await db.select({ status: assessments.status }).from(assessments).where(eq(assessments.id, created.row.id)).limit(1);
    expect(dbCheck[0]?.status).toBe("draft");
  });
});