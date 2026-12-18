import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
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

async function context(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `qec-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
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

async function seedPublishedAssessment(c: Awaited<ReturnType<typeof context>>) {
  const [assessment] = await db.insert(assessments).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    title: "Contract Assessment",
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

async function fixture(label: string) {
  const c = await context(label);
  const assessment = await seedPublishedAssessment(c);
  const q = await seedQuestion(c, assessment.id);
  const start = await attemptService.start(c.institution.id, c.student.id, assessment.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
  expect(start.attempt.status).toBe("in_progress");
  return { c, assessment, q, start };
}

describe("QUESTION MUTATION ERROR CONTRACT (real PostgreSQL)", () => {
  it("question create after attempt -> ASSESSMENT_HAS_ATTEMPTS", async () => {
    const { c, assessment } = await fixture("qec-create");
    await expect(
      questionManagementService.createQuestion(c.institution.id, c.teacher.id, managerPerms, assessment.id, {
        questionType: "single_choice",
        text: "Late",
        points: 1,
        choices: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }],
      }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
  });

  it("question PATCH after attempt -> ASSESSMENT_HAS_ATTEMPTS", async () => {
    const { c, assessment, q } = await fixture("qec-patch");
    await expect(
      questionManagementService.patchQuestion(c.institution.id, c.teacher.id, managerPerms, assessment.id, q.question.id, { text: "Changed" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
  });

  it("question DELETE after attempt -> ASSESSMENT_HAS_ATTEMPTS", async () => {
    const { c, assessment, q } = await fixture("qec-delete");
    await expect(
      questionManagementService.deleteQuestion(c.institution.id, c.teacher.id, managerPerms, assessment.id, q.question.id, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
  });

  it("question reorder after attempt -> ASSESSMENT_HAS_ATTEMPTS", async () => {
    const { c, assessment, q } = await fixture("qec-reorder");
    await expect(
      questionManagementService.reorderQuestions(c.institution.id, c.teacher.id, managerPerms, assessment.id, [q.question.id], createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
  });

  it("choice create after attempt -> ASSESSMENT_HAS_ATTEMPTS", async () => {
    const { c, assessment, q } = await fixture("qec-choice-create");
    await expect(
      questionManagementService.createChoice(c.institution.id, c.teacher.id, managerPerms, assessment.id, q.question.id, { text: "LateChoice" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
  });

  it("choice PATCH after attempt -> ASSESSMENT_HAS_ATTEMPTS", async () => {
    const { c, assessment, q } = await fixture("qec-choice-patch");
    await expect(
      questionManagementService.patchChoice(c.institution.id, c.teacher.id, managerPerms, assessment.id, q.question.id, q.wrong.id, { text: "Changed" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
  });

  it("choice DELETE after attempt -> ASSESSMENT_HAS_ATTEMPTS", async () => {
    const { c, assessment, q } = await fixture("qec-choice-delete");
    await expect(
      questionManagementService.deleteChoice(c.institution.id, c.teacher.id, managerPerms, assessment.id, q.question.id, q.wrong.id, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
  });

  it("answer-key PATCH after attempt -> ASSESSMENT_HAS_ATTEMPTS", async () => {
    const { c, assessment, q } = await fixture("qec-answer-key");
    await expect(
      questionManagementService.patchQuestion(c.institution.id, c.teacher.id, managerPerms, assessment.id, q.question.id, { correctChoiceIds: [q.correct.id] }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_HAS_ATTEMPTS" });
  });
});

describe("ASSESSMENT BEHAVIORAL CONFIG ERROR CONTRACT (real PostgreSQL)", () => {
  it.each([
    ["opensAt", { opensAt: "2026-02-01T00:00:00Z" }],
    ["closesAt", { closesAt: "2026-03-01T00:00:00Z" }],
    ["timeLimitMinutes", { timeLimitMinutes: 60 }],
    ["maxAttempts", { maxAttempts: 5 }],
    ["shuffleQuestions", { shuffleQuestions: true }],
  ])("material %s PATCH after attempt -> ASSESSMENT_CONFIG_FROZEN", async (_field, body) => {
    const { c, assessment } = await fixture(`qec-config-${String(_field)}`);
    await expect(
      assessmentManagementService.patch(c.institution.id, c.teacher.id, managerPerms, assessment.id, body as never, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })),
    ).rejects.toMatchObject({ code: "ASSESSMENT_CONFIG_FROZEN" });
  });
});