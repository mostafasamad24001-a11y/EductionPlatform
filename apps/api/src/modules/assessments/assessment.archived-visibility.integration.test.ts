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
import {
  listStudentAssessmentsResponseSchema,
  studentAssessmentDetailResponseSchema,
  studentAttemptHistoryResponseSchema,
} from "@education-template/shared";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
const { attemptService } = await import("./assessment-attempt.service.js");
const { assessmentManagementService } = await import("./assessment-management.service.js");

const cleanupIds: string[] = [];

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
  const [institution] = await db.insert(institutions).values({ name: label, slug: `av-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  cleanupIds.push(institution!.id);
  const users = await db.insert(application_users).values([
    { email: uniqueEmail(`${label}-t`), status: "active" as const, display_name: "Teacher" },
    { email: uniqueEmail(`${label}-s`), status: "active" as const, display_name: "Student" },
    { email: uniqueEmail(`${label}-s2`), status: "active" as const, display_name: "Student2" },
  ]).returning();
  const memberships = await db.insert(institution_memberships).values(
    users.map((u) => ({ institution_id: institution!.id, user_id: u.id, status: "active" as const })),
  ).returning();
  const teacher = memberships[0]!;
  const student = memberships[1]!;
  const student2 = memberships[2]!;
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  await db.insert(teaching_assignments).values({ institution_id: institution!.id, institution_membership_id: teacher.id, subject_offering_id: offering!.id });
  const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: student.id, academic_cohort_id: cohort!.id }).returning();
  const [academic2] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: student2.id, academic_cohort_id: cohort!.id }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic!.id, institution_membership_id: student.id, subject_offering_id: offering!.id }).returning();
  const [enrollment2] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic2!.id, institution_membership_id: student2.id, subject_offering_id: offering!.id }).returning();
  return { institution: institution!, teacher, student, student2, offering: offering!, enrollment: enrollment!, enrollment2: enrollment2! };
}

async function seedPublishedAssessment(c: Awaited<ReturnType<typeof context>>) {
  const [assessment] = await db.insert(assessments).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    title: "Archived Visibility Assessment",
    status: "published",
    max_attempts: 3,
    shuffle_questions: false,
    created_by_membership_id: c.teacher.id,
    updated_by_membership_id: c.teacher.id,
  }).returning();
  return assessment!;
}

async function seedQuestion(c: Awaited<ReturnType<typeof context>>, assessmentId: string) {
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
  return { question: q!, correct: correct!, wrong: wrong! };
}

async function archiveAssessment(_c: Awaited<ReturnType<typeof context>>, assessmentId: string) {
  await db.update(assessments).set({ status: "archived" }).where(eq(assessments.id, assessmentId));
}

describe("ARCHIVED HISTORICAL STUDENT VISIBILITY (real PostgreSQL)", () => {
  it("student WITH own attempt CAN read archived assessment detail -> 200 (zero questions)", async () => {
    const c = await context("av-read-owner");
    const assessment = await seedPublishedAssessment(c);
    await seedQuestion(c, assessment.id);
    await attemptService.start(c.institution.id, c.student.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await archiveAssessment(c, assessment.id);

    const detail = await assessmentManagementService.getStudentDetail(c.institution.id, c.student.id, assessment.id);
    expect(studentAssessmentDetailResponseSchema.parse(detail)).toBeTruthy();
    expect(detail.assessment.id).toBe(assessment.id);
    expect(detail.assessment.status).toBe("archived");
    expect(detail.assessment.availability).toBe("archived");
    expect(detail.assessment.canStart).toBe(false);
    expect(detail.assessment.ownInProgressAttemptId).toBeTruthy();
    expect(detail.assessment.attemptsUsed).toBe(1);
    expect(detail.assessment.attemptsRemaining).toBe(2);
    expect(detail.ownSubmittedAttempts).toEqual([]);

    const ownArchived = await assessmentManagementService.listStudentAssessments(
      c.institution.id, c.student.id, { status: "archived", limit: 20, offset: 0 },
    );
    const otherArchived = await assessmentManagementService.listStudentAssessments(
      c.institution.id, c.student2.id, { status: "archived", limit: 20, offset: 0 },
    );
    expect(listStudentAssessmentsResponseSchema.parse(ownArchived)).toBeTruthy();
    expect(listStudentAssessmentsResponseSchema.parse(otherArchived)).toBeTruthy();
    expect(ownArchived.assessments.map((entry) => entry.id)).toContain(assessment.id);
    expect(otherArchived.assessments.map((entry) => entry.id)).not.toContain(assessment.id);
  });

  it("published list and detail count only the current student's attempts", async () => {
    const c = await context("av-own-attempt-count");
    const assessment = await seedPublishedAssessment(c);
    await seedQuestion(c, assessment.id);
    const started = await attemptService.start(
      c.institution.id, c.student.id, assessment.id, new Date(),
      createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }),
    );

    const ownerList = await assessmentManagementService.listStudentAssessments(
      c.institution.id, c.student.id, { limit: 20, offset: 0 },
    );
    const otherList = await assessmentManagementService.listStudentAssessments(
      c.institution.id, c.student2.id, { limit: 20, offset: 0 },
    );
    expect(listStudentAssessmentsResponseSchema.parse(ownerList)).toBeTruthy();
    expect(listStudentAssessmentsResponseSchema.parse(otherList)).toBeTruthy();
    const ownerSummary = ownerList.assessments.find((entry) => entry.id === assessment.id);
    const otherSummary = otherList.assessments.find((entry) => entry.id === assessment.id);
    expect(ownerSummary).toMatchObject({
      attemptsUsed: 1, attemptsRemaining: 2, hasInProgressAttempt: true, canStart: false,
    });
    expect(otherSummary).toMatchObject({
      attemptsUsed: 0, attemptsRemaining: 3, hasInProgressAttempt: false, canStart: true,
    });

    const otherDetail = await assessmentManagementService.getStudentDetail(
      c.institution.id, c.student2.id, assessment.id,
    );
    expect(studentAssessmentDetailResponseSchema.parse(otherDetail)).toBeTruthy();
    expect(otherDetail.assessment).toMatchObject({
      attemptsUsed: 0, attemptsRemaining: 3, canStart: true, ownInProgressAttemptId: null,
    });
    const ownerDetail = await assessmentManagementService.getStudentDetail(
      c.institution.id, c.student.id, assessment.id,
    );
    expect(studentAssessmentDetailResponseSchema.parse(ownerDetail)).toBeTruthy();
    expect(ownerDetail.assessment.ownInProgressAttemptId).toBe(started.attempt.id);
  });

  it("published assessments are hidden from members without an active offering enrollment", async () => {
    const c = await context("av-no-enrollment");
    const assessment = await seedPublishedAssessment(c);

    await expect(
      assessmentManagementService.getStudentDetail(c.institution.id, c.teacher.id, assessment.id),
    ).rejects.toMatchObject({ code: "ASSESSMENT_NOT_FOUND" });
    const list = await assessmentManagementService.listStudentAssessments(
      c.institution.id, c.teacher.id, { limit: 20, offset: 0 },
    );
    expect(list.assessments.map((entry) => entry.id)).not.toContain(assessment.id);
  });

  it("student WITH own attempt CAN list own attempts for archived assessment -> 200", async () => {
    const c = await context("av-list-owner");
    const assessment = await seedPublishedAssessment(c);
    await seedQuestion(c, assessment.id);
    await attemptService.start(c.institution.id, c.student.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await archiveAssessment(c, assessment.id);

    const history = await attemptService.listOwnHistory(c.institution.id, c.student.id, assessment.id);
    expect(history.length).toBe(1);
    expect(studentAttemptHistoryResponseSchema.parse({ assessmentId: assessment.id, attempts: history })).toBeTruthy();
    const first = history[0];
    expect(first).toBeDefined();
    if (first) expect(first.status).toBe("in_progress");
  });

  it("student WITH own attempt CAN read own attempt detail for archived assessment -> 200", async () => {
    const c = await context("av-detail-owner");
    const assessment = await seedPublishedAssessment(c);
    await seedQuestion(c, assessment.id);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await archiveAssessment(c, assessment.id);

    const detail = await attemptService.get(c.institution.id, c.student.id, start.attempt.id, new Date());
    if ("attempt" in detail) {
      expect(detail.attempt.id).toBe(start.attempt.id);
      expect(detail.attempt.status).toBe("in_progress");
      expect(detail.questions.length).toBe(1);
    } else {
      throw new Error("Expected in-progress attempt detail");
    }
  });

  it("student WITHOUT attempt gets 404 for archived assessment detail", async () => {
    const c = await context("av-read-no-attempt");
    const assessment = await seedPublishedAssessment(c);
    await seedQuestion(c, assessment.id);
    await archiveAssessment(c, assessment.id);

    await expect(
      assessmentManagementService.getStudentDetail(c.institution.id, c.student2.id, assessment.id),
    ).rejects.toMatchObject({ code: "ASSESSMENT_NOT_FOUND" });
  });

  it("student CANNOT START new attempt on archived assessment -> 404", async () => {
    const c = await context("av-start-blocked");
    const assessment = await seedPublishedAssessment(c);
    await seedQuestion(c, assessment.id);
    await archiveAssessment(c, assessment.id);

    await expect(
      attemptService.start(c.institution.id, c.student.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_NOT_FOUND" });
  });

  it("student CAN save answers on in-progress attempt on archived assessment -> 200", async () => {
    const c = await context("av-save-archived");
    const assessment = await seedPublishedAssessment(c);
    const q = await seedQuestion(c, assessment.id);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await archiveAssessment(c, assessment.id);

    const save = await attemptService.saveAnswers(c.institution.id, c.student.id, start.attempt.id, { answers: [{ questionId: q.question.id, selectedChoiceIds: [q.correct.id] }] }, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    expect(save.savedQuestionIds).toContain(q.question.id);
  });

  it("student CAN submit in-progress attempt on archived assessment -> 200", async () => {
    const c = await context("av-submit-archived");
    const assessment = await seedPublishedAssessment(c);
    const q = await seedQuestion(c, assessment.id);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await archiveAssessment(c, assessment.id);

    await attemptService.saveAnswers(c.institution.id, c.student.id, start.attempt.id, { answers: [{ questionId: q.question.id, selectedChoiceIds: [q.correct.id] }] }, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    const submitted = await attemptService.submit(c.institution.id, c.student.id, start.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    expect(submitted.status).toBe("submitted");
    expect(submitted.score).toBe(1);
    expect(submitted.maxScore).toBe(1);
  });
});