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
  const [institution] = await db.insert(institutions).values({ name: label, slug: `concurrency-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  cleanupIds.push(institution!.id);
  const [teacherUser, studentUser] = await db.insert(application_users).values([
    { email: uniqueEmail("conc-teacher"), status: "active", display_name: "Teacher" },
    { email: uniqueEmail("conc-student"), status: "active", display_name: "Student" },
  ]).returning();
  const [teacher, student] = await db.insert(institution_memberships).values([
    { institution_id: institution!.id, user_id: teacherUser!.id, status: "active" },
    { institution_id: institution!.id, user_id: studentUser!.id, status: "active" },
  ]).returning();
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  await db.insert(teaching_assignments).values({ institution_id: institution!.id, institution_membership_id: teacher!.id, subject_offering_id: offering!.id });
  const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: student!.id, academic_cohort_id: cohort!.id }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic!.id, institution_membership_id: student!.id, subject_offering_id: offering!.id }).returning();
  return { institution: institution!, teacher: teacher!, student: student!, offering: offering!, enrollment: enrollment! };
}

describe("attempt concurrency", () => {
  it("prevents duplicate attempt starts via FOR UPDATE lock", async () => {
    const c = await context("conc-1");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Conc Test", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const start = await attemptService.start(c.institution.id, c.student.id, assessment!.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    expect(start.attempt.attemptNumber).toBe(1);
    await expect(attemptService.start(c.institution.id, c.student.id, assessment!.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }))).rejects.toMatchObject({ code: "ASSESSMENT_ATTEMPT_IN_PROGRESS" });
  });

  it("allows sequential attempts after submission", { timeout: 30000 }, async () => {
    const c = await context("conc-2");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Sequential Test", status: "published", max_attempts: 3, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const [q1] = await db.insert(assessment_questions).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, question_type: "single_choice", text: "Q1", points: "1.00", sequence: 1,
    }).returning();
    const [ch1] = await db.insert(assessment_question_choices).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, question_id: q1!.id, text: "A", sequence: 1, is_correct: true,
    }).returning();
    const start = await attemptService.start(c.institution.id, c.student.id, assessment!.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await attemptService.saveAnswers(c.institution.id, c.student.id, start.attempt.id, {
      answers: [{ questionId: q1!.id, selectedChoiceIds: [ch1!.id], booleanAnswer: null }],
    }, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await attemptService.submit(c.institution.id, c.student.id, start.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    const second = await attemptService.start(c.institution.id, c.student.id, assessment!.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    expect(second.attempt.attemptNumber).toBe(2);
    await attemptService.submit(c.institution.id, c.student.id, second.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    const third = await attemptService.start(c.institution.id, c.student.id, assessment!.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    expect(third.attempt.attemptNumber).toBe(3);
  });

  it("prevents start after max attempts", async () => {
    const c = await context("conc-3");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Max Test", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const [q1] = await db.insert(assessment_questions).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, question_type: "single_choice", text: "Q1", points: "1.00", sequence: 1,
    }).returning();
    const [ch1] = await db.insert(assessment_question_choices).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, question_id: q1!.id, text: "A", sequence: 1, is_correct: true,
    }).returning();
    const start = await attemptService.start(c.institution.id, c.student.id, assessment!.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await attemptService.saveAnswers(c.institution.id, c.student.id, start.attempt.id, {
      answers: [{ questionId: q1!.id, selectedChoiceIds: [ch1!.id], booleanAnswer: null }],
    }, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await attemptService.submit(c.institution.id, c.student.id, start.attempt.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await expect(attemptService.start(c.institution.id, c.student.id, assessment!.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }))).rejects.toMatchObject({ code: "ASSESSMENT_MAX_ATTEMPTS_REACHED" });
  });
});
